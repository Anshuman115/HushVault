package com.hushvault.cloud

import java.io.File
import java.util.Random
import javax.crypto.AEADBadTagException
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

private const val MIB = 1024L * 1024
private const val VAULT = "vault-id"

class CloudEngineTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = ByteArray(32) { (it * 7).toByte() }
  private val vaultJson = """{"vaultId":"$VAULT"}""".toByteArray()
  private val driveA = FakeDrive(limit = 40 * MIB)
  private val driveB = FakeDrive(limit = 30 * MIB)
  private lateinit var library: FakeLibrary
  private lateinit var tempDir: File

  @Before
  fun start() {
    driveA.server.start()
    driveB.server.start()
    library = FakeLibrary(tmp.newFolder("library"))
    tempDir = tmp.newFolder("temp")
  }

  @After
  fun stop() {
    driveA.server.shutdown()
    driveB.server.shutdown()
  }

  private fun space(drive: FakeDrive, account: String) = GoogleDriveSpace(
    SpaceInfo("gdrive:$account", "gdrive", "$account@example.com"),
    VAULT,
    { "token" },
    baseUrl = drive.baseUrl(),
    chunkSize = 256 * 1024,
  )

  private fun engine(vararg spaces: StorageSpace) = CloudEngine(VAULT, key, vaultJson, library, spaces.toList(), tempDir)

  private fun engineAB() = engine(space(driveA, "a"), space(driveB, "b"))

  private fun bytes(size: Int, seed: Long = 1) = ByteArray(size).also { Random(seed).nextBytes(it) }

  private fun run(engine: CloudEngine) = engine.upload({ false }, { _, _, _ -> })

  private fun catalog(drive: FakeDrive) = JSONObject(
    String(CloudCrypto.decryptCatalog(key, VAULT, drive.file(VAULT, "catalog.enc")!!.bytes.toByteArray())),
  )

  private fun spaceKeyOf(id: String) = library.items.first { it.id == id }.spaceKey

  private fun uploadedTo(drive: FakeDrive, id: String) = drive.file(VAULT, "items/$id.enc") != null

  @Test
  fun uploadPlacesItemsByFreeSpaceAndWritesCatalogToBothSpaces() {
    for (id in listOf("one", "two", "three")) library.addItem(id, "$id.jpg", bytes(1000), declaredSize = 12 * MIB)

    val result = run(engineAB())

    assertEquals(listOf("one", "two", "three"), result.uploaded)
    assertEquals(listOf("gdrive:a", "gdrive:b", "gdrive:a"), listOf("one", "two", "three").map(::spaceKeyOf))
    for (id in listOf("one", "two", "three")) {
      assertEquals(id, 1, listOf(driveA, driveB).count { uploadedTo(it, id) })
    }
    assertEquals(1, library.rev)
    for (drive in listOf(driveA, driveB)) {
      assertArrayEquals(vaultJson, drive.file(VAULT, "vault.json")!!.bytes.toByteArray())
      val catalog = catalog(drive)
      assertEquals(1, catalog.getLong("rev"))
      assertEquals(3, catalog.getJSONArray("items").length())
      assertEquals(2, catalog.getJSONArray("spaces").length())
      assertEquals("[\"one\",\"two\",\"three\"]", catalog.getJSONArray("order").toString())
    }
    assertTrue(library.pending.isEmpty())

    library.addItem("four", "four.jpg", bytes(1000), declaredSize = MIB)
    run(engineAB())
    assertEquals(2, library.rev)
    assertEquals(2, catalog(driveB).getLong("rev"))
  }

  @Test
  fun uploadedItemDownloadsBackToTheOriginalBytes() {
    val original = bytes(2 * 1024 * 1024 + 123)
    library.addItem("a", "a.jpg", original)
    run(engineAB())
    library.mediaFile("a").delete()

    engineAB().download("a")

    assertArrayEquals(original, library.mediaFile("a").readBytes())
    assertEquals(setOf("a"), library.downloaded)
    assertEquals(0, tempDir.listFiles()!!.size)
  }

  @Test
  fun thumbnailsAreUploadedEncryptedNextToTheirItem() {
    val thumb = bytes(500, 9)
    library.addItem("a", "a.jpg", bytes(1000), thumb = thumb)
    run(engineAB())

    val sealed = driveA.file(VAULT, "thumbs/a.enc")!!.bytes.toByteArray()
    val plain = File(tempDir, "plain")
    CloudCrypto.decryptFile(key, VAULT, "a", tmp.newFile().apply { writeBytes(sealed) }, plain, thumbnail = true)
    assertArrayEquals(thumb, plain.readBytes())
  }

  @Test
  fun noRequestRevealsNamesMimeTypesOrPlaintextSizes() {
    library.addItem("a", "Holiday-secret-beach.jpg", bytes(300_011), "image/x-secret-type", thumb = bytes(700, 5))
    run(engineAB())

    val allowed = Regex("HushVault|$VAULT|items|thumbs|a\\.enc|catalog\\.enc|vault\\.json")
    for (drive in listOf(driveA, driveB)) {
      assertTrue(drive.nodes.values.all { allowed.matches(it.name) })
      val traffic = drive.requests.indices.joinToString("\n") { i ->
        val request = drive.requests[i]
        "${request.requestLine}\n${request.headers}\n${String(drive.bodies[i], Charsets.ISO_8859_1)}"
      }
      for (secret in listOf("Holiday", "secret", "image/x", "300011", "300_011")) {
        assertFalse(secret, traffic.contains(secret))
      }
    }
  }

  @Test
  fun spaceNeedsItemSizePlusTenMiBFree() {
    val driveFit = FakeDrive(limit = 11 * MIB).also { it.server.start() }
    val driveShort = FakeDrive(limit = 11 * MIB - 1).also { it.server.start() }
    try {
      library.addItem("a", "a.jpg", bytes(100), declaredSize = MIB)
      assertEquals(listOf("a"), run(engine(space(driveShort, "short"), space(driveFit, "fit"))).uploaded)
      assertEquals("gdrive:fit", spaceKeyOf("a"))
      assertFalse(uploadedTo(driveShort, "a"))

      library.addItem("b", "b.jpg", bytes(100), declaredSize = MIB)
      val result = run(engine(space(driveShort, "short")))
      assertEquals(listOf("b"), result.noRoom)
    } finally {
      driveFit.server.shutdown()
      driveShort.server.shutdown()
    }
  }

  @Test
  fun itemWithNoRoomIsReportedAndTheOthersStillUpload() {
    library.addItem("big", "big.jpg", bytes(100), declaredSize = 35 * MIB)
    library.addItem("small", "small.jpg", bytes(100), declaredSize = MIB)
    library.addItem("huge", "huge.jpg", bytes(100), declaredSize = 90 * MIB)

    val result = run(engineAB())

    assertEquals(listOf("small"), result.uploaded)
    assertEquals(listOf("big", "huge"), result.noRoom)
    assertNull(spaceKeyOf("big"))
    assertFalse(uploadedTo(driveA, "big") || uploadedTo(driveB, "big"))
    assertEquals(1, library.rev)
  }

  @Test
  fun stoppedUploadResumesFromTheSavedOffsetAndNeverResendsTheItem() {
    val original = bytes(900_000)
    library.addItem("a", "a.jpg", original)
    library.addItem("b", "b.jpg", bytes(1000, 4))
    var sent = 0L

    val first = engine(space(driveA, "a")).upload({ sent >= 256 * 1024 }, { _, offset, _ -> sent = offset })

    assertTrue(first.stopped)
    assertEquals(emptyList<String>(), first.uploaded)
    assertEquals(0, library.rev)
    assertEquals(256L * 1024, library.pending.getValue("a").session!!.offset)
    assertNull(library.pending["b"])
    assertNull(driveA.file(VAULT, "items/a.enc"))
    assertTrue(File(tempDir, "a.enc").exists())

    val second = engine(space(driveA, "a")).upload({ false }, { _, _, _ -> })

    assertEquals(listOf("a", "b"), second.uploaded)
    assertEquals("gdrive:a", spaceKeyOf("a"))
    assertEquals(1, library.rev)
    assertTrue(library.pending.isEmpty())
    // 900000 plaintext bytes + 5 header + 28 nonce and tag = 900033 sent bytes, in four slices, once.
    assertEquals(4, driveA.sessionRequests().count { it.getHeader("Content-Range")!!.endsWith("/900033") })
    assertEquals(
      1,
      driveA.requests.indices.count { driveA.requests[it].path!!.startsWith("/upload") && String(driveA.bodies[it]).contains("a.enc") },
    )
    library.mediaFile("a").delete()
    engine(space(driveA, "a")).download("a")
    assertArrayEquals(original, library.mediaFile("a").readBytes())
  }

  @Test
  fun tamperedChunkFailsDownloadWithAnErrorAndLeavesNoFile() {
    library.addItem("a", "a.jpg", bytes(5000))
    run(engineAB())
    library.mediaFile("a").delete()
    val sealed = driveA.file(VAULT, "items/a.enc")!!.bytes
    val tampered = sealed.toByteArray().also { it[100] = (it[100] + 1).toByte() }
    sealed.reset()
    sealed.write(tampered)

    assertThrows(AEADBadTagException::class.java) { engineAB().download("a") }

    assertFalse(library.mediaFile("a").exists())
    assertTrue(library.downloaded.isEmpty())
    assertEquals(0, tempDir.listFiles()!!.size)
  }

  @Test
  fun tamperedCatalogFailsDecryption() {
    library.addItem("a", "a.jpg", bytes(100))
    run(engineAB())
    val sealed = driveA.file(VAULT, "catalog.enc")!!.bytes.toByteArray()
    sealed[20] = (sealed[20] + 1).toByte()
    assertThrows(AEADBadTagException::class.java) { CloudCrypto.decryptCatalog(key, VAULT, sealed) }
  }

  @Test
  fun removeFromCloudDeletesRemoteFilesAndClearsTheSpaceKey() {
    library.addItem("a", "a.jpg", bytes(100), thumb = bytes(50))
    library.addItem("b", "b.jpg", bytes(100))
    run(engineAB())

    engineAB().removeFromCloud("a")

    assertFalse(listOf(driveA, driveB).any { uploadedTo(it, "a") || it.file(VAULT, "thumbs/a.enc") != null })
    assertNull(spaceKeyOf("a"))
    assertNotNull(spaceKeyOf("b"))
    assertEquals(2, library.rev)
    val catalog = catalog(driveB)
    assertEquals(2, catalog.getLong("rev"))
    assertEquals("b", catalog.getJSONArray("items").getJSONObject(0).getString("id"))
    assertEquals("[\"b\"]", catalog.getJSONArray("order").toString())
  }

  @Test
  fun deleteRemovesCloudCopyCatalogEntryAndLocalItem() {
    library.addItem("a", "a.jpg", bytes(100))
    run(engine(space(driveA, "a")))
    library.addItem("local-only", "l.jpg", bytes(100))

    engine(space(driveA, "a")).delete("a")

    assertNull(driveA.file(VAULT, "items/a.enc"))
    assertEquals(listOf("local-only"), library.items.map { it.id })
    assertEquals(0, catalog(driveA).getJSONArray("items").length())
    val rev = library.rev
    val requestsBefore = driveA.requests.size

    engine(space(driveA, "a")).delete("local-only")

    assertEquals(emptyList<String>(), library.items.map { it.id })
    assertEquals(rev, library.rev)
    assertEquals(requestsBefore, driveA.requests.size)
  }
}
