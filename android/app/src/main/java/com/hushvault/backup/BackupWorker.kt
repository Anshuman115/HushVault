package com.hushvault.backup

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.Base64
import kotlinx.coroutines.CancellationException

/**
 * Uploads immutable encrypted files without starting React Native or unlocking
 * the vault. WorkManager input contains only the destination connection ID.
 */
class BackupWorker(
  appContext: Context,
  workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {
  private val queue = BackupQueue(appContext)

  override suspend fun doWork(): Result {
    val connectionId = inputData.getString(INPUT_CONNECTION_ID)
        ?: return Result.failure(workDataOf(ERROR_KEY to "missing_connection_id"))
    if (!OPAQUE_ID.matches(connectionId)) {
      return Result.failure(workDataOf(ERROR_KEY to "invalid_connection_id"))
    }

    var transport: BackupTransport? = null
    try {
      while (!isStopped) {
        val job = queue.claimNext(connectionId) ?: return Result.success()
        if (!networkAllowed(job.allowMobileData)) {
          queue.deferForNetwork(job)
          return Result.retry()
        }

        try {
          if (transport == null) {
            transport = BackupTransportRegistry.create(applicationContext, connectionId)
            if (!transport.acquireNonInteractive(connectionId)) {
              queue.markPaused(job, ERROR_CONSENT_REQUIRED)
              continue
            }
          }

          upload(job, transport)
          if (!queue.markCompleted(job)) {
            transport.cancel()
            return Result.failure(workDataOf(ERROR_KEY to ERROR_LEASE_LOST))
          }
        } catch (error: CancellationException) {
          transport?.cancel()
          queue.releaseAfterStop(job)
          throw error
        } catch (error: BackupConsentRequiredException) {
          queue.markPaused(job, ERROR_CONSENT_REQUIRED)
        } catch (error: BackupAuthenticationRequiredException) {
          queue.markPaused(job, ERROR_AUTH_REQUIRED)
        } catch (error: BackupConfigurationRequiredException) {
          queue.markPaused(job, ERROR_CONFIGURATION_REQUIRED)
        } catch (error: BackupTransientException) {
          transport?.cancel()
          if (queue.markRetry(job, ERROR_TRANSIENT)) return Result.retry()
          return Result.failure(workDataOf(ERROR_KEY to ERROR_RETRY_LIMIT))
        } catch (error: IOException) {
          transport?.cancel()
          if (queue.markRetry(job, ERROR_IO)) return Result.retry()
          return Result.failure(workDataOf(ERROR_KEY to ERROR_RETRY_LIMIT))
        } catch (error: SecurityException) {
          queue.markPaused(job, ERROR_AUTH_REQUIRED)
        }
      }
      return Result.retry()
    } catch (error: CancellationException) {
      return Result.failure(workDataOf(ERROR_KEY to ERROR_CANCELLED))
    } finally {
      queue.close()
    }
  }

  private suspend fun upload(job: ClaimedBackupJob, transport: BackupTransport) {
    val references = job.batch.blobs + job.batch.snapshot
    references.forEach { reference ->
      if (isStopped) throw CancellationException("Work stopped")
      if (!networkAllowed(job.allowMobileData)) throw BackupTransientException("Network changed")
      val file = verifiedFile(reference)
      transport.put(reference.key, file)
    }
  }

  private fun verifiedFile(reference: BackupFileReference): File {
    val uri = Uri.parse(reference.uri)
    val path = uri.path ?: throw IOException("Missing encrypted file path")
    val file = File(path).canonicalFile
    val privateRoots = listOf(
      applicationContext.filesDir,
      applicationContext.cacheDir,
      applicationContext.noBackupFilesDir,
    ).map { it.canonicalFile.path.trimEnd('/') + "/" }
    if (privateRoots.none { file.path.startsWith(it) }) {
      throw IOException("Encrypted file is outside private app storage")
    }
    if (!file.isFile) throw IOException("Encrypted file is unavailable")
    if (file.length() != reference.length) throw IOException("Encrypted file length changed")

    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        digest.update(buffer, 0, read)
      }
    }
    val bytes = digest.digest()
    val hex = bytes.joinToString("") { "%02x".format(it) }
    val base64 = Base64.getEncoder().encodeToString(bytes)
    if (reference.ciphertextDigest != hex && reference.ciphertextDigest != base64) {
      throw IOException("Encrypted file digest changed")
    }
    return file
  }

  private fun networkAllowed(allowMobileData: Boolean): Boolean {
    val manager = applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        ?: return false
    val network = manager.activeNetwork ?: return false
    val capabilities = manager.getNetworkCapabilities(network) ?: return false
    if (!capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ||
        !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) {
      return false
    }
    if (allowMobileData) return true
    return capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
  }

  companion object {
    const val INPUT_CONNECTION_ID = "connectionId"
    private const val ERROR_KEY = "error"
    private const val ERROR_CONSENT_REQUIRED = "consent_required"
    private const val ERROR_AUTH_REQUIRED = "authentication_required"
    private const val ERROR_CONFIGURATION_REQUIRED = "configuration_required"
    private const val ERROR_TRANSIENT = "transient_provider_error"
    private const val ERROR_IO = "encrypted_file_error"
    private const val ERROR_RETRY_LIMIT = "retry_limit"
    private const val ERROR_LEASE_LOST = "lease_lost"
    private const val ERROR_CANCELLED = "cancelled"
    private val OPAQUE_ID = Regex("^[A-Za-z0-9_-]{1,128}$")
  }
}
