package com.hushvault.library

import com.hushvault.cloud.CatalogItem
import com.hushvault.cloud.CloudCatalog
import com.hushvault.cloud.CloudEngine
import com.hushvault.cloud.FakeDrive
import com.hushvault.cloud.GoogleDriveSpace
import com.hushvault.cloud.Pending
import com.hushvault.cloud.SpaceInfo
import com.hushvault.cloud.sha256Hex
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

private const val MIB = 1024L * 1024
private const val VAULT = "vault-id"
private val IDS = listOf("one", "two", "three").map { it.padEnd(22, 'x') }
private val ONE = IDS[0]
private val TWO = IDS[1]
private val THREE = IDS[2]

class LibraryChangeTest {
  @get:Rule val tmp = TemporaryFolder()

  private val drive = FakeDrive(limit = 200 * MIB)
  private lateinit var root: File
  private lateinit var store: LibraryStore
  private val events = mutableListOf<LibraryChange>()

  @Before
  fun start() {
    drive.server.start()
    root = tmp.newFolder("library")
    File(root, "media").mkdirs()
    val items = IDS.map { id ->
      File(root, "media/$id.jpg").writeBytes(ByteArray(2000) { id.hashCode().toByte() })
      StoredItem(id, "$id.jpg", "photo", "image/jpeg", 2000, "2024-05-01T10:00:00Z", "2024-05-02T10:00:00Z", null, sha256Hex(id.toByteArray()), "jpg")
    }
    File(root, "catalog.json").writeText(
      JSONObject()
        .put("version", 1)
        .put("items", JSONArray(items.map { it.toJson() }))
        .put("order", JSONArray(IDS))
        .put("rev", 0)
        .put("publishedRev", 0)
        .put("spaces", JSONArray())
        .toString(),
    )
    store = LibraryStore(root)
    store.onChange = { events += it }
  }

  @After fun stop() = drive.server.shutdown()

  private fun engine() = CloudEngine(
    VAULT,
    ByteArray(32) { (it * 3).toByte() },
    """{"vaultId":"$VAULT"}""".toByteArray(),
    store,
    listOf(GoogleDriveSpace(SpaceInfo("gdrive:a", "gdrive", "a@example.com"), VAULT, { "token" }, baseUrl = drive.baseUrl())),
    tmp.newFolder(),
  )

  private fun LibraryChange.ids() = changed.map { it.id }

  @Test
  fun anItemEditChangesOnlyThatItem() {
    store.setFavourite(TWO, true)
    store.rotateItem(TWO)
    store.renameItem(ONE, " Beach ")

    assertEquals(listOf(listOf(TWO), listOf(TWO), listOf(ONE)), events.map { it.ids() })
    assertEquals(true, events[0].changed.single().favourite)
    assertEquals(90, events[1].changed.single().rotation)
    assertEquals("Beach", events[2].changed.single().name)
    assertTrue(events.all { it.removed.isEmpty() && it.order == null && it.folders == null })
  }

  @Test
  fun aFolderEditCarriesTheFoldersAndNoItems() {
    val folder = store.createFolder("Trips")
    store.addToFolder(folder.id, listOf(ONE, TWO))
    store.setFolderCover(folder.id, TWO)
    val other = store.createFolder("Pets")
    store.moveToFolder(folder.id, other.id, listOf(ONE))
    store.setFolderOrder(listOf(other.id, folder.id))
    store.removeFromFolder(folder.id, listOf(TWO))
    store.renameFolder(other.id, "Cats")
    store.deleteFolder(folder.id)

    assertTrue(events.all { it.changed.isEmpty() && it.removed.isEmpty() && it.order == null })
    assertEquals(
      listOf(
        listOf("Trips"),
        listOf("Trips"),
        listOf("Trips"),
        listOf("Trips", "Pets"),
        listOf("Trips", "Pets"),
        listOf("Pets", "Trips"),
        listOf("Pets", "Trips"),
        listOf("Cats", "Trips"),
        listOf("Cats"),
      ),
      events.map { change -> change.folders!!.map { it.name } },
    )
    assertEquals(TWO, events[2].folders!!.single().coverId)
    assertEquals(listOf(listOf(TWO), listOf(ONE)), events[4].folders!!.map { it.itemIds })
  }

  @Test
  fun aCustomOrderIsSentOnlyWhenItIsNotTheOldOneWithRemovalsAndNewItemsAtTheEnd() {
    store.setOrder(listOf(THREE, ONE, TWO))
    store.setOrder(listOf(THREE, ONE, TWO))

    assertEquals(1, events.size)
    assertEquals(listOf(THREE, ONE, TWO), events.single().order)
    assertTrue(events.single().changed.isEmpty())

    events.clear()
    val added = listOf("b", "a").map { it.padEnd(22, 'x') }
    store.mergeCatalog(CloudCatalog(3, emptyList(), added.map { cloudItem(it) }, listOf(added[1], added[0])))

    assertEquals(added, events.single().ids())
    assertEquals(listOf(THREE, ONE, TWO, added[1], added[0]), events.single().order)

    events.clear()
    val inOrder = listOf("c", "d").map { it.padEnd(22, 'x') }
    store.mergeCatalog(CloudCatalog(4, emptyList(), inOrder.map { cloudItem(it) }, inOrder))

    assertEquals(inOrder, events.single().ids())
    assertNull(events.single().order)
  }

  private fun cloudItem(id: String) = CatalogItem(id, "$id.jpg", "photo", "image/jpeg", 1, "2024-05-03T10:00:00Z", null, "gdrive:a", sha256Hex(id.toByteArray()))

  @Test
  fun anUploadChangesTheItemsOnceWhenItsCatalogIsWritten() {
    val result = engine().upload(setOf(ONE, TWO), { false }, { _, _, _ -> })

    assertEquals(listOf(ONE, TWO), result.uploaded)
    assertEquals(listOf(listOf(ONE, TWO)), events.map { it.ids() })
    assertEquals(listOf("gdrive:a", "gdrive:a"), events.single().changed.map { it.spaceKey })
    assertEquals(listOf(listOf("gdrive:a")), events.map { change -> change.catalog.spaces.map { it.key } })
  }

  @Test
  fun aPendingUploadSessionAndAPublishedRevAreNotChanges() {
    store.savePending(ONE, Pending("gdrive:a", null))
    store.savePublishedRev(5)

    assertTrue(events.isEmpty())
    assertEquals(2, store.snapshot().first)
  }

  @Test
  fun aRenamedSpaceChangesTheItemsInIt() {
    val engine = engine()
    engine.upload(setOf(ONE, TWO), { false }, { _, _, _ -> })
    events.clear()

    store.saveCatalog(CloudCatalog(9, listOf(SpaceInfo("gdrive:a", "gdrive", "renamed@example.com")), store.state().items.filter { it.spaceKey != null }, IDS))

    assertEquals(listOf(ONE, TWO), events.single().ids())
    assertEquals("renamed@example.com", events.single().catalog.spaces.single().label)
  }

  @Test
  fun removingTheCopiesAndDownloadingChangeOnlyTheItemsInvolved() {
    val engine = engine()
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })
    events.clear()

    store.removeLocalCopies(listOf(TWO, ONE, TWO))
    engine.download(TWO)

    assertEquals(listOf(listOf(ONE, TWO), listOf(TWO)), events.map { it.ids() })
    assertEquals(listOf(false, false), events[0].changed.map { it.hasLocalCopy })
    assertEquals(true, events[1].changed.single().hasLocalCopy)
  }

  @Test
  fun removingFromTheCloudKeepsTheItemAndDeletingRemovesIt() {
    val engine = engine()
    val folder = store.createFolder("Trips")
    store.addToFolder(folder.id, listOf(ONE, TWO))
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })
    events.clear()

    engine.removeFromCloud(listOf(ONE))

    assertEquals(listOf(listOf(ONE)), events.map { it.ids() })
    assertNull(events.single().changed.single().spaceKey)

    events.clear()
    engine.deleteFromBoth(listOf(TWO))

    val last = events.last()
    assertEquals(listOf(TWO), last.removed)
    assertNull(last.order)
    assertEquals(listOf(listOf(ONE)), last.folders!!.map { it.itemIds })
    assertEquals(listOf(ONE, THREE), last.catalog.items.map { it.id })
    assertEquals(listOf(TWO), events.flatMap { it.removed })
  }

  @Test
  fun connectingOrDisconnectingASpaceChangesTheItemsInTheCloud() {
    engine().upload(setOf(ONE), { false }, { _, _, _ -> })
    events.clear()

    store.spacesChanged()

    assertEquals(listOf(ONE), events.single().ids())
    assertEquals(store.snapshot().first, events.single().version)
  }

  @Test
  fun versionsAndSnapshotsFollowSaveOrder() {
    val (before, catalog) = store.snapshot()

    store.setFavourite(ONE, true)
    store.setFavourite(ONE, false)

    assertEquals(before + 2, store.snapshot().first)
    assertEquals(listOf(before + 1, before + 2), events.map { it.version })
    assertEquals(catalog.items, store.snapshot().second.items)
  }

  @Test
  fun theDateCorrectionAtStartIsASaveBeforeAnyListenerSoItEmitsNothing() {
    val dated = tmp.newFolder("dated")
    File(dated, "media").mkdirs()
    val imported = "2024-05-02T10:00:00Z"
    val item = StoredItem(ONE, "IMG_20240131_235959.jpg", "photo", "image/jpeg", 1, imported, imported, null, ONE, "jpg")
    File(dated, "media/$ONE.jpg").writeBytes(ByteArray(1))
    File(dated, "catalog.json").writeText(
      JSONObject()
        .put("version", 1)
        .put("items", JSONArray(listOf(item.toJson())))
        .put("order", JSONArray(listOf(ONE)))
        .put("rev", 0)
        .put("publishedRev", 0)
        .put("spaces", JSONArray())
        .toString(),
    )

    val fresh = LibraryStore(dated)
    val seen = mutableListOf<LibraryChange>()
    fresh.onChange = { seen += it }

    assertEquals(1L, fresh.snapshot().first)
    assertTrue(fresh.snapshot().second.items.single().takenAt != imported)
    fresh.setFavourite(ONE, true)
    assertEquals(listOf(2L), seen.map { it.version })
  }

  @Test
  fun aListenerThatFailsDoesNotFailTheSave() {
    store.onChange = { throw IllegalStateException("no screen") }

    store.setFavourite(ONE, true)

    assertTrue(LibraryStore(root).catalog.items.first { it.id == ONE }.favourite)
  }

  @Test
  fun deletingAChunkOfItemsSavesOnceAndEmitsOneChange() {
    val ids = listOf(ONE, TWO, THREE)
    val versionBefore = store.snapshot().first
    events.clear()

    store.deleteItems(ids)

    assertEquals(versionBefore + 1, store.snapshot().first)
    assertEquals(1, events.size)
    assertEquals(ids, events.single().removed)
    assertTrue(store.catalog.items.isEmpty())
    assertTrue(ids.none { File(root, "media/$it.jpg").exists() })
  }

  @Test
  fun deletingUnknownAndDuplicateIdsIgnoresTheUnknownOnes() {
    events.clear()

    store.deleteItems(listOf(ONE, "unknown".padEnd(22, 'x'), ONE))

    assertEquals(listOf(ONE), events.single().removed)
    assertEquals(listOf(TWO, THREE), store.catalog.items.map { it.id })
    assertTrue(!File(root, "media/$ONE.jpg").exists())
  }
}
