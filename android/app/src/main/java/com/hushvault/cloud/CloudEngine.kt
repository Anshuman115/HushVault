package com.hushvault.cloud

import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlin.coroutines.cancellation.CancellationException

private const val HEADROOM_BYTES = 10L * 1024 * 1024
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
 * Not thread safe: callers serialize every call.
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
   * Uploads every item that is not in the cloud. [isStopped] is checked between items and after
   * each acknowledged slice. Finished items are catalogued even when the run stops early or fails.
   */
  fun upload(isStopped: () -> Boolean, onProgress: (itemId: String, sent: Long, total: Long) -> Unit): UploadResult {
    val state = library.state()
    state.items.forEach { requireItemId(it.id) }
    republishIfStale(state)
    val remaining = spaces.associate { it.info.key to it.freeBytes() }.toMutableMap()
    val uploaded = mutableMapOf<String, String>()
    val noRoom = ArrayList<String>()
    var stopped = false
    try {
      for (item in state.items) {
        if (item.spaceKey != null) continue
        if (isStopped()) throw CancellationException()
        val saved = state.pending[item.id]?.takeIf { it.spaceKey in remaining }
        val space = if (saved != null) {
          spaces.first { it.info.key == saved.spaceKey }
        } else {
          spaces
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
        uploadItem(item.id, space, saved?.session, isStopped, onProgress)
        uploaded[item.id] = key
      }
    } catch (_: CancellationException) {
      stopped = true
    } finally {
      if (uploaded.isNotEmpty()) {
        writeCatalog(state, state.items.map { if (it.id in uploaded) it.copy(spaceKey = uploaded[it.id]) else it })
      }
    }
    return UploadResult(uploaded.keys.toList(), noRoom, stopped)
  }

  /** Downloads and decrypts a Cloud only item into its local media file. [onProgress] may throw to cancel; nothing is left behind. */
  fun download(id: String, onProgress: (received: Long, total: Long) -> Unit = { _, _ -> }) {
    fetch(spaceOf(item(library.state(), id)), "items/$id.enc", id, library.mediaFile(id), thumbnail = false, onProgress)
    library.markDownloaded(id)
  }

  /** Downloads and decrypts the thumbnail of a Cloud only item into its thumbnail file. */
  fun downloadThumbnail(id: String) {
    fetch(spaceOf(item(library.state(), id)), "thumbs/$id.enc", id, library.thumbFile(id), thumbnail = true)
  }

  /**
   * New phone: adopts the newest catalog of the connected spaces, so every item shows as Cloud only,
   * then writes the catalog and `vault.json` to every connected space.
   */
  fun open() {
    val catalog = newestCatalog(spaces) ?: throw IOException("No HushVault catalog was found in the connected accounts")
    library.mergeCatalog(catalog)
    val state = library.state()
    writeCatalog(state, state.items)
  }

  /** Writes the current catalog and this engine's `vault.json` to every connected space, for example after a new password. */
  fun publishVault() {
    if (spaces.isEmpty()) return
    val state = library.state()
    writeCatalog(state, state.items)
  }

  /**
   * The space [spaceKey] was just connected: adds its items that are missing from the phone's catalog,
   * then writes the catalog to every connected space so the new one holds it too.
   */
  fun attach(spaceKey: String) {
    val remote = newestCatalog(listOf(spaces.first { it.info.key == spaceKey }))
    if (remote != null) {
      library.mergeCatalog(remote.copy(spaces = emptyList(), items = remote.items.filter { it.spaceKey == spaceKey }))
    }
    val state = library.state()
    writeCatalog(state, state.items)
  }

  fun removeFromCloud(id: String) {
    val state = library.state()
    val space = spaceOf(item(state, id))
    republishIfStale(state)
    deleteRemote(space, id)
    writeCatalog(state, state.items.map { if (it.id == id) it.copy(spaceKey = null) else it })
  }

  /** Removes the item from the cloud when it is there, then deletes it locally. */
  fun delete(id: String) {
    val state = library.state()
    val item = item(state, id)
    if (item.spaceKey != null) {
      val space = spaceOf(item)
      republishIfStale(state)
      deleteRemote(space, id)
      writeCatalog(state, state.items.filter { it.id != id })
    }
    File(tempDir, "$id.enc").delete()
    library.deleteItem(id)
  }

  private fun uploadItem(
    id: String,
    space: StorageSpace,
    session: UploadSession?,
    isStopped: () -> Boolean,
    onProgress: (String, Long, Long) -> Unit,
  ) {
    // A resumed session needs the exact bytes it started with, so the temp file is not re-encrypted.
    val media = File(tempDir, "$id.enc")
    if (session == null) CloudCrypto.encryptFile(vaultKey, vaultId, id, library.mediaFile(id), media)
    val total = media.length()
    space.put("items/$id.enc", media, session) {
      library.savePending(id, Pending(space.info.key, it))
      onProgress(id, it.offset, total)
      if (isStopped()) throw CancellationException()
    }
    // The session is finished; a rerun after a later failure must re-encrypt and replace the file.
    library.savePending(id, Pending(space.info.key, null))
    media.delete()
    val thumb = library.thumbFile(id)
    if (thumb.exists()) {
      val sealed = File(tempDir, "$id.thumb.enc")
      try {
        CloudCrypto.encryptFile(vaultKey, vaultId, id, thumb, sealed, thumbnail = true)
        space.put("thumbs/$id.enc", sealed)
      } finally {
        sealed.delete()
      }
    }
    onProgress(id, total, total)
  }

  /** Writes the next rev of the catalog to every connected space; [items] not in the cloud are left out. */
  private fun writeCatalog(state: CloudState, items: List<CatalogItem>) {
    val inCloud = items.filter { it.spaceKey != null }
    val ids = inCloud.map { it.id }.toSet()
    val connected = spaces.map { it.info }
    val catalog = CloudCatalog(
      state.rev + 1,
      state.spaces.filter { known -> connected.none { it.key == known.key } } + connected,
      inCloud,
      state.order.filter { it in ids },
    )
    // The rev advances locally first: a partial publish followed by a retry then never reuses a rev.
    library.saveCatalog(catalog)
    publish(catalog)
  }

  /** A previous publish failed part way: send the same rev again so every space ends on one catalog. */
  private fun republishIfStale(state: CloudState) {
    if (state.publishedRev >= state.rev) return
    val inCloud = state.items.filter { it.spaceKey != null }
    val ids = inCloud.map { it.id }.toSet()
    publish(CloudCatalog(state.rev, state.spaces, inCloud, state.order.filter { it in ids }))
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
    onProgress: (received: Long, total: Long) -> Unit = { _, _ -> },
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

  private fun deleteRemote(space: StorageSpace, id: String) {
    space.delete("items/$id.enc")
    space.delete("thumbs/$id.enc")
  }

  private fun item(state: CloudState, id: String) = requireItemId(id).let { state.items.first { item -> item.id == id } }

  private fun spaceOf(item: CatalogItem) =
    spaces.firstOrNull { it.info.key == item.spaceKey } ?: error("Storage space ${item.spaceKey} is not connected")
}
