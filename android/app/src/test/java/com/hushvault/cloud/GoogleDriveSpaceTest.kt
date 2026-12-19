package com.hushvault.cloud

import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.util.Random
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlin.coroutines.cancellation.CancellationException

private const val SLICE = 256 * 1024

class GoogleDriveSpaceTest {
  @get:Rule val tmp = TemporaryFolder()

  private val drive = FakeDrive(limit = 1000, usage = 400)

  @Before fun start() = drive.server.start()

  @After fun stop() = drive.server.shutdown()

  private fun space(client: OkHttpClient = OkHttpClient()) = GoogleDriveSpace(
    SpaceInfo("gdrive:1", "gdrive", "me"),
    "vault",
    { "token" },
    client,
    baseUrl = drive.baseUrl(),
    chunkSize = SLICE,
  )

  private fun fileOf(size: Int) = tmp.newFile().apply { writeBytes(ByteArray(size).also { Random(1).nextBytes(it) }) }

  @Test
  fun freeBytesIsLimitMinusUsageOrUnlimited() {
    assertEquals(600, space().freeBytes())
    drive.limit = null
    assertEquals(Long.MAX_VALUE, space().freeBytes())
  }

  @Test
  fun putUploadsInMultiplesOf256KiBAndGetReturnsTheBytes() {
    val source = fileOf(SLICE * 2 + 1000)
    val space = space()
    space.put("items/a.enc", source)

    val ranges = drive.sessionRequests().map { it.getHeader("Content-Range")!! }
    assertEquals(
      listOf("bytes 0-${SLICE - 1}/${SLICE * 2 + 1000}", "bytes $SLICE-${SLICE * 2 - 1}/${SLICE * 2 + 1000}", "bytes ${SLICE * 2}-${SLICE * 2 + 999}/${SLICE * 2 + 1000}"),
      ranges,
    )
    assertEquals("Bearer token", drive.requests.first().getHeader("Authorization"))
    val back = tmp.newFile()
    space.get("items/a.enc", back)
    assertArrayEquals(source.readBytes(), back.readBytes())
  }

  @Test
  fun getReportsBytesReceivedAndCanBeStopped() {
    val source = fileOf(SLICE * 3)
    val space = space()
    space.put("items/a.enc", source)

    val seen = ArrayList<Long>()
    val back = tmp.newFile()
    space.get("items/a.enc", back) { received -> seen += received }

    assertEquals(source.length(), seen.last())
    assertEquals(seen.sorted(), seen)

    assertThrows(CancellationException::class.java) {
      space.get("items/a.enc", tmp.newFile()) { throw CancellationException() }
    }
  }

  @Test
  fun rewritingAPathUpdatesTheSameFileById() {
    val first = fileOf(100)
    val second = fileOf(200)
    space().put("catalog.enc", first)
    val before = drive.nodes.size
    space().put("catalog.enc", second)

    assertEquals(before, drive.nodes.size)
    assertTrue(drive.requests.any { it.method == "PATCH" })
    assertArrayEquals(second.readBytes(), drive.file("vault", "catalog.enc")!!.bytes.toByteArray())
  }

  @Test
  fun deleteRemovesTheFilesAndMissingPathsAreIgnored() {
    val space = space()
    space.put("items/a.enc", fileOf(10))
    assertEquals(emptyMap<String, IOException>(), space.delete(listOf("items/a.enc", "thumbs/never.enc")))
    assertEquals(emptyMap<String, IOException>(), space.delete(listOf("items/a.enc")))
    assertEquals(null, drive.file("vault", "items/a.enc"))
    assertThrows(FileNotFoundException::class.java) { space.get("items/a.enc", tmp.newFile()) }
  }

  @Test
  fun deleteRunsAtMostFourRequestsAtOnceAndNamesEachPathThatFailed() {
    val inFlight = AtomicInteger()
    val peak = AtomicInteger()
    // The pause keeps every request open long enough for the others to overlap it.
    val client = OkHttpClient.Builder().addInterceptor { chain ->
      peak.accumulateAndGet(inFlight.incrementAndGet()) { a, b -> maxOf(a, b) }
      try {
        Thread.sleep(30)
        chain.proceed(chain.request())
      } finally {
        inFlight.decrementAndGet()
      }
    }.build()
    val space = space(client)
    val paths = (1..12).map { "items/f$it.enc" }
    paths.forEach { space.put(it, fileOf(10), isNew = true) }
    val bad = drive.file("vault", "items/f5.enc")!!.id
    drive.fail = { request, _ -> request.method == "DELETE" && request.path!!.endsWith("/$bad") }
    peak.set(0)

    val failures = space.delete(paths)

    assertEquals(setOf("items/f5.enc"), failures.keys)
    assertNotNull(failures.getValue("items/f5.enc").message)
    assertTrue(peak.get() in 2..4)
    for (path in paths - "items/f5.enc") assertEquals(null, drive.file("vault", path))
    assertNotNull(drive.file("vault", "items/f5.enc"))
  }

  @Test
  fun aNewFileIsOneMultipartRequestOnceTheFoldersAreCached() {
    val space = space()
    space.put("items/a.enc", fileOf(100), isNew = true)
    space.put("thumbs/a.enc", fileOf(50), isNew = true)
    val before = drive.requests.size
    val media = fileOf(1000)
    val thumb = fileOf(300)

    space.put("items/b.enc", media, isNew = true)
    space.put("thumbs/b.enc", thumb, isNew = true)

    val sent = drive.requests.drop(before)
    assertEquals(2, sent.size)
    assertTrue(sent.all { it.method == "POST" && it.requestUrl!!.queryParameter("uploadType") == "multipart" })
    assertTrue(sent.all { it.getHeader("Content-Type")!!.startsWith("multipart/related") })
    assertArrayEquals(media.readBytes(), drive.file("vault", "items/b.enc")!!.bytes.toByteArray())
    assertArrayEquals(thumb.readBytes(), drive.file("vault", "thumbs/b.enc")!!.bytes.toByteArray())
  }

  @Test
  fun aNewFileLargerThanOneSliceStillUsesAResumableSession() {
    val source = fileOf(SLICE + 1)

    space().put("items/big.enc", source, isNew = true)

    assertTrue(drive.multipartRequests().isEmpty())
    assertEquals(2, drive.sessionRequests().size)
    assertArrayEquals(source.readBytes(), drive.file("vault", "items/big.enc")!!.bytes.toByteArray())
  }

  @Test
  fun stoppedPutResumesFromTheSavedOffsetOnAFreshAdapter() {
    val source = fileOf(SLICE * 3 + 5)
    var saved: UploadSession? = null
    assertThrows(CancellationException::class.java) {
      space().put("items/a.enc", source) {
        saved = it
        if (it.offset >= SLICE) throw CancellationException()
      }
    }
    assertEquals(SLICE.toLong(), saved!!.offset)

    space().put("items/a.enc", source, saved)

    assertEquals(4, drive.sessionRequests().size)
    assertEquals(1, drive.requests.count { it.path!!.startsWith("/upload") })
    assertNotNull(drive.file("vault", "items/a.enc"))
    assertArrayEquals(source.readBytes(), drive.file("vault", "items/a.enc")!!.bytes.toByteArray())
  }

  @Test
  fun quotesAndBackslashesInNamesAreEscapedInQueries() {
    val path = "items/o'brien\\x.enc"
    val source = fileOf(100)
    space().put(path, source)

    val back = tmp.newFile()
    space().get(path, back)

    assertArrayEquals(source.readBytes(), back.readBytes())
    assertTrue(drive.requests.any { it.requestUrl!!.queryParameter("q")?.contains("name='o\\'brien\\\\x.enc'") == true })
  }
}
