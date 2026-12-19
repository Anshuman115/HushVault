package com.hushvault.cloud

import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.CopyOnWriteArrayList

/** A Drive v3 look-alike: folders and files by id, resumable and multipart uploads, quota, list, media download, delete. */
class FakeDrive(var limit: Long?, var usage: Long = 0) : Dispatcher() {
  class Node(val id: String, val name: String, val parent: String, val folder: Boolean) {
    val bytes = ByteArrayOutputStream()

    /** One id per write of the file, oldest first. */
    val revisions = ArrayList<String>()
  }

  private class Session(val target: Node?, val name: String, val parent: String, val total: Long) {
    val received = ByteArrayOutputStream()
  }

  val server = MockWebServer().also { it.dispatcher = this }
  val requests = CopyOnWriteArrayList<RecordedRequest>()
  val bodies = CopyOnWriteArrayList<ByteArray>()
  val nodes = HashMap<String, Node>()
  private val sessions = HashMap<String, Session>()
  private var counter = 0

  /** Requests it matches get a 500 and change nothing. */
  var fail: (RecordedRequest, ByteArray) -> Boolean = { _, _ -> false }

  fun baseUrl() = server.url("/").toString().trimEnd('/')

  /** Files by path below `HushVault/<vaultId>/`, for example `items/abc.enc`. */
  fun file(vaultId: String, path: String): Node? {
    var parent = "root"
    val names = listOf("HushVault", vaultId) + path.split('/')
    for ((i, name) in names.withIndex()) {
      parent = nodes.values.firstOrNull { it.parent == parent && it.name == name && it.folder == (i < names.size - 1) }?.id
        ?: return null
    }
    return nodes[parent]
  }

  fun sessionRequests() = requests.filter { it.method == "PUT" }

  fun multipartRequests() = requests.filter { it.requestUrl!!.queryParameter("uploadType") == "multipart" }

  @Synchronized
  override fun dispatch(request: RecordedRequest): MockResponse {
    requests += request
    val body = request.body.clone().readByteArray()
    bodies += body
    if (fail(request, body)) return MockResponse().setResponseCode(500)
    val path = request.requestUrl!!.encodedPath
    val query = request.requestUrl!!
    return when {
      path == "/drive/v3/about" -> json(
        JSONObject().put(
          "storageQuota",
          JSONObject().apply {
            limit?.let { put("limit", it.toString()) }
            put("usage", usage.toString())
          },
        ),
      )
      path == "/drive/v3/files" && request.method == "GET" -> list(query.queryParameter("q")!!)
      path == "/drive/v3/files" && request.method == "POST" -> {
        val meta = JSONObject(String(body))
        json(JSONObject().put("id", add(meta.getString("name"), meta.getJSONArray("parents").getString(0), true).id))
      }
      path.startsWith("/upload/drive/v3/files") && query.queryParameter("uploadType") == "multipart" -> multipart(request, body)
      path.startsWith("/upload/drive/v3/files") -> {
        val meta = if (body.isEmpty()) JSONObject() else JSONObject(String(body))
        val target = path.removePrefix("/upload/drive/v3/files").removePrefix("/").ifEmpty { null }?.let { nodes[it] }
        val id = "session-${++counter}"
        sessions[id] = Session(
          target,
          meta.optString("name"),
          meta.optJSONArray("parents")?.getString(0) ?: "",
          request.getHeader("X-Upload-Content-Length")!!.toLong(),
        )
        MockResponse().setHeader("Location", server.url("/session/$id").toString())
      }
      path.startsWith("/session/") -> upload(sessions.getValue(path.removePrefix("/session/")), request, body)
      path.endsWith("/revisions") && request.method == "GET" -> {
        val node = nodes.getValue(path.removeSuffix("/revisions").substringAfterLast('/'))
        json(JSONObject().put("revisions", JSONArray(node.revisions.map { JSONObject().put("id", it) })))
      }
      path.contains("/revisions/") && request.method == "DELETE" -> {
        val node = nodes.getValue(path.substringBefore("/revisions/").substringAfterLast('/'))
        val revision = path.substringAfterLast('/')
        // Drive refuses to delete the head revision.
        if (revision == node.revisions.last()) {
          MockResponse().setResponseCode(403)
        } else {
          node.revisions.remove(revision)
          MockResponse().setResponseCode(204)
        }
      }
      path.startsWith("/drive/v3/files/") && request.method == "GET" ->
        MockResponse().setBody(Buffer().write(nodes.getValue(path.substringAfterLast('/')).bytes.toByteArray()))
      path.startsWith("/drive/v3/files/") && request.method == "DELETE" -> {
        nodes.remove(path.substringAfterLast('/'))
        MockResponse().setResponseCode(204)
      }
      else -> MockResponse().setResponseCode(404)
    }
  }

  private fun add(name: String, parent: String, folder: Boolean) =
    Node("id-${++counter}", name, parent, folder).also { nodes[it.id] = it }

  private fun json(json: JSONObject) = MockResponse().setBody(json.toString())

  private fun list(q: String): MockResponse {
    val name = Regex("name='((?:\\\\.|[^'\\\\])*)' and").find(q)?.groupValues?.get(1)?.replace(Regex("\\\\(.)"), "$1")
    val parent = Regex("'([^']*)' in parents and trashed=false$").find(q)!!.groupValues[1]
    val found = nodes.values.filter { it.parent == parent && (name == null || it.name == name) }
    return json(JSONObject().put("files", JSONArray(found.map { JSONObject().put("id", it.id).put("name", it.name) })))
  }

  /** One request with the JSON metadata and the bytes: creates the file, or updates the one the path names. */
  private fun multipart(request: RecordedRequest, body: ByteArray): MockResponse {
    val type = request.getHeader("Content-Type")!!
    check(type.startsWith("multipart/related; boundary=")) { type }
    // ISO-8859-1 maps every byte to one char, so the binary part survives the split.
    val parts = String(body, Charsets.ISO_8859_1).split("--" + type.substringAfter("boundary="))
    val (metadata, media) = listOf(parts[1], parts[2]).map { it.substringAfter("\r\n\r\n").removeSuffix("\r\n") }
    val meta = JSONObject(metadata)
    val target = request.requestUrl!!.encodedPath.removePrefix("/upload/drive/v3/files").removePrefix("/").ifEmpty { null }?.let { nodes[it] }
    val node = target ?: add(meta.getString("name"), meta.getJSONArray("parents").getString(0), false)
    node.bytes.reset()
    node.bytes.write(media.toByteArray(Charsets.ISO_8859_1))
    node.revisions += "rev-${++counter}"
    return json(JSONObject().put("id", node.id))
  }

  private fun upload(session: Session, request: RecordedRequest, body: ByteArray): MockResponse {
    val range = Regex("bytes (\\d+)-(\\d+)/(\\d+)").matchEntire(request.getHeader("Content-Range")!!)!!.groupValues
    if (range[1].toInt() != session.received.size() || range[3].toLong() != session.total) return MockResponse().setResponseCode(400)
    session.received.write(body)
    if (session.received.size().toLong() < session.total) {
      return MockResponse().setResponseCode(308).setHeader("Range", "bytes=0-${session.received.size() - 1}")
    }
    val node = session.target ?: add(session.name, session.parent, false)
    node.bytes.reset()
    node.bytes.write(session.received.toByteArray())
    node.revisions += "rev-${++counter}"
    return json(JSONObject().put("id", node.id))
  }
}
