package com.hushvault.cloud

import java.io.File
import java.security.MessageDigest

fun sha256Hex(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

/** In-memory [CloudLibrary]; items are plain files under [dir]. The calls an upload's worker threads make are synchronized. */
class FakeLibrary(private val dir: File) : CloudLibrary {
  var rev = 0L
  var publishedRev = 0L
  var spaces = emptyList<SpaceInfo>()
  var items = mutableListOf<CatalogItem>()
  var order = mutableListOf<String>()
  var folders = listOf<CatalogFolder>()
  val pending = mutableMapOf<String, Pending>()
  val downloaded = mutableSetOf<String>()

  fun addItem(
    id: String,
    name: String,
    bytes: ByteArray,
    mimeType: String = "image/jpeg",
    thumb: ByteArray? = null,
    declaredSize: Long = bytes.size.toLong(),
    kind: String = "photo",
  ) {
    mediaFile(id).writeBytes(bytes)
    thumb?.let { thumbFile(id).writeBytes(it) }
    items += CatalogItem(id, name, kind, mimeType, declaredSize, "2024-05-01T10:00:00Z", null, null, sha256Hex(bytes))
    order += id
  }

  /** A folder edit, which raises the rev like the real library does. */
  @Synchronized
  fun editFolders(change: (List<CatalogFolder>) -> List<CatalogFolder>) {
    folders = change(folders)
    rev += 1
  }

  @Synchronized
  override fun state() = CloudState(rev, publishedRev, spaces, items.toList(), order.toList(), pending.toMap(), folders)

  override fun mediaFile(id: String) = File(dir, "$id.media")

  override fun thumbFile(id: String) = File(dir, "$id.thumb")

  override fun hasLocalCopy(id: String) = mediaFile(id).exists()

  @Synchronized
  override fun savePending(id: String, pending: Pending) {
    this.pending[id] = pending
  }

  override fun saveCatalog(catalog: CloudCatalog) {
    rev = catalog.rev
    spaces = catalog.spaces
    val inCatalog = catalog.items.associateBy { it.id }
    items = items.map { it.copy(spaceKey = inCatalog[it.id]?.spaceKey) }.toMutableList()
    inCatalog.keys.forEach { pending.remove(it) }
  }

  override fun mergeCatalog(catalog: CloudCatalog) {
    val added = catalog.items.filter { item -> items.none { it.id == item.id } }
    items += added
    order += catalog.order.filter { id -> added.any { it.id == id } }
    folders = folders + catalog.folders.filter { remote -> folders.none { it.id == remote.id } }
    rev = maxOf(rev, catalog.rev)
    spaces = spaces + catalog.spaces.filter { space -> spaces.none { it.key == space.key } }
  }

  override fun savePublishedRev(rev: Long) {
    publishedRev = rev
  }

  override fun markDownloaded(id: String) {
    downloaded += id
  }

  override fun deleteItems(ids: List<String>) {
    for (id in ids) {
      items.removeAll { it.id == id }
      order.remove(id)
      pending.remove(id)
      mediaFile(id).delete()
      thumbFile(id).delete()
    }
  }
}
