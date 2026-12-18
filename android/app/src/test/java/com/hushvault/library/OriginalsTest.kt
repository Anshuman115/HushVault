package com.hushvault.library

import org.junit.Assert.assertEquals
import org.junit.Test

class OriginalsTest {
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
