package com.hushvault.cloud

/** The unlocked vault as the cloud side needs it. Lives in memory only; a running upload keeps its own reference. */
object CloudSession {
  class Session(val vaultId: String, val vaultKey: ByteArray, val vaultJson: ByteArray)

  @Volatile
  var current: Session? = null
}

/** [noRoom] holds item names. [error] is set when the run failed or could not start. */
data class UploadStatus(
  val running: Boolean = false,
  val doneItems: Int = 0,
  val totalItems: Int = 0,
  val sentBytes: Long = 0,
  val totalBytes: Long = 0,
  val noRoom: List<String> = emptyList(),
  val stopped: Boolean = false,
  val error: String? = null,
)

/** Shared by the React module, the upload job and the notification's Cancel action, which all run in this process. */
object UploadState {
  @Volatile
  var status = UploadStatus()

  @Volatile
  var cancelRequested = false

  fun begin(items: Int, bytes: Long) {
    cancelRequested = false
    status = UploadStatus(running = true, totalItems = items, totalBytes = bytes)
  }
}
