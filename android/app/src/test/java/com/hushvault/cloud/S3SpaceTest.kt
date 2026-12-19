package com.hushvault.cloud

import okhttp3.Dns
import okhttp3.OkHttpClient
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.Random
import kotlin.coroutines.cancellation.CancellationException

private const val MIB = 1024 * 1024

class S3SpaceTest {
  @get:Rule val tmp = TemporaryFolder()

  private val r2 = FakeS3()

  @Before fun start() = r2.server.start()

  @After fun stop() = r2.server.shutdown()

  private fun fileOf(size: Int) = tmp.newFile().apply { writeBytes(ByteArray(size).also { Random(1).nextBytes(it) }) }

  @Test
  fun smallFileIsOneSignedPutWithNoMetadata() {
    val source = fileOf(1000)
    r2.space("vault").put("items/a.enc", source)

    assertEquals(listOf("PUT"), r2.requests.map { it.method })
    val request = r2.requests.single()
    assertEquals("/vault-bucket/HushVault/vault/items/a.enc", request.path)
    assertEquals("application/octet-stream", request.getHeader("Content-Type"))
    assertEquals(emptyList<String>(), request.headers.names().filter { it.startsWith("x-amz-meta") })
    assertTrue(request.getHeader("Authorization")!!.contains("/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature="))
    assertArrayEquals(source.readBytes(), r2.file("vault", "items/a.enc"))
  }

  @Test
  fun aFileOfExactlyOnePartIsStillOnePut() {
    r2.space("vault").put("items/a.enc", fileOf(8 * MIB))

    assertEquals(listOf("PUT"), r2.requests.map { it.method })
  }

  @Test
  fun largeFileIsUploadedInEightMiBPartsAndCompleted() {
    val source = fileOf(17 * MIB)
    val sessions = ArrayList<UploadSession>()
    r2.space("vault").put("items/a.enc", source) { sessions += it }

    assertEquals(listOf(0L, 8L * MIB, 16L * MIB), sessions.map { it.offset })
    assertEquals(1, sessions.map { it.url }.distinct().size)
    assertEquals(
      listOf("POST uploads", "PUT partNumber,uploadId", "PUT partNumber,uploadId", "PUT partNumber,uploadId", "POST uploadId"),
      r2.requests.map { it.method + " " + it.requestUrl!!.queryParameterNames.sorted().joinToString(",") },
    )
    assertEquals(listOf(8 * MIB, 8 * MIB, MIB), r2.bodies.drop(1).take(3).map { it.size })
    assertArrayEquals(source.readBytes(), r2.file("vault", "items/a.enc"))
  }

  @Test
  fun stoppedMultipartUploadResumesFromTheSavedOffsetOnAFreshAdapter() {
    val source = fileOf(17 * MIB)
    var saved: UploadSession? = null
    assertThrows(CancellationException::class.java) {
      r2.space("vault").put("items/a.enc", source) {
        saved = it
        if (it.offset >= 8 * MIB) throw CancellationException()
      }
    }
    assertEquals(8L * MIB, saved!!.offset)
    assertNull(r2.file("vault", "items/a.enc"))
    r2.requests.clear()
    r2.bodies.clear()

    val seen = ArrayList<Long>()
    r2.space("vault").put("items/a.enc", source, saved) { seen += it.offset }

    assertEquals(listOf(16L * MIB), seen)
    val parts = r2.requests.filter { it.method == "PUT" }.map { it.requestUrl!!.queryParameter("partNumber") }
    assertEquals(listOf("2", "3"), parts)
    assertEquals(1, r2.requests.count { it.method == "GET" && "uploadId" in it.requestUrl!!.queryParameterNames })
    assertArrayEquals(source.readBytes(), r2.file("vault", "items/a.enc"))
  }

  @Test
  fun resumeReadsEveryPageOfListedParts() {
    val source = fileOf(25 * MIB)
    var saved: UploadSession? = null
    assertThrows(CancellationException::class.java) {
      r2.space("vault").put("items/a.enc", source) {
        saved = it
        if (it.offset >= 16 * MIB) throw CancellationException()
      }
    }
    r2.pageSize = 1

    r2.space("vault").put("items/a.enc", source, saved)

    assertArrayEquals(source.readBytes(), r2.file("vault", "items/a.enc"))
  }

  @Test
  fun getStreamsTheObjectWithProgressAndCanBeStopped() {
    val source = fileOf(300_000)
    val space = r2.space("vault")
    space.put("items/a.enc", source)

    val seen = ArrayList<Long>()
    val back = tmp.newFile()
    space.get("items/a.enc", back) { seen += it }

    assertArrayEquals(source.readBytes(), back.readBytes())
    assertEquals(source.length(), seen.last())
    assertEquals(seen.sorted(), seen)
    assertThrows(CancellationException::class.java) { space.get("items/a.enc", tmp.newFile()) { throw CancellationException() } }
  }

  @Test
  fun getOfAMissingKeyIsFileNotFound() {
    assertThrows(FileNotFoundException::class.java) { r2.space("vault").get("catalog.enc", tmp.newFile()) }
  }

  @Test
  fun deleteRemovesTheObjectsInOneRequestAndAMissingKeyIsIgnored() {
    val space = r2.space("vault")
    space.put("items/a.enc", fileOf(10))
    space.put("items/b.enc", fileOf(10))

    assertEquals(emptyMap<String, IOException>(), space.delete(listOf("items/a.enc", "items/b.enc", "items/missing.enc")))

    assertNull(r2.file("vault", "items/a.enc"))
    assertNull(r2.file("vault", "items/b.enc"))
    val request = r2.deleteRequests().single()
    assertEquals("/vault-bucket?delete=", request.path)
    assertTrue(request.getHeader("Authorization")!!.contains("SignedHeaders=content-md5;host;x-amz-content-sha256;x-amz-date"))
    assertEquals(emptyMap<String, IOException>(), space.delete(emptyList()))
    assertEquals(1, r2.deleteRequests().size)
  }

  @Test
  fun deleteSendsAThousandKeysAtATimeAndNamesEachKeyTheAnswerRefuses() {
    for (i in 1..2050) r2.objects["HushVault/vault/items/$i.enc"] = ByteArray(1)
    r2.refuseDelete = { it.endsWith("/items/7.enc") }

    val failures = r2.space("vault").delete((1..2050).map { "items/$it.enc" })

    assertEquals(listOf(1000, 1000, 50), r2.deletedKeyCounts())
    assertEquals(setOf("items/7.enc"), failures.keys)
    assertTrue(failures.getValue("items/7.enc").message!!.contains("AccessDenied"))
    assertEquals(setOf("HushVault/vault/items/7.enc"), r2.objects.keys)
  }

  @Test
  fun aDeleteRequestThatFailsAsAWholeFailsEveryPathInIt() {
    val space = r2.space("vault")
    space.put("items/a.enc", fileOf(10))
    space.put("items/b.enc", fileOf(10))
    r2.fail = { it.method == "POST" }

    val failures = space.delete(listOf("items/a.enc", "items/b.enc"))

    assertEquals(setOf("items/a.enc", "items/b.enc"), failures.keys)
    assertTrue(failures.values.all { it.message!!.startsWith("Storage request failed with 500") })
    assertEquals(setOf("HushVault/vault/items/a.enc", "HushVault/vault/items/b.enc"), r2.objects.keys)
  }

  @Test
  fun failedRequestReportsTheS3ErrorCodeAndMessage() {
    val space = r2.space("vault", r2.keys(secret = "wrong"))
    val error = assertThrows(IOException::class.java) { space.put("items/a.enc", fileOf(10)) }

    assertEquals("Storage request failed with 403 (SignatureDoesNotMatch: The request signature does not match.)", error.message)
  }

  @Test
  fun vaultIdsListsTheFoldersUnderHushVaultAcrossPages() {
    for (vault in listOf("alpha", "beta", "gamma")) r2.objects["HushVault/$vault/vault.json"] = ByteArray(1)
    r2.objects["HushVault/alpha/items/a.enc"] = ByteArray(1)
    r2.objects["HushVault/stray.txt"] = ByteArray(1)
    r2.objects["elsewhere/x"] = ByteArray(1)
    r2.pageSize = 1

    assertEquals(listOf("alpha", "beta", "gamma"), r2.space("").vaultIds())
    assertTrue(r2.requests.count { it.requestUrl!!.queryParameter("continuation-token") != null } >= 2)
  }

  @Test
  fun freeBytesIsTheLimitMinusEveryObjectUnderHushVaultAndNeverNegative() {
    r2.objects["HushVault/a/items/1.enc"] = ByteArray(300)
    r2.objects["HushVault/b/items/2.enc"] = ByteArray(200)
    r2.objects["elsewhere/x"] = ByteArray(5000)
    r2.pageSize = 1

    assertEquals(500, r2.space("a", r2.keys(limitBytes = 1000)).freeBytes())
    assertEquals(0, r2.space("a", r2.keys(limitBytes = 400)).freeBytes())
  }

  @Test
  fun deleteOlderVersionsSendsNothing() {
    r2.space("vault").deleteOlderVersions("vault.json")

    assertTrue(r2.requests.isEmpty())
  }

  @Test
  fun verifyPassesWithRightKeysAndNamesWrongKeysAndAMissingBucket() {
    r2.space("vault").verify()

    val wrongKeys = assertThrows(IOException::class.java) { r2.space("vault", r2.keys(secret = "wrong")).verify() }
    assertEquals("Cloudflare refused access. Check the keys and that the token covers bucket vault-bucket.", wrongKeys.message)

    val noBucket = assertThrows(IOException::class.java) { r2.space("vault", r2.keys(bucket = "gone")).verify() }
    assertEquals("Bucket gone was not found.", noBucket.message)

    r2.fail = { true }
    val broken = assertThrows(IOException::class.java) { r2.space("vault").verify() }
    assertEquals("Cloudflare answered with status 500.", broken.message)
  }

  @Test
  fun verifyNamesAnAccountIdThatDoesNotResolve() {
    val credential = r2.keys()
    val noHost = OkHttpClient.Builder().dns(object : Dns {
      override fun lookup(hostname: String): List<InetAddress> = throw UnknownHostException(hostname)
    }).build()
    val space = S3Space(SpaceInfo("r2:account/bucket", "r2", "bucket"), "vault", credential, noHost)

    assertEquals("Check the Account ID.", assertThrows(IOException::class.java) { space.verify() }.message)
  }

  @Test
  fun changingTheLimitKeepsTheKeysAndTheSpaceKey() {
    val credential = R2Credential("acc", "key-id", "very-secret", "bucket", DEFAULT_LIMIT_BYTES)
    val record = SpaceRecord(r2SpaceInfo(credential), credential.toJson())

    val changed = record.withLimit(2_500_000_000L)

    assertEquals(DEFAULT_LIMIT_BYTES, record.limitBytes)
    assertEquals(2_500_000_000L, changed.limitBytes)
    assertEquals(record.info, changed.info)
    assertEquals(credential.copy(limitBytes = 2_500_000_000L), R2Credential.fromJson(changed.credential))
    assertNull(SpaceRecord(SpaceInfo("gdrive:1", "gdrive", "me@example.com"), "me@example.com").limitBytes)
  }

  @Test
  fun credentialRoundTripsThroughJsonAndNeverPrintsTheSecret() {
    val credential = R2Credential("acc", "key-id", "very-secret", "bucket", 5_000_000_000L)

    assertEquals(credential, R2Credential.fromJson(credential.toJson()))
    assertFalse(credential.toString().contains("very-secret"))
    assertEquals(SpaceInfo("r2:acc/bucket", "r2", "bucket"), r2SpaceInfo(credential))
  }

  @Test
  fun anOldShapeR2RecordOpensWithTheCloudflareEndpointRegionAndKey() {
    val json = """{"accountId":"acct","accessKeyId":"id","secretAccessKey":"secret","bucket":"photos","limitBytes":10000000000}"""
    val record = SpaceRecord(SpaceInfo("r2:acct/photos", "r2", "photos"), json)

    val credential = record.s3Credential()

    assertEquals("https://acct.r2.cloudflarestorage.com/", credential.endpoint.toString())
    assertEquals("auto", credential.region)
    assertEquals(10_000_000_000L, record.limitBytes)
    assertEquals(record.info, r2SpaceInfo(R2Credential.fromJson(json)))
    val rewritten = JSONObject(record.withLimit(5L).credential)
    assertEquals(setOf("accountId", "accessKeyId", "secretAccessKey", "bucket", "limitBytes"), rewritten.keys().asSequence().toSet())
  }

  @Test
  fun anS3SpaceSignsForItsOwnRegionAndKeepsItsKeyAndLimit() {
    val s3 = FakeS3("hv", region = "us-west-004").also { it.server.start() }
    try {
      val credential = s3.keys()
      val record = SpaceRecord(s3SpaceInfo(credential), credential.toJson())
      val host = s3.endpoint().host

      assertEquals(SpaceInfo("s3:$host/hv", "s3", "hv"), record.info)
      val space = S3Space(record.info, "vault", record.s3Credential())
      space.verify()
      space.put("items/a.enc", fileOf(10))

      val request = s3.requests.last()
      assertEquals("/hv/HushVault/vault/items/a.enc", request.path)
      assertEquals("$host:${s3.endpoint().port}", request.getHeader("Host"))
      assertTrue(request.getHeader("Authorization")!!.contains("/us-west-004/s3/aws4_request"))
      assertEquals(credential.copy(limitBytes = 5L), S3Credential.fromJson(record.withLimit(5L).credential))
      assertEquals(5L, record.withLimit(5L).limitBytes)
    } finally {
      s3.server.shutdown()
    }
  }

  @Test
  fun anS3EndpointMustBeHttps() {
    assertEquals("https://s3.example.com/", httpsEndpoint(" https://s3.example.com ").toString())
    for (bad in listOf("http://s3.example.com", "s3.example.com", "ftp://s3.example.com")) {
      assertEquals("The endpoint must start with https://", assertThrows(IOException::class.java) { httpsEndpoint(bad) }.message)
    }
  }

  @Test
  fun anS3SpaceUsesTheProviderWordingInVerifyErrors() {
    val s3 = r2
    val space = s3.space("vault", s3.keys(secret = "wrong"), SpaceInfo("s3:h/b", "s3", "b"))
    assertEquals("The provider refused access. Check the keys and that they cover bucket vault-bucket.", assertThrows(IOException::class.java) { space.verify() }.message)
  }
}
