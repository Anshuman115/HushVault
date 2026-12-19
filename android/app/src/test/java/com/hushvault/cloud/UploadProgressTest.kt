package com.hushvault.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class UploadProgressTest {
  private val sizes = mapOf("a" to 100L, "b" to 100L, "c" to 100L)

  @Test
  fun sumsEveryInFlightItemAndListsThem() {
    val progress = UploadProgress(sizes)
    progress.report("a", 50, 100)
    progress.report("b", 20, 100)
    val now = progress.report("c", 10, 100)

    assertEquals(80L, now.sentBytes)
    assertEquals(setOf("a", "b", "c"), now.itemProgress.keys)
  }

  @Test
  fun finishedItemLeavesFlightAndKeepsItsBytes() {
    val progress = UploadProgress(sizes)
    progress.report("a", 50, 100)
    progress.report("b", 20, 100)
    val now = progress.report("a", 100, 100)

    assertEquals(120L, now.sentBytes)
    assertEquals(1, now.doneItems)
    assertEquals(setOf("b"), now.itemProgress.keys)
  }

  @Test
  fun sentBytesNeverGoBackwards() {
    val progress = UploadProgress(sizes)
    var last = 0L
    val reports = listOf(
      Triple("a", 60L, 100L),
      Triple("b", 30L, 100L),
      Triple("a", 10L, 100L),
      Triple("a", 100L, 100L),
      Triple("b", 5L, 100L),
    )
    for ((id, sent, total) in reports) {
      val now = progress.report(id, sent, total)
      assertTrue(now.sentBytes >= last)
      last = now.sentBytes
    }
  }
}
