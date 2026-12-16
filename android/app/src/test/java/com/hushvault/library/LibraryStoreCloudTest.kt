package com.hushvault.library

import com.hushvault.cloud.CatalogItem
import com.hushvault.cloud.CloudCatalog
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
