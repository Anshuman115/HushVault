package com.hushvault.library

import com.hushvault.cloud.CatalogFolder
import com.hushvault.cloud.CatalogItem
import com.hushvault.cloud.CloudCatalog
import com.hushvault.cloud.CloudCrypto
import com.hushvault.cloud.CloudEngine
import com.hushvault.cloud.FakeDrive
import com.hushvault.cloud.GoogleDriveSpace
import com.hushvault.cloud.Pending
import com.hushvault.cloud.SpaceInfo
import com.hushvault.cloud.sha256Hex
import com.hushvault.cloud.UploadSession
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.Random

private const val MIB = 1024L * 1024
private const val VAULT = "vault-id"
private val IDS = listOf("one", "two", "three").map { it.padEnd(22, 'x') }
private val ONE = IDS[0]
private val TWO = IDS[1]
private val THREE = IDS[2]

class LibraryStoreCloudTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = ByteArray(32) { (it * 3).toByte() }
  private val drive = FakeDrive(limit = 200 * MIB)
  private lateinit var root: File

  @Before
  fun start() {
    drive.server.start()
    root = tmp.newFolder("library")
    val ids = IDS
    File(root, "media").mkdirs()
    val items = ids.map { id ->
      val bytes = ByteArray(5000).also { Random(id.hashCode().toLong()).nextBytes(it) }
      File(root, "media/$id.jpg").writeBytes(bytes)
      StoredItem(id, "$id.jpg", "photo", "image/jpeg", bytes.size.toLong(), "2024-05-01T10:00:00Z", "2024-05-02T10:00:00Z", null, sha256Hex(id.toByteArray()), "jpg")
    }
    File(root, "catalog.json").writeText(
      JSONObject()
        .put("version", 1)
        .put("items", JSONArray(items.map { it.toJson() }))
        .put("order", JSONArray(ids))
        .put("rev", 0)
        .put("publishedRev", 0)
        .put("spaces", JSONArray())
        .toString(),
    )
  }

  @After fun stop() = drive.server.shutdown()

  private fun engine(store: LibraryStore) = CloudEngine(
    VAULT,
    key,
    """{"vaultId":"$VAULT"}""".toByteArray(),
    store,
    listOf(
      GoogleDriveSpace(SpaceInfo("gdrive:a", "gdrive", "a@example.com"), VAULT, { "token" }, baseUrl = drive.baseUrl()),
    ),
    tmp.newFolder(),
  )

  @Test
  fun missingCatalogWithMediaKeepsFilesAndFailsStartup() {
    File(root, "catalog.json").delete()
    File(root, "thumbs").mkdirs()
    File(root, "thumbs/$ONE.jpg").writeBytes(ByteArray(10))
    val staged = File(root, "tmp").apply { mkdirs() }.let { File(it, "staged.jpg").apply { writeBytes(ByteArray(4)) } }

    val error = assertThrows(IllegalStateException::class.java) { LibraryStore(root) }

    assertEquals("HushVault could not read its library file. Your photos were not touched.", error.message)
    assertTrue(IDS.all { File(root, "media/$it.jpg").exists() })
    assertTrue(File(root, "thumbs/$ONE.jpg").exists())
    assertTrue(staged.exists())
    assertFalse(File(root, "catalog.json").exists())
  }

  @Test
  fun corruptCatalogWithMediaKeepsFilesAndFailsStartup() {
    val corrupt = "{not json"
    File(root, "catalog.json").writeText(corrupt)
    File(root, "thumbs").mkdirs()
    File(root, "thumbs/$TWO.jpg").writeBytes(ByteArray(10))
    val staged = File(root, "tmp").apply { mkdirs() }.let { File(it, "staged.jpg").apply { writeBytes(ByteArray(4)) } }

    val error = assertThrows(IllegalStateException::class.java) { LibraryStore(root) }

    assertEquals("HushVault could not read its library file. Your photos were not touched.", error.message)
    assertTrue(IDS.all { File(root, "media/$it.jpg").exists() })
    assertTrue(File(root, "thumbs/$TWO.jpg").exists())
    assertTrue(staged.exists())
    assertEquals(corrupt, File(root, "catalog.json").readText())
  }

  @Test
  fun freshInstallWithNoCatalogOrMediaStartsEmpty() {
    val fresh = tmp.newFolder("fresh")

    val store = LibraryStore(fresh)

    assertTrue(store.catalog.items.isEmpty())
    assertTrue(store.catalog.order.isEmpty())
    assertFalse(File(fresh, "catalog.json").exists())
  }

  @Test
  fun readableCatalogRemovesOrphanFilesAndClearsTmpOnStartup() {
    val orphanMedia = File(root, "media/orphan.jpg").apply { writeBytes(ByteArray(10)) }
    File(root, "thumbs").mkdirs()
    val orphanThumb = File(root, "thumbs/orphan.jpg").apply { writeBytes(ByteArray(10)) }
    val keptThumb = File(root, "thumbs/$TWO.jpg").apply { writeBytes(ByteArray(10)) }
    val staged = File(root, "tmp").apply { mkdirs() }.let { File(it, "staged.jpg").apply { writeBytes(ByteArray(4)) } }

    val store = LibraryStore(root)

    assertFalse(orphanMedia.exists())
    assertFalse(orphanThumb.exists())
    assertFalse(staged.exists())
    assertTrue(keptThumb.exists())
    assertTrue(IDS.all { File(root, "media/$it.jpg").exists() })
    assertEquals(IDS, store.catalog.items.map { it.id })
  }

  @Test
  fun uploadedItemsKeepTheirSpaceAndLabelAcrossRestart() {
    val store = LibraryStore(root)
    val result = engine(store).upload(IDS.toSet(), { false }, { _, _, _ -> })

    assertEquals(IDS, result.uploaded)
    val reopened = LibraryStore(root)
    assertEquals(listOf("gdrive:a", "gdrive:a", "gdrive:a"), reopened.catalog.items.map { it.spaceKey })
    assertEquals("a@example.com", reopened.catalog.spaces.single { it.key == "gdrive:a" }.label)
    assertEquals(1, reopened.catalog.rev)
    assertTrue(reopened.catalog.items.all { it.pending == null && it.hasLocalCopy })
  }

  @Test
  fun pendingSpaceAndResumeOffsetSurviveRestartAndClearOnceCatalogued() {
    val session = UploadSession("https://upload.example/session", 262144)
    LibraryStore(root).savePending(TWO, Pending("gdrive:a", session))

    val reopened = LibraryStore(root)
    assertEquals(Pending("gdrive:a", session), reopened.state().pending[TWO])
    assertNull(reopened.state().items.first { it.id == TWO }.spaceKey)

    // A saved session needs its encrypted temp file; without one the item restarts on the saved space.
    reopened.savePending(TWO, Pending("gdrive:a", null))
    engine(reopened).upload(IDS.toSet(), { false }, { _, _, _ -> })
    assertTrue(LibraryStore(root).state().pending.isEmpty())
  }

  @Test
  fun removedPhoneCopyKeepsThumbnailAndCatalogEntryAndDownloadRestoresIt() {
    File(root, "thumbs").mkdirs()
    File(root, "thumbs/$TWO.jpg").writeBytes(ByteArray(10))
    val original = File(root, "media/$TWO.jpg").readBytes()
    val store = LibraryStore(root)
    val engine = engine(store)
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })

    assertEquals(listOf(TWO), store.removeLocalCopies(listOf(TWO)).done)

    assertFalse(File(root, "media/$TWO.jpg").exists())
    assertTrue(File(root, "thumbs/$TWO.jpg").exists())
    val reopened = LibraryStore(root)
    assertEquals(listOf(false), reopened.catalog.items.filter { it.id == TWO }.map { it.hasLocalCopy })
    assertEquals("gdrive:a", reopened.catalog.items.first { it.id == TWO }.spaceKey)

    engine(reopened).download(TWO)

    assertArrayEquals(original, File(root, "media/$TWO.jpg").readBytes())
    assertTrue(LibraryStore(root).catalog.items.first { it.id == TWO }.hasLocalCopy)
  }

  @Test
  fun removeFromPhoneSkipsItemsThatAreNotUploadedAndNeverLosesTheirOnlyCopy() {
    val store = LibraryStore(root)
    engine(store).upload(setOf(TWO), { false }, { _, _, _ -> })
    val cloudOnly = "cloudonly".padEnd(22, 'x')
    store.mergeCatalog(
      CloudCatalog(
        1,
        emptyList(),
        listOf(CatalogItem(cloudOnly, "c.jpg", "photo", "image/jpeg", 1, "2024-05-01T10:00:00Z", null, "gdrive:a", sha256Hex(ByteArray(1)))),
        listOf(cloudOnly),
      ),
    )

    val result = store.removeLocalCopies(listOf(ONE, TWO, cloudOnly, "unknown".padEnd(22, 'x'), TWO))

    assertEquals(listOf(TWO), result.done)
    assertEquals(listOf(ONE, cloudOnly, "unknown".padEnd(22, 'x')), result.skipped)
    assertTrue(result.failed.isEmpty())
    assertTrue(File(root, "media/$ONE.jpg").exists())
    assertFalse(File(root, "media/$TWO.jpg").exists())
    assertEquals(listOf(true, false, true), LibraryStore(root).catalog.items.filter { it.id in IDS }.map { it.hasLocalCopy })
  }

  @Test
  fun deletingAnUploadedItemRemovesItFromBothSides() {
    val store = LibraryStore(root)
    val engine = engine(store)
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })

    assertEquals(listOf(TWO), engine.deleteFromBoth(listOf(TWO)).done)

    assertEquals(listOf(ONE, THREE), LibraryStore(root).catalog.items.map { it.id })
    assertNull(drive.file(VAULT, "items/$TWO.enc"))
    assertNotNull(drive.file(VAULT, "items/$ONE.enc"))
  }

  @Test
  fun mergedCloudOnlyItemsSurviveRestartAndLeaveLocalItemsAlone() {
    val newId = "new".padEnd(22, 'x')
    val item = { id: String, space: String -> CatalogItem(id, "$id.jpg", "photo", "image/jpeg", 42, "2024-05-03T10:00:00Z", null, space, sha256Hex(id.toByteArray())) }
    LibraryStore(root).mergeCatalog(
      CloudCatalog(
        7,
        listOf(SpaceInfo("gdrive:b", "gdrive", "b@example.com")),
        listOf(item(ONE, "gdrive:b"), item(newId, "gdrive:b")),
        listOf(ONE, newId),
      ),
    )

    val reopened = LibraryStore(root)
    assertEquals(IDS + newId, reopened.catalog.items.map { it.id })
    assertEquals(IDS + newId, reopened.catalog.order)
    val merged = reopened.catalog.items.last()
    assertFalse(merged.hasLocalCopy)
    assertEquals("gdrive:b", merged.spaceKey)
    assertEquals(sha256Hex(newId.toByteArray()), merged.digest)
    assertFalse(reopened.mediaFile(merged).exists())
    assertNull(reopened.catalog.items.first { it.id == ONE }.spaceKey)
    assertTrue(reopened.catalog.items.first { it.id == ONE }.hasLocalCopy)
    assertEquals(7, reopened.catalog.rev)
    assertEquals("b@example.com", reopened.catalog.spaces.single().label)
  }

  private fun catalogFolders(drive: FakeDrive = this.drive) = CloudCatalog.parse(
    CloudCrypto.decryptCatalog(key, VAULT, drive.file(VAULT, "catalog.enc")!!.bytes.toByteArray()),
  ).folders

  @Test
  fun folderEditsSurviveRestartRaiseTheRevAndOnlyAnEmptyFolderCanBeDeleted() {
    val store = LibraryStore(root)
    val trips = store.createFolder("  Trips ")
    val other = store.createFolder("Other")
    store.addToFolder(trips.id, listOf(ONE, TWO, ONE, "unknown".padEnd(22, 'x')))
    store.addToFolder(other.id, listOf(TWO))
    store.renameFolder(other.id, "Pets")

    val reopened = LibraryStore(root)
    assertEquals(listOf(CatalogFolder(trips.id, "Trips", listOf(ONE, TWO)), CatalogFolder(other.id, "Pets", listOf(TWO))), reopened.catalog.folders)
    assertEquals(5, reopened.catalog.rev)
    assertEquals(0, reopened.catalog.publishedRev)

    assertThrows(IllegalArgumentException::class.java) { reopened.deleteFolder(trips.id) }
    assertThrows(IllegalArgumentException::class.java) { reopened.createFolder("   ") }
    reopened.removeFromFolder(other.id, listOf(TWO))
    reopened.deleteFolder(other.id)
    assertEquals(listOf(trips.id), LibraryStore(root).catalog.folders.map { it.id })
  }

  @Test
  fun aFolderOrderAndCoverSurviveRestartAndAreEditsLikeTheOthers() {
    val store = LibraryStore(root)
    val a = store.createFolder("A")
    val b = store.createFolder("B")
    store.addToFolder(a.id, listOf(ONE, TWO))

    store.setFolderOrder(listOf(b.id, a.id))
    store.setFolderCover(a.id, TWO)

    val reopened = LibraryStore(root)
    assertEquals(listOf(CatalogFolder(b.id, "B", emptyList()), CatalogFolder(a.id, "A", listOf(ONE, TWO), TWO)), reopened.catalog.folders)
    assertEquals(5, reopened.catalog.rev)
    assertThrows(IllegalArgumentException::class.java) { reopened.setFolderOrder(listOf(a.id)) }
    assertThrows(IllegalArgumentException::class.java) { reopened.setFolderOrder(listOf(a.id, a.id)) }
    assertThrows(IllegalArgumentException::class.java) { reopened.setFolderOrder(listOf(a.id, b.id, "other".padEnd(22, 'x'))) }
    assertThrows(IllegalArgumentException::class.java) { reopened.setFolderCover(a.id, THREE) }
    assertEquals(listOf(b.id, a.id), LibraryStore(root).catalog.folders.map { it.id })
  }

  @Test
  fun moveToFolderIsOneEditThatKeepsItemsAlreadyInTheTargetOnceAndClearsALeavingCover() {
    val store = LibraryStore(root)
    val a = store.createFolder("A")
    val b = store.createFolder("B")
    store.addToFolder(a.id, listOf(ONE, TWO, THREE))
    store.addToFolder(b.id, listOf(TWO))
    store.setFolderCover(a.id, ONE)
    val rev = store.catalog.rev

    store.moveToFolder(a.id, b.id, listOf(ONE, TWO, TWO))

    val reopened = LibraryStore(root)
    assertEquals(rev + 1, reopened.catalog.rev)
    assertEquals(listOf(CatalogFolder(a.id, "A", listOf(THREE)), CatalogFolder(b.id, "B", listOf(TWO, ONE))), reopened.catalog.folders)
    assertThrows(IllegalArgumentException::class.java) { reopened.moveToFolder(a.id, a.id, listOf(THREE)) }
    assertEquals(rev + 1, LibraryStore(root).catalog.rev)
  }

  @Test
  fun theCoverIsClearedWhenItsItemLeavesTheFolderOrIsDeletedButNotWhenACopyIsRemoved() {
    val store = LibraryStore(root)
    val engine = engine(store)
    val a = store.createFolder("A")
    val b = store.createFolder("B")
    store.addToFolder(a.id, listOf(ONE, TWO, THREE))
    store.addToFolder(b.id, listOf(TWO))
    store.setFolderCover(a.id, ONE)
    store.setFolderCover(b.id, TWO)
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })

    engine.removeFromCloud(listOf(ONE))
    store.removeLocalCopies(listOf(TWO))
    assertEquals(listOf(ONE, TWO), store.catalog.folders.map { it.coverId })

    store.removeFromFolder(a.id, listOf(ONE))
    assertEquals(listOf(null, TWO), LibraryStore(root).catalog.folders.map { it.coverId })

    engine.deleteFromBoth(listOf(TWO))
    assertEquals(listOf(null, null), LibraryStore(root).catalog.folders.map { it.coverId })
  }

  @Test
  fun deleteFromBothRemovesTheItemFromEveryFolderButRemovingACopyKeepsFolders() {
    val store = LibraryStore(root)
    val engine = engine(store)
    val a = store.createFolder("A")
    val b = store.createFolder("B")
    store.addToFolder(a.id, listOf(ONE, TWO, THREE))
    store.addToFolder(b.id, listOf(TWO, THREE))
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })

    engine.removeFromCloud(listOf(ONE))
    store.removeLocalCopies(listOf(THREE))
    assertEquals(listOf(listOf(ONE, TWO, THREE), listOf(TWO, THREE)), store.catalog.folders.map { it.itemIds })
    // Item one left the cloud, so the published catalog no longer lists it.
    assertEquals(listOf(listOf(TWO, THREE), listOf(TWO, THREE)), catalogFolders().map { it.itemIds })

    engine.deleteFromBoth(listOf(TWO))

    assertEquals(listOf(listOf(ONE, THREE), listOf(THREE)), LibraryStore(root).catalog.folders.map { it.itemIds })
    assertEquals(listOf(listOf(THREE), listOf(THREE)), catalogFolders().map { it.itemIds })
  }

  @Test
  fun foldersAreMergedOnRestoreWithoutOverwritingThePhonesOwn() {
    val store = LibraryStore(root)
    val own = store.createFolder("Own")
    store.addToFolder(own.id, listOf(ONE))
    val newId = "new".padEnd(22, 'x')
    val item = CatalogItem(newId, "n.jpg", "photo", "image/jpeg", 1, "2024-05-03T10:00:00Z", null, "gdrive:b", sha256Hex(newId.toByteArray()))
    fun remoteFolder(id: String, name: String, vararg ids: String) = CatalogFolder(id, name, ids.toList())

    store.mergeCatalog(
      CloudCatalog(
        9,
        emptyList(),
        listOf(item),
        listOf(newId),
        listOf(remoteFolder(own.id, "Renamed elsewhere", newId), remoteFolder("remote".padEnd(22, 'x'), "Remote", newId)),
      ),
    )

    assertEquals(
      listOf(CatalogFolder(own.id, "Own", listOf(ONE, newId)), CatalogFolder("remote".padEnd(22, 'x'), "Remote", listOf(newId))),
      LibraryStore(root).catalog.folders,
    )
  }

  @Test
  fun aNewPhoneRestoresFoldersFromTheCatalog() {
    val store = LibraryStore(root)
    val trips = store.createFolder("Trips")
    store.createFolder("Empty")
    store.addToFolder(trips.id, listOf(ONE, THREE))
    engine(store).upload(setOf(ONE, TWO), { false }, { _, _, _ -> })
    val phoneRoot = tmp.newFolder("phone")

    engine(LibraryStore(phoneRoot)).open()

    // Item three never reached the cloud, so the catalog could not restore it.
    val restored = LibraryStore(phoneRoot).catalog.folders
    assertEquals(listOf("Trips" to listOf(ONE), "Empty" to emptyList()), restored.map { it.name to it.itemIds })
    assertEquals(trips.id, restored.first().id)
  }

  @Test
  fun aFavouriteAndARenameSurviveRestartRaiseTheRevAndAnEmptyNameIsRejected() {
    val store = LibraryStore(root)

    store.setFavourite(TWO, true)
    store.renameItem(TWO, "  Beach  ")

    val reopened = LibraryStore(root)
    assertEquals(listOf(false, true, false), reopened.catalog.items.map { it.favourite })
    assertEquals("Beach", reopened.catalog.items.first { it.id == TWO }.name)
    assertEquals(2, reopened.catalog.rev)
    assertEquals(0, reopened.catalog.publishedRev)
    assertThrows(IllegalArgumentException::class.java) { reopened.renameItem(TWO, "   ") }
    assertThrows(IllegalArgumentException::class.java) { reopened.setFavourite("unknown".padEnd(22, 'x'), true) }
    reopened.setFavourite(TWO, false)
    assertEquals(listOf(false, false, false), LibraryStore(root).catalog.items.map { it.favourite })
  }

  @Test
  fun aNewPhoneRestoresFavouritesAndEditedNamesFromTheCatalog() {
    val store = LibraryStore(root)
    store.setFavourite(TWO, true)
    store.renameItem(TWO, "Beach.jpg")
    engine(store).upload(IDS.toSet(), { false }, { _, _, _ -> })
    val phoneRoot = tmp.newFolder("phone")

    engine(LibraryStore(phoneRoot)).open()

    val restored = LibraryStore(phoneRoot).catalog.items
    assertEquals(listOf("$ONE.jpg", "Beach.jpg", "$THREE.jpg"), restored.map { it.name })
    assertEquals(listOf(false, true, false), restored.map { it.favourite })
  }

  @Test
  fun aFavouriteOrRenameMadeAfterTheUploadStartedIsPublishedByItsCatalogWrite() {
    val store = LibraryStore(root)
    val engine = engine(store)

    engine.upload(IDS.toSet(), { false }, { id, sent, total ->
      if (id == ONE && sent == total) {
        store.setFavourite(ONE, true)
        store.renameItem(ONE, "Edited")
      }
    })

    val published = CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, drive.file(VAULT, "catalog.enc")!!.bytes.toByteArray())).items
    assertEquals(listOf("Edited", "$TWO.jpg", "$THREE.jpg"), published.map { it.name })
    assertEquals(listOf(true, false, false), published.map { it.favourite })
  }

  @Test
  fun aRotationTurnsInQuarterStepsRaisesTheRevAndSurvivesRestartAndRestore() {
    val store = LibraryStore(root)

    repeat(5) { store.rotateItem(TWO) }

    assertEquals(90, LibraryStore(root).catalog.items.first { it.id == TWO }.rotation)
    assertEquals(5, store.catalog.rev)
    repeat(3) { store.rotateItem(TWO) }
    assertEquals(listOf(0, 0, 0), LibraryStore(root).catalog.items.map { it.rotation })
    store.rotateItem(TWO)
    engine(store).upload(IDS.toSet(), { false }, { _, _, _ -> })
    val phoneRoot = tmp.newFolder("phone")

    engine(LibraryStore(phoneRoot)).open()

    assertEquals(listOf(0, 90, 0), LibraryStore(phoneRoot).catalog.items.map { it.rotation })
  }

  @Test
  fun aVideoCannotBeRotated() {
    val videoRoot = tmp.newFolder("videos")
    File(videoRoot, "catalog.json").writeText(
      JSONObject()
        .put("version", 1)
        .put("items", JSONArray(listOf(StoredItem(ONE, "a.mp4", "video", "video/mp4", 1, "2024-05-01T10:00:00Z", "2024-05-02T10:00:00Z", 1000, sha256Hex(ONE.toByteArray()), "mp4").toJson())))
        .put("order", JSONArray(listOf(ONE)))
        .put("rev", 0)
        .put("publishedRev", 0)
        .put("spaces", JSONArray())
        .toString(),
    )

    assertThrows(IllegalArgumentException::class.java) { LibraryStore(videoRoot).rotateItem(ONE) }
    assertEquals(0, LibraryStore(videoRoot).catalog.rev)
  }

  @Test
  fun aRotationMadeAfterTheUploadStartedIsPublishedByItsCatalogWrite() {
    val store = LibraryStore(root)
    val engine = engine(store)

    engine.upload(IDS.toSet(), { false }, { id, sent, total ->
      if (id == ONE && sent == total) store.rotateItem(ONE)
    })

    val published = CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, drive.file(VAULT, "catalog.enc")!!.bytes.toByteArray())).items
    assertEquals(listOf(90, 0, 0), published.map { it.rotation })
  }

  @Test
  fun aCustomOrderRaisesTheRevAndIsPublishedToTheCloud() {
    val store = LibraryStore(root)
    val engine = engine(store)

    store.setOrder(listOf(THREE, ONE, TWO))
    engine.upload(IDS.toSet(), { false }, { _, _, _ -> })

    val published = CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, drive.file(VAULT, "catalog.enc")!!.bytes.toByteArray()))
    assertEquals(listOf(THREE, ONE, TWO), published.order)
    val reopened = LibraryStore(root)
    assertEquals(listOf(THREE, ONE, TWO), reopened.catalog.order)
    assertTrue(reopened.catalog.rev > 0)
  }

  @Test
  fun aNewPhoneOpensTheVaultThenDownloadsAnItem() {
    engine(LibraryStore(root)).upload(IDS.toSet(), { false }, { _, _, _ -> })
    val original = File(root, "media/$TWO.jpg").readBytes()
    val phoneRoot = tmp.newFolder("phone")
    val phone = LibraryStore(phoneRoot)
    val engine = engine(phone)

    engine.open()

    assertEquals(IDS, phone.catalog.items.map { it.id })
    assertTrue(phone.catalog.items.none { it.hasLocalCopy })
    assertEquals(IDS.map { sha256Hex(it.toByteArray()) }, phone.catalog.items.map { it.digest })
    assertEquals(2, phone.catalog.rev)
    engine.download(TWO)
    assertArrayEquals(original, File(phoneRoot, "media/$TWO.jpg").readBytes())
    assertTrue(LibraryStore(phoneRoot).catalog.items.first { it.id == TWO }.hasLocalCopy)
  }
}
