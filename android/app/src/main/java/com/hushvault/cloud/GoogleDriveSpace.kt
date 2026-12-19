package com.hushvault.cloud

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.RandomAccessFile
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

private const val FOLDER_MIME = "application/vnd.google-apps.folder"
private const val SLICE_UNIT = 256 * 1024
private const val DELETE_PARALLEL = 4

// Drive recommends multipart uploads for files of 5 MB or less.
private const val MULTIPART_MAX = 5_000_000
private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()
private val BINARY = "application/octet-stream".toMediaType()
private val RELATED = "multipart/related".toMediaType()

/** One client, so every Drive and account call shares its connection pool and threads. */
val sharedHttpClient = OkHttpClient()

/**
 * Google Drive v3 with the drive.file scope. Files live in ordinary Drive folders
 * `HushVault/<vaultId>/...`. Folder and file ids are cached, and an existing file is updated by id.
 * [chunkSize] is the upload slice and must be a multiple of 256 KiB. A file of at most one slice (and 5 MB)
 * is sent in one multipart request; a larger one in a resumable session. Safe for concurrent calls.
 */
class GoogleDriveSpace(
  override val info: SpaceInfo,
  private val vaultId: String,
  private val accessToken: () -> String,
  private val client: OkHttpClient = sharedHttpClient,
  private val baseUrl: String = "https://www.googleapis.com",
  private val chunkSize: Int = 8 * 1024 * 1024,
) : StorageSpace {
  // Read and written only by the synchronized [folder], so two uploads never create the same folder twice.
  private val folders = HashMap<String, String>()
  private val files = ConcurrentHashMap<String, String>()

  init {
    require(chunkSize % SLICE_UNIT == 0) { "Drive upload slices must be multiples of 256 KiB" }
  }

  override fun freeBytes(): Long {
    val quota = json(Request.Builder().url(api("/drive/v3/about", "fields" to "storageQuota")))
      .getJSONObject("storageQuota")
    // Drive omits the limit for unlimited accounts.
    return if (quota.has("limit")) quota.getString("limit").toLong() - quota.getString("usage").toLong() else Long.MAX_VALUE
  }

  override fun put(path: String, file: File, resume: UploadSession?, isNew: Boolean, onProgress: (UploadSession) -> Unit) {
    val total = file.length()
    if (resume == null && total <= minOf(chunkSize, MULTIPART_MAX)) {
      putOnce(path, file, isNew)
      return
    }
    var session = resume ?: startSession(path, total, isNew).also(onProgress)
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
      response.saveTo(file, onProgress)
    }
  }

  override fun delete(paths: List<String>): Map<String, IOException> {
    val workers = Executors.newFixedThreadPool(DELETE_PARALLEL)
    try {
      val outcomes = workers.invokeAll(paths.map { path -> Callable { runCatching { deleteOne(path) } } })
      val failures = LinkedHashMap<String, IOException>()
      for ((path, outcome) in paths.zip(outcomes)) {
        val error = outcome.get().exceptionOrNull() ?: continue
        if (error !is IOException) throw error
        failures[path] = error
      }
      return failures
    } finally {
      workers.shutdown()
    }
  }

  private fun deleteOne(path: String) {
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

  /** Sends metadata and bytes in one request, creating the file or updating it by id. */
  private fun putOnce(path: String, file: File, isNew: Boolean) {
    val request = uploadRequest(path, isNew, "multipart") { metadata ->
      MultipartBody.Builder().setType(RELATED).addPart(metadata).addPart(file.asRequestBody(BINARY)).build()
    }
    call(request).use {
      check(it)
      files[path] = JSONObject(it.body!!.string()).getString("id")
    }
  }

  /** Returns the resumable session URL; the file is created or updated when the last slice lands. */
  private fun startSession(path: String, total: Long, isNew: Boolean): UploadSession {
    val request = uploadRequest(path, isNew, "resumable") { it }.header("X-Upload-Content-Length", total.toString())
    call(request).use {
      check(it)
      return UploadSession(it.header("Location")!!, 0)
    }
  }

  /**
   * A create request for [path], or an update by id when the file exists; [isNew] skips the lookup.
   * [body] builds the request body around the JSON metadata.
   */
  private fun uploadRequest(path: String, isNew: Boolean, uploadType: String, body: (metadata: RequestBody) -> RequestBody): Request.Builder {
    val id = if (isNew) null else fileId(path)
    val metadata = JSONObject()
    if (id == null) {
      val parent = folder(path.substringBeforeLast('/', ""), create = true)!!
      metadata.put("name", path.substringAfterLast('/')).put("parents", JSONArray().put(parent))
    }
    val request = Request.Builder().url(api("/upload/drive/v3/files" + (id?.let { "/$it" } ?: ""), "uploadType" to uploadType, "fields" to "id"))
    val content = body(metadata.toString().toRequestBody(JSON_TYPE))
    return if (id == null) request.post(content) else request.patch(content)
  }

  @Synchronized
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
