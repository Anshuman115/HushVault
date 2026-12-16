package com.hushvault.cloud

import android.content.Context
import com.hushvault.library.LibraryStore
import java.io.File

/** The unlocked vault as the cloud side needs it. Lives in memory only; a running upload keeps its own reference. */
object CloudSession {
  class Session(val vaultId: String, val vaultKey: ByteArray, val vaultJson: ByteArray) {
    private var shared: CloudEngine? = null

    /**
     * The engine of the React module's calls, which all run on one thread, so its Drive folder and file id
     * caches survive between thumbnails and downloads. The upload job builds its own engine.
     */
    @Synchronized
    fun sharedEngine(context: Context): CloudEngine = shared ?: engine(context).also { shared = it }

    /** Called when the connected spaces change. */
    @Synchronized
    fun dropSharedEngine() {
      shared = null
    }
  }

  @Volatile
  var current: Session? = null
}

fun cloudTempDir(context: Context) = File(context.filesDir, "cloud/tmp").apply { mkdirs() }

/** The engine over the library and every connected space. */
fun CloudSession.Session.engine(context: Context) = CloudEngine(
  vaultId,
  vaultKey,
  vaultJson,
  LibraryStore.of(context),
  SpaceStore.of(context).list().map { openSpace(context, it, vaultId) },
  cloudTempDir(context),
)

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

data class DownloadProgress(val receivedBytes: Long = 0, val totalBytes: Long = 0)

/** Progress and cancel flag of the one download the React module runs at a time. */
object DownloadState {
  @Volatile
  var progress = DownloadProgress()

  @Volatile
  var cancelRequested = false

  fun begin() {
    cancelRequested = false
    progress = DownloadProgress()
  }
}
