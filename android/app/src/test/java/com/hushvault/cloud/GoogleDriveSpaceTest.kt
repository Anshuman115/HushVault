package com.hushvault.cloud

import java.io.File
import java.io.FileNotFoundException
import java.util.Random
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

  private fun space() = GoogleDriveSpace(
    SpaceInfo("gdrive:1", "gdrive", "me"),
    "vault",
    { "token" },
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
  fun getReportsBytesReceivedAgainstTheContentLengthAndCanBeStopped() {
    val source = fileOf(SLICE * 3)
    val space = space()
    space.put("items/a.enc", source)

    val seen = ArrayList<Pair<Long, Long>>()
    val back = tmp.newFile()
    space.get("items/a.enc", back) { received, total -> seen += received to total }

    assertEquals(source.length(), seen.last().first)
    assertTrue(seen.all { it.second == source.length() })
    assertEquals(seen.map { it.first }.sorted(), seen.map { it.first })

    assertThrows(CancellationException::class.java) {
      space.get("items/a.enc", tmp.newFile()) { _, _ -> throw CancellationException() }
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
  fun deleteRemovesTheFileAndMissingPathsAreIgnored() {
    val space = space()
    space.put("items/a.enc", fileOf(10))
    space.delete("items/a.enc")
    space.delete("items/a.enc")
    space.delete("thumbs/never.enc")
    assertEquals(null, drive.file("vault", "items/a.enc"))
    assertThrows(FileNotFoundException::class.java) { space.get("items/a.enc", tmp.newFile()) }
  }

  @Test
  fun listReturnsPathsUnderThePrefix() {
    val space = space()
    space.put("items/a.enc", fileOf(10))
    space.put("items/b.enc", fileOf(10))
    space.put("thumbs/a.enc", fileOf(10))
    assertEquals(listOf("items/a.enc", "items/b.enc"), space().list("items/").sorted())
    assertEquals(emptyList<String>(), space().list("nothing/"))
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
