package com.hushvault.cloud

import android.content.Context
import com.hushvault.library.LibraryStore
import java.io.File

/** The unlocked vault as the cloud side needs it. Lives in memory only; a running upload keeps its own reference. */
object CloudSession {
  class Session(val vaultId: String, val vaultKey: ByteArray, val vaultJson: ByteArray) {
    private var shared: CloudEngine? = null
    private var thumbnails: CloudEngine? = null

    /**
     * The engine of the React module's blocking calls, which all run on one thread, so its Drive folder and
     * file id caches survive between calls. The upload job builds its own engine.
     */
    @Synchronized
    fun sharedEngine(context: Context): CloudEngine = shared ?: engine(context).also { shared = it }

    /** The engine of the thumbnail thread. It is separate because an engine is not thread safe. */
    @Synchronized
    fun thumbnailEngine(context: Context): CloudEngine = thumbnails ?: engine(context).also { thumbnails = it }

    /** Called when the connected spaces change. */
    @Synchronized
    fun dropSharedEngine() {
      shared = null
      thumbnails = null
    }
  }

  @Volatile
  var current: Session? = null
    private set

  /** Locks or unlocks. The old key is wiped unless a running upload job still holds it; the job wipes it when it ends. */
  fun replace(next: Session?) {
    val old = current
    current = next
    if (old != null && old !== next && !UploadState.status.running) old.vaultKey.fill(0)
  }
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

/**
 * [runIds] are the item ids of the active or last run in upload order; [sentIds] are those already uploaded;
 * [currentIds] are the items being sent, each with its encrypted bytes sent and total in [itemProgress]. [noRoom] holds item names.
 * [error] is set when the run failed or could not start.
 */
data class UploadStatus(
  val running: Boolean = false,
  val doneItems: Int = 0,
  val totalItems: Int = 0,
  val sentBytes: Long = 0,
  val totalBytes: Long = 0,
  val runIds: List<String> = emptyList(),
  val sentIds: List<String> = emptyList(),
  val currentIds: List<String> = emptyList(),
  val itemProgress: Map<String, Pair<Long, Long>> = emptyMap(),
  val noRoom: List<String> = emptyList(),
  val stopped: Boolean = false,
  val error: String? = null,
) {
  fun finished() = copy(running = false, currentIds = emptyList(), itemProgress = emptyMap())
}

/** Shared by the React module, the upload job and the notification's Cancel action, which all run in this process. */
object UploadState {
  @Volatile
  var status = UploadStatus()

  @Volatile
  var cancelRequested = false

  /** The space key the active run uploads to; null lets the engine pick the space with the most free space. */
  @Volatile
  var target: String? = null

  /** True once the job's worker thread runs; until then a cancel must unschedule the job itself. */
  private var started = false

  @Synchronized
  fun begin(runIds: List<String>, bytes: Long, targetKey: String?) {
    cancelRequested = false
    target = targetKey
    started = false
    status = UploadStatus(running = true, totalItems = runIds.size, totalBytes = bytes, runIds = runIds)
  }

  /** False when the run was cancelled before the job began, so there is nothing to start. */
  @Synchronized
  fun start(): Boolean {
    started = status.running
    return started
  }

  /** True when the run had not started and is now idle again, so the caller unschedules the job. */
  @Synchronized
  fun cancelBeforeStart(): Boolean {
    if (started || !status.running) return false
    status = UploadStatus()
    return true
  }

  /** The user has seen the finished run's summary. */
  @Synchronized
  fun acknowledge() {
    if (!status.running) status = UploadStatus()
  }
}

data class DownloadProgress(val receivedBytes: Long = 0, val totalBytes: Long = 0)

/** Progress and cancel flag of the one download the React module runs at a time. A cancel after [begin] also stops a download that has not started yet. */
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
