package com.hushvault.cloud

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

/** The cloud engine over R2 spaces, against [FakeS3]. */
class S3CloudEngineTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = ByteArray(32) { (it * 7).toByte() }
  private val vaultJson = """{"vaultId":"$VAULT"}""".toByteArray()
  private val r2 = FakeS3()
  private lateinit var library: FakeLibrary
  private lateinit var tempDir: File

  @Before
  fun start() {
    r2.server.start()
    library = FakeLibrary(tmp.newFolder("library"))
    tempDir = tmp.newFolder("temp")
  }

  @After fun stop() = r2.server.shutdown()

  private fun engine(vararg spaces: StorageSpace) = CloudEngine(VAULT, key, vaultJson, library, spaces.toList(), tempDir)

  private fun bytes(size: Int, seed: Long = 1) = ByteArray(size).also { Random(seed).nextBytes(it) }

  private fun itemId(name: String) = name.padEnd(22, '_')

  @Test
  fun uploadAndDownloadRoundTripAndRemoveDeletesTheObjects() {
    val original = bytes(5000)
    library.addItem(itemId("a"), "a.jpg", original, thumb = bytes(300, 5))
    val engine = engine(r2.space(VAULT))

    assertEquals(listOf(itemId("a")), engine.upload(setOf(itemId("a")), { false }, { _, _, _ -> }).uploaded)
    assertNotNull(r2.file(VAULT, "items/${itemId("a")}.enc"))
    assertNotNull(r2.file(VAULT, "thumbs/${itemId("a")}.enc"))
    assertNotNull(r2.file(VAULT, "catalog.enc"))
    assertArrayEquals(vaultJson, r2.file(VAULT, "vault.json"))

    library.mediaFile(itemId("a")).delete()
    engine.download(itemId("a"))
    assertArrayEquals(original, library.mediaFile(itemId("a")).readBytes())

    engine.removeFromCloud(listOf(itemId("a")))
    assertNull(r2.file(VAULT, "items/${itemId("a")}.enc"))
    assertNull(r2.file(VAULT, "thumbs/${itemId("a")}.enc"))
  }

  @Test
  fun manyPhotosUploadAtOnceAndEveryOneIsInTheCatalogAndTheBucket() {
    val ids = (1..8).map { itemId("p$it") }
    ids.forEach { library.addItem(it, "$it.jpg", bytes(2000, it.hashCode().toLong()), thumb = bytes(200, 5)) }

    val result = engine(r2.space(VAULT)).upload(ids.toSet(), { false }, { _, _, _ -> })

    assertEquals(ids, result.uploaded)
    for (id in ids) {
      assertNotNull(r2.file(VAULT, "items/$id.enc"))
      assertNotNull(r2.file(VAULT, "thumbs/$id.enc"))
    }
    assertEquals(ids, CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, r2.file(VAULT, "catalog.enc")!!)).items.map { it.id })
    assertTrue(r2.requests.none { it.method == "POST" })
  }

  @Test
  fun removeFromCloudDeletesEveryThumbnailInOneRequestThenEveryMedia() {
    val ids = (1..5).map { itemId("p$it") }
    ids.forEach { library.addItem(it, "$it.jpg", bytes(100), thumb = bytes(50)) }
    val engine = engine(r2.space(VAULT))
    engine.upload(ids.toSet(), { false }, { _, _, _ -> })

    val result = engine.removeFromCloud(ids)

    assertEquals(RemovalResult(ids, emptyList(), emptyList()), result)
    assertEquals(listOf(5, 5), r2.deletedKeyCounts())
    assertEquals(setOf("HushVault/$VAULT/catalog.enc", "HushVault/$VAULT/vault.json"), r2.objects.keys)
    assertTrue(library.items.all { it.spaceKey == null })
  }

  @Test
  fun aThumbnailTheBucketRefusesToDeleteKeepsThatItemsMediaAndTheOthersAreRemoved() {
    val ids = (1..3).map { itemId("p$it") }
    ids.forEach { library.addItem(it, "$it.jpg", bytes(100), thumb = bytes(50)) }
    val engine = engine(r2.space(VAULT))
    engine.upload(ids.toSet(), { false }, { _, _, _ -> })
    r2.refuseDelete = { it.endsWith("/thumbs/${ids[1]}.enc") }

    val result = engine.removeFromCloud(ids)

    assertEquals(listOf(ids[0], ids[2]), result.done)
    assertEquals(listOf(ids[1]), result.failed.map { it.id })
    assertTrue(result.failed.single().reason.contains("AccessDenied"))
    assertNotNull(r2.file(VAULT, "items/${ids[1]}.enc"))
    assertNull(r2.file(VAULT, "items/${ids[0]}.enc"))
    assertEquals("r2:account/vault-bucket", library.items.first { it.id == ids[1] }.spaceKey)
    assertEquals(listOf(ids[1]), CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, r2.file(VAULT, "catalog.enc")!!)).items.map { it.id })
  }

  @Test
  fun stoppedMultipartUploadResumesThroughTheEngineWithoutResendingTheFirstPart() {
    val original = bytes(9 * MIB.toInt())
    library.addItem(itemId("a"), "a.mp4", original)
    var sent = 0L

    val first = engine(r2.space(VAULT)).upload(setOf(itemId("a")), { sent >= 8 * MIB }, { _, offset, _ -> sent = offset })

    assertTrue(first.stopped)
    assertEquals(8 * MIB, library.pending.getValue(itemId("a")).session!!.offset)
    assertNull(r2.file(VAULT, "items/${itemId("a")}.enc"))

    val second = engine(r2.space(VAULT)).upload(setOf(itemId("a")), { false }, { _, _, _ -> })

    assertEquals(listOf(itemId("a")), second.uploaded)
    assertEquals(listOf("1", "2"), r2.requests.filter { it.method == "PUT" }.mapNotNull { it.requestUrl!!.queryParameter("partNumber") })
    library.mediaFile(itemId("a")).delete()
    engine(r2.space(VAULT)).download(itemId("a"))
    assertArrayEquals(original, library.mediaFile(itemId("a")).readBytes())
  }

  @Test
  fun placementSkipsAnR2SpaceWithoutRoomForTheItemAndHeadroom() {
    val full = FakeS3("full-bucket").also { it.server.start() }
    try {
      library.addItem(itemId("a"), "a.jpg", bytes(100), declaredSize = MIB)
      val tight = full.space(VAULT, full.keys(limitBytes = 11 * MIB - 1))
      val roomy = r2.space(VAULT, r2.keys(limitBytes = 30 * MIB))

      val result = engine(tight, roomy).upload(setOf(itemId("a")), { false }, { _, _, _ -> })

      assertEquals(listOf(itemId("a")), result.uploaded)
      assertEquals("r2:account/vault-bucket", library.items.single().spaceKey)
      assertNull(full.file(VAULT, "items/${itemId("a")}.enc"))
      assertNotNull(r2.file(VAULT, "items/${itemId("a")}.enc"))

      library.addItem(itemId("b"), "b.jpg", bytes(100), declaredSize = MIB)
      assertEquals(listOf(itemId("b")), engine(tight).upload(setOf(itemId("b")), { false }, { _, _, _ -> }).noRoom)
    } finally {
      full.server.shutdown()
    }
  }

  @Test
  fun noRequestRevealsNamesMimeTypesOrPlaintextSizes() {
    library.addItem(itemId("a"), "Holiday-secret-beach.jpg", bytes(300_011), "image/x-hidden-type", thumb = bytes(700, 5))
    engine(r2.space(VAULT)).upload(setOf(itemId("a")), { false }, { _, _, _ -> })

    val allowed = Regex("HushVault/$VAULT/(items/${itemId("a")}\\.enc|thumbs/${itemId("a")}\\.enc|catalog\\.enc|vault\\.json)")
    assertTrue(r2.objects.keys.all { allowed.matches(it) })
    val traffic = r2.requests.indices.joinToString("\n") { i ->
      "${r2.requests[i].requestLine}\n${r2.requests[i].headers}\n${String(r2.bodies[i], Charsets.ISO_8859_1)}"
    }
    for (secret in listOf("Holiday", "secret", "image/x", "hidden-type", "300011", "x-amz-meta")) {
      assertFalse(secret, traffic.contains(secret))
    }
  }

  @Test
  fun removingManyItemsGoesInChunksWithOneCatalogWriteAndProgressEach() {
    val ids = (1..120).map { itemId("p$it") }
    ids.forEach { library.addItem(it, "$it.jpg", bytes(100), thumb = bytes(50)) }
    val engine = engine(r2.space(VAULT))
    engine.upload(ids.toSet(), { false }, { _, _, _ -> })
    val revBefore = library.rev
    val progress = ArrayList<Pair<Int, Int>>()

    val result = engine.removeFromCloud(ids, { false }) { done, total -> progress += done to total }

    assertEquals(ids, result.done)
    assertEquals(listOf(0, 50, 100, 120).map { it to 120 }, progress)
    assertEquals(listOf(50, 50, 50, 50, 20, 20), r2.deletedKeyCounts())
    assertEquals(revBefore + 3, library.rev)
  }

  @Test
  fun cancelDuringDeleteLeavesTheNextChunksUntouchedAndReportsThemCancelled() {
    val ids = (1..120).map { itemId("p$it") }
    ids.forEach { library.addItem(it, "$it.jpg", bytes(100), thumb = bytes(50)) }
    val engine = engine(r2.space(VAULT))
    engine.upload(ids.toSet(), { false }, { _, _, _ -> })
    var handled = 0

    val result = engine.deleteFromBoth(ids, { handled >= 50 }) { done, _ -> handled = done }

    assertEquals(ids.take(50), result.done)
    assertEquals(ids.drop(50), result.cancelled)
    assertEquals(ids.drop(50), library.items.map { it.id })
    assertTrue(library.items.all { it.spaceKey != null })
    for (id in ids.drop(50)) assertNotNull(r2.file(VAULT, "items/$id.enc"))
    for (id in ids.take(50)) assertNull(r2.file(VAULT, "items/$id.enc"))
    val catalog = CloudCatalog.parse(CloudCrypto.decryptCatalog(key, VAULT, r2.file(VAULT, "catalog.enc")!!))
    assertEquals(ids.drop(50), catalog.items.map { it.id })
  }
}
