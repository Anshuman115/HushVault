package com.hushvault.cloud

import okhttp3.Response
import java.io.File

/** A connected storage account. [key] is `<type>:<providerAccountId>`. */
data class SpaceInfo(val key: String, val type: String, val label: String)

/** A resumable upload: the provider session URL and the bytes it has acknowledged. */
data class UploadSession(val url: String, val offset: Long)

/**
 * One provider account. Paths are relative to `HushVault/<vaultId>/` in the app's own folder,
 * for example `items/<id>.enc`. Not thread safe: callers serialize every call.
 */
interface StorageSpace {
  val info: SpaceInfo

  fun freeBytes(): Long

  /**
   * Uploads [file] to [path], replacing what is there. Continues [resume] when given.
   * [onProgress] gets the session after it is created and after every acknowledged slice
   * except the last, so it may throw to stop the upload; the session it saw can resume later.
   */
  fun put(path: String, file: File, resume: UploadSession? = null, onProgress: (UploadSession) -> Unit = {})

  /** [onProgress] gets the bytes received so far after every read, and may throw to stop the download. */
  fun get(path: String, file: File, onProgress: (received: Long) -> Unit = {})

  /** Deleting a missing path does nothing. */
  fun delete(path: String)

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
