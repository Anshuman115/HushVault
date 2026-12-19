package com.hushvault.cloud

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import org.w3c.dom.Element
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.RandomAccessFile
import java.net.UnknownHostException
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Base64
import javax.xml.parsers.DocumentBuilderFactory

private const val PART_BYTES = 8 * 1024 * 1024
private const val DELETE_BATCH = 1000 // DeleteObjects takes at most 1000 keys.
private const val UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD"
private const val ROOT = "HushVault/"
private val BINARY = "application/octet-stream".toMediaType()
private val XML = "application/xml".toMediaType()
private val AMZ_DATE = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)

/** What it takes to reach one bucket, kept as the JSON credential of the space in `SpaceStore`. */
data class R2Credential(
  val accountId: String,
  val accessKeyId: String,
  val secretAccessKey: String,
  val bucket: String,
  val limitBytes: Long,
) {
  fun toS3() = S3Credential("https://$accountId.r2.cloudflarestorage.com".toHttpUrl(), "auto", accessKeyId, secretAccessKey, bucket, limitBytes)

  fun toJson(): String = JSONObject()
    .put("accountId", accountId)
    .put("accessKeyId", accessKeyId)
    .put("secretAccessKey", secretAccessKey)
    .put("bucket", bucket)
    .put("limitBytes", limitBytes)
    .toString()

  // The generated toString would print the secret into any log line that mentions the credential.
  override fun toString() = "R2Credential($accountId/$bucket)"

  companion object {
    fun fromJson(json: String): R2Credential = JSONObject(json).let {
      R2Credential(it.getString("accountId"), it.getString("accessKeyId"), it.getString("secretAccessKey"), it.getString("bucket"), it.getLong("limitBytes"))
    }
  }
}

fun r2SpaceInfo(credential: R2Credential) = SpaceInfo("r2:${credential.accountId}/${credential.bucket}", "r2", credential.bucket)

/** What it takes to reach one bucket of an S3-compatible provider, as the JSON credential of an `s3` space. */
data class S3Credential(
  val endpoint: HttpUrl,
  val region: String,
  val accessKeyId: String,
  val secretAccessKey: String,
  val bucket: String,
  val limitBytes: Long,
) {
  fun toJson(): String = JSONObject()
    .put("endpoint", endpoint.toString())
    .put("region", region)
    .put("accessKeyId", accessKeyId)
    .put("secretAccessKey", secretAccessKey)
    .put("bucket", bucket)
    .put("limitBytes", limitBytes)
    .toString()

  // The generated toString would print the secret into any log line that mentions the credential.
  override fun toString() = "S3Credential(${endpoint.host}/$bucket)"

  companion object {
    fun fromJson(json: String): S3Credential = JSONObject(json).let {
      S3Credential(it.getString("endpoint").toHttpUrl(), it.getString("region"), it.getString("accessKeyId"), it.getString("secretAccessKey"), it.getString("bucket"), it.getLong("limitBytes"))
    }
  }
}

fun s3SpaceInfo(credential: S3Credential) = SpaceInfo("s3:${credential.endpoint.host}/${credential.bucket}", "s3", credential.bucket)

/** An endpoint typed by the user; the keys and every object travel over it, so only https is accepted. */
fun httpsEndpoint(text: String): HttpUrl {
  val url = text.trim().toHttpUrlOrNull()
  if (url == null || url.scheme != "https") throw IOException("The endpoint must start with https://")
  return url
}

/** The way to reach this `r2` or `s3` space; an R2 record keeps its original JSON and its endpoint and region follow from the account id. */
fun SpaceRecord.s3Credential(): S3Credential = when (info.type) {
  "r2" -> R2Credential.fromJson(credential).toS3()
  "s3" -> S3Credential.fromJson(credential)
  else -> error("Space ${info.key} is not S3 storage")
}

/** The size limit of an `r2` or `s3` space; null for any other space. */
val SpaceRecord.limitBytes: Long?
  get() = if (info.type == "r2" || info.type == "s3") s3Credential().limitBytes else null

/** This `r2` or `s3` space with a new size limit and the same keys. */
fun SpaceRecord.withLimit(limitBytes: Long) = copy(
  credential = if (info.type == "r2") R2Credential.fromJson(credential).copy(limitBytes = limitBytes).toJson()
  else S3Credential.fromJson(credential).copy(limitBytes = limitBytes).toJson(),
)

/**
 * A bucket on Cloudflare R2 or any S3-compatible provider, over the S3 API signed with [SigV4], path style,
 * unsigned payloads. Objects live at `HushVault/<vaultId>/...`. Files up to one part are one PUT; larger ones are a multipart
 * upload in fixed 8 MiB parts (S3 needs at least 5 MiB except for the last), whose upload id is the
 * [UploadSession.url] and whose offset is the bytes of the parts that landed.
 */
class S3Space(
  override val info: SpaceInfo,
  private val vaultId: String,
  private val credential: S3Credential,
  private val client: OkHttpClient = sharedHttpClient,
) : StorageSpace {
  private val signer = SigV4(credential.accessKeyId, credential.secretAccessKey, credential.region, "s3")
  private val isR2 = info.type == "r2"

  /** One signed request that fails with a message the user can act on when the keys or the bucket are wrong. */
  fun verify() {
    // A wrong account id or endpoint is a host name that does not exist.
    val response = try {
      call("GET", null, listOf("list-type" to "2", "max-keys" to "1"))
    } catch (_: UnknownHostException) {
      throw IOException(if (isR2) "Check the Account ID." else "Check the endpoint.")
    }
    val bucket = credential.bucket
    response.use {
      when {
        it.isSuccessful -> Unit
        it.code == 401 -> throw IOException(if (isR2) "Cloudflare rejected these keys." else "The provider rejected these keys.")
        // A token limited to one bucket gets 403 for a bucket it does not cover, whether or not that bucket exists.
        it.code == 403 -> throw IOException(
          if (isR2) "Cloudflare refused access. Check the keys and that the token covers bucket $bucket."
          else "The provider refused access. Check the keys and that they cover bucket $bucket.",
        )
        it.code == 404 -> throw IOException("Bucket $bucket was not found.")
        else -> throw IOException("${if (isR2) "Cloudflare" else "The provider"} answered with status ${it.code}.")
      }
    }
  }

  override fun freeBytes(): Long {
    val used = pages(null, listOf("list-type" to "2", "prefix" to ROOT), "continuation-token", "NextContinuationToken")
      .sumOf { page -> page.records("Contents").sumOf { it.text("Size").toLong() } }
    return maxOf(0, credential.limitBytes - used)
  }

  override fun put(path: String, file: File, resume: UploadSession?, isNew: Boolean, onProgress: (UploadSession) -> Unit) {
    val key = objectKey(path)
    val total = file.length()
    if (total <= PART_BYTES) {
      call("PUT", key, body = file.asRequestBody(BINARY)).use { check(it) }
      return
    }
    val upload = resume ?: UploadSession(startUpload(key), 0).also(onProgress)
    val etags = if (resume == null) mutableListOf<String>() else completedParts(key, upload)
    val buffer = ByteArray(PART_BYTES)
    var offset = upload.offset
    RandomAccessFile(file, "r").use { source ->
      while (offset < total) {
        val length = minOf(PART_BYTES.toLong(), total - offset).toInt()
        source.seek(offset)
        source.readFully(buffer, 0, length)
        val query = listOf("partNumber" to "${etags.size + 1}", "uploadId" to upload.url)
        etags += call("PUT", key, query, buffer.toRequestBody(BINARY, 0, length)).use {
          check(it)
          it.header("ETag")!!
        }
        offset += length
        if (offset < total) onProgress(UploadSession(upload.url, offset))
      }
    }
    val parts = etags.withIndex().joinToString("") { (i, etag) -> "<Part><PartNumber>${i + 1}</PartNumber><ETag>$etag</ETag></Part>" }
    val body = "<CompleteMultipartUpload>$parts</CompleteMultipartUpload>".toRequestBody(XML)
    call("POST", key, listOf("uploadId" to upload.url), body).use { check(it) }
  }

  override fun get(path: String, file: File, onProgress: (received: Long) -> Unit) {
    call("GET", objectKey(path)).use { response ->
      if (response.code == 404) throw FileNotFoundException(path)
      check(response)
      response.saveTo(file, onProgress)
    }
  }

  // S3 reports a missing key as deleted. A request that fails as a whole fails every path in it.
  override fun delete(paths: List<String>): Map<String, IOException> {
    val failures = LinkedHashMap<String, IOException>()
    for (batch in paths.chunked(DELETE_BATCH)) {
      try {
        failures += deleteBatch(batch)
      } catch (e: IOException) {
        batch.forEach { failures[it] = e }
      }
    }
    return failures
  }

  // An overwritten object leaves no earlier version unless bucket versioning is on, and HushVault never turns it on.
  override fun deleteOlderVersions(path: String) = Unit

  override fun vaultIds(): List<String> =
    pages(null, listOf("list-type" to "2", "prefix" to ROOT, "delimiter" to "/"), "continuation-token", "NextContinuationToken")
      .flatMap { it.records("CommonPrefixes") }
      .map { it.text("Prefix").removePrefix(ROOT).removeSuffix("/") }

  private fun objectKey(path: String) = "$ROOT$vaultId/$path"

  /** One DeleteObjects request; S3 insists on a Content-MD5 of the body. Returns the paths the answer lists as errors. */
  private fun deleteBatch(paths: List<String>): Map<String, IOException> {
    val byKey = paths.associateBy(::objectKey)
    val objects = byKey.keys.joinToString("") { "<Object><Key>$it</Key></Object>" }
    val body = "<Delete><Quiet>true</Quiet>$objects</Delete>".toByteArray()
    val md5 = Base64.getEncoder().encodeToString(MessageDigest.getInstance("MD5").digest(body))
    val answer = call("POST", null, listOf("delete" to ""), body.toRequestBody(XML), mapOf("content-md5" to md5)).use {
      check(it)
      xml(it)
    }
    return answer.records("Error").associate {
      byKey.getValue(it.text("Key")) to IOException("The storage could not delete the object (${it.text("Code")}: ${it.text("Message")})")
    }
  }

  private fun startUpload(key: String): String =
    call("POST", key, listOf("uploads" to ""), ByteArray(0).toRequestBody()).use {
      check(it)
      xml(it).text("UploadId")
    }

  /** The ETags of the parts that landed before [upload]'s offset, in order. */
  private fun completedParts(key: String, upload: UploadSession): MutableList<String> {
    val parts = pages(key, listOf("uploadId" to upload.url), "part-number-marker", "NextPartNumberMarker")
      .flatMap { it.records("Part") }
      .associate { it.text("PartNumber").toInt() to it.text("ETag") }
    return MutableList((upload.offset / PART_BYTES).toInt()) { parts.getValue(it + 1) }
  }

  /** Every page of a listing: S3 hands back the [next] element while the listing is truncated and wants it as [marker]. */
  private fun pages(key: String?, query: List<Pair<String, String>>, marker: String, next: String): List<Element> {
    val pages = ArrayList<Element>()
    var token: String? = null
    do {
      val page = call("GET", key, query + listOfNotNull(token?.let { marker to it })).use {
        check(it)
        xml(it)
      }
      pages += page
      token = if (page.text("IsTruncated") == "true") page.text(next) else null
    } while (token != null)
    return pages
  }

  /** [extraHeaders] have lowercase names and are signed with the request. */
  private fun call(
    method: String,
    key: String?,
    query: List<Pair<String, String>> = emptyList(),
    body: RequestBody? = null,
    extraHeaders: Map<String, String> = emptyMap(),
  ): Response {
    val url = credential.endpoint.newBuilder().addPathSegment(credential.bucket).apply {
      key?.let { addPathSegments(it) }
      query.forEach { (name, value) -> addRfc3986Query(name, value) }
    }.build()
    val headers = extraHeaders + mapOf("x-amz-content-sha256" to UNSIGNED_PAYLOAD, "x-amz-date" to AMZ_DATE.format(Instant.now()))
    val request = Request.Builder().url(url).method(method, body).apply {
      headers.forEach { (name, value) -> header(name, value) }
      header("Authorization", signer.authorization(method, url, headers, UNSIGNED_PAYLOAD))
    }.build()
    return client.newCall(request).execute()
  }

  private fun check(response: Response) {
    if (response.isSuccessful) return
    val error = response.body!!.string()
    val detail = listOf("Code", "Message")
      .mapNotNull { Regex("<$it>(.*?)</$it>").find(error)?.groupValues?.get(1) }
      .joinToString(": ")
    throw IOException("Storage request failed with ${response.code}" + if (detail.isEmpty()) "" else " ($detail)")
  }

  private fun xml(response: Response): Element =
    DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(response.body!!.byteStream()).documentElement

  private fun Element.records(tag: String): List<Element> = getElementsByTagName(tag).let { nodes -> List(nodes.length) { nodes.item(it) as Element } }

  private fun Element.text(tag: String): String = getElementsByTagName(tag).item(0).textContent
}
