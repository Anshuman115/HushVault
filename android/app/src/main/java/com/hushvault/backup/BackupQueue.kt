package com.hushvault.backup

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class BackupFileReference(
  val key: String,
  val uri: String,
  val length: Long,
  val ciphertextDigest: String,
)

data class PreparedBackupBatch(
  val id: String,
  val connectionId: String,
  val generation: Long,
  val blobs: List<BackupFileReference>,
  val snapshot: BackupFileReference,
)

data class BackupJobStatus(
  val id: String,
  val state: String,
)

internal data class ClaimedBackupJob(
  val batch: PreparedBackupBatch,
  val allowMobileData: Boolean,
  val leaseToken: String,
  val attempts: Int,
)

/**
 * Durable queue for immutable encrypted batches.
 *
 * Only opaque identifiers and local encrypted-file references are persisted.
 * There are deliberately no columns for passwords, vault keys, access tokens,
 * or refresh tokens.
 */
class BackupQueue(context: Context) : SQLiteOpenHelper(
    context.applicationContext,
    DATABASE_NAME,
    null,
    DATABASE_VERSION,
) {
  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
        """
        CREATE TABLE $TABLE_JOBS (
          id TEXT PRIMARY KEY NOT NULL,
          connection_id TEXT NOT NULL,
          generation INTEGER NOT NULL,
          allow_mobile_data INTEGER NOT NULL DEFAULT 0,
          blobs_json TEXT NOT NULL,
          snapshot_json TEXT NOT NULL,
          state TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          next_attempt_at INTEGER NOT NULL DEFAULT 0,
          lease_token TEXT,
          lease_until INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          last_error TEXT
        )
        """.trimIndent(),
    )
    db.execSQL("CREATE INDEX backup_jobs_connection_state ON $TABLE_JOBS(connection_id, state, next_attempt_at)")
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    if (oldVersion < 1) onCreate(db)
  }

  fun enqueue(batch: PreparedBackupBatch, allowMobileData: Boolean = false): Boolean {
    validateBatch(batch)
    val now = System.currentTimeMillis()
    val values = ContentValues().apply {
      put("id", batch.id)
      put("connection_id", batch.connectionId)
      put("generation", batch.generation)
      put("allow_mobile_data", if (allowMobileData) 1 else 0)
      put("blobs_json", encodeReferences(batch.blobs).toString())
      put("snapshot_json", encodeReference(batch.snapshot).toString())
      put("state", STATE_QUEUED)
      put("attempts", 0)
      put("next_attempt_at", 0)
      put("created_at", now)
    }
    return writableDatabase.insertWithOnConflict(
        TABLE_JOBS,
        null,
        values,
        SQLiteDatabase.CONFLICT_IGNORE,
    ) != -1L
  }

  /** Claims one job and leases it so process death can be recovered safely. */
  internal fun claimNext(connectionId: String, now: Long = System.currentTimeMillis()): ClaimedBackupJob? {
    requireOpaqueId(connectionId, "connection ID")
    val db = writableDatabase
    db.beginTransaction()
    try {
      finalizeExhaustedLocked(db, now)
      db.rawQuery(
          """
          SELECT id, connection_id, generation, allow_mobile_data, blobs_json,
                 snapshot_json, attempts
          FROM $TABLE_JOBS
          WHERE connection_id = ?
            AND attempts < ?
            AND (
              (state IN (?, ?) AND next_attempt_at <= ?)
              OR (state = ? AND lease_until <= ?)
            )
          ORDER BY created_at ASC, id ASC
          LIMIT 1
          """.trimIndent(),
          arrayOf(connectionId, MAX_ATTEMPTS.toString(), STATE_QUEUED, STATE_RETRY, now.toString(), STATE_RUNNING, now.toString()),
      ).use { cursor ->
        if (!cursor.moveToFirst()) {
          db.setTransactionSuccessful()
          return null
        }

        val id = cursor.getString(0)
        val generation = cursor.getLong(2)
        val allowMobileData = cursor.getInt(3) != 0
        val batch = PreparedBackupBatch(
            id = id,
            connectionId = cursor.getString(1),
            generation = generation,
            blobs = decodeReferences(cursor.getString(4)),
            snapshot = decodeReference(cursor.getString(5)),
        )
        val attempts = cursor.getInt(6) + 1
        val leaseToken = UUID.randomUUID().toString()
        val updated = ContentValues().apply {
          put("state", STATE_RUNNING)
          put("attempts", attempts)
          put("lease_token", leaseToken)
          put("lease_until", now + LEASE_DURATION_MS)
          putNull("last_error")
        }
        val changed = db.update(
            TABLE_JOBS,
            updated,
            "id = ? AND connection_id = ?",
            arrayOf(id, connectionId),
        )
        if (changed != 1) throw IllegalStateException("Backup job claim lost")
        db.setTransactionSuccessful()
        return ClaimedBackupJob(batch, allowMobileData, leaseToken, attempts)
      }
    } finally {
      db.endTransaction()
    }
  }

  internal fun markCompleted(job: ClaimedBackupJob): Boolean = updateLease(job, STATE_COMPLETE) { values ->
    values.put("lease_until", 0)
    values.putNull("lease_token")
  }

  internal fun markPaused(job: ClaimedBackupJob, code: String): Boolean = updateLease(job, STATE_PAUSED) { values ->
    values.put("last_error", safeErrorCode(code))
    values.put("lease_until", 0)
    values.putNull("lease_token")
  }

  /** Returns true when WorkManager should retry, false when the job is failed. */
  internal fun markRetry(job: ClaimedBackupJob, code: String, now: Long = System.currentTimeMillis()): Boolean {
    val retry = job.attempts < MAX_ATTEMPTS
    val state = if (retry) STATE_RETRY else STATE_FAILED
    val delay = RETRY_DELAYS_MS[(job.attempts - 1).coerceIn(0, RETRY_DELAYS_MS.lastIndex)]
    updateLease(job, state) { values ->
      values.put("last_error", safeErrorCode(code))
      values.put("next_attempt_at", if (retry) now + delay else 0)
      values.put("lease_until", 0)
      values.putNull("lease_token")
    }
    return retry
  }

  /** Releases a network-paused lease without consuming a retry attempt. */
  internal fun deferForNetwork(job: ClaimedBackupJob): Boolean = updateLease(job, STATE_QUEUED) { values ->
    values.put("attempts", (job.attempts - 1).coerceAtLeast(0))
    values.put("next_attempt_at", 0)
    values.put("lease_until", 0)
    values.putNull("lease_token")
  }

  internal fun releaseAfterStop(job: ClaimedBackupJob): Boolean {
    val db = writableDatabase
    val values = ContentValues().apply {
      put("state", STATE_RETRY)
      put("next_attempt_at", System.currentTimeMillis())
      put("lease_until", 0)
      putNull("lease_token")
      put("last_error", ERROR_STOPPED)
    }
    return db.update(
        TABLE_JOBS,
        values,
        "id = ? AND state = ? AND lease_token = ?",
        arrayOf(job.batch.id, STATE_RUNNING, job.leaseToken),
    ) == 1
  }

  fun cancel(connectionId: String): Int {
    requireOpaqueId(connectionId, "connection ID")
    val values = ContentValues().apply {
      put("state", STATE_CANCELLED)
      put("lease_until", 0)
      putNull("lease_token")
      put("last_error", ERROR_CANCELLED)
    }
    return writableDatabase.update(
        TABLE_JOBS,
        values,
        "connection_id = ? AND state NOT IN (?, ?, ?)",
        arrayOf(connectionId, STATE_COMPLETE, STATE_FAILED, STATE_CANCELLED),
    )
  }

  fun status(): List<BackupJobStatus> = readableDatabase.rawQuery(
      "SELECT id, state FROM $TABLE_JOBS ORDER BY created_at ASC, id ASC",
      null,
  ).use { cursor ->
    buildList {
      while (cursor.moveToNext()) add(BackupJobStatus(cursor.getString(0), cursor.getString(1)))
    }
  }

  private fun updateLease(
    job: ClaimedBackupJob,
    state: String,
    fill: (ContentValues) -> Unit,
  ): Boolean {
    val values = ContentValues().apply {
      put("state", state)
      fill(this)
    }
    return writableDatabase.update(
        TABLE_JOBS,
        values,
        "id = ? AND state = ? AND lease_token = ? AND generation = ?",
        arrayOf(job.batch.id, STATE_RUNNING, job.leaseToken, job.batch.generation.toString()),
    ) == 1
  }

  private fun finalizeExhaustedLocked(db: SQLiteDatabase, now: Long) {
    val values = ContentValues().apply {
      put("state", STATE_FAILED)
      put("lease_until", 0)
      put("last_error", ERROR_RETRY_LIMIT)
    }
    db.update(
        TABLE_JOBS,
        values,
        "attempts >= ? AND ((state = ? AND lease_until <= ?) OR state IN (?, ?))",
        arrayOf(MAX_ATTEMPTS.toString(), STATE_RUNNING, now.toString(), STATE_QUEUED, STATE_RETRY),
    )
  }

  companion object {
    const val STATE_QUEUED = "QUEUED"
    const val STATE_RUNNING = "RUNNING"
    const val STATE_RETRY = "RETRY"
    const val STATE_PAUSED = "PAUSED"
    const val STATE_COMPLETE = "COMPLETE"
    const val STATE_FAILED = "FAILED"
    const val STATE_CANCELLED = "CANCELLED"

    const val MAX_ATTEMPTS = 5
    const val LEASE_DURATION_MS = 10 * 60 * 1000L
    private val RETRY_DELAYS_MS = longArrayOf(30_000L, 60_000L, 120_000L, 240_000L, 480_000L)

    private const val DATABASE_NAME = "hushvault-backup-queue.db"
    private const val DATABASE_VERSION = 1
    private const val TABLE_JOBS = "backup_jobs"
    private const val ERROR_STOPPED = "worker_stopped"
    private const val ERROR_CANCELLED = "cancelled"
    private const val ERROR_RETRY_LIMIT = "retry_limit"

    private val OPAQUE_ID = Regex("^[A-Za-z0-9_-]{1,128}$")
    private val KEY_SEGMENT = Regex("^[A-Za-z0-9_-]{1,128}$")
    private val DIGEST = Regex("^[A-Za-z0-9+/=_-]{1,512}$")

    private fun validateBatch(batch: PreparedBackupBatch) {
      requireOpaqueId(batch.id, "batch ID")
      requireOpaqueId(batch.connectionId, "connection ID")
      require(batch.generation >= 0) { "Invalid backup generation" }
      require(batch.blobs.size <= 10_000) { "Too many backup blobs" }
      batch.blobs.forEach(::validateReference)
      validateReference(batch.snapshot)
    }

    private fun validateReference(reference: BackupFileReference) {
      require(reference.key.length <= 256 && reference.key.split('/').all { KEY_SEGMENT.matches(it) }) {
        "Invalid ciphertext object key"
      }
      val uri = Uri.parse(reference.uri)
      require(uri.scheme == "file" && uri.path != null && uri.query == null && uri.fragment == null) {
        "Only local file references are accepted"
      }
      require(reference.length >= 0) { "Invalid ciphertext length" }
      require(DIGEST.matches(reference.ciphertextDigest)) { "Invalid ciphertext digest" }
    }

    private fun requireOpaqueId(value: String, label: String) {
      require(OPAQUE_ID.matches(value)) { "Invalid opaque $label" }
    }

    private fun encodeReference(reference: BackupFileReference): JSONObject = JSONObject().apply {
      put("key", reference.key)
      put("uri", reference.uri)
      put("length", reference.length)
      put("ciphertextDigest", reference.ciphertextDigest)
    }

    private fun encodeReferences(references: List<BackupFileReference>): JSONArray = JSONArray().apply {
      references.forEach { put(encodeReference(it)) }
    }

    private fun decodeReference(value: String): BackupFileReference {
      val json = JSONObject(value)
      return BackupFileReference(
          key = json.getString("key"),
          uri = json.getString("uri"),
          length = json.getLong("length"),
          ciphertextDigest = json.getString("ciphertextDigest"),
      ).also(::validateReference)
    }

    private fun decodeReferences(value: String): List<BackupFileReference> {
      val json = JSONArray(value)
      return buildList(json.length()) {
        for (index in 0 until json.length()) {
          val item = json.getJSONObject(index)
          add(
              BackupFileReference(
                  key = item.getString("key"),
                  uri = item.getString("uri"),
                  length = item.getLong("length"),
                  ciphertextDigest = item.getString("ciphertextDigest"),
              ).also(::validateReference),
          )
        }
      }
    }

    private fun safeErrorCode(value: String): String =
        value.filter { it.isLetterOrDigit() || it == '_' }.take(64).ifEmpty { "provider_error" }
  }
}
