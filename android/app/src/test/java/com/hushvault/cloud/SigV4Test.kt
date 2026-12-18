package com.hushvault.cloud

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.assertEquals
import org.junit.Test

/** The expected signatures are the ones AWS publishes in its SigV4 test suite and in the S3 documentation. */
class SigV4Test {
  private val suite = SigV4("AKIDEXAMPLE", "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", "us-east-1", "service")
  private val s3 = SigV4("AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1", "s3")
  private val empty = sha256Hex(ByteArray(0))

  private fun suiteHeader(signature: String) =
    "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=$signature"

  private fun s3Header(signedHeaders: String, signature: String) =
    "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=$signedHeaders, Signature=$signature"

  private val suiteDate = mapOf("x-amz-date" to "20150830T123600Z")

  @Test
  fun getVanilla() {
    val header = suite.authorization("GET", "https://example.amazonaws.com/".toHttpUrl(), suiteDate, empty)
    assertEquals(suiteHeader("5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31"), header)
  }

  @Test
  fun getVanillaQueryOrderKeyCase() {
    val header = suite.authorization("GET", "https://example.amazonaws.com/?Param2=value2&Param1=value1".toHttpUrl(), suiteDate, empty)
    assertEquals(suiteHeader("b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500"), header)
  }

  @Test
  fun postVanilla() {
    val header = suite.authorization("POST", "https://example.amazonaws.com/".toHttpUrl(), suiteDate, empty)
    assertEquals(suiteHeader("5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b"), header)
  }

  @Test
  fun s3GetObjectWithRange() {
    val headers = mapOf("range" to "bytes=0-9", "x-amz-content-sha256" to empty, "x-amz-date" to "20130524T000000Z")
    val header = s3.authorization("GET", "https://examplebucket.s3.amazonaws.com/test.txt".toHttpUrl(), headers, empty)
    assertEquals(s3Header("host;range;x-amz-content-sha256;x-amz-date", "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"), header)
  }

  @Test
  fun s3ListObjectsWithQuery() {
    val headers = mapOf("x-amz-content-sha256" to empty, "x-amz-date" to "20130524T000000Z")
    val header = s3.authorization("GET", "https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J".toHttpUrl(), headers, empty)
    assertEquals(s3Header("host;x-amz-content-sha256;x-amz-date", "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7"), header)
  }

  @Test
  fun s3PutObjectEncodesTheDollarInTheKeyAndSignsExtraHeaders() {
    val payload = sha256Hex("Welcome to Amazon S3.".toByteArray())
    val headers = mapOf(
      "date" to "Fri, 24 May 2013 00:00:00 GMT",
      "x-amz-content-sha256" to payload,
      "x-amz-date" to "20130524T000000Z",
      "x-amz-storage-class" to "REDUCED_REDUNDANCY",
    )
    val url = "https://examplebucket.s3.amazonaws.com".toHttpUrl().newBuilder().addPathSegment("test\$file.text").build()
    val header = s3.authorization("PUT", url, headers, payload)
    assertEquals(
      s3Header("date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class", "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd"),
      header,
    )
  }

  @Test
  fun theSignedQueryIsTheQueryOnTheWire() {
    val url = "https://example.com/".toHttpUrl().newBuilder()
      .addRfc3986Query("b", "x+y/z=~ w")
      .addRfc3986Query("a", "")
      .build()

    assertEquals("a=&b=x%2By%2Fz%3D~%20w", s3.canonicalQuery(url))
    assertEquals(url.encodedQuery!!.split('&').sorted().joinToString("&"), s3.canonicalQuery(url))
  }
}
