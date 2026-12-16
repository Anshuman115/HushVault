package com.hushvault.backup

import android.content.Context
import java.io.File

/** Durable, non-secret mapping used by the headless folder transport. */
object FolderBackupConfig {
  private const val PREFERENCES = "hushvault-background-backup"
  private const val PATH_PREFIX = "folder-path-"
  private val OPAQUE_ID = Regex("^[A-Za-z0-9_-]{1,128}$")

  fun configure(context: Context, connectionId: String, directory: String): Boolean {
    requireOpaqueId(connectionId)
    val canonical = validateDirectory(context, directory)
    return preferences(context).edit()
        .putString(PATH_PREFIX + connectionId, canonical.path)
        .commit()
  }

  fun directoryFor(context: Context, connectionId: String): File {
    requireOpaqueId(connectionId)
    val directory = preferences(context).getString(PATH_PREFIX + connectionId, null)
        ?: throw BackupConfigurationRequiredException("Folder destination is not configured")
    return validateDirectory(context, directory)
  }

  fun isConfigured(context: Context, connectionId: String): Boolean {
    requireOpaqueId(connectionId)
    return preferences(context).contains(PATH_PREFIX + connectionId)
  }

  private fun preferences(context: Context) =
      context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  private fun requireOpaqueId(value: String) {
    require(OPAQUE_ID.matches(value)) { "Invalid opaque connection ID" }
  }

  private fun validateDirectory(context: Context, value: String): File {
    if (value.isBlank()) throw IllegalArgumentException("Folder path is empty")
    val directory = File(value).canonicalFile
    val roots = listOf(
        context.filesDir,
        context.noBackupFilesDir,
        context.cacheDir,
    ).map { it.canonicalFile }
    if (roots.none { isWithin(directory, it) }) {
      throw IllegalArgumentException("Folder path must stay in app-private storage")
    }
    if (!directory.exists() && !directory.mkdirs() && !directory.isDirectory) {
      throw java.io.IOException("Folder path could not be created")
    }
    if (!directory.isDirectory) throw java.io.IOException("Folder path is not a directory")
    return directory
  }

  private fun isWithin(candidate: File, root: File): Boolean {
    return candidate.path == root.path || candidate.path.startsWith(root.path + File.separator)
  }
}
