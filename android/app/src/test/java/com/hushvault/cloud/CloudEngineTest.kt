package com.hushvault.cloud

import java.io.File
import java.io.IOException
import java.util.Random
import javax.crypto.AEADBadTagException
import kotlin.coroutines.cancellation.CancellationException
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
  private lateinit var libraryDir: File

  @Before
  fun start() {
    driveA.server.start()
    driveB.server.start()
    libraryDir = tmp.newFolder("library")
    library = FakeLibrary(libraryDir)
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

  private fun itemId(name: String) = name.padEnd(22, '_')

  private fun spaceKeyOf(id: String) = library.items.first { it.id == id }.spaceKey

  private fun uploadedTo(drive: FakeDrive, id: String) = drive.file(VAULT, "items/$id.enc") != null

  @Test
  fun uploadPlacesItemsByFreeSpaceAndWritesCatalogToBothSpaces() {
    for (id in listOf(itemId("one"), itemId("two"), itemId("three"))) library.addItem(id, "$id.jpg", bytes(1000), declaredSize = 12 * MIB)

    val result = run(engineAB())

    assertEquals(listOf(itemId("one"), itemId("two"), itemId("three")), result.uploaded)
    assertEquals(listOf("gdrive:a", "gdrive:b", "gdrive:a"), listOf(itemId("one"), itemId("two"), itemId("three")).map(::spaceKeyOf))
    for (id in listOf(itemId("one"), itemId("two"), itemId("three"))) {
      assertEquals(id, 1, listOf(driveA, driveB).count { uploadedTo(it, id) })
    }
    assertEquals(1, library.rev)
    for (drive in listOf(driveA, driveB)) {
      assertArrayEquals(vaultJson, drive.file(VAULT, "vault.json")!!.bytes.toByteArray())
      val catalog = catalog(drive)
      assertEquals(1, catalog.getLong("rev"))
      assertEquals(3, catalog.getJSONArray("items").length())
      assertEquals(2, catalog.getJSONArray("spaces").length())
      assertEquals("[\"${itemId("one")}\",\"${itemId("two")}\",\"${itemId("three")}\"]", catalog.getJSONArray("order").toString())
    }
    assertTrue(library.pending.isEmpty())

    library.addItem(itemId("four"), "four.jpg", bytes(1000), declaredSize = MIB)
    run(engineAB())
    assertEquals(2, library.rev)
    assertEquals(2, catalog(driveB).getLong("rev"))
  }

  @Test
  fun uploadedItemDownloadsBackToTheOriginalBytes() {
    val original = bytes(2 * 1024 * 1024 + 123)
    library.addItem(itemId("a"), "a.jpg", original)
    run(engineAB())
    library.mediaFile(itemId("a")).delete()

    engineAB().download(itemId("a"))

    assertArrayEquals(original, library.mediaFile(itemId("a")).readBytes())
    assertEquals(setOf(itemId("a")), library.downloaded)
    assertEquals(listOf("${itemId("a")}.media"), libraryDir.list()!!.toList())
    assertEquals(0, tempDir.listFiles()!!.size)
  }

  @Test
  fun downloadReportsProgressAndACancelledDownloadLeavesNothingAndCanBeRetried() {
    val original = bytes(2 * 1024 * 1024)
    library.addItem(itemId("a"), "a.jpg", original)
    run(engineAB())
    library.mediaFile(itemId("a")).delete()

    var lastReceived = 0L
    assertThrows(CancellationException::class.java) {
      engineAB().download(itemId("a")) { received, total ->
        lastReceived = received
        assertTrue(total > original.size)
        if (received > total / 2) throw CancellationException()
      }
    }

    assertTrue(lastReceived > 0)
    assertFalse(library.mediaFile(itemId("a")).exists())
    assertTrue(library.downloaded.isEmpty())
    assertEquals(0, libraryDir.list()!!.size)
    assertEquals(0, tempDir.listFiles()!!.size)

    var finished = 0L
    engineAB().download(itemId("a")) { received, _ -> finished = received }

    assertTrue(finished > original.size)
    assertArrayEquals(original, library.mediaFile(itemId("a")).readBytes())
    assertEquals(setOf(itemId("a")), library.downloaded)
  }

  @Test
  fun thumbnailsAreUploadedEncryptedNextToTheirItem() {
    val thumb = bytes(500, 9)
    library.addItem(itemId("a"), "a.jpg", bytes(1000), thumb = thumb)
    run(engineAB())

    val sealed = driveA.file(VAULT, "thumbs/${itemId("a")}.enc")!!.bytes.toByteArray()
    val plain = File(tempDir, "plain")
    CloudCrypto.decryptFile(key, VAULT, itemId("a"), tmp.newFile().apply { writeBytes(sealed) }, plain, thumbnail = true)
    assertArrayEquals(thumb, plain.readBytes())
  }

  @Test
  fun noRequestRevealsNamesMimeTypesOrPlaintextSizes() {
    library.addItem(itemId("a"), "Holiday-secret-beach.jpg", bytes(300_011), "image/x-secret-type", thumb = bytes(700, 5))
    run(engineAB())

    val allowed = Regex("HushVault|$VAULT|items|thumbs|${itemId("a")}\\.enc|catalog\\.enc|vault\\.json")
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
      library.addItem(itemId("a"), "a.jpg", bytes(100), declaredSize = MIB)
      assertEquals(listOf(itemId("a")), run(engine(space(driveShort, "short"), space(driveFit, "fit"))).uploaded)
      assertEquals("gdrive:fit", spaceKeyOf(itemId("a")))
      assertFalse(uploadedTo(driveShort, itemId("a")))

      library.addItem(itemId("b"), "b.jpg", bytes(100), declaredSize = MIB)
      val result = run(engine(space(driveShort, "short")))
      assertEquals(listOf(itemId("b")), result.noRoom)
    } finally {
      driveFit.server.shutdown()
      driveShort.server.shutdown()
    }
  }

  @Test
  fun itemWithNoRoomIsReportedAndTheOthersStillUpload() {
    library.addItem(itemId("big"), "big.jpg", bytes(100), declaredSize = 35 * MIB)
    library.addItem(itemId("small"), "small.jpg", bytes(100), declaredSize = MIB)
    library.addItem(itemId("huge"), "huge.jpg", bytes(100), declaredSize = 90 * MIB)

    val result = run(engineAB())

    assertEquals(listOf(itemId("small")), result.uploaded)
    assertEquals(listOf(itemId("big"), itemId("huge")), result.noRoom)
    assertNull(spaceKeyOf(itemId("big")))
    assertFalse(uploadedTo(driveA, itemId("big")) || uploadedTo(driveB, itemId("big")))
    assertEquals(1, library.rev)
  }

  @Test
  fun stoppedUploadResumesFromTheSavedOffsetAndNeverResendsTheItem() {
    val original = bytes(900_000)
    library.addItem(itemId("a"), "a.jpg", original)
    library.addItem(itemId("b"), "b.jpg", bytes(1000, 4))
    var sent = 0L

    val first = engine(space(driveA, "a")).upload({ sent >= 256 * 1024 }, { _, offset, _ -> sent = offset })

    assertTrue(first.stopped)
    assertEquals(emptyList<String>(), first.uploaded)
    assertEquals(0, library.rev)
    assertEquals(256L * 1024, library.pending.getValue(itemId("a")).session!!.offset)
    assertNull(library.pending[itemId("b")])
    assertNull(driveA.file(VAULT, "items/${itemId("a")}.enc"))
    assertTrue(File(tempDir, "${itemId("a")}.enc").exists())

    val second = engine(space(driveA, "a")).upload({ false }, { _, _, _ -> })

    assertEquals(listOf(itemId("a"), itemId("b")), second.uploaded)
    assertEquals("gdrive:a", spaceKeyOf(itemId("a")))
    assertEquals(1, library.rev)
    assertTrue(library.pending.isEmpty())
    // 900000 plaintext bytes + 5 header + 28 nonce and tag = 900033 sent bytes, in four slices, once.
    assertEquals(4, driveA.sessionRequests().count { it.getHeader("Content-Range")!!.endsWith("/900033") })
    assertEquals(
      1,
      driveA.requests.indices.count { driveA.requests[it].path!!.startsWith("/upload") && String(driveA.bodies[it]).contains(itemId("a") + ".enc") },
    )
    library.mediaFile(itemId("a")).delete()
    engine(space(driveA, "a")).download(itemId("a"))
    assertArrayEquals(original, library.mediaFile(itemId("a")).readBytes())
  }

  @Test
  fun tamperedChunkFailsDownloadWithAnErrorAndLeavesNoFile() {
    library.addItem(itemId("a"), "a.jpg", bytes(5000))
    run(engineAB())
    library.mediaFile(itemId("a")).delete()
    val sealed = driveA.file(VAULT, "items/${itemId("a")}.enc")!!.bytes
    val tampered = sealed.toByteArray().also { it[100] = (it[100] + 1).toByte() }
    sealed.reset()
    sealed.write(tampered)

    assertThrows(AEADBadTagException::class.java) { engineAB().download(itemId("a")) }

    assertFalse(library.mediaFile(itemId("a")).exists())
    assertEquals(0, libraryDir.list()!!.size)
    assertTrue(library.downloaded.isEmpty())
    assertEquals(0, tempDir.listFiles()!!.size)
  }

  @Test
  fun tamperedCatalogFailsDecryption() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engineAB())
    val sealed = driveA.file(VAULT, "catalog.enc")!!.bytes.toByteArray()
    sealed[20] = (sealed[20] + 1).toByte()
    assertThrows(AEADBadTagException::class.java) { CloudCrypto.decryptCatalog(key, VAULT, sealed) }
  }

  @Test
  fun removeFromCloudDeletesRemoteFilesAndClearsTheSpaceKey() {
    library.addItem(itemId("a"), "a.jpg", bytes(100), thumb = bytes(50))
    library.addItem(itemId("b"), "b.jpg", bytes(100))
    run(engineAB())

    engineAB().removeFromCloud(itemId("a"))

    assertFalse(listOf(driveA, driveB).any { uploadedTo(it, itemId("a")) || it.file(VAULT, "thumbs/${itemId("a")}.enc") != null })
    assertNull(spaceKeyOf(itemId("a")))
    assertNotNull(spaceKeyOf(itemId("b")))
    assertEquals(2, library.rev)
    val catalog = catalog(driveB)
    assertEquals(2, catalog.getLong("rev"))
    assertEquals(itemId("b"), catalog.getJSONArray("items").getJSONObject(0).getString("id"))
    assertEquals("[\"${itemId("b")}\"]", catalog.getJSONArray("order").toString())
  }

  @Test
  fun deleteRemovesCloudCopyCatalogEntryAndLocalItem() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engine(space(driveA, "a")))
    library.addItem(itemId("local-only"), "l.jpg", bytes(100))

    engine(space(driveA, "a")).delete(itemId("a"))

    assertNull(driveA.file(VAULT, "items/${itemId("a")}.enc"))
    assertEquals(listOf(itemId("local-only")), library.items.map { it.id })
    assertEquals(0, catalog(driveA).getJSONArray("items").length())
    val rev = library.rev
    val requestsBefore = driveA.requests.size

    engine(space(driveA, "a")).delete(itemId("local-only"))

    assertEquals(emptyList<String>(), library.items.map { it.id })
    assertEquals(rev, library.rev)
    assertEquals(requestsBefore, driveA.requests.size)
  }

  @Test
  fun thumbnailFailureAfterTheMediaLeavesARerunThatUploadsOnce() {
    val original = bytes(900_000)
    val id = itemId("a")
    library.addItem(id, "a.jpg", original, thumb = bytes(500, 9))
    var failed = false
    // The encrypted thumbnail is 5 + 500 + 28 = 533 bytes.
    driveA.fail = { request, _ ->
      val hit = !failed && request.method == "PUT" && request.getHeader("Content-Range")!!.endsWith("/533")
      if (hit) failed = true
      hit
    }

    assertThrows(IOException::class.java) { run(engine(space(driveA, "a"))) }
    assertEquals(0, library.rev)
    assertNull(library.pending.getValue(id).session)

    val result = run(engine(space(driveA, "a")))

    assertEquals(listOf(id), result.uploaded)
    assertEquals(1, library.rev)
    assertEquals("gdrive:a", spaceKeyOf(id))
    assertTrue(library.pending.isEmpty())
    assertEquals(2, driveA.nodes.values.count { it.name == "$id.enc" })
    library.mediaFile(id).delete()
    engine(space(driveA, "a")).download(id)
    assertArrayEquals(original, library.mediaFile(id).readBytes())
  }

  @Test
  fun hostileItemIdsNeverReachFilesOrRequests() {
    for (hostile in listOf("../../../tmp/evil", "x'y\\z".padEnd(22, '_'), "a".repeat(21), "a".repeat(23))) {
      library.items = mutableListOf(CatalogItem(hostile, "n", "photo", "image/jpeg", 1, "2024-05-01T10:00:00Z", null, "gdrive:a"))
      val engine = engineAB()
      assertThrows(IllegalArgumentException::class.java) { engine.download(hostile) }
      assertThrows(IllegalArgumentException::class.java) { engine.removeFromCloud(hostile) }
      assertThrows(IllegalArgumentException::class.java) { engine.delete(hostile) }
      library.items = mutableListOf(library.items[0].copy(spaceKey = null))
      assertThrows(IllegalArgumentException::class.java) { run(engine) }
    }
    assertTrue(driveA.requests.isEmpty() && driveB.requests.isEmpty())
  }

  @Test
  fun partialPublishThenRetryNeverReusesARev() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engineAB())
    library.addItem(itemId("b"), "b.jpg", bytes(100))
    driveB.fail = { request, _ -> request.path!!.startsWith("/upload") }

    assertThrows(IOException::class.java) { run(engineAB()) }

    assertEquals(2, library.rev)
    assertEquals(2, catalog(driveA).getLong("rev"))
    assertEquals(1, catalog(driveB).getLong("rev"))

    driveB.fail = { _, _ -> false }
    library.addItem(itemId("c"), "c.jpg", bytes(100))
    run(engineAB())

    assertEquals(3, library.rev)
    for (drive in listOf(driveA, driveB)) {
      assertEquals(3, catalog(drive).getLong("rev"))
      assertEquals(3, catalog(drive).getJSONArray("items").length())
    }
  }

  @Test
  fun failedPublishIsRepublishedByTheNextUploadEvenWithNothingToSend() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engineAB())
    assertEquals(1, library.publishedRev)
    library.addItem(itemId("b"), "b.jpg", bytes(100))
    driveB.fail = { request, _ -> request.path!!.startsWith("/upload") }
    assertThrows(IOException::class.java) { run(engineAB()) }
    assertEquals(2, library.rev)
    assertEquals(1, library.publishedRev)
    assertEquals(1, catalog(driveB).getLong("rev"))
    driveB.fail = { _, _ -> false }

    val result = run(engineAB())

    assertEquals(emptyList<String>(), result.uploaded)
    assertEquals(2, library.rev)
    assertEquals(2, library.publishedRev)
    assertEquals(catalog(driveA).toString(), catalog(driveB).toString())
    assertEquals(2, catalog(driveB).getJSONArray("items").length())
  }
}
