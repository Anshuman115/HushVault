package com.hushvault.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private const val PHOTOS = "content://com.google.android.apps.photos.contentprovider"

class OriginalsTest {
  @Test
  fun `the URIs that gallery and file apps share name their media store row`() {
    val rows = mapOf(
      "content://media/external/images/media/38" to MediaRow("external", 38),
      "content://media/external_primary/video/media/7" to MediaRow("external_primary", 7),
      "content://media/1a2b-3c4d/file/9" to MediaRow("1a2b-3c4d", 9),
      "$PHOTOS/-1/1/content%3A%2F%2Fmedia%2Fexternal%2Fimages%2Fmedia%2F38/ORIGINAL/NONE/image%2Fjpeg/293237971" to
        MediaRow("external", 38),
      "$PHOTOS/-1/1/content%3A%2F%2Fmedia%2Fexternal%2Fimages%2Fmedia%2F42/REQUIRE_ORIGINAL/NONE/image%2Fjpeg/1480471849" to
        MediaRow("external", 42),
      "content://com.android.providers.downloads.documents/document/msf%3A40" to MediaRow("external", 40),
    )

    assertEquals(rows, rows.mapValues { mediaRow(it.key) })
  }

  @Test
  fun `a URI that is not surely the original names no row`() {
    listOf(
      // An edited or cloud-only Google Photos item.
      "$PHOTOS/-1/1/content%3A%2F%2Fmedia%2Fexternal%2Fimages%2Fmedia%2F38/ORIGINAL/EDITED/image%2Fjpeg/1",
      "$PHOTOS/-1/1/mediakey%3A%2Flocal%253Aabc/ORIGINAL/NONE/image%2Fjpeg/1",
      // The same id under another Android user, a Photo Picker item and a redacted copy.
      "content://10@media/external/images/media/38",
      "content://media/picker/0/com.android.providers.media.photopicker/media/38",
      "content://media/external/images/media/RUIDabc",
      "content://com.android.providers.downloads.documents/document/38",
      "content://com.whatsapp.provider.media/item/38",
    ).forEach { assertNull(it, mediaRow(it)) }
  }

  @Test
  fun `a URI that maps to null or throws is left out and the rest keep their order`() {
    val mapped = mappable(listOf("doc:1", "cloud:2", "doc:3", "downloads:4")) {
      when {
        it.startsWith("doc:") -> it.removePrefix("doc:").toInt()
        it.startsWith("cloud:") -> null
        else -> throw SecurityException("no grant")
      }
    }

    assertEquals(listOf(1, 3), mapped)
  }
}
