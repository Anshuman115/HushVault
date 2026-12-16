package com.hushvault.backup

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/** Schedules one durable unique WorkManager chain for each destination. */
class BackupScheduler(
  context: Context,
  private val queue: BackupQueue = BackupQueue(context),
  private val workManager: WorkManager = WorkManager.getInstance(context.applicationContext),
) {
  private val appContext = context.applicationContext

  fun enqueue(batch: PreparedBackupBatch, allowMobileData: Boolean = false): Boolean {
    val inserted = queue.enqueue(batch, allowMobileData)
    if (inserted) schedule(batch.connectionId, allowMobileData)
    return inserted
  }

  fun schedule(connectionId: String, allowMobileData: Boolean = false) {
    require(connectionId.matches(OPAQUE_ID)) { "Invalid opaque connection ID" }
    val request = OneTimeWorkRequestBuilder<BackupWorker>()
        .setConstraints(networkConstraints(allowMobileData))
        .setInputData(Data.Builder().putString(BackupWorker.INPUT_CONNECTION_ID, connectionId).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
        .addTag(WORK_TAG)
        .build()
    workManager.enqueueUniqueWork(workName(connectionId), ExistingWorkPolicy.KEEP, request)
  }

  fun cancel(connectionId: String) {
    require(connectionId.matches(OPAQUE_ID)) { "Invalid opaque connection ID" }
    queue.cancel(connectionId)
    workManager.cancelUniqueWork(workName(connectionId))
  }

  fun status(): List<BackupJobStatus> = queue.status()

  private fun networkConstraints(allowMobileData: Boolean): Constraints = Constraints.Builder()
      .setRequiredNetworkType(if (allowMobileData) NetworkType.CONNECTED else NetworkType.UNMETERED)
      .build()

  companion object {
    const val WORK_TAG = "hushvault-background-backup"
    private val OPAQUE_ID = Regex("^[A-Za-z0-9_-]{1,128}$")

    fun workName(connectionId: String): String = "backup-$connectionId"
  }
}
