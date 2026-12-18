package com.hushvault.cloud

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.RandomAccessFile

private const val FOLDER_MIME = "application/vnd.google-apps.folder"
private const val SLICE_UNIT = 256 * 1024
private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()

/** One client, so every Drive and account call shares its connection pool and threads. */
val sharedHttpClient = OkHttpClient()

/**
 * Google Drive v3 with the drive.file scope. Files live in ordinary Drive folders
 * `HushVault/<vaultId>/...`. Folder and file ids are cached, and an existing file is updated by id.
 * [chunkSize] is the upload slice and must be a multiple of 256 KiB.
 */
class GoogleDriveSpace(
  override val info: SpaceInfo,
  private val vaultId: String,
  private val accessToken: () -> String,
  private val client: OkHttpClient = sharedHttpClient,
  private val baseUrl: String = "https://www.googleapis.com",
  private val chunkSize: Int = 8 * 1024 * 1024,
) : StorageSpace {
  private val folders = HashMap<String, String>()
  private val files = HashMap<String, String>()

  init {
    require(chunkSize % SLICE_UNIT == 0) { "Drive upload slices must be multiples of 256 KiB" }
  }

  override fun freeBytes(): Long {
    val quota = json(Request.Builder().url(api("/drive/v3/about", "fields" to "storageQuota")))
      .getJSONObject("storageQuota")
    // Drive omits the limit for unlimited accounts.
    return if (quota.has("limit")) quota.getString("limit").toLong() - quota.getString("usage").toLong() else Long.MAX_VALUE
  }

  override fun put(path: String, file: File, resume: UploadSession?, onProgress: (UploadSession) -> Unit) {
    val total = file.length()
    var session = resume ?: startSession(path, total).also(onProgress)
    val buffer = ByteArray(minOf(chunkSize.toLong(), total).toInt())
    RandomAccessFile(file, "r").use { source ->
      while (true) {
        val start = session.offset
        val length = minOf(buffer.size.toLong(), total - start).toInt()
        source.seek(start)
        source.readFully(buffer, 0, length)
        val request = Request.Builder()
          .url(session.url)
          .header("Content-Range", "bytes $start-${start + length - 1}/$total")
          .put(buffer.toRequestBody(null, 0, length))
        call(request).use { response ->
          when {
            response.code == 308 -> {
              val acknowledged = response.header("Range")?.substringAfter('-')?.toLong()?.plus(1) ?: 0L
              session = UploadSession(session.url, acknowledged)
            }
            response.isSuccessful -> {
              files[path] = JSONObject(response.body!!.string()).getString("id")
              return
            }
            else -> throw IOException("Drive upload failed with ${response.code}")
          }
        }
        onProgress(session)
      }
    }
  }

  override fun get(path: String, file: File, onProgress: (received: Long) -> Unit) {
    val id = fileId(path) ?: throw FileNotFoundException(path)
    call(Request.Builder().url(api("/drive/v3/files/$id", "alt" to "media"))).use { response ->
      check(response)
      val body = response.body!!
      val buffer = ByteArray(64 * 1024)
      var received = 0L
      body.byteStream().use { input ->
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
  }

  override fun delete(path: String) {
    val id = fileId(path) ?: return
    call(Request.Builder().url(api("/drive/v3/files/$id")).delete()).use { check(it) }
    files.remove(path)
  }

  override fun deleteOlderVersions(path: String) {
    val id = fileId(path) ?: return
    val revisions = json(Request.Builder().url(api("/drive/v3/files/$id/revisions", "fields" to "revisions(id)", "pageSize" to "1000")))
      .getJSONArray("revisions")
    // Drive lists oldest first, and the last one is the head, which Drive refuses to delete.
    for (i in 0 until revisions.length() - 1) {
      call(Request.Builder().url(api("/drive/v3/files/$id/revisions/${revisions.getJSONObject(i).getString("id")}")).delete()).use { check(it) }
    }
  }

  override fun vaultIds(): List<String> = child("root", "HushVault")?.let(::names).orEmpty()

  private fun names(parent: String): List<String> {
    val names = ArrayList<String>()
    var token: String? = null
    do {
      val query = buildList {
        add("q" to "'$parent' in parents and trashed=false")
        add("fields" to "nextPageToken,files(name)")
        add("pageSize" to "1000")
        token?.let { add("pageToken" to it) }
      }
      val page = json(Request.Builder().url(api("/drive/v3/files", *query.toTypedArray())))
      val files = page.getJSONArray("files")
      for (i in 0 until files.length()) names += files.getJSONObject(i).getString("name")
      token = page.optString("nextPageToken").ifEmpty { null }
    } while (token != null)
    return names
  }

  /** Returns the resumable session URL; the file is created or updated when the last slice lands. */
  private fun startSession(path: String, total: Long): UploadSession {
    val parent = folder(path.substringBeforeLast('/', ""), create = true)!!
    val id = fileId(path)
    val request = if (id == null) {
      val metadata = JSONObject().put("name", path.substringAfterLast('/')).put("parents", JSONArray().put(parent))
      Request.Builder()
        .url(api("/upload/drive/v3/files", "uploadType" to "resumable", "fields" to "id"))
        .post(metadata.toString().toRequestBody(JSON_TYPE))
    } else {
      Request.Builder()
        .url(api("/upload/drive/v3/files/$id", "uploadType" to "resumable", "fields" to "id"))
        .patch("{}".toRequestBody(JSON_TYPE))
    }
    call(request.header("X-Upload-Content-Length", total.toString())).use {
      check(it)
      return UploadSession(it.header("Location")!!, 0)
    }
  }

  private fun folder(dir: String, create: Boolean): String? {
    var parent = "root"
    var key = ""
    for (name in listOf("HushVault", vaultId) + dir.split('/').filter { it.isNotEmpty() }) {
      key += "/$name"
      parent = folders[key] ?: (child(parent, name) ?: if (create) createFolder(parent, name) else return null)
        .also { folders[key] = it }
    }
    return parent
  }

  private fun createFolder(parent: String, name: String): String {
    val metadata = JSONObject().put("name", name).put("mimeType", FOLDER_MIME).put("parents", JSONArray().put(parent))
    return json(
      Request.Builder()
        .url(api("/drive/v3/files", "fields" to "id"))
        .post(metadata.toString().toRequestBody(JSON_TYPE)),
    ).getString("id")
  }

  private fun fileId(path: String): String? {
    files[path]?.let { return it }
    val parent = folder(path.substringBeforeLast('/', ""), create = false) ?: return null
    return child(parent, path.substringAfterLast('/'))?.also { files[path] = it }
  }

  private fun child(parent: String, name: String): String? {
    val query = "name='${escape(name)}' and '$parent' in parents and trashed=false"
    val found = json(Request.Builder().url(api("/drive/v3/files", "q" to query, "fields" to "files(id)")))
      .getJSONArray("files")
    return if (found.length() == 0) null else found.getJSONObject(0).getString("id")
  }

  // Drive query strings treat ' and \ specially.
  private fun escape(value: String) = value.replace("\\", "\\\\").replace("'", "\\'")

  private fun api(path: String, vararg query: Pair<String, String>): HttpUrl =
    "$baseUrl$path".toHttpUrl().newBuilder().apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()

  private fun call(request: Request.Builder): Response =
    client.newCall(request.header("Authorization", "Bearer ${accessToken()}").build()).execute()

  private fun json(request: Request.Builder): JSONObject =
    call(request).use {
      check(it)
      JSONObject(it.body!!.string())
    }

  private fun check(response: Response) {
    if (!response.isSuccessful) throw IOException("Drive request failed with ${response.code}")
  }
}
