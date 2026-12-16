package com.hushvault.backup

import android.content.Context
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.util.UUID
import kotlinx.coroutines.CancellationException

/** Copies queued ciphertext and snapshots into one app-private folder. */
class FolderBackupTransport(
  context: Context,
  private val connectionId: String,
) : BackupTransport {
  private val appContext = context.applicationContext
  private var root: File? = null
  @Volatile private var cancelled = false

  override suspend fun acquireNonInteractive(connectionId: String): Boolean {
    if (connectionId != this.connectionId) {
      throw BackupConfigurationRequiredException("Folder connection changed")
    }
    root = FolderBackupConfig.directoryFor(appContext, connectionId)
    cancelled = false
    return true
  }

  override suspend fun put(key: String, file: File) {
    val destinationRoot = root
        ?: throw BackupConfigurationRequiredException("Folder destination is not configured")
    if (cancelled) throw CancellationException("Folder backup cancelled")
    if (!file.isFile) throw IOException("Encrypted file is unavailable")

    val target = resolveKey(destinationRoot, key)
    val parent = target.parentFile ?: throw IOException("Folder target has no parent")
    if (!parent.exists() && !parent.mkdirs() && !parent.isDirectory) {
      throw IOException("Folder target directory could not be created")
    }
    val temporary = File(parent, ".${target.name}.${UUID.randomUUID()}.tmp")
    try {
      FileInputStream(file).use { input ->
        FileOutputStream(temporary).use { output ->
          val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
          while (true) {
            if (cancelled) throw CancellationException("Folder backup cancelled")
            val count = input.read(buffer)
            if (count < 0) break
            output.write(buffer, 0, count)
          }
          output.fd.sync()
        }
      }
      if (cancelled) throw CancellationException("Folder backup cancelled")
      moveAtomically(temporary, target)
    } finally {
      if (temporary.exists()) temporary.delete()
    }
  }

  override fun cancel() {
    cancelled = true
  }

  private fun resolveKey(root: File, key: String): File {
    if (key.isBlank() || key.length > 256 || key.startsWith("/") ||
        key.contains("\\") || key.any { it.code < 0x20 || it.code == 0x7f }) {
      throw IllegalArgumentException("Unsafe encrypted folder key")
    }
    val segments = key.split('/')
    if (segments.any { it.isEmpty() || it == "." || it == ".." ||
          !KEY_SEGMENT.matches(it) }) {
      throw IllegalArgumentException("Unsafe encrypted folder key")
    }
    val target = File(root, key).canonicalFile
    if (!isWithin(target, root)) throw IllegalArgumentException("Unsafe encrypted folder key")
    return target
  }

  private fun moveAtomically(source: File, target: File) {
    try {
      Files.move(source.toPath(), target.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
    } catch (error: AtomicMoveNotSupportedException) {
      throw IOException("Folder storage does not support atomic replacement", error)
    }
  }

  private fun isWithin(candidate: File, root: File): Boolean {
    return candidate.path == root.path || candidate.path.startsWith(root.path + File.separator)
  }

  companion object {
    private val KEY_SEGMENT = Regex("^[A-Za-z0-9_-]{1,128}$")
  }
}
