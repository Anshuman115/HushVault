package com.hushvault.cloud

/** The tally of a parallel upload run: bytes sent never go backwards, and every in-flight item is kept. */
class UploadProgress(private val sizes: Map<String, Long>) {
  class Snapshot(
    val sentBytes: Long,
    val doneItems: Int,
    val itemProgress: Map<String, Pair<Long, Long>>,
  )

  private var finishedBytes = 0L
  private var finishedItems = 0
  private var reported = 0L
  private val inFlight = linkedMapOf<String, Pair<Long, Long>>()

  @Synchronized
  fun report(id: String, sent: Long, total: Long): Snapshot {
    if (sent == total) {
      inFlight.remove(id)
      finishedBytes += sizes.getValue(id)
      finishedItems += 1
    } else {
      inFlight[id] = sent to total
    }
    val partial = inFlight.entries.sumOf { (itemId, progress) ->
      (progress.first.toDouble() / progress.second * sizes.getValue(itemId)).toLong()
    }
    reported = maxOf(reported, finishedBytes + partial)
    return Snapshot(reported, finishedItems, inFlight.toMap())
  }
}
