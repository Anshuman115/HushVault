package com.hushvault.cloud

import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.coroutines.cancellation.CancellationException

private const val HEADROOM_BYTES = 10L * 1024 * 1024
private const val MAX_PARALLEL_UPLOADS = 3
private const val REMOVAL_CHUNK = 50
private val ITEM_ID = Regex("[A-Za-z0-9_-]{22}")

/** Item and vault ids become file names and Drive queries, so every id from a catalog or a remote listing passes through here. */
fun requireItemId(id: String): String {
  require(ITEM_ID.matches(id)) { "Not an item id" }
  return id
}

/** [uploaded] and [noRoom] are item ids; [stopped] is true when the stop request ended the run early. */
data class UploadResult(val uploaded: List<String>, val noRoom: List<String>, val stopped: Boolean)

/**
 * Cloud operations over the connected [spaces]. [vaultJson] is the plaintext `vault.json` content
 * and [tempDir] holds encrypted temp files, which survive a stopped upload so it can resume.
 * Not thread safe: callers serialize every call, though [upload] uses worker threads of its own.
 */
class CloudEngine(
  private val vaultId: String,
  private val vaultKey: ByteArray,
  private val vaultJson: ByteArray,
  private val library: CloudLibrary,
  private val spaces: List<StorageSpace>,
  private val tempDir: File,
) {
  /**
   * Uploads the items of [ids] that are not in the cloud, in library order; other On phone items are untouched.
   * Up to three items upload at once; a video takes every slot, so it runs alone. Placement, the pending
   * records and the catalog write stay on the calling thread. [isStopped] and [onProgress] are called from the
   * worker threads, [onProgress] never by two at once. [isStopped] is checked before each item and after each
   * acknowledged slice; an item that is not resumable (a small file) finishes once started. Finished items are
   * catalogued even when the run stops early or fails. With a [targetKey] every item goes to that
   * space or, when it lacks room, is reported in [UploadResult.noRoom]; null picks the space with the most free space.
   */
  fun upload(
    ids: Set<String>,
    isStopped: () -> Boolean,
    onProgress: (itemId: String, sent: Long, total: Long) -> Unit,
    targetKey: String? = null,
  ): UploadResult {
    val state = library.state()
    state.items.forEach { requireItemId(it.id) }
    republishIfStale(state)
    val remaining = spaces.associate { it.info.key to it.freeBytes() }.toMutableMap()
    val uploaded: MutableMap<String, String> = ConcurrentHashMap()
    val noRoom = ArrayList<String>()
    val stopped = AtomicBoolean()
    val failure = AtomicReference<Throwable>()
    // A failed item stops the others the same way a stop request does.
    val stop = { stopped.get() || failure.get() != null || isStopped() }
    val progressLock = Any()
    val slots = Semaphore(MAX_PARALLEL_UPLOADS)
    val workers = Executors.newFixedThreadPool(MAX_PARALLEL_UPLOADS)
    try {
      for (item in state.items) {
        if (item.spaceKey != null || item.id !in ids) continue
        val permits = if (item.kind == "video") MAX_PARALLEL_UPLOADS else 1
        slots.acquire(permits)
        var started = false
        try {
          if (stop()) throw CancellationException()
          val saved = state.pending[item.id]?.takeIf { it.spaceKey in remaining && (targetKey == null || it.spaceKey == targetKey) }
          val space = if (saved != null) {
            spaces.first { it.info.key == saved.spaceKey }
          } else {
            spaces
              .filter { targetKey == null || it.info.key == targetKey }
              .filter { remaining.getValue(it.info.key) >= item.size + HEADROOM_BYTES }
              .maxByOrNull { remaining.getValue(it.info.key) }
          }
          if (space == null) {
            noRoom += item.id
            continue
          }
          val key = space.info.key
          remaining[key] = remaining.getValue(key) - item.size
          if (saved == null) library.savePending(item.id, Pending(key, null))
          workers.execute {
            try {
              uploadItem(item.id, space, saved, stop) { id, sent, total -> synchronized(progressLock) { onProgress(id, sent, total) } }
              uploaded[item.id] = key
            } catch (_: CancellationException) {
              stopped.set(true)
            } catch (e: Throwable) {
              failure.compareAndSet(null, e)
            } finally {
              slots.release(permits)
            }
          }
          started = true
        } finally {
          if (!started) slots.release(permits)
        }
      }
    } catch (_: CancellationException) {
      stopped.set(true)
    } catch (e: Throwable) {
      // Items in flight stop at their next slice, and the failure is thrown once they are catalogued.
      failure.compareAndSet(null, e)
    } finally {
      slots.acquireUninterruptibly(MAX_PARALLEL_UPLOADS)
      workers.shutdown()
      if (uploaded.isNotEmpty()) {
        writeCatalog(state.items.map { if (it.id in uploaded) it.copy(spaceKey = uploaded[it.id]) else it })
      }
    }
    failure.get()?.let { throw it }
    return UploadResult(state.items.map { it.id }.filter { it in uploaded }, noRoom, stopped.get())
  }

  /** Downloads and decrypts a Cloud only item into its local media file. [onProgress] may throw to cancel; nothing is left behind. */
  fun download(id: String, onProgress: (received: Long, total: Long) -> Unit = { _, _ -> }) {
    val item = item(library.state(), id)
    val total = CloudCrypto.encryptedSize(item.size)
    fetch(spaceOf(item), "items/$id.enc", id, library.mediaFile(id), thumbnail = false) { onProgress(it, total) }
    library.markDownloaded(id)
  }

  /** Downloads and decrypts the thumbnail of a Cloud only item into its thumbnail file, or keeps the one on disk. */
  fun downloadThumbnail(id: String) {
    val item = item(library.state(), id)
    val dest = library.thumbFile(id)
    if (dest.exists()) return
    fetch(spaceOf(item), "thumbs/$id.enc", id, dest, thumbnail = true)
  }

  /**
   * New phone: adopts the newest catalog of the connected spaces, so every item shows as Cloud only,
   * then writes the catalog and `vault.json` to every connected space.
   */
  fun open() {
    val catalog = newestCatalog(spaces) ?: throw IOException("No HushVault catalog was found in the connected accounts")
    library.mergeCatalog(catalog)
    writeCatalog(library.state().items)
  }

  /** Writes the current catalog and this engine's `vault.json` to every connected space, for example after a new password. */
  fun publishVault() {
    if (spaces.isEmpty()) return
    writeCatalog(library.state().items)
  }

  /** [publishVault] for a new password, then deletes the old `vault.json` versions the spaces keep, so the old password no longer opens the cloud copy. */
  fun changeVaultPassword() {
    publishVault()
    spaces.forEach { it.deleteOlderVersions("vault.json") }
  }

  /**
   * The space [spaceKey] was just connected: adopts its catalog like [open] when it is not older than the phone's,
   * then writes the catalog to every connected space so the new one holds it too.
   */
  fun attach(spaceKey: String) {
    newestCatalog(listOf(spaces.first { it.info.key == spaceKey }))?.let(library::mergeCatalog)
    writeCatalog(library.state().items)
  }

  /**
   * Deletes the cloud copy of each Uploaded item of [ids] whose space is connected; the items stay on the phone.
   * Any other item is skipped, so a Remove never deletes the last copy. See [deleteFromBoth] for [isCancelled] and [onProgress].
   */
  fun removeFromCloud(
    ids: List<String>,
    isCancelled: () -> Boolean = { false },
    onProgress: (done: Int, total: Int) -> Unit = { _, _ -> },
  ) = removeCloudCopies(ids, deleteLocal = false, isCancelled, onProgress)

  /**
   * Deletes each item of [ids] from the cloud and the phone. An item whose space is not connected is skipped;
   * an On phone item is deleted from the phone only. The items go in chunks of [REMOVAL_CHUNK] with one catalog
   * write each. [isCancelled] is checked before each chunk: the chunks that finished stay done and the rest is
   * reported as cancelled. [onProgress] gets the count of items handled so far, after each chunk.
   */
  fun deleteFromBoth(
    ids: List<String>,
    isCancelled: () -> Boolean = { false },
    onProgress: (done: Int, total: Int) -> Unit = { _, _ -> },
  ) = removeCloudCopies(ids, deleteLocal = true, isCancelled, onProgress)

  private fun removeCloudCopies(
    ids: List<String>,
    deleteLocal: Boolean,
    isCancelled: () -> Boolean,
    onProgress: (done: Int, total: Int) -> Unit,
  ): RemovalResult {
    // The upload job runs its own engine, and two engines must not write the catalog together.
    check(!UploadState.status.running) { "Wait for the upload to finish." }
    ids.forEach(::requireItemId)
    val state = library.state()
    val items = state.items.associateBy { it.id }
    val done = ArrayList<String>()
    val skipped = ArrayList<String>()
    val failed = ArrayList<RemovalFailure>()
    val cancelled = ArrayList<String>()
    // The space is null for an On phone item that Delete removes from the phone only.
    val work = ArrayList<Pair<String, StorageSpace?>>()
    val distinct = ids.distinct()
    for (id in distinct) {
      val item = items[id]
      if (item == null) {
        skipped += id
      } else if (item.spaceKey == null) {
        if (deleteLocal) work += id to null else skipped += id
      } else {
        val space = spaces.firstOrNull { it.info.key == item.spaceKey }
        if (space == null || (!deleteLocal && !library.hasLocalCopy(id))) skipped += id else work += id to space
      }
    }
    val handled = { skipped.size + done.size + failed.size }
    onProgress(handled(), distinct.size)
    val republish = lazy { republishIfStale(state) }
    var remaining = state.items
    val chunks = work.chunked(REMOVAL_CHUNK)
    for ((index, chunk) in chunks.withIndex()) {
      if (isCancelled()) {
        cancelled += chunks.drop(index).flatten().map { it.first }
        break
      }
      val cloud = chunk.mapNotNull { (id, space) -> space?.let { id to it } }
      if (cloud.isNotEmpty()) republish.value
      val failures = deleteRemote(cloud)
      val removed = ArrayList<String>()
      for ((id, _) in chunk) {
        val reason = failures[id]
        if (reason != null) failed += RemovalFailure(id, reason) else removed += id
      }
      // Local deletion comes before the publish: a failed publish is repaired later, but an item whose cloud copy is gone must not stay behind.
      if (deleteLocal && removed.isNotEmpty()) {
        removed.forEach { File(tempDir, "$it.enc").delete() }
        library.deleteItems(removed)
      }
      done += removed
      val fromCloud = cloud.map { it.first }.filter { it !in failures }.toSet()
      if (fromCloud.isNotEmpty()) {
        remaining = if (deleteLocal) remaining.filter { it.id !in fromCloud } else remaining.map { if (it.id in fromCloud) it.copy(spaceKey = null) else it }
        writeCatalog(remaining)
      }
      onProgress(handled(), distinct.size)
    }
    return RemovalResult(done, skipped, failed, cancelled)
  }

  /** [saved] is the pending record the run started with, null for an item never tried: its files cannot exist yet. */
  private fun uploadItem(
    id: String,
    space: StorageSpace,
    saved: Pending?,
    isStopped: () -> Boolean,
    onProgress: (String, Long, Long) -> Unit,
  ) {
    // A resumed session needs the exact bytes it started with, so the temp file is not re-encrypted.
    val session = saved?.session
    val media = File(tempDir, "$id.enc")
    if (session == null) CloudCrypto.encryptFile(vaultKey, vaultId, id, library.mediaFile(id), media)
    val total = media.length()
    onProgress(id, session?.offset ?: 0, total)
    var resumable = session != null
    space.put("items/$id.enc", media, session, isNew = saved == null) {
      resumable = true
      library.savePending(id, Pending(space.info.key, it))
      onProgress(id, it.offset, total)
      if (isStopped()) throw CancellationException()
    }
    // The session is finished; a rerun after a later failure must re-encrypt and replace the file.
    // A file sent in one request never had a session to clear.
    if (resumable) library.savePending(id, Pending(space.info.key, null))
    media.delete()
    val thumb = library.thumbFile(id)
    if (thumb.exists()) {
      val sealed = File(tempDir, "$id.thumb.enc")
      try {
        CloudCrypto.encryptFile(vaultKey, vaultId, id, thumb, sealed, thumbnail = true)
        space.put("thumbs/$id.enc", sealed, isNew = saved == null)
      } finally {
        sealed.delete()
      }
    }
    onProgress(id, total, total)
  }

  /**
   * Writes the next rev of the catalog to every connected space; [items] not in the cloud are left out.
   * The rev, spaces, order, folders and each item's name, favourite and rotation are read from the library here, not taken
   * from the caller's earlier snapshot: a folder or item edit made while an upload ran must not be overwritten.
   */
  private fun writeCatalog(items: List<CatalogItem>) {
    val connected = spaces.map { it.info }
    // Read and save under the library's lock, so a folder edit cannot land between them and share the rev.
    val catalog = synchronized(library) {
      val state = library.state()
      val spacesNow = state.spaces.filter { known -> connected.none { it.key == known.key } } + connected
      val edits = state.items.associateBy { it.id }
      val current = items.map { item -> edits[item.id]?.let { item.copy(name = it.name, favourite = it.favourite, rotation = it.rotation) } ?: item }
      catalogOf(state, current, state.rev + 1, spacesNow).also(library::saveCatalog)
    }
    // The rev advanced locally first: a partial publish followed by a retry then never reuses a rev.
    publish(catalog)
  }

  /** A previous publish failed part way, or a folder was edited: send the same rev again so every space ends on one catalog. */
  fun republishIfStale(state: CloudState = library.state()) {
    if (state.publishedRev >= state.rev) return
    publish(catalogOf(state, state.items, state.rev, state.spaces))
  }

  /** Only items in the cloud are catalogued, so each folder lists the cloud items among its own. */
  private fun catalogOf(state: CloudState, items: List<CatalogItem>, rev: Long, spaces: List<SpaceInfo>): CloudCatalog {
    val inCloud = items.filter { it.spaceKey != null }
    val ids = inCloud.map { it.id }.toSet()
    return CloudCatalog(
      rev,
      spaces,
      inCloud,
      state.order.filter { it in ids },
      state.folders.map { folder ->
        val itemIds = folder.itemIds.filter { id -> id in ids }
        folder.copy(itemIds = itemIds, coverId = folder.coverId?.takeIf { it in itemIds })
      },
    )
  }

  private fun publish(catalog: CloudCatalog) {
    val catalogFile = File(tempDir, "catalog.enc")
    val vaultFile = File(tempDir, "vault.json")
    try {
      catalogFile.writeBytes(CloudCrypto.encryptCatalog(vaultKey, vaultId, catalog.toJson()))
      vaultFile.writeBytes(vaultJson)
      for (space in spaces) {
        space.put("catalog.enc", catalogFile)
        space.put("vault.json", vaultFile)
      }
    } finally {
      catalogFile.delete()
      vaultFile.delete()
    }
    library.savePublishedRev(catalog.rev)
  }

  /**
   * The highest-rev catalog on [from]. One below the phone's own rev is older than what the phone
   * already knows and is ignored, so a space can never roll the catalog back.
   */
  private fun newestCatalog(from: List<StorageSpace>): CloudCatalog? {
    val floor = library.state().rev
    return from.mapNotNull(::readCatalog).filter { it.rev >= floor }.maxByOrNull { it.rev }
  }

  /** Null when the space has no catalog yet. */
  private fun readCatalog(space: StorageSpace): CloudCatalog? {
    val file = File(tempDir, "catalog.dl")
    try {
      space.get("catalog.enc", file)
      return CloudCatalog.parse(CloudCrypto.decryptCatalog(vaultKey, vaultId, file.readBytes()))
    } catch (_: FileNotFoundException) {
      return null
    } finally {
      file.delete()
    }
  }

  private fun fetch(
    space: StorageSpace,
    path: String,
    id: String,
    dest: File,
    thumbnail: Boolean,
    onProgress: (received: Long) -> Unit = {},
  ) {
    // A thumbnail and the media of one item can download at the same time.
    val temp = File(tempDir, if (thumbnail) "$id.thumb.dl" else "$id.dl")
    // Plaintext never lands at the final path until every chunk has authenticated.
    val partial = File(dest.parentFile, ".$id.part")
    try {
      space.get(path, temp, onProgress)
      CloudCrypto.decryptFile(vaultKey, vaultId, id, temp, partial, thumbnail)
      Files.move(partial.toPath(), dest.toPath(), StandardCopyOption.ATOMIC_MOVE)
    } finally {
      temp.delete()
      partial.delete()
    }
  }

  /**
   * Deletes the cloud files of each (item id, space) pair and returns the reason for every id that failed.
   * Thumbnails go first and the media only of the items whose thumbnail is gone: a failure part way never
   * leaves a catalog entry without its media.
   */
  private fun deleteRemote(copies: List<Pair<String, StorageSpace>>): Map<String, String> {
    val failures = LinkedHashMap<String, String>()
    for (dir in listOf("thumbs", "items")) {
      for ((space, ids) in copies.filter { it.first !in failures }.groupBy({ it.second }, { it.first })) {
        val idOf = ids.associateBy { "$dir/$it.enc" }
        for ((path, error) in space.delete(idOf.keys.toList())) {
          failures[idOf.getValue(path)] = error.message ?: "The cloud copy could not be deleted"
        }
      }
    }
    return failures
  }

  private fun item(state: CloudState, id: String) = requireItemId(id).let { state.items.first { item -> item.id == id } }

  private fun spaceOf(item: CatalogItem) =
    spaces.firstOrNull { it.info.key == item.spaceKey } ?: error("Storage space ${item.spaceKey} is not connected")
}
