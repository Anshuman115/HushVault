package com.hushvault.cloud

import okhttp3.Response
import java.io.File
import java.io.IOException

/** A connected storage account. [key] is `<type>:<providerAccountId>`. */
data class SpaceInfo(val key: String, val type: String, val label: String)

/** A resumable upload: the provider session URL and the bytes it has acknowledged. */
data class UploadSession(val url: String, val offset: Long)

/**
 * One provider account. Paths are relative to `HushVault/<vaultId>/` in the app's own folder,
 * for example `items/<id>.enc`. Calls may overlap: the engine puts up to three items at once.
 */
interface StorageSpace {
  val info: SpaceInfo

  fun freeBytes(): Long

  /**
   * Uploads [file] to [path], replacing what is there. Continues [resume] when given. [isNew] says nothing is at
   * [path] yet, so a provider that must look a file up to replace it can skip the lookup.
   * A file that fits in one slice is sent in one request and [onProgress] is not called. Otherwise [onProgress]
   * gets the session after it is created and after every acknowledged slice except the last, so it may throw
   * to stop the upload; the session it saw can resume later.
   */
  fun put(path: String, file: File, resume: UploadSession? = null, isNew: Boolean = false, onProgress: (UploadSession) -> Unit = {})

  /** [onProgress] gets the bytes received so far after every read, and may throw to stop the download. */
  fun get(path: String, file: File, onProgress: (received: Long) -> Unit = {})

  /**
   * Deletes [paths], several at a time. A missing path is not a failure. Returns the error of every path that
   * could not be deleted; the others are gone.
   */
  fun delete(paths: List<String>): Map<String, IOException>

  /** Deletes the provider's kept earlier versions of the file at [path], leaving its current content. A missing path does nothing. */
  fun deleteOlderVersions(path: String)

  /** Names of the folders under `HushVault/` in this account, whichever vault the space was opened for. */
  fun vaultIds(): List<String>
}

/** Streams the body into [file]; [onProgress] gets the bytes received so far after every read and may throw to stop. */
fun Response.saveTo(file: File, onProgress: (received: Long) -> Unit) {
  val buffer = ByteArray(64 * 1024)
  var received = 0L
  body!!.byteStream().use { input ->
    file.outputStream().use { output ->
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        output.write(buffer, 0, read)
        received += read
        onProgress(received)
      }
    }
  }
}
