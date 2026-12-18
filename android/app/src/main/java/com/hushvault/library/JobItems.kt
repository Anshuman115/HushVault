package com.hushvault.library

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.hushvault.cloud.RemovalFailure
import com.hushvault.cloud.RemovalResult

/** The one event every long job reports its progress on, as `{ job, done, total }`. */
private const val JOB_PROGRESS = "HushVaultJobProgress"

/** What a job did with its items; [cancelled] items were never started. */
data class JobOutcome<T>(
  val done: List<T>,
  val skipped: List<T>,
  val failed: List<Pair<T, String>>,
  val cancelled: List<T>,
)

/**
 * Runs [work] on each of [items] in order. [work] returns true when it did the item and false when the item does
 * not apply; an exception fails that item only. [isCancelled] is checked before each item, so an item that
 * started always finishes. [onProgress] gets the count of items handled so far, first with zero.
 */
fun <T> runItems(
  items: List<T>,
  isCancelled: () -> Boolean,
  onProgress: (done: Int, total: Int) -> Unit,
  failureReason: String,
  work: (T) -> Boolean,
): JobOutcome<T> {
  val done = ArrayList<T>()
  val skipped = ArrayList<T>()
  val failed = ArrayList<Pair<T, String>>()
  onProgress(0, items.size)
  for ((index, item) in items.withIndex()) {
    if (isCancelled()) return JobOutcome(done, skipped, failed, items.drop(index))
    try {
      if (work(item)) done += item else skipped += item
    } catch (e: Exception) {
      failed += item to (e.message ?: failureReason)
    }
    onProgress(index + 1, items.size)
  }
  return JobOutcome(done, skipped, failed, emptyList())
}

fun JobOutcome<String>.toRemovalResult() = RemovalResult(done, skipped, failed.map { RemovalFailure(it.first, it.second) }, cancelled)

/** Passes progress on at most once per [intervalMs]; the first and the last report always go through. */
class JobProgress(
  private val intervalMs: Long = 250,
  private val now: () -> Long = System::currentTimeMillis,
  private val emit: (done: Int, total: Int) -> Unit,
) {
  private var lastSent: Long? = null

  fun report(done: Int, total: Int) {
    val time = now()
    val last = lastSent
    if (last != null && done < total && time - last < intervalMs) return
    lastSent = time
    emit(done, total)
  }
}

/** Reports the progress of [job] to JS on the one job progress event. */
fun jobProgress(context: ReactContext, job: String) = JobProgress { done, total ->
  // The app can be gone while a job finishes; the result is lost with it.
  if (context.hasActiveReactInstance()) {
    val event = Arguments.createMap().apply {
      putString("job", job)
      putInt("done", done)
      putInt("total", total)
    }
    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(JOB_PROGRESS, event)
  }
}
