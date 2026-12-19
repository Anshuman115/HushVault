package com.hushvault.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class PdfTest {
  @get:Rule val tmp = TemporaryFolder()

  @Test
  fun `a page larger than the pixel cap shrinks to the cap and keeps its shape`() {
    assertEquals(300 to 200, fitPixels(300, 200, 2400 * 3400))

    val (w, h) = fitPixels(2400, 10000, 2400 * 3400)

    assertTrue(w > 0 && h > 0)
    assertTrue(w < 2400 && h < 10000)
    assertTrue(w.toLong() * h <= 2400L * 3400)
    assertEquals(2400f / 10000f, w.toFloat() / h, 0.001f)
  }

  @Test
  fun `the viewer clears stale cached pages when it is created`() {
    val cache = tmp.newFolder("pdf")
    File(cache, "stale.jpg").writeText("plain page")

    PdfViewer(cache)

    assertFalse(cache.exists())
  }
}
