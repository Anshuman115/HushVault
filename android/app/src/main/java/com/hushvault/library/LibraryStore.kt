package com.hushvault.library

import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.media.ThumbnailUtils
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Size
import android.webkit.MimeTypeMap
import com.hushvault.cloud.CatalogFolder
import com.hushvault.cloud.CatalogItem
import com.hushvault.cloud.CloudCatalog
import com.hushvault.cloud.CloudLibrary
import com.hushvault.cloud.CloudState
import com.hushvault.cloud.Pending
import com.hushvault.cloud.RemovalResult
import com.hushvault.cloud.SpaceInfo
import com.hushvault.cloud.UploadSession
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Base64
import kotlin.math.max

private const val MAX_THUMB_PX = 512
private val VIDEO_DATE = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")
private val EXTENSION = Regex("[a-z0-9]{1,8}")
private const val UNREADABLE_LIBRARY = "HushVault could not read its library file. Your photos were not touched."

/** The outcome of importing one file: [item] is new when [added], else the stored item with the same content. */
data class ImportedItem(val item: StoredItem, val added: Boolean)

data class StoredItem(
  val id: String,
  val name: String,
  val kind: String,
  val mimeType: String,
  val size: Long,
  val takenAt: String,
  val importedAt: String,
  val durationMs: Long?,
  val digest: String,
  val ext: String,
  val hasLocalCopy: Boolean = true,
  val spaceKey: String? = null,
  val pending: Pending? = null,
  val favourite: Boolean = false,
  val rotation: Int = 0,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id)
    .put("name", name)
    .put("kind", kind)
    .put("mimeType", mimeType)
    .put("size", size)
    .put("takenAt", takenAt)
    .put("importedAt", importedAt)
    .put("durationMs", durationMs ?: JSONObject.NULL)
    .put("digest", digest)
    .put("ext", ext)
    .put("hasLocalCopy", hasLocalCopy)
    .put("spaceKey", spaceKey ?: JSONObject.NULL)
    .put("pendingSpaceKey", pending?.spaceKey ?: JSONObject.NULL)
    .put("pendingSessionUrl", pending?.session?.url ?: JSONObject.NULL)
    .put("pendingOffset", pending?.session?.offset ?: JSONObject.NULL)
    .put("favourite", favourite)
    .put("rotation", rotation)

  companion object {
    fun fromJson(json: JSONObject) = StoredItem(
      id = json.getString("id"),
      name = json.getString("name"),
      kind = json.getString("kind"),
      mimeType = json.getString("mimeType"),
      size = json.getLong("size"),
      takenAt = json.getString("takenAt"),
      importedAt = json.getString("importedAt"),
      durationMs = if (json.isNull("durationMs")) null else json.getLong("durationMs"),
      digest = json.getString("digest"),
      ext = json.getString("ext"),
      hasLocalCopy = json.getBoolean("hasLocalCopy"),
      spaceKey = json.stringOrNull("spaceKey"),
      pending = json.stringOrNull("pendingSpaceKey")?.let { key ->
        Pending(key, json.stringOrNull("pendingSessionUrl")?.let { UploadSession(it, json.getLong("pendingOffset")) })
      },
      // Absent means not a favourite.
      favourite = json.optBoolean("favourite", false),
      // Absent means not turned.
      rotation = json.optInt("rotation", 0),
    )

    private fun JSONObject.stringOrNull(name: String) = if (isNull(name)) null else getString(name)
  }
}

/**
 * [rev] is that of the last cloud catalog made on this phone or the last folder or item edit, and [spaces] those of the last
 * cloud catalog; [publishedRev] is the last rev every space received. A folder or item edit raises [rev] so it is published.
 */
data class StoredCatalog(
  val items: List<StoredItem>,
  val order: List<String>,
  val rev: Long = 0,
  val spaces: List<SpaceInfo> = emptyList(),
  val publishedRev: Long = 0,
  val folders: List<CatalogFolder> = emptyList(),
)

/**
 * What one catalog save changed in what the screens show. [changed] holds the new items and those whose shown fields
 * differ, [removed] the ids that are gone. [order] is set when the custom order is not the old one without the removed
 * items plus the new ones at the end, and [folders] when the folders changed. [catalog] is the catalog after the save and
 * [version] counts saves, so a reader can tell which of two views of the library is newer.
 */
data class LibraryChange(
  val version: Long,
  val catalog: StoredCatalog,
  val changed: List<StoredItem>,
  val removed: List<String>,
  val order: List<String>?,
  val folders: List<CatalogFolder>?,
)

/**
 * Owns the library folder and is the phone side of the cloud engine. Public calls are synchronized
 * because the upload job and the React module share one instance.
 * catalog.json is the commit point: an item exists only once it is in the catalog.
 */
class LibraryStore(private val root: File) : CloudLibrary {
  private val mediaDir = File(root, "media")
  private val thumbsDir = File(root, "thumbs")
  private val tmpDir = File(root, "tmp")
  private val catalogFile = File(root, "catalog.json")
  private val takenAtMarker = File(root, "taken-at-checked")
  private val random = SecureRandom()
  private var version = 0L

  @Volatile
  var catalog: StoredCatalog
    private set

  /** Called, under the store's lock and so in save order, after every save that changes what the screens show. */
  @Volatile
  var onChange: ((LibraryChange) -> Unit)? = null

  /** The catalog with the [LibraryChange.version] it has. */
  @Synchronized
  fun snapshot() = version to catalog

  init {
    listOf(mediaDir, thumbsDir, tmpDir).forEach { it.mkdirs() }
    catalog = readCatalog()
    tmpDir.listFiles()?.forEach { it.delete() }
    // A crash between moving files and writing the catalog leaves files without an item.
    val known = catalog.items.map { it.id }.toSet()
    listOf(mediaDir, thumbsDir).forEach { dir ->
      dir.listFiles()?.filter { it.nameWithoutExtension !in known }?.forEach { it.delete() }
    }
    correctOldTakenAt()
  }

  // One-time correction for items imported when a file without date metadata took its import time as its date.
  private fun correctOldTakenAt() {
    if (takenAtMarker.exists()) return
    val now = Instant.now()
    val items = catalog.items.map {
      if (it.takenAt != it.importedAt || !it.hasLocalCopy || !mediaFile(it).exists()) return@map it
      val videoDate = if (it.kind == "video") readVideoMetadata(mediaFile(it)).second else null
      val date = pickTakenAt(now, fileDates(it.kind, mediaFile(it), videoDate), it.name) { null }
      if (date == null) it else it.copy(takenAt = date.toString())
    }
    if (items != catalog.items) save(catalog.copy(items = items, rev = catalog.rev + 1))
    takenAtMarker.createNewFile()
  }

  private fun readCatalog(): StoredCatalog {
    if (!catalogFile.exists()) {
      // Without a catalog, files in media or thumbs may belong to a library whose catalog was lost.
      if (listOf(mediaDir, thumbsDir).any { it.listFiles()?.isNotEmpty() == true }) {
        throw IllegalStateException(UNREADABLE_LIBRARY)
      }
      return StoredCatalog(emptyList(), emptyList())
    }
    return try {
      load()
    } catch (e: Exception) {
      throw IllegalStateException(UNREADABLE_LIBRARY, e)
    }
  }

  fun mediaFile(item: StoredItem) = File(mediaDir, "${item.id}.${item.ext}")

  fun thumbFile(item: StoredItem) = File(thumbsDir, "${item.id}.jpg")

  override fun mediaFile(id: String) = mediaFile(find(id))

  override fun thumbFile(id: String) = thumbFile(find(id))

  @Synchronized
  override fun state() = CloudState(
    catalog.rev,
    catalog.publishedRev,
    catalog.spaces,
    catalog.items.map {
      CatalogItem(it.id, it.name, it.kind, it.mimeType, it.size, it.takenAt, it.durationMs, it.spaceKey, it.digest, it.favourite, it.rotation)
    },
    catalog.order,
    catalog.items.mapNotNull { item -> item.pending?.let { item.id to it } }.toMap(),
    catalog.folders,
  )

  @Synchronized
  override fun savePublishedRev(rev: Long) = save(catalog.copy(publishedRev = rev))

  @Synchronized
  override fun savePending(id: String, pending: Pending) = update(id) { it.copy(pending = pending) }

  @Synchronized
  override fun saveCatalog(catalog: CloudCatalog) {
    val inCloud = catalog.items.associateBy { it.id }
    save(
      this.catalog.copy(
        items = this.catalog.items.map {
          val remote = inCloud[it.id]
          it.copy(spaceKey = remote?.spaceKey, pending = if (remote != null) null else it.pending)
        },
        rev = catalog.rev,
        spaces = catalog.spaces,
      ),
    )
  }

  @Synchronized
  override fun mergeCatalog(catalog: CloudCatalog) {
    val known = this.catalog.items.map { it.id }.toSet()
    val added = catalog.items.filter { it.id !in known }
    val addedIds = added.map { it.id }.toSet()
    val folders = this.catalog.folders.map { own ->
      val newItems = catalog.folders.firstOrNull { it.id == own.id }?.itemIds.orEmpty().filter { it in addedIds && it !in own.itemIds }
      own.copy(itemIds = own.itemIds + newItems)
    } + catalog.folders
      .filter { remote -> this.catalog.folders.none { it.id == remote.id } }
      .map { remote ->
        val itemIds = remote.itemIds.filter { it in known || it in addedIds }
        remote.copy(itemIds = itemIds, coverId = remote.coverId?.takeIf { it in itemIds })
      }
    val now = Instant.now().toString()
    val items = added.map {
      StoredItem(
        it.id, it.name, it.kind, it.mimeType, it.size, it.takenAt, now, it.durationMs, it.digest,
        extensionFor(it.name, it.mimeType), hasLocalCopy = false, spaceKey = it.spaceKey, favourite = it.favourite, rotation = it.rotation,
      )
    }
    save(
      this.catalog.copy(
        items = this.catalog.items + items,
        order = this.catalog.order + catalog.order.filter { it in addedIds },
        rev = max(this.catalog.rev, catalog.rev),
        spaces = this.catalog.spaces + catalog.spaces.filter { space -> this.catalog.spaces.none { it.key == space.key } },
        folders = folders,
      ),
    )
  }

  @Synchronized
  fun createFolder(name: String): CatalogFolder {
    val folder = CatalogFolder(newId(), cleanName(name), emptyList())
    saveFolders(catalog.folders + folder)
    return folder
  }

  @Synchronized
  fun renameFolder(id: String, name: String) = editFolder(id) { it.copy(name = cleanName(name)) }

  @Synchronized
  fun setFavourite(id: String, favourite: Boolean) = editItem(id) { it.copy(favourite = favourite) }

  /** Turns a photo 90 degrees clockwise; the file is not touched. */
  @Synchronized
  fun rotateItem(id: String) = editItem(id) {
    require(it.kind == "photo") { "Only a photo can be rotated" }
    it.copy(rotation = (it.rotation + 90) % 360)
  }

  /** The name is trimmed and must not be empty. */
  @Synchronized
  fun renameItem(id: String, name: String) = editItem(id) { it.copy(name = cleanName(name)) }

  /** Only an empty folder can be deleted. */
  @Synchronized
  fun deleteFolder(id: String) {
    require(findFolder(id).itemIds.isEmpty()) { "Only an empty folder can be deleted" }
    saveFolders(catalog.folders.filter { it.id != id })
  }

  /** Unknown items are ignored; an item already in the folder stays where it is. */
  @Synchronized
  fun addToFolder(id: String, itemIds: List<String>) {
    val known = catalog.items.map { it.id }.toSet()
    editFolder(id) { folder -> folder.copy(itemIds = folder.itemIds + itemIds.distinct().filter { it in known && it !in folder.itemIds }) }
  }

  @Synchronized
  fun removeFromFolder(id: String, itemIds: List<String>) = editFolder(id) { folder ->
    folder.copy(itemIds = folder.itemIds - itemIds.toSet(), coverId = folder.coverId?.takeUnless { it in itemIds })
  }

  /** One edit: the items leave [fromId] and join [toId]; an item already in [toId] stays once. */
  @Synchronized
  fun moveToFolder(fromId: String, toId: String, itemIds: List<String>) {
    require(fromId != toId) { "Choose another folder" }
    val from = findFolder(fromId)
    val to = findFolder(toId)
    val known = catalog.items.map { it.id }.toSet()
    val moved = itemIds.distinct().filter { it in known }
    saveFolders(
      catalog.folders.map {
        when (it.id) {
          fromId -> from.copy(itemIds = from.itemIds - moved.toSet(), coverId = from.coverId?.takeUnless { cover -> cover in moved })
          toId -> to.copy(itemIds = to.itemIds + moved.filter { id -> id !in to.itemIds })
          else -> it
        }
      },
    )
  }

  /** [ids] must be the ids of the current folders in the new order; the order of the folders is the Custom order. */
  @Synchronized
  fun setFolderOrder(ids: List<String>) {
    require(ids.size == catalog.folders.size && ids.toSet() == catalog.folders.map { it.id }.toSet()) { "Not the current folders" }
    val byId = catalog.folders.associateBy { it.id }
    saveFolders(ids.map { byId.getValue(it) })
  }

  /** The cover must be an item of the folder. */
  @Synchronized
  fun setFolderCover(folderId: String, itemId: String) {
    require(itemId in findFolder(folderId).itemIds) { "The cover must be in the folder" }
    editFolder(folderId) { it.copy(coverId = itemId) }
  }

  @Synchronized
  override fun markDownloaded(id: String) = update(id) { it.copy(hasLocalCopy = true) }

  @Synchronized
  override fun hasLocalCopy(id: String) = find(id).hasLocalCopy

  /**
   * Deletes the media file of each Uploaded item of [ids] (in the cloud, with a local copy) and keeps its
   * thumbnail. Every other item is skipped, so an item that is not in the cloud never loses its only copy.
   */
  @Synchronized
  fun removeLocalCopies(ids: List<String>): RemovalResult {
    val wanted = ids.toSet()
    val removed = catalog.items.filter { it.id in wanted && it.spaceKey != null && it.hasLocalCopy }
    val removedIds = removed.map { it.id }.toSet()
    if (removed.isNotEmpty()) {
      save(catalog.copy(items = catalog.items.map { if (it.id in removedIds) it.copy(hasLocalCopy = false) else it }))
      removed.forEach { mediaFile(it).delete() }
    }
    return RemovalResult(removed.map { it.id }, wanted.filter { it !in removedIds }, emptyList())
  }

  /**
   * Copies the media file of each item of [ids] into Pictures/HushVault (photos), Movies/HushVault (videos) or Documents/HushVault (PDFs) of
   * the phone. Items without a local copy are skipped; a cancel takes effect before the next item. Not synchronized: a
   * copy of a video is long and must not block the other store calls. MediaProvider gives a display name that already exists in the folder a numbered one, so
   * nothing is overwritten.
   */
  fun exportToPhone(
    resolver: ContentResolver,
    ids: List<String>,
    isCancelled: () -> Boolean = { false },
    onProgress: (done: Int, total: Int) -> Unit = { _, _ -> },
  ): RemovalResult {
    val items = catalog.items
    return runItems(ids.distinct(), isCancelled, onProgress, "Could not save to the phone") { id ->
      val item = items.firstOrNull { it.id == id }?.takeIf { it.hasLocalCopy } ?: return@runItems false
      exportItem(resolver, item)
      true
    }.toRemovalResult()
  }

  // The row stays pending until the file is complete, and is deleted on failure so no partial file is left.
  private fun exportItem(resolver: ContentResolver, item: StoredItem) {
    val volume = MediaStore.VOLUME_EXTERNAL_PRIMARY
    val (collection, folder) = when (item.kind) {
      "photo" -> MediaStore.Images.Media.getContentUri(volume) to "Pictures"
      "video" -> MediaStore.Video.Media.getContentUri(volume) to "Movies"
      else -> MediaStore.Files.getContentUri(volume) to "Documents"
    }
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, item.name)
      put(MediaStore.MediaColumns.MIME_TYPE, item.mimeType)
      put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/HushVault")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = resolver.insert(collection, values) ?: throw IOException("The phone refused to create the file")
    try {
      val output = resolver.openOutputStream(uri) ?: throw IOException("The phone refused to open the file")
      output.use { out -> mediaFile(item).inputStream().use { it.copyTo(out) } }
      resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
    } catch (e: Exception) {
      resolver.delete(uri, null, null)
      throw e
    }
  }

  /**
   * Returns the new item, the item that already holds the same content with `added` false, or null when the file
   * is unsupported. A [folderId] receives the new item.
   */
  @Synchronized
  fun importUri(resolver: ContentResolver, uri: Uri, folderId: String? = null): ImportedItem? {
    val folder = folderId?.let(::findFolder)
    val name = displayName(resolver, uri)
    val (kind, mimeType) = mediaKind(resolver.getType(uri) ?: return null, name) ?: return null
    val temp = File(tmpDir, newId())
    try {
      val (digest, size) = copyWithDigest(resolver, uri, temp)
      catalog.items.find { it.digest == digest }?.let { return ImportedItem(it, added = false) }

      val now = Instant.now()
      val video = if (kind == "video") readVideoMetadata(temp) else null
      val item = StoredItem(
        id = newId(),
        name = name,
        kind = kind,
        mimeType = mimeType,
        size = size,
        takenAt = (pickTakenAt(now, fileDates(kind, temp, video?.second), name) { lastModified(resolver, uri) } ?: now).toString(),
        importedAt = now.toString(),
        durationMs = video?.first,
        digest = digest,
        ext = extensionFor(name, mimeType),
      )
      try {
        makeThumbnail(temp, kind, mimeType)?.let { writeJpeg(it, thumbFile(item)) }
        Files.move(temp.toPath(), mediaFile(item).toPath(), StandardCopyOption.ATOMIC_MOVE)
        save(
          catalog.copy(
            items = catalog.items + item,
            order = catalog.order + item.id,
            folders = catalog.folders.map { if (it.id == folder?.id) it.copy(itemIds = it.itemIds + item.id) else it },
          ),
        )
      } catch (e: Exception) {
        mediaFile(item).delete()
        thumbFile(item).delete()
        throw e
      }
      return ImportedItem(item, added = true)
    } finally {
      temp.delete()
    }
  }

  @Synchronized
  fun setOrder(ids: List<String>) {
    val known = catalog.items.map { it.id }.toSet()
    save(catalog.copy(order = ids.filter { it in known }.distinct(), rev = catalog.rev + 1))
  }

  @Synchronized
  override fun deleteItems(ids: List<String>) {
    val gone = ids.toSet()
    val removed = catalog.items.filter { it.id in gone }
    save(
      catalog.copy(
        items = catalog.items.filter { it.id !in gone },
        order = catalog.order.filter { it !in gone },
        folders = catalog.folders.map { it.copy(itemIds = it.itemIds - gone, coverId = it.coverId?.takeUnless { cover -> cover in gone }) },
      ),
    )
    removed.forEach {
      mediaFile(it).delete()
      thumbFile(it).delete()
    }
  }

  private fun find(id: String): StoredItem =
    catalog.items.firstOrNull { it.id == id } ?: throw IllegalArgumentException("Unknown item $id")

  private fun findFolder(id: String): CatalogFolder =
    catalog.folders.firstOrNull { it.id == id } ?: throw IllegalArgumentException("Unknown folder $id")

  private fun cleanName(name: String) = name.trim().also { require(it.isNotEmpty()) { "A name is required" } }

  private fun editFolder(id: String, change: (CatalogFolder) -> CatalogFolder) {
    findFolder(id)
    saveFolders(catalog.folders.map { if (it.id == id) change(it) else it })
  }

  // The rev goes up so the edit is published like any other catalog change.
  private fun saveFolders(folders: List<CatalogFolder>) = save(catalog.copy(folders = folders, rev = catalog.rev + 1))

  private fun editItem(id: String, change: (StoredItem) -> StoredItem) {
    find(id)
    save(catalog.copy(items = catalog.items.map { if (it.id == id) change(it) else it }, rev = catalog.rev + 1))
  }

  private fun update(id: String, change: (StoredItem) -> StoredItem) {
    find(id)
    save(catalog.copy(items = catalog.items.map { if (it.id == id) change(it) else it }))
  }

  private fun load(): StoredCatalog {
    val json = JSONObject(catalogFile.readText())
    val items = json.getJSONArray("items")
    val order = json.getJSONArray("order")
    val spaces = json.getJSONArray("spaces")
    // A catalog.json without folders has none.
    val folders = json.optJSONArray("folders") ?: JSONArray()
    return StoredCatalog(
      List(items.length()) { StoredItem.fromJson(items.getJSONObject(it)) },
      List(order.length()) { order.getString(it) },
      json.getLong("rev"),
      List(spaces.length()) {
        spaces.getJSONObject(it).let { space -> SpaceInfo(space.getString("key"), space.getString("type"), space.getString("label")) }
      },
      json.getLong("publishedRev"),
      List(folders.length()) {
        folders.getJSONObject(it).let { folder ->
          val ids = folder.getJSONArray("itemIds")
          CatalogFolder(
            folder.getString("id"),
            folder.getString("name"),
            List(ids.length()) { index -> ids.getString(index) },
            if (folder.isNull("coverId")) null else folder.getString("coverId"),
          )
        }
      },
    )
  }

  private fun save(next: StoredCatalog) {
    val json = JSONObject()
      .put("version", 1)
      .put("items", JSONArray(next.items.map { it.toJson() }))
      .put("order", JSONArray(next.order))
      .put("rev", next.rev)
      .put("publishedRev", next.publishedRev)
      .put(
        "spaces",
        JSONArray(next.spaces.map { JSONObject().put("key", it.key).put("type", it.type).put("label", it.label) }),
      )
      .put(
        "folders",
        JSONArray(
          next.folders.map { JSONObject().put("id", it.id).put("name", it.name).put("itemIds", JSONArray(it.itemIds)).put("coverId", it.coverId) },
        ),
      )
    val temp = File(root, "catalog.json.tmp")
    FileOutputStream(temp).use {
      it.write(json.toString().toByteArray())
      it.fd.sync()
    }
    Files.move(
      temp.toPath(),
      catalogFile.toPath(),
      StandardCopyOption.ATOMIC_MOVE,
      StandardCopyOption.REPLACE_EXISTING,
    )
    val previous = catalog
    catalog = next
    version += 1
    // The save is done; a screen that misses its change is only stale, so a failing listener must not fail the save.
    onChange?.let { listener -> runCatching { change(previous, next)?.let(listener) } }
  }

  /** Null when the save changed nothing the screens show; the pending upload session is not shown. */
  private fun change(previous: StoredCatalog, next: StoredCatalog): LibraryChange? {
    val before = previous.items.associateBy { it.id }
    val after = next.items.mapTo(HashSet()) { it.id }
    // The items of a space that is new or has a new label show it.
    val relabelled = (next.spaces - previous.spaces.toSet()).map { it.key }.toSet()
    val changed = next.items.filter {
      val old = before[it.id]
      old == null || (old !== it && old.copy(pending = it.pending) != it) || it.spaceKey in relabelled
    }
    val removed = before.keys.filter { it !in after }
    val newIds = changed.filter { it.id !in before }.map { it.id }
    val order = next.order.takeIf { it != previous.order.filter { id -> id in after } + newIds }
    val folders = next.folders.takeIf { it != previous.folders }
    if (changed.isEmpty() && removed.isEmpty() && order == null && folders == null) return null
    return LibraryChange(version, next, changed, removed, order, folders)
  }

  /** The connected storage spaces changed, which changes how the items in the cloud show. */
  @Synchronized
  fun spacesChanged() {
    version += 1
    onChange?.invoke(LibraryChange(version, catalog, catalog.items.filter { it.spaceKey != null }, emptyList(), null, null))
  }

  private fun newId(): String {
    val bytes = ByteArray(16)
    random.nextBytes(bytes)
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
  }

  private fun fileDates(kind: String, file: File, videoDate: Instant?): Sequence<Instant?> =
    if (kind == "video") sequenceOf(videoDate)
    else runCatching { ExifInterface(file) }.getOrNull()?.let { exifDates(it::getAttribute) } ?: emptySequence()

  private fun lastModified(resolver: ContentResolver, uri: Uri): Instant? = runCatching {
    resolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_LAST_MODIFIED), null, null, null)?.use {
      val column = it.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
      if (column >= 0 && it.moveToFirst() && !it.isNull(column)) it.getLong(column) else null
    }
  }.getOrNull()?.takeIf { it > 0 }?.let(Instant::ofEpochMilli)

  private fun displayName(resolver: ContentResolver, uri: Uri): String =
    resolver
      .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
      ?.use { if (it.moveToFirst()) it.getString(0) else null }
      ?: uri.lastPathSegment
      ?: "Untitled"

  companion object {
    @Volatile
    private var instance: LibraryStore? = null

    fun of(context: Context): LibraryStore = instance ?: synchronized(this) {
      instance ?: LibraryStore(File(context.applicationContext.filesDir, "library")).also { instance = it }
    }
  }

  private fun extensionFor(name: String, mimeType: String): String {
    val fromName = name.substringAfterLast('.', "").lowercase()
    if (EXTENSION.matches(fromName)) return fromName
    return MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: "bin"
  }

  private fun copyWithDigest(resolver: ContentResolver, uri: Uri, dest: File): Pair<String, Long> {
    val sha = MessageDigest.getInstance("SHA-256")
    var size = 0L
    val input = resolver.openInputStream(uri) ?: throw IOException("Cannot read $uri")
    input.use { source ->
      FileOutputStream(dest).use { out ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
          val read = source.read(buffer)
          if (read < 0) break
          sha.update(buffer, 0, read)
          out.write(buffer, 0, read)
          size += read
        }
      }
    }
    return sha.digest().joinToString("") { "%02x".format(it) } to size
  }

  /** The first frame of a video, the first page of a PDF or an image as a thumbnail; null when the platform cannot decode the file. */
  private fun makeThumbnail(file: File, kind: String, mimeType: String): Bitmap? {
    try {
      val size = Size(MAX_THUMB_PX, MAX_THUMB_PX)
      val bitmap = when {
        mimeType == SVG_MIME -> renderSvg(file, MAX_THUMB_PX)
        kind == "photo" -> ThumbnailUtils.createImageThumbnail(file, size, null)
        kind == "document" -> renderPdfThumbnail(file, MAX_THUMB_PX)
        else -> ThumbnailUtils.createVideoThumbnail(file, size, null)
      }
      // The platform may return a larger bitmap than requested.
      val (width, height) = fitWithin(bitmap.width, bitmap.height, MAX_THUMB_PX)
      if (width == bitmap.width && height == bitmap.height) return bitmap
      return Bitmap.createScaledBitmap(bitmap, width, height, true)
    } catch (_: IOException) {
      return null
    }
  }

  private fun writeJpeg(bitmap: Bitmap, dest: File) {
    FileOutputStream(dest).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it) }
  }

  /** Returns (durationMs, takenAt); either may be null. */
  private fun readVideoMetadata(file: File): Pair<Long?, Instant?> {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(file.absolutePath)
      val duration = retriever
        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
        ?.toLongOrNull()
        ?.takeIf { it >= 0 }
      val date = retriever
        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DATE)
        ?.let { runCatching { LocalDateTime.parse(it.take(15), VIDEO_DATE).toInstant(ZoneOffset.UTC) }.getOrNull() }
      return duration to date
    } catch (_: Exception) {
      return null to null
    } finally {
      retriever.release()
    }
  }
}
