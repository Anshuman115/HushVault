package com.hushvault.library

import org.junit.Assert.assertEquals
import org.junit.Test

class ThumbnailsTest {
  @Test
  fun `a large image is scaled so its long side fits the limit and the aspect stays`() {
    assertEquals(512 to 341, fitWithin(3000, 2000, 512))
    assertEquals(288 to 512, fitWithin(1080, 1920, 512))
  }

  @Test
  fun `an image within the limit keeps its size`() {
    assertEquals(300 to 200, fitWithin(300, 200, 512))
    assertEquals(512 to 512, fitWithin(512, 512, 512))
  }

  @Test
  fun `a very thin image keeps at least one pixel on its short side`() {
    assertEquals(1 to 512, fitWithin(2, 2000, 512))
  }

  @Test
  fun `an SVG uses its own size then its viewBox then 512`() {
    assertEquals(300 to 200, svgSize(300f, 200f, 0f, 0f))
    assertEquals(300 to 200, svgSize(0f, 200f, 300f, 200f))
    assertEquals(300 to 200, svgSize(-1f, -1f, 300f, 200f))
    assertEquals(512 to 512, svgSize(0f, 200f, 0f, 0f))
    assertEquals(512 to 512, svgSize(Float.NaN, 0f, Float.NaN, 0f))
  }
}
