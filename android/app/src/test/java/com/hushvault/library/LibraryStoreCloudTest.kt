package com.hushvault.library

import com.hushvault.cloud.CloudEngine
import com.hushvault.cloud.FakeDrive
import com.hushvault.cloud.GoogleDriveSpace
import com.hushvault.cloud.Pending
import com.hushvault.cloud.SpaceInfo
import com.hushvault.cloud.UploadSession
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.Random

private const val MIB = 1024L * 1024
private const val VAULT = "vault-id"

class LibraryStoreCloudTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = ByteArray(32) { (it * 3).toByte() }
  private val drive = FakeDrive(limit = 200 * MIB)
  private lateinit var root: File

  @Before
  fun start() {
    drive.server.start()
    root = tmp.newFolder("library")
    val ids = listOf("one", "two", "three")
    File(root, "media").mkdirs()
    val items = ids.map { id ->
      val bytes = ByteArray(5000).also { Random(id.hashCode().toLong()).nextBytes(it) }
      File(root, "media/$id.jpg").writeBytes(bytes)
      StoredItem(id, "$id.jpg", "photo", "image/jpeg", bytes.size.toLong(), "2024-05-01T10:00:00Z", "2024-05-02T10:00:00Z", null, "digest-$id", "jpg")
    }
    File(root, "catalog.json").writeText(
      JSONObject().put("version", 1).put("items", JSONArray(items.map { it.toJson() })).put("order", JSONArray(ids)).toString(),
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
    val result = engine(store).upload({ false }, { _, _, _ -> })

    assertEquals(listOf("one", "two", "three"), result.uploaded)
    val reopened = LibraryStore(root)
    assertEquals(listOf("gdrive:a", "gdrive:a", "gdrive:a"), reopened.catalog.items.map { it.spaceKey })
    assertEquals("a@example.com", reopened.catalog.spaces.single { it.key == "gdrive:a" }.label)
    assertEquals(1, reopened.catalog.rev)
    assertTrue(reopened.catalog.items.all { it.pending == null && it.hasLocalCopy })
  }

  @Test
  fun pendingSpaceAndResumeOffsetSurviveRestartAndClearOnceCatalogued() {
    val session = UploadSession("https://upload.example/session", 262144)
    LibraryStore(root).savePending("two", Pending("gdrive:a", session))

    val reopened = LibraryStore(root)
    assertEquals(Pending("gdrive:a", session), reopened.state().pending["two"])
    assertNull(reopened.state().items.first { it.id == "two" }.spaceKey)

    engine(reopened).upload({ false }, { _, _, _ -> })
    assertTrue(LibraryStore(root).state().pending.isEmpty())
  }

  @Test
  fun deletingAnUploadedItemRemovesItFromBothSides() {
    val store = LibraryStore(root)
    val engine = engine(store)
    engine.upload({ false }, { _, _, _ -> })

    engine.delete("two")

    assertEquals(listOf("one", "three"), LibraryStore(root).catalog.items.map { it.id })
    assertNull(drive.file(VAULT, "items/two.enc"))
    assertNotNull(drive.file(VAULT, "items/one.enc"))
  }
}
