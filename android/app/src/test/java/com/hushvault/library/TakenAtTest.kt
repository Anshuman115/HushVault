package com.hushvault.library

import android.media.ExifInterface
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

private val ZONE = ZoneId.of("Asia/Kolkata")
private val NOW = Instant.parse("2025-06-01T00:00:00Z")

private fun local(text: String) = LocalDateTime.parse(text).atZone(ZONE).toInstant()

class TakenAtTest {
  @get:Rule val tmp = TemporaryFolder()

  @Test
  fun `file names give the local date and time`() {
    val expected = local("2024-01-31T23:59:59")
    listOf(
      "IMG_20240131_235959.jpg",
      "VID_20240131_235959.mp4",
      "PXL_20240131_235959123.jpg",
      "Screenshot_20240131-235959.png",
      "Screenshot_2024-01-31-23-59-59.png",
      "signal-2024-01-31-235959.jpeg",
    ).forEach { assertEquals(it, expected, dateFromFileName(it, ZONE)) }
  }

  @Test
  fun `a WhatsApp name has only a date so it means noon`() {
    assertEquals(local("2024-01-31T12:00:00"), dateFromFileName("IMG-20240131-WA0001.jpg", ZONE))
    assertEquals(local("2024-01-31T12:00:00"), dateFromFileName("VID-20240131-WA0001.mp4", ZONE))
  }

  @Test
  fun `names without a valid date give null`() {
    listOf("holiday.jpg", "IMG_20241341_235959.jpg", "IMG_20240131_256199.jpg", "IMG_1234.jpg").forEach {
      assertNull(it, dateFromFileName(it, ZONE))
    }
  }

  @Test
  fun `EXIF tags are tried in order and use their own offset`() {
    val tags = mapOf(
      ExifInterface.TAG_DATETIME to "2020:01:01 10:00:00",
      ExifInterface.TAG_DATETIME_DIGITIZED to "2021:02:02 10:00:00",
      ExifInterface.TAG_OFFSET_TIME_DIGITIZED to "+02:00",
    )

    val dates = exifDates({ tags[it] }, ZONE).toList()

    assertEquals(listOf(null, Instant.parse("2021-02-02T08:00:00Z"), local("2020-01-01T10:00:00")), dates)
  }

  @Test
  fun `an unreadable EXIF value is skipped for the next tag`() {
    val tags = mapOf(
      ExifInterface.TAG_DATETIME_ORIGINAL to "0000:00:00 00:00:00",
      ExifInterface.TAG_DATETIME to "2020:01:01 10:00:00",
    )

    assertEquals(local("2020-01-01T10:00:00"), pickTakenAt(NOW, exifDates({ tags[it] }, ZONE), "x.jpg") { null })
  }

  @Test
  fun `a blank or unparseable EXIF offset uses the system zone`() {
    listOf("", "  :  ", "nonsense").forEach { offset ->
      val tags = mapOf(
        ExifInterface.TAG_DATETIME to "2020:01:01 10:00:00",
        ExifInterface.TAG_OFFSET_TIME to offset,
      )

      assertEquals(offset, local("2020-01-01T10:00:00"), exifDates({ tags[it] }, ZONE).toList().last())
    }
  }

  @Test
  fun `the chain is file metadata, then the name, then the modified time, else null`() {
    val meta = Instant.parse("2023-03-03T00:00:00Z")
    val modified = Instant.parse("2022-02-02T00:00:00Z")

    assertEquals(meta, pickTakenAt(NOW, sequenceOf(meta), "IMG_20240131_235959.jpg") { modified })
    assertEquals(local("2024-01-31T23:59:59"), pickTakenAt(NOW, sequenceOf(null), "IMG_20240131_235959.jpg") { modified })
    assertEquals(modified, pickTakenAt(NOW, emptySequence(), "holiday.jpg") { modified })
    assertNull(pickTakenAt(NOW, emptySequence(), "holiday.jpg") { null })
  }

  @Test
  fun `dates before 1990 or over a day ahead are ignored`() {
    val ok = Instant.parse("2024-01-01T00:00:00Z")
    val early = Instant.parse("1989-12-31T23:59:59Z")

    assertEquals(ok, pickTakenAt(NOW, sequenceOf(early, NOW.plusSeconds(2 * 86400)), "holiday.jpg") { ok })
    assertEquals(NOW.plusSeconds(3600), pickTakenAt(NOW, sequenceOf(NOW.plusSeconds(3600)), "holiday.jpg") { null })
  }

  @Test
  fun `startup corrects only on-phone items whose date is their import time and which a name can date`() {
    val root = tmp.newFolder("library")
    File(root, "media").mkdirs()
    val imported = "2024-05-02T10:00:00Z"
    fun item(id: String, name: String, takenAt: String, onPhone: Boolean = true) =
      StoredItem(id, name, "photo", "image/jpeg", 1, takenAt, imported, null, id, "jpg", hasLocalCopy = onPhone)
    val items = listOf(
      item("dated", "IMG_20240131_235959.jpg", imported),
      item("plain", "holiday.jpg", imported),
      item("known", "IMG_20240131_235959.jpg", "2024-05-01T10:00:00Z"),
      item("cloud", "IMG_20240131_235959.jpg", imported, onPhone = false),
    )
    items.filter { it.hasLocalCopy }.forEach { File(root, "media/${it.id}.jpg").writeBytes(ByteArray(1)) }
    File(root, "catalog.json").writeText(
      JSONObject()
        .put("version", 1)
        .put("items", JSONArray(items.map { it.toJson() }))
        .put("order", JSONArray(items.map { it.id }))
        .put("rev", 4)
        .put("publishedRev", 4)
        .put("spaces", JSONArray())
        .toString(),
    )

    val store = LibraryStore(root)

    val taken = store.catalog.items.associate { it.id to it.takenAt }
    assertEquals(
      mapOf(
        "dated" to LocalDateTime.parse("2024-01-31T23:59:59").atZone(ZoneId.systemDefault()).toInstant().toString(),
        "plain" to imported,
        "known" to "2024-05-01T10:00:00Z",
        "cloud" to imported,
      ),
      taken,
    )
    assertEquals(5, store.catalog.rev)
    assertEquals(5L, LibraryStore(root).catalog.rev)
  }

  @Test
  fun `the startup date correction runs once and writes a marker`() {
    val root = tmp.newFolder("once")
    File(root, "media").mkdirs()
    val imported = "2024-05-02T10:00:00Z"
    val item = StoredItem("dated", "IMG_20240131_235959.jpg", "photo", "image/jpeg", 1, imported, imported, null, "dated", "jpg")
    fun writeCatalog(rev: Int) {
      File(root, "catalog.json").writeText(
        JSONObject()
          .put("version", 1)
          .put("items", JSONArray(listOf(item.toJson())))
          .put("order", JSONArray(listOf("dated")))
          .put("rev", rev)
          .put("publishedRev", 0)
          .put("spaces", JSONArray())
          .toString(),
      )
    }
    File(root, "media/dated.jpg").writeBytes(ByteArray(1))
    writeCatalog(0)

    val first = LibraryStore(root)
    assertTrue(File(root, "taken-at-checked").exists())
    assertEquals(local("2024-01-31T23:59:59").toString(), first.catalog.items.single().takenAt)
    assertEquals(1, first.catalog.rev)

    // A catalog that would be corrected on a first start is left alone once the marker is there.
    writeCatalog(1)
    val second = LibraryStore(root)
    assertEquals(imported, second.catalog.items.single().takenAt)
    assertEquals(1, second.catalog.rev)
  }
}
