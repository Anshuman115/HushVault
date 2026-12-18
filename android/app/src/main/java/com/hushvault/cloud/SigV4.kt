package com.hushvault.cloud

import okhttp3.HttpUrl
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** AWS Signature Version 4 for one [region] and [service], which is all an S3 compatible store needs. */
class SigV4(
  private val accessKeyId: String,
  private val secretAccessKey: String,
  private val region: String,
  private val service: String,
) {
  /**
   * The `Authorization` header value for a request. [headers] are the headers to sign besides `host`,
   * with lowercase names, and must include `x-amz-date` (`yyyyMMdd'T'HHmmss'Z'`).
   */
  fun authorization(method: String, url: HttpUrl, headers: Map<String, String>, payloadHash: String): String {
    val date = headers.getValue("x-amz-date")
    val scope = "${date.substringBefore('T')}/$region/$service/aws4_request"
    val signed = (headers + ("host" to host(url))).toSortedMap()
    val signedNames = signed.keys.joinToString(";")
    val canonical = listOf(
      method,
      "/" + url.pathSegments.joinToString("/") { rfc3986(it) },
      canonicalQuery(url),
      signed.entries.joinToString("") { "${it.key}:${it.value.trim()}\n" },
      signedNames,
      payloadHash,
    ).joinToString("\n")
    val toSign = "AWS4-HMAC-SHA256\n$date\n$scope\n${hex(MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray()))}"
    var key = "AWS4$secretAccessKey".toByteArray()
    for (part in scope.split('/')) key = hmac(key, part)
    return "AWS4-HMAC-SHA256 Credential=$accessKeyId/$scope, SignedHeaders=$signedNames, Signature=${hex(hmac(key, toSign))}"
  }

  private fun host(url: HttpUrl) = if (url.port == HttpUrl.defaultPort(url.scheme)) url.host else "${url.host}:${url.port}"

  /** The query exactly as sent, sorted: [url] must have been built with [addRfc3986Query]. */
  internal fun canonicalQuery(url: HttpUrl) =
    url.encodedQuery.orEmpty().split('&').filter { it.isNotEmpty() }
      .map { it.substringBefore('=') to it.substringAfter('=', "") }
      .sortedWith(compareBy({ it.first }, { it.second }))
      .joinToString("&") { "${it.first}=${it.second}" }

  private fun hmac(key: ByteArray, data: String): ByteArray =
    Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }.doFinal(data.toByteArray())

  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
}

/** RFC 3986: everything except unreserved characters is percent-encoded, byte by byte. */
internal fun rfc3986(value: String) = buildString {
  for (byte in value.toByteArray()) {
    val c = (byte.toInt() and 0xff).toChar()
    if (c in 'A'..'Z' || c in 'a'..'z' || c in '0'..'9' || c in "-_.~") append(c) else append("%%%02X".format(byte))
  }
}

/** Adds a query parameter in the encoding [SigV4] signs, so the bytes sent are the bytes signed. */
internal fun HttpUrl.Builder.addRfc3986Query(name: String, value: String) =
  addEncodedQueryParameter(rfc3986(name), rfc3986(value))
