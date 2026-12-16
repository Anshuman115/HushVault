package com.hushvault.cloud

import java.io.File

/** Upload bookkeeping saved before any bytes are sent, so a rerun uses the same space and session. */
data class Pending(val spaceKey: String, val session: UploadSession?)

/**
 * [items] holds every local item in import order; [CatalogItem.spaceKey] is null until the item is in the cloud.
 * [publishedRev] is the last rev that reached every connected space; below [rev] the catalog is republished.
 */
data class CloudState(
  val rev: Long,
  val publishedRev: Long,
  val spaces: List<SpaceInfo>,
  val items: List<CatalogItem>,
  val order: List<String>,
  val pending: Map<String, Pending>,
)

/** The phone side the engine reads and updates. Backed by the local library. */
interface CloudLibrary {
  fun state(): CloudState

  fun mediaFile(id: String): File

  fun thumbFile(id: String): File

  /** False for a Cloud only item. */
  fun hasLocalCopy(id: String): Boolean

  fun savePending(id: String, pending: Pending)

  /**
   * Called with [catalog] before any space receives it, so a failed or partial publish never leaves
   * two different catalogs with the same rev. Stores its rev and spaces, gives every
   * local item the spaceKey it has in the catalog (none when absent) and clears the pending
   * state of items that are in the catalog.
   */
  fun saveCatalog(catalog: CloudCatalog)

  /**
   * Adds every item of [catalog] the phone does not have as a Cloud only item (in the cloud, no local copy)
   * and appends it to the custom order. Raises the stored rev to the catalog's when that is higher,
   * and learns the spaces it does not know yet.
   */
  fun mergeCatalog(catalog: CloudCatalog)

  /** Called after the catalog with this rev reached every connected space. */
  fun savePublishedRev(rev: Long)

  fun markDownloaded(id: String)

  fun deleteItem(id: String)
}
