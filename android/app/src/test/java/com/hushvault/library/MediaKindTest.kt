package com.hushvault.library

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MediaKindTest {
  @Test
  fun `images videos and PDFs are kept as their own kinds`() {
    assertEquals("photo" to "image/jpeg", mediaKind("image/jpeg", "a.jpg"))
    assertEquals("video" to "video/mp4", mediaKind("video/mp4", "a.mp4"))
    assertEquals("document" to "application/pdf", mediaKind("application/pdf", "a.pdf"))
  }

  @Test
  fun `a PDF that a picker hands over as binary is recognised by its name`() {
    assertEquals("document" to "application/pdf", mediaKind("application/octet-stream", "Report.PDF"))
    assertNull(mediaKind("application/octet-stream", "archive.zip"))
  }

  @Test
  fun `other files are not taken`() {
    assertNull(mediaKind("text/plain", "a.pdf.txt"))
    assertNull(mediaKind("application/zip", "a.pdf"))
  }

  @Test
  fun `a document survives the catalog file`() {
    val item = StoredItem("a".repeat(22), "a.pdf", "document", "application/pdf", 5, "2024-05-01T10:00:00Z", "2024-05-02T10:00:00Z", null, "0".repeat(64), "pdf")

    assertEquals(item, StoredItem.fromJson(JSONObject(item.toJson().toString())))
  }
}
