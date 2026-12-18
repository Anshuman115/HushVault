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

  private fun run(engine: CloudEngine, onProgress: (String) -> Unit = {}) =
    engine.upload(library.items.map { it.id }.toSet(), { false }, { id, _, _ -> onProgress(id) })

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
  fun targetSpaceReceivesTheItemsEvenWithLessFreeSpaceThanAnother() {
    for (name in listOf("a", "b")) library.addItem(itemId(name), "$name.jpg", bytes(1000), declaredSize = MIB)

    val result = engineAB().upload(setOf(itemId("a"), itemId("b")), { false }, { _, _, _ -> }, "gdrive:b")

    assertEquals(listOf(itemId("a"), itemId("b")), result.uploaded)
    assertEquals(listOf("gdrive:b", "gdrive:b"), listOf(itemId("a"), itemId("b")).map(::spaceKeyOf))
    assertFalse(uploadedTo(driveA, itemId("a")) || uploadedTo(driveA, itemId("b")))
  }

  @Test
  fun itemTooBigForTheTargetIsReportedAndNotSentToAnotherSpace() {
    library.addItem(itemId("big"), "big.jpg", bytes(100), declaredSize = 35 * MIB)
    library.addItem(itemId("small"), "small.jpg", bytes(100), declaredSize = MIB)

    val result = engineAB().upload(setOf(itemId("big"), itemId("small")), { false }, { _, _, _ -> }, "gdrive:b")

    assertEquals(listOf(itemId("small")), result.uploaded)
    assertEquals(listOf(itemId("big")), result.noRoom)
    assertNull(spaceKeyOf(itemId("big")))
    assertFalse(uploadedTo(driveA, itemId("big")) || uploadedTo(driveB, itemId("big")))
  }

  @Test
  fun pendingUploadOnAnotherSpaceIsNotResumedWhenATargetIsGiven() {
    library.addItem(itemId("a"), "a.jpg", bytes(1000), declaredSize = MIB)
    library.savePending(itemId("a"), Pending("gdrive:a", null))

    val result = engineAB().upload(setOf(itemId("a")), { false }, { _, _, _ -> }, "gdrive:b")

    assertEquals(listOf(itemId("a")), result.uploaded)
    assertEquals("gdrive:b", spaceKeyOf(itemId("a")))
    assertFalse(uploadedTo(driveA, itemId("a")))
    assertTrue(uploadedTo(driveB, itemId("a")))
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
        assertEquals(CloudCrypto.encryptedSize(original.size.toLong()), total)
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

    val both = setOf(itemId("a"), itemId("b"))
    val first = engine(space(driveA, "a")).upload(both, { sent >= 256 * 1024 }, { _, offset, _ -> sent = offset })

    assertTrue(first.stopped)
    assertEquals(emptyList<String>(), first.uploaded)
    assertEquals(0, library.rev)
    assertEquals(256L * 1024, library.pending.getValue(itemId("a")).session!!.offset)
    assertNull(library.pending[itemId("b")])
    assertNull(driveA.file(VAULT, "items/${itemId("a")}.enc"))
    assertTrue(File(tempDir, "${itemId("a")}.enc").exists())

    val second = engine(space(driveA, "a")).upload(both, { false }, { _, _, _ -> })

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
  fun uploadOfAGivenIdListLeavesOtherOnPhoneItemsOnPhone() {
    for (name in listOf("a", "b", "c")) library.addItem(itemId(name), "$name.jpg", bytes(1000))
    val progress = ArrayList<String>()

    val result = engineAB().upload(setOf(itemId("c"), itemId("a")), { false }, { id, _, _ -> progress += id })

    assertEquals(listOf(itemId("a"), itemId("c")), result.uploaded)
    assertEquals(listOf(itemId("a"), itemId("c")), progress.distinct())
    assertNull(spaceKeyOf(itemId("b")))
    assertFalse(uploadedTo(driveA, itemId("b")) || uploadedTo(driveB, itemId("b")))
    assertEquals(2, catalog(driveA).getJSONArray("items").length())
    assertTrue(library.mediaFile(itemId("b")).exists())
  }

  @Test
  fun removeFromCloudDeletesRemoteFilesAndClearsTheSpaceKey() {
    library.addItem(itemId("a"), "a.jpg", bytes(100), thumb = bytes(50))
    library.addItem(itemId("b"), "b.jpg", bytes(100))
    run(engineAB())

    val result = engineAB().removeFromCloud(listOf(itemId("a")))

    assertEquals(RemovalResult(listOf(itemId("a")), emptyList(), emptyList()), result)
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
  fun deleteFromBothRemovesCloudCopyCatalogEntryAndLocalItem() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engine(space(driveA, "a")))
    library.addItem(itemId("local-only"), "l.jpg", bytes(100))

    val first = engine(space(driveA, "a")).deleteFromBoth(listOf(itemId("a")))

    assertEquals(listOf(itemId("a")), first.done)
    assertNull(driveA.file(VAULT, "items/${itemId("a")}.enc"))
    assertEquals(listOf(itemId("local-only")), library.items.map { it.id })
    assertEquals(0, catalog(driveA).getJSONArray("items").length())
    val rev = library.rev
    val requestsBefore = driveA.requests.size

    val second = engine(space(driveA, "a")).deleteFromBoth(listOf(itemId("local-only")))

    assertEquals(listOf(itemId("local-only")), second.done)
    assertEquals(emptyList<String>(), library.items.map { it.id })
    assertEquals(rev, library.rev)
    assertEquals(requestsBefore, driveA.requests.size)
  }

  @Test
  fun removeFromCloudOnAMixedListSkipsWhatIsNotAnUploadedItemOnAConnectedSpace() {
    for (name in listOf("up", "onphone", "cloudonly", "elsewhere")) library.addItem(itemId(name), "$name.jpg", bytes(100), thumb = bytes(50))
    engine(space(driveA, "a")).upload(setOf(itemId("up"), itemId("cloudonly"), itemId("elsewhere")), { false }, { _, _, _ -> })
    library.mediaFile(itemId("cloudonly")).delete()
    library.items = library.items.map { if (it.id == itemId("elsewhere")) it.copy(spaceKey = "gdrive:gone") else it }.toMutableList()

    val result = engine(space(driveA, "a")).removeFromCloud(
      listOf(itemId("up"), itemId("onphone"), itemId("cloudonly"), itemId("elsewhere"), itemId("unknown"), itemId("up")),
    )

    assertEquals(listOf(itemId("up")), result.done)
    assertEquals(listOf(itemId("onphone"), itemId("cloudonly"), itemId("elsewhere"), itemId("unknown")), result.skipped)
    assertTrue(result.failed.isEmpty())
    assertNull(spaceKeyOf(itemId("up")))
    // A Remove never takes the last copy: Cloud only and disconnected items keep their cloud files.
    assertTrue(uploadedTo(driveA, itemId("cloudonly")))
    assertNotNull(spaceKeyOf(itemId("cloudonly")))
    assertNotNull(spaceKeyOf(itemId("elsewhere")))
    assertTrue(library.mediaFile(itemId("onphone")).exists())
    assertEquals(2, library.rev)
    assertEquals(2, catalog(driveA).getJSONArray("items").length())
  }

  @Test
  fun deleteFromBothOnAMixedListDeletesWhatItCanAndSkipsADisconnectedSpace() {
    for (name in listOf("up", "onphone", "cloudonly", "elsewhere")) library.addItem(itemId(name), "$name.jpg", bytes(100))
    engine(space(driveA, "a")).upload(setOf(itemId("up"), itemId("cloudonly"), itemId("elsewhere")), { false }, { _, _, _ -> })
    library.mediaFile(itemId("cloudonly")).delete()
    library.items = library.items.map { if (it.id == itemId("elsewhere")) it.copy(spaceKey = "gdrive:gone") else it }.toMutableList()

    val result = engine(space(driveA, "a")).deleteFromBoth(listOf(itemId("up"), itemId("onphone"), itemId("cloudonly"), itemId("elsewhere")))

    assertEquals(listOf(itemId("up"), itemId("onphone"), itemId("cloudonly")), result.done)
    assertEquals(listOf(itemId("elsewhere")), result.skipped)
    assertEquals(listOf(itemId("elsewhere")), library.items.map { it.id })
    assertEquals(2, library.rev)
    assertEquals(listOf(itemId("elsewhere")), (0 until catalog(driveA).getJSONArray("items").length()).map { catalog(driveA).getJSONArray("items").getJSONObject(it).getString("id") })
  }

  @Test
  fun aFailingRemoteDeleteLandsInFailedLeavesThatItemAloneAndWritesTheCatalogOnce() {
    for (name in listOf("a", "b", "c")) library.addItem(itemId(name), "$name.jpg", bytes(100))
    run(engine(space(driveA, "a")))
    val bad = driveA.file(VAULT, "items/${itemId("b")}.enc")!!.id
    driveA.fail = { request, _ -> request.method == "DELETE" && request.path!!.endsWith("/$bad") }
    val revBefore = library.rev

    val result = engine(space(driveA, "a")).removeFromCloud(listOf(itemId("a"), itemId("b"), itemId("c")))

    assertEquals(listOf(itemId("a"), itemId("c")), result.done)
    assertEquals(1, result.failed.size)
    assertEquals(itemId("b"), result.failed[0].id)
    assertTrue(result.failed[0].reason.isNotBlank())
    assertEquals("gdrive:a", spaceKeyOf(itemId("b")))
    assertNull(spaceKeyOf(itemId("a")))
    assertNull(spaceKeyOf(itemId("c")))
    assertEquals(revBefore + 1, library.rev)
    assertEquals(itemId("b"), catalog(driveA).getJSONArray("items").getJSONObject(0).getString("id"))
    assertEquals(1, catalog(driveA).getJSONArray("items").length())

    val allFail = engine(space(driveA, "a")).deleteFromBoth(listOf(itemId("b")))

    assertEquals(emptyList<String>(), allFail.done)
    assertEquals(itemId("b"), allFail.failed.single().id)
    assertEquals(revBefore + 1, library.rev)
    assertTrue(library.items.any { it.id == itemId("b") })
  }

  @Test
  fun cloudRemovalsAreRejectedWhileAnUploadRunIsActive() {
    library.addItem(itemId("a"), "a.jpg", bytes(100))
    run(engineAB())
    UploadState.begin(listOf(itemId("a")), 100, null)
    try {
      assertThrows(IllegalStateException::class.java) { engineAB().removeFromCloud(listOf(itemId("a"))) }
      assertThrows(IllegalStateException::class.java) { engineAB().deleteFromBoth(listOf(itemId("a"))) }
    } finally {
      UploadState.status = UploadStatus()
    }
    assertNotNull(spaceKeyOf(itemId("a")))
    assertTrue(uploadedTo(driveA, itemId("a")) || uploadedTo(driveB, itemId("a")))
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
      library.items = mutableListOf(CatalogItem(hostile, "n", "photo", "image/jpeg", 1, "2024-05-01T10:00:00Z", null, "gdrive:a", sha256Hex(ByteArray(1))))
      val engine = engineAB()
      assertThrows(IllegalArgumentException::class.java) { engine.download(hostile) }
      assertThrows(IllegalArgumentException::class.java) { engine.removeFromCloud(listOf(hostile)) }
      assertThrows(IllegalArgumentException::class.java) { engine.deleteFromBoth(listOf(hostile)) }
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

  private fun newPhone() = FakeLibrary(tmp.newFolder())

  private fun phoneEngine(phone: FakeLibrary, vararg spaces: StorageSpace) =
    CloudEngine(VAULT, key, vaultJson, phone, spaces.toList(), tmp.newFolder())

  private fun publishRaw(drive: FakeDrive, plain: ByteArray) {
    val file = tmp.newFile().apply { writeBytes(CloudCrypto.encryptCatalog(key, VAULT, plain)) }
    space(drive, "a").put("catalog.enc", file)
  }

  private fun cloudItem(id: String, spaceKey: String) =
    CatalogItem(id, "$id.jpg", "photo", "image/jpeg", 100, "2024-05-01T10:00:00Z", null, spaceKey, sha256Hex(id.toByteArray()))

  private fun vaultSpace(drive: FakeDrive, vaultId: String) =
    GoogleDriveSpace(SpaceInfo("gdrive:a", "gdrive", "a@example.com"), vaultId, { "token" }, baseUrl = drive.baseUrl(), chunkSize = 256 * 1024)

  private fun putVaultFile(drive: FakeDrive, vaultId: String, path: String, text: String) {
    vaultSpace(drive, vaultId).put(path, tmp.newFile().apply { writeText(text) })
  }

  @Test
  fun openShowsEveryItemAsCloudOnlyAndPublishesTheNextRev() {
    library.addItem(itemId("one"), "one.jpg", bytes(1000), declaredSize = 12 * MIB)
    library.addItem(itemId("two"), "two.jpg", bytes(1000), declaredSize = 12 * MIB)
    run(engineAB())
    val phone = newPhone()

    phoneEngine(phone, space(driveA, "a")).open()

    assertEquals(listOf(itemId("one"), itemId("two")), phone.items.map { it.id })
    assertEquals(listOf("gdrive:a", "gdrive:b"), phone.items.map { it.spaceKey })
    assertTrue(phone.items.none { phone.mediaFile(it.id).exists() })
    assertEquals(listOf(itemId("one"), itemId("two")), phone.order)
    assertEquals(setOf("gdrive:a", "gdrive:b"), phone.spaces.map { it.key }.toSet())
    assertEquals(2, phone.rev)
    assertEquals(2, phone.publishedRev)
    assertEquals(2, catalog(driveA).getLong("rev"))
    assertArrayEquals(vaultJson, driveA.file(VAULT, "vault.json")!!.bytes.toByteArray())
  }

  @Test
  fun openAdoptsTheHighestRevAmongTheConnectedSpaces() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))
    run(engineAB())
    library.addItem(itemId("two"), "two.jpg", bytes(100))
    run(engine(space(driveB, "b")))
    assertEquals(1, catalog(driveA).getLong("rev"))
    assertEquals(2, catalog(driveB).getLong("rev"))
    val phone = newPhone()

    phoneEngine(phone, space(driveA, "a"), space(driveB, "b")).open()

    assertEquals(listOf(itemId("one"), itemId("two")), phone.items.map { it.id })
    assertEquals(3, phone.rev)
    for (drive in listOf(driveA, driveB)) assertEquals(3, catalog(drive).getLong("rev"))
  }

  @Test
  fun openFailsWhenNoConnectedSpaceHasACatalog() {
    val phone = newPhone()

    assertThrows(IOException::class.java) { phoneEngine(phone, space(driveA, "a")).open() }

    assertTrue(phone.items.isEmpty())
  }

  @Test
  fun aCatalogOlderThanThePhonesRevIsNotMerged() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))
    run(engine(space(driveB, "b")))
    val phone = newPhone().apply { rev = 5 }

    phoneEngine(phone, space(driveB, "b")).attach("gdrive:b")

    assertTrue(phone.items.isEmpty())
    assertEquals(6, phone.rev)
    assertEquals(6, catalog(driveB).getLong("rev"))
  }

  @Test
  fun attachingASpaceMergesOnlyItsOwnItemsThatTheCatalogLacks() {
    library.addItem(itemId("one"), "one.jpg", bytes(100), declaredSize = 12 * MIB)
    library.addItem(itemId("two"), "two.jpg", bytes(100), declaredSize = 12 * MIB)
    run(engineAB())
    library.addItem(itemId("three"), "three.jpg", bytes(100))
    run(engine(space(driveB, "b")))
    val phone = newPhone()
    phoneEngine(phone, space(driveA, "a")).open()
    // The phone removed item one, which lives on space a; b's newer catalog still lists it.
    phone.deleteItem(itemId("one"))

    phoneEngine(phone, space(driveA, "a"), space(driveB, "b")).attach("gdrive:b")

    assertEquals(listOf(itemId("two"), itemId("three")), phone.items.map { it.id })
    assertEquals("gdrive:b", phone.items.last().spaceKey)
    assertFalse(phone.mediaFile(itemId("three")).exists())
    assertEquals(3, phone.rev)
    for (drive in listOf(driveA, driveB)) {
      assertEquals(3, catalog(drive).getLong("rev"))
      assertEquals(2, catalog(drive).getJSONArray("items").length())
    }
  }

  @Test
  fun attachingASpaceWithoutACatalogStillPublishesToIt() {
    val phone = newPhone().apply { addItem(itemId("one"), "one.jpg", bytes(100)) }
    phoneEngine(phone, space(driveA, "a")).upload(setOf(itemId("one")), { false }, { _, _, _ -> })

    phoneEngine(phone, space(driveA, "a"), space(driveB, "b")).attach("gdrive:b")

    assertEquals(2, catalog(driveB).getLong("rev"))
    assertArrayEquals(vaultJson, driveB.file(VAULT, "vault.json")!!.bytes.toByteArray())
  }

  @Test
  fun hostileIdsInARemoteCatalogAreRejected() {
    val good = cloudItem(itemId("good"), "gdrive:a")
    val catalogs = listOf(
      CloudCatalog(1, emptyList(), listOf(cloudItem("../../etc/passwd", "gdrive:a")), emptyList()),
      CloudCatalog(1, emptyList(), listOf(cloudItem("x'y\\z".padEnd(22, '_'), "gdrive:a")), emptyList()),
      CloudCatalog(1, emptyList(), listOf(good), listOf(good.id, "../x")),
      CloudCatalog(1, emptyList(), listOf(good), listOf(good.id, itemId("missing"))),
      CloudCatalog(1, emptyList(), listOf(good, good), listOf(good.id)),
      CloudCatalog(1, emptyList(), listOf(good.copy(digest = "abc")), listOf(good.id)),
    )
    for (hostile in catalogs) {
      publishRaw(driveA, hostile.toJson())
      val phone = newPhone()

      assertThrows(IllegalArgumentException::class.java) { phoneEngine(phone, space(driveA, "a")).open() }

      assertTrue(phone.items.isEmpty())
    }
  }

  @Test
  fun aCatalogItemWithANullSpaceKeyIsRejected() {
    val id = itemId("x")
    val item = """{"id":"$id","name":"n","kind":"photo","mimeType":"image/jpeg","size":1,"takenAt":"t","durationMs":null,"spaceKey":null,"digest":"${sha256Hex(ByteArray(1))}"}"""
    publishRaw(driveA, """{"rev":1,"spaces":[],"items":[$item],"order":["$id"]}""".toByteArray())

    assertThrows(IllegalArgumentException::class.java) { phoneEngine(newPhone(), space(driveA, "a")).open() }
  }

  @Test
  fun aThumbnailDownloadsAndDecryptsOnDemandForACloudOnlyItem() {
    val thumb = bytes(300, 5)
    library.addItem(itemId("one"), "one.jpg", bytes(1000), thumb = thumb)
    run(engineAB())
    val dir = tmp.newFolder()
    val phone = FakeLibrary(dir)
    val engine = phoneEngine(phone, space(driveA, "a"))
    engine.open()

    engine.downloadThumbnail(itemId("one"))

    assertArrayEquals(thumb, phone.thumbFile(itemId("one")).readBytes())
    assertEquals(listOf("${itemId("one")}.thumb"), dir.list()!!.toList())
    assertTrue(phone.downloaded.isEmpty())
  }

  @Test
  fun aThumbnailAlreadyOnThePhoneIsNotDownloadedAgain() {
    val thumb = bytes(300, 5)
    library.addItem(itemId("one"), "one.jpg", bytes(1000), thumb = thumb)
    run(engineAB())
    val dir = tmp.newFolder()
    val phone = FakeLibrary(dir)
    val engine = phoneEngine(phone, space(driveA, "a"))
    engine.open()

    engine.downloadThumbnail(itemId("one"))
    val requests = driveA.requests.size

    engine.downloadThumbnail(itemId("one"))

    assertEquals(requests, driveA.requests.size)
    assertArrayEquals(thumb, phone.thumbFile(itemId("one")).readBytes())
  }

  @Test
  fun findVaultConfigsReadsEachVaultJsonAndSkipsAnUnfinishedUpload() {
    val first = itemId("vault1")
    val second = itemId("vault2")
    putVaultFile(driveA, first, "vault.json", """{"vaultId":"$first"}""")
    putVaultFile(driveA, second, "vault.json", """{"vaultId":"$second"}""")
    putVaultFile(driveA, itemId("vault3"), "items/x.enc", "partial")

    val found = findVaultConfigs({ vaultSpace(driveA, it) }, tempDir)

    assertEquals(setOf("""{"vaultId":"$first"}""", """{"vaultId":"$second"}"""), found.toSet())
    assertEquals(0, tempDir.listFiles()!!.size)
  }

  @Test
  fun findVaultConfigsFindsNothingInAnAccountWithoutAVault() {
    assertEquals(emptyList<String>(), findVaultConfigs({ vaultSpace(driveA, it) }, tempDir))
  }

  @Test
  fun findVaultConfigsRejectsAHostileFolderNameAndAVaultJsonOfAnotherVault() {
    putVaultFile(driveA, "../../x", "vault.json", "{}")
    assertThrows(IllegalArgumentException::class.java) { findVaultConfigs({ vaultSpace(driveA, it) }, tempDir) }

    val mismatched = FakeDrive(limit = MIB).also { it.server.start() }
    try {
      putVaultFile(mismatched, itemId("vault1"), "vault.json", """{"vaultId":"${itemId("other")}"}""")
      assertThrows(IllegalStateException::class.java) { findVaultConfigs({ vaultSpace(mismatched, it) }, tempDir) }
    } finally {
      mismatched.server.shutdown()
    }
  }

  @Test
  fun publishVaultWritesTheNewVaultJsonAndTheNextRevToEveryConnectedSpace() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))
    run(engineAB())
    val changed = """{"vaultId":"$VAULT","wrappedVaultKey":"new"}""".toByteArray()

    CloudEngine(VAULT, key, changed, library, listOf(space(driveA, "a"), space(driveB, "b")), tempDir).publishVault()

    for (drive in listOf(driveA, driveB)) {
      assertArrayEquals(changed, drive.file(VAULT, "vault.json")!!.bytes.toByteArray())
      assertEquals(2, catalog(drive).getLong("rev"))
      assertEquals(1, catalog(drive).getJSONArray("items").length())
    }
    assertEquals(2, library.publishedRev)
  }

  @Test
  fun changeVaultPasswordWritesTheNewVaultJsonAndDeletesTheOlderVersionsInEveryConnectedSpace() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))
    run(engineAB())
    library.addItem(itemId("two"), "two.jpg", bytes(100))
    run(engineAB())
    for (drive in listOf(driveA, driveB)) assertEquals(2, drive.file(VAULT, "vault.json")!!.revisions.size)
    val changed = """{"vaultId":"$VAULT","wrappedVaultKey":"new"}""".toByteArray()

    CloudEngine(VAULT, key, changed, library, listOf(space(driveA, "a"), space(driveB, "b")), tempDir).changeVaultPassword()

    for (drive in listOf(driveA, driveB)) {
      val vaultFile = drive.file(VAULT, "vault.json")!!
      assertArrayEquals(changed, vaultFile.bytes.toByteArray())
      assertEquals(1, vaultFile.revisions.size)
      assertEquals(3, catalog(drive).getLong("rev"))
    }
  }

  @Test
  fun changeVaultPasswordWithNoConnectedSpaceChangesNothing() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))

    phoneEngine(library).changeVaultPassword()

    assertEquals(0, library.rev)
  }

  @Test
  fun publishVaultWithNoConnectedSpaceChangesNothing() {
    library.addItem(itemId("one"), "one.jpg", bytes(100))

    phoneEngine(library).publishVault()

    assertEquals(0, library.rev)
  }

  private fun folder(name: String, vararg itemIds: String) = CatalogFolder(itemId("f$name"), name, itemIds.toList())

  private fun folders(catalog: JSONObject) = catalog.getJSONArray("folders").let { array ->
    List(array.length()) { i ->
      val json = array.getJSONObject(i)
      Triple(json.getString("name"), json.getJSONArray("itemIds").let { ids -> List(ids.length()) { ids.getString(it) } }, json.getString("id"))
    }
  }

  @Test
  fun aFolderEditedDuringAnUploadRunIsInTheRunsCatalogWrite() {
    library.addItem(itemId("a"), "a.jpg", bytes(1000))
    library.addItem(itemId("b"), "b.jpg", bytes(1000, 2))
    var edited = false

    run(engine(space(driveA, "a"))) { id ->
      // The first item has been sent when the user adds it to a new folder.
      if (!edited && id == itemId("a")) {
        edited = true
        library.editFolders { it + folder("Trips", itemId("a")).copy(coverId = itemId("a")) }
      }
    }

    // The edit is rev 1; the run's write is rev 2 and carries the folder.
    assertEquals(2, library.rev)
    assertEquals(2, catalog(driveA).getLong("rev"))
    assertEquals(listOf(Triple("Trips", listOf(itemId("a")), itemId("fTrips"))), folders(catalog(driveA)))
    assertEquals(itemId("a"), catalog(driveA).getJSONArray("folders").getJSONObject(0).getString("coverId"))
  }

  @Test
  fun aFolderEditIsPublishedAtItsOwnRevAndOnlyOnce() {
    library.addItem(itemId("a"), "a.jpg", bytes(1000))
    library.addItem(itemId("b"), "b.jpg", bytes(1000, 2))
    engine(space(driveA, "a")).upload(setOf(itemId("a")), { false }, { _, _, _ -> })
    // b is On phone, so the catalog lists the folder without it.
    library.editFolders { it + folder("Trips", itemId("a"), itemId("b")).copy(coverId = itemId("b")) }

    engine(space(driveA, "a")).republishIfStale()

    assertEquals(2, library.rev)
    assertEquals(2, library.publishedRev)
    assertEquals(2, catalog(driveA).getLong("rev"))
    assertEquals(listOf(itemId("a")), folders(catalog(driveA)).single().second)
    assertEquals(true, catalog(driveA).getJSONArray("folders").getJSONObject(0).isNull("coverId"))
    val requests = driveA.requests.size

    engine(space(driveA, "a")).republishIfStale()

    assertEquals(requests, driveA.requests.size)
  }

  @Test
  fun foldersComeBackWhenANewPhoneOpensTheVault() {
    library.addItem(itemId("a"), "a.jpg", bytes(1000))
    library.addItem(itemId("b"), "b.jpg", bytes(1000, 2))
    library.editFolders { listOf(folder("Trips", itemId("a"), itemId("b")), folder("Empty")) }
    engine(space(driveA, "a")).upload(setOf(itemId("a"), itemId("b")), { false }, { _, _, _ -> })
    val phone = newPhone()

    phoneEngine(phone, space(driveA, "a")).open()

    assertEquals(listOf(folder("Trips", itemId("a"), itemId("b")), folder("Empty")), phone.folders)
    assertEquals(listOf("Trips", "Empty"), folders(catalog(driveA)).map { it.first })
  }

  @Test
  fun aFailedItemStillCataloguesTheItemsUploadedBeforeIt() {
    val first = itemId("a")
    val second = itemId("b")
    library.addItem(first, "a.jpg", bytes(1000))
    library.addItem(second, "b.jpg", bytes(2000))
    // The encrypted second item is 5 + 2000 + 28 = 2033 bytes.
    driveA.fail = { request, _ -> request.method == "PUT" && request.getHeader("Content-Range")!!.endsWith("/2033") }

    assertThrows(IOException::class.java) { run(engine(space(driveA, "a"))) }

    assertEquals(1, library.rev)
    assertEquals("gdrive:a", spaceKeyOf(first))
    assertNull(spaceKeyOf(second))
    assertEquals(1, catalog(driveA).getJSONArray("items").length())
  }
}
