package com.hushvault.library

import org.junit.Assert.assertEquals
import org.junit.Test

class JobItemsTest {
  private val reasons = "fallback"

  @Test
  fun everyItemIsCountedAsDoneSkippedOrFailedAndProgressCountsHandledItems() {
    val progress = ArrayList<Pair<Int, Int>>()

    val outcome = runItems(listOf("a", "b", "c", "d"), { false }, { done, total -> progress += done to total }, reasons) {
      when (it) {
        "b" -> false
        "c" -> throw IllegalStateException("disk full")
        else -> true
      }
    }

    assertEquals(listOf("a", "d"), outcome.done)
    assertEquals(listOf("b"), outcome.skipped)
    assertEquals(listOf("c" to "disk full"), outcome.failed)
    assertEquals(emptyList<String>(), outcome.cancelled)
    assertEquals(listOf(0, 1, 2, 3, 4).map { it to 4 }, progress)
  }

  @Test
  fun aFailureWithoutAMessageUsesTheFallbackReason() {
    val outcome = runItems(listOf("a"), { false }, { _, _ -> }, reasons) { throw IllegalStateException() }

    assertEquals(listOf("a" to reasons), outcome.failed)
  }

  @Test
  fun cancelStopsBeforeTheNextItemAndNeverInterruptsOneThatStarted() {
    val started = ArrayList<String>()
    var cancelled = false

    val outcome = runItems(listOf("a", "b", "c", "d"), { cancelled }, { _, _ -> }, reasons) {
      started += it
      if (it == "b") cancelled = true
      true
    }

    assertEquals(listOf("a", "b"), started)
    assertEquals(listOf("a", "b"), outcome.done)
    assertEquals(listOf("c", "d"), outcome.cancelled)
  }

  @Test
  fun cancelBeforeTheFirstItemCancelsAll() {
    val outcome = runItems(listOf("a", "b"), { true }, { _, _ -> }, reasons) { true }

    assertEquals(emptyList<String>(), outcome.done)
    assertEquals(listOf("a", "b"), outcome.cancelled)
  }

  @Test
  fun progressIsSentAtMostOncePerIntervalButFirstAndLastAlwaysGoThrough() {
    var clock = 0L
    val sent = ArrayList<Int>()
    val progress = JobProgress(intervalMs = 250, now = { clock }) { done, _ -> sent += done }

    progress.report(0, 10)
    for (done in 1..9) {
      clock += 100
      progress.report(done, 10)
    }
    progress.report(10, 10)

    // 0 at t=0, then t=300 (done 3), t=600 (done 6), t=900 (done 9), then the last.
    assertEquals(listOf(0, 3, 6, 9, 10), sent)
  }
}
