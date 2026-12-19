package com.hushvault.cloud

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobParameters
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.hushvault.library.LibraryStore

const val UPLOAD_JOB_ID = 4101
private const val CHANNEL_ID = "upload"
private const val NOTIFICATION_ID = 4101

/** The notification's Cancel action. */
class UploadCancelReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    UploadState.cancelRequested = true
  }
}

/** Runs the engine's upload as a user-initiated data transfer job. */
class UploadJobService : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    // A user-initiated job must show its notification as soon as it starts.
    show(params, 0)
    val session = CloudSession.current
    if (session == null) {
      UploadState.status = UploadState.status.copy(running = false, error = "Unlock HushVault and tap Upload again.")
      return false
    }
    if (!UploadState.start()) return false
    Thread { run(params, session) }.start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    UploadState.cancelRequested = true
    return false
  }

  private fun run(params: JobParameters, session: CloudSession.Session) {
    try {
      val state = LibraryStore.of(this).state()
      val wanted = UploadState.status.runIds.toSet()
      val sizes = state.items.filter { it.id in wanted }.associate { it.id to it.size }
      val progress = UploadProgress(sizes)
      val result = session.engine(this).upload(wanted, { UploadState.cancelRequested }, { id, sent, total ->
        // The engine reports from parallel uploads; the status is replaced under the same lock as the tally.
        val now = synchronized(progress) {
          val now = progress.report(id, sent, total)
          val previous = UploadState.status
          UploadState.status = previous.copy(
            doneItems = now.doneItems,
            sentIds = if (sent == total && id !in previous.sentIds) previous.sentIds + id else previous.sentIds,
            sentBytes = now.sentBytes,
            currentIds = now.itemProgress.keys.toList(),
            itemProgress = now.itemProgress,
          )
          now
        }
        show(params, (now.sentBytes * 100 / maxOf(1, UploadState.status.totalBytes)).toInt().coerceAtMost(100))
      }, UploadState.target)
      UploadState.status = UploadState.status.finished().copy(
        doneItems = result.uploaded.size,
        noRoom = result.noRoom.map { id -> state.items.first { it.id == id }.name },
        stopped = result.stopped,
      )
    } catch (e: Throwable) {
      // An Error such as OutOfMemoryError must also end the run, or the status stays running.
      UploadState.status = UploadState.status.finished().copy(error = e.message ?: "Upload failed")
    } finally {
      // A lock during the run could not wipe the key because this job held it.
      if (CloudSession.current !== session) session.vaultKey.fill(0)
      jobFinished(params, false)
    }
  }

  private fun show(params: JobParameters, percent: Int) {
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Uploads", NotificationManager.IMPORTANCE_LOW))
    val cancel = PendingIntent.getBroadcast(
      this,
      0,
      Intent(this, UploadCancelReceiver::class.java),
      PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = Notification.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentTitle("Uploading to your storage spaces")
      .setProgress(100, percent, false)
      .setOngoing(true)
      .addAction(Notification.Action.Builder(null, "Cancel", cancel).build())
      .build()
    setNotification(params, NOTIFICATION_ID, notification, JOB_END_NOTIFICATION_POLICY_REMOVE)
  }
}
