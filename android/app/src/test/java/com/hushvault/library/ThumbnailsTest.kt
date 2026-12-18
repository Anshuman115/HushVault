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
}
