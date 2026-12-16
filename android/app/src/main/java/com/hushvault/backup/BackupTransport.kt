package com.hushvault.backup

import android.content.Context
import java.io.File

/**
 * Boundary used by [BackupWorker] to upload already encrypted files.
 *
 * Implementations must acquire an existing provider session without showing UI.
 * They must never receive a vault key, vault password, or provider token from
 * the queue. Provider modules can install a factory once their native session
 * implementation is available.
 */
interface BackupTransport {
  suspend fun acquireNonInteractive(connectionId: String): Boolean

  suspend fun put(key: String, file: File)

  fun cancel()
}

fun interface BackupTransportFactory {
  fun create(context: Context, connectionId: String): BackupTransport
}

class BackupConsentRequiredException(message: String = "Provider consent is required") : Exception(message)

class BackupTransientException(message: String = "Temporary provider failure") : Exception(message)

class BackupAuthenticationRequiredException(message: String = "Provider authentication is required") : Exception(message)

class BackupConfigurationRequiredException(message: String = "Provider configuration is required") : Exception(message)

/**
 * Process-local injection point for provider transport implementations.
 * The durable queue remains usable across process death; the provider factory
 * is intentionally reinstalled by the host process rather than persisted.
 */
object BackupTransportRegistry {
  private val defaultFactory = BackupTransportFactory { _, _ ->
    throw BackupConsentRequiredException("No background provider transport is configured")
  }

  @Volatile
  private var factory: BackupTransportFactory = defaultFactory

  fun install(factory: BackupTransportFactory) {
    this.factory = factory
  }

  fun reset() {
    factory = defaultFactory
  }

  internal fun create(context: Context, connectionId: String): BackupTransport =
      factory.create(context, connectionId)
}
