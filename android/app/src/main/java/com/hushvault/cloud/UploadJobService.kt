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
import java.io.File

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
    Thread { run(params, session) }.start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    UploadState.cancelRequested = true
    return false
  }

  private fun run(params: JobParameters, session: CloudSession.Session) {
    try {
      val library = LibraryStore.of(this)
      val state = library.state()
      val sizes = state.items.filter { it.spaceKey == null }.associate { it.id to it.size }
      val spaces = SpaceStore.of(this).list().map { openSpace(this, it, session.vaultId) }
      val engine = CloudEngine(
        session.vaultId,
        session.vaultKey,
        session.vaultJson,
        library,
        spaces,
        File(filesDir, "cloud/tmp").apply { mkdirs() },
      )
      var finishedBytes = 0L
      var finishedItems = 0
      val result = engine.upload({ UploadState.cancelRequested }) { id, sent, total ->
        val size = sizes.getValue(id)
        if (sent == total) {
          finishedBytes += size
          finishedItems += 1
        }
        val sentBytes = if (sent == total) finishedBytes else finishedBytes + (sent.toDouble() / total * size).toLong()
        UploadState.status = UploadState.status.copy(doneItems = finishedItems, sentBytes = sentBytes)
        show(params, (sentBytes * 100 / maxOf(1, UploadState.status.totalBytes)).toInt().coerceAtMost(100))
      }
      UploadState.status = UploadState.status.copy(
        running = false,
        doneItems = result.uploaded.size,
        noRoom = result.noRoom.map { id -> state.items.first { it.id == id }.name },
        stopped = result.stopped,
      )
    } catch (e: Exception) {
      UploadState.status = UploadState.status.copy(running = false, error = e.message ?: "Upload failed")
    } finally {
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
