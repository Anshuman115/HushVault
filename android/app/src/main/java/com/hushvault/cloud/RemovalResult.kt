package com.hushvault.cloud

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap

data class RemovalFailure(val id: String, val reason: String)

/**
 * Outcome of a removal over a list of ids. [skipped] ids are in a state the action does not apply to,
 * so nothing changed for them; [failed] ids hit an error and are unchanged too; [cancelled] ids were not started
 * because the job was cancelled first.
 */
data class RemovalResult(
  val done: List<String>,
  val skipped: List<String>,
  val failed: List<RemovalFailure>,
  val cancelled: List<String> = emptyList(),
) {
  fun toMap(): WritableMap = Arguments.createMap().apply {
    putArray("done", Arguments.fromList(done))
    putArray("skipped", Arguments.fromList(skipped))
    putArray("cancelled", Arguments.fromList(cancelled))
    putArray(
      "failed",
      Arguments.createArray().also { array ->
        failed.forEach {
          array.pushMap(
            Arguments.createMap().apply {
              putString("id", it.id)
              putString("reason", it.reason)
            },
          )
        }
      },
    )
  }
}
