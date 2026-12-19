package com.hushvault.cloud

import okhttp3.HttpUrl
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

const val DEFAULT_LIMIT_BYTES = 10_000_000_000L
private const val KEY_ID = "AKIATESTKEYID"
private const val SECRET = "test-signing-material"
private const val MIN_PART = 5 * 1024 * 1024

/**
 * An S3 look-alike: one bucket of objects, multipart uploads, DeleteObjects, ListObjectsV2 and ListParts with a
 * small page size. Every request must carry a valid SigV4 signature for [KEY_ID] and [SECRET], or it gets a 403.
 */
class FakeS3(val bucket: String = "vault-bucket", var pageSize: Int = 1000, val region: String = "auto") : Dispatcher() {
  private class Upload(val key: String) {
    val parts = sortedMapOf<Int, ByteArray>()
  }

  val server = MockWebServer().also { it.dispatcher = this }
  val requests = CopyOnWriteArrayList<RecordedRequest>()
  val bodies = CopyOnWriteArrayList<ByteArray>()
  val objects = sortedMapOf<String, ByteArray>()
  private val uploads = HashMap<String, Upload>()
  private val signer = SigV4(KEY_ID, SECRET, region, "s3")

  /** Requests it matches get a 500 and change nothing. */
  var fail: (RecordedRequest) -> Boolean = { false }

  /** DeleteObjects keeps the keys it matches and answers an error entry for each. */
  var refuseDelete: (key: String) -> Boolean = { false }

  private fun isDelete(request: RecordedRequest) = request.method == "POST" && "delete" in request.requestUrl!!.queryParameterNames

  fun deleteRequests() = requests.filter(::isDelete)

  /** The number of keys in each DeleteObjects request, in order. */
  fun deletedKeyCounts() = requests.indices.filter { isDelete(requests[it]) }.map { Regex("<Key>").findAll(String(bodies[it])).count() }

  fun endpoint(): HttpUrl = server.url("/")

  fun keys(limitBytes: Long = DEFAULT_LIMIT_BYTES, bucket: String = this.bucket, secret: String = SECRET) =
    S3Credential(endpoint(), region, KEY_ID, secret, bucket, limitBytes)

  /** An R2 space unless [info] says otherwise. */
  fun space(
    vaultId: String,
    credential: S3Credential = keys(),
    info: SpaceInfo = SpaceInfo("r2:account/${credential.bucket}", "r2", credential.bucket),
  ) = S3Space(info, vaultId, credential)

  /** The object at `HushVault/<vaultId>/<path>`. */
  fun file(vaultId: String, path: String): ByteArray? = objects["HushVault/$vaultId/$path"]

  @Synchronized
  override fun dispatch(request: RecordedRequest): MockResponse {
    val body = request.body.readByteArray()
    requests += request
    bodies += body
    if (fail(request)) return MockResponse().setResponseCode(500)
    val url = request.requestUrl!!
    val payload = request.getHeader("x-amz-content-sha256")!!
    val signed = mapOf("x-amz-content-sha256" to payload, "x-amz-date" to request.getHeader("x-amz-date")!!) +
      listOfNotNull(request.getHeader("Content-MD5")?.let { "content-md5" to it })
    if (payload != "UNSIGNED-PAYLOAD" || request.getHeader("Authorization") != signer.authorization(request.method!!, url, signed, payload)) {
      return error(403, "SignatureDoesNotMatch", "The request signature does not match.")
    }
    if (url.pathSegments[0] != bucket) return error(404, "NoSuchBucket", "The specified bucket does not exist.")
    val key = url.pathSegments.drop(1).joinToString("/")
    val names = url.queryParameterNames
    return when (request.method) {
      "GET" -> when {
        "list-type" in names -> listObjects(url)
        "uploadId" in names -> listParts(url, key)
        else -> objects[key]?.let { MockResponse().setBody(Buffer().write(it)) } ?: error(404, "NoSuchKey", "The specified key does not exist.")
      }
      "PUT" -> if ("uploadId" in names) {
        uploads.getValue(url.queryParameter("uploadId")!!).parts[url.queryParameter("partNumber")!!.toInt()] = body
        MockResponse().setHeader("ETag", etag(body))
      } else {
        objects[key] = body
        MockResponse()
      }
      "POST" -> if ("delete" in names) {
        deleteObjects(request.getHeader("Content-MD5"), body)
      } else if ("uploads" in names) {
        val id = "upload-${uploads.size + 1}"
        uploads[id] = Upload(key)
        xml("<InitiateMultipartUploadResult><UploadId>$id</UploadId></InitiateMultipartUploadResult>")
      } else {
        complete(url.queryParameter("uploadId")!!, String(body))
      }
      "DELETE" -> {
        objects.remove(key)
        MockResponse().setResponseCode(204)
      }
      else -> MockResponse().setResponseCode(405)
    }
  }

  private fun etag(bytes: ByteArray) = "\"${sha256Hex(bytes).take(32)}\""

  private fun deleteObjects(md5: String?, body: ByteArray): MockResponse {
    if (md5 != Base64.getEncoder().encodeToString(MessageDigest.getInstance("MD5").digest(body))) {
      return error(400, "InvalidDigest", "The Content-MD5 you specified was invalid.")
    }
    val keys = Regex("<Object><Key>(.*?)</Key></Object>").findAll(String(body)).map { it.groupValues[1] }.toList()
    if (keys.size > 1000) return error(400, "MalformedXML", "The XML you provided was not well-formed or did not validate against our published schema.")
    val refused = keys.filter(refuseDelete)
    (keys - refused.toSet()).forEach { objects.remove(it) }
    return xml("<DeleteResult>${refused.joinToString("") { "<Error><Key>$it</Key><Code>AccessDenied</Code><Message>Access Denied.</Message></Error>" }}</DeleteResult>")
  }

  private fun complete(id: String, request: String): MockResponse {
    val upload = uploads.getValue(id)
    val listed = Regex("<Part><PartNumber>(\\d+)</PartNumber><ETag>(.*?)</ETag></Part>").findAll(request).map { it.groupValues[1].toInt() to it.groupValues[2] }.toList()
    if (listed.map { it.first } != upload.parts.keys.toList() || listed.any { (n, tag) -> tag != etag(upload.parts.getValue(n)) }) {
      return error(400, "InvalidPart", "One or more of the specified parts could not be found.")
    }
    if (upload.parts.values.toList().dropLast(1).any { it.size < MIN_PART }) return error(400, "EntityTooSmall", "Your proposed upload is smaller than the minimum allowed size.")
    objects[upload.key] = upload.parts.values.fold(ByteArrayOutputStream()) { out, part -> out.apply { write(part) } }.toByteArray()
    uploads.remove(id)
    return xml("<CompleteMultipartUploadResult><Key>${upload.key}</Key></CompleteMultipartUploadResult>")
  }

  private fun listObjects(url: HttpUrl): MockResponse {
    val prefix = url.queryParameter("prefix").orEmpty()
    val delimiter = url.queryParameter("delimiter")
    val entries = objects.keys.filter { it.startsWith(prefix) }.map { key ->
      val rest = key.removePrefix(prefix)
      if (delimiter != null && delimiter in rest) prefix + rest.substringBefore(delimiter) + delimiter else key
    }.distinct()
    val after = url.queryParameter("continuation-token")?.removePrefix("after:")
    val limit = minOf(pageSize, url.queryParameter("max-keys")?.toInt() ?: pageSize)
    val page = entries.filter { after == null || it > after }.take(limit)
    val truncated = entries.count { after == null || it > after } > page.size
    val items = page.joinToString("") {
      if (it in objects) "<Contents><Key>$it</Key><Size>${objects.getValue(it).size}</Size></Contents>" else "<CommonPrefixes><Prefix>$it</Prefix></CommonPrefixes>"
    }
    val next = if (truncated) "<NextContinuationToken>after:${page.last()}</NextContinuationToken>" else ""
    return xml("<ListBucketResult><Name>$bucket</Name><Prefix>$prefix</Prefix><IsTruncated>$truncated</IsTruncated>$next$items</ListBucketResult>")
  }

  private fun listParts(url: HttpUrl, key: String): MockResponse {
    val upload = uploads[url.queryParameter("uploadId")]?.takeIf { it.key == key } ?: return error(404, "NoSuchUpload", "The specified upload does not exist.")
    val after = url.queryParameter("part-number-marker")?.toInt() ?: 0
    val remaining = upload.parts.filterKeys { it > after }
    val page = remaining.entries.take(pageSize)
    val truncated = remaining.size > page.size
    val next = if (truncated) "<NextPartNumberMarker>${page.last().key}</NextPartNumberMarker>" else ""
    val items = page.joinToString("") { "<Part><PartNumber>${it.key}</PartNumber><ETag>${etag(it.value).replace("\"", "&quot;")}</ETag><Size>${it.value.size}</Size></Part>" }
    return xml("<ListPartsResult><IsTruncated>$truncated</IsTruncated>$next$items</ListPartsResult>")
  }

  private fun xml(text: String) = MockResponse().setBody("<?xml version=\"1.0\" encoding=\"UTF-8\"?>$text")

  private fun error(status: Int, code: String, message: String) =
    MockResponse().setResponseCode(status).setBody("<?xml version=\"1.0\" encoding=\"UTF-8\"?><Error><Code>$code</Code><Message>$message</Message></Error>")
}
