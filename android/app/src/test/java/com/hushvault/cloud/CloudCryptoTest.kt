package com.hushvault.cloud

import java.io.File
import java.io.IOException
import java.util.Random
import javax.crypto.AEADBadTagException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class CloudCryptoTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = ByteArray(32) { it.toByte() }
  private val sealedChunk = CHUNK_SIZE + 12 + 16

  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

  private fun encrypted(plain: ByteArray, vaultId: String = "vault", itemId: String = "item"): File {
    val source = tmp.newFile().apply { writeBytes(plain) }
    return tmp.newFile().also { CloudCrypto.encryptFile(key, vaultId, itemId, source, it) }
  }

  private fun decrypt(sealed: File, vaultId: String = "vault", itemId: String = "item"): ByteArray {
    val out = tmp.newFile()
    CloudCrypto.decryptFile(key, vaultId, itemId, sealed, out)
    return out.readBytes()
  }

  @Test
  fun hkdfMatchesRfc5869EmptySaltVector() {
    val okm = CloudCrypto.hkdf(ByteArray(22) { 0x0b }, ByteArray(0))
    assertEquals("8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d", hex(okm))
  }

  @Test
  fun roundTripsAroundChunkBoundaries() {
    for (size in listOf(0, 1, CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 2 * CHUNK_SIZE + 5)) {
      val plain = ByteArray(size).also { Random(size.toLong()).nextBytes(it) }
      assertArrayEquals("size $size", plain, decrypt(encrypted(plain)))
    }
  }

  @Test
  fun encryptedSizeIsTheSizeEncryptFileWrites() {
    for (size in listOf(0, 1, CHUNK_SIZE, CHUNK_SIZE + 1, 3 * CHUNK_SIZE + 7)) {
      val plain = ByteArray(size)
      assertEquals("size $size", encrypted(plain).length(), CloudCrypto.encryptedSize(size.toLong()))
      val source = tmp.newFile().apply { writeBytes(plain) }
      val thumb = tmp.newFile().also { CloudCrypto.encryptFile(key, "vault", "item", source, it, thumbnail = true) }
      assertEquals("thumbnail size $size", thumb.length(), CloudCrypto.encryptedSize(size.toLong()))
    }
  }

  @Test
  fun tamperedChunkFailsWithAnError() {
    val sealed = encrypted(ByteArray(CHUNK_SIZE + 100) { 7 })
    val bytes = sealed.readBytes()
    bytes[5 + sealedChunk + 20] = (bytes[5 + sealedChunk + 20] + 1).toByte()
    sealed.writeBytes(bytes)
    assertThrows(AEADBadTagException::class.java) { decrypt(sealed) }
  }

  @Test
  fun truncationAtAChunkBoundaryFails() {
    val sealed = encrypted(ByteArray(2 * CHUNK_SIZE + 10) { 3 })
    sealed.writeBytes(sealed.readBytes().copyOf(5 + sealedChunk))
    assertThrows(AEADBadTagException::class.java) { decrypt(sealed) }
  }

  @Test
  fun reorderedChunksFail() {
    val sealed = encrypted(ByteArray(2 * CHUNK_SIZE + 10) { 3 })
    val bytes = sealed.readBytes()
    val first = bytes.copyOfRange(5, 5 + sealedChunk)
    val second = bytes.copyOfRange(5 + sealedChunk, 5 + 2 * sealedChunk)
    System.arraycopy(second, 0, bytes, 5, sealedChunk)
    System.arraycopy(first, 0, bytes, 5 + sealedChunk, sealedChunk)
    sealed.writeBytes(bytes)
    assertThrows(AEADBadTagException::class.java) { decrypt(sealed) }
  }

  @Test
  fun fileBoundToItsVaultAndItem() {
    val sealed = encrypted(ByteArray(50) { 1 })
    assertThrows(AEADBadTagException::class.java) { decrypt(sealed, itemId = "other") }
    assertThrows(AEADBadTagException::class.java) { decrypt(sealed, vaultId = "other") }
  }

  @Test
  fun thumbnailAndMediaFilesDoNotDecryptAsEachOther() {
    val plain = ByteArray(50) { 1 }
    val source = tmp.newFile().apply { writeBytes(plain) }
    val thumb = tmp.newFile().also { CloudCrypto.encryptFile(key, "vault", "item", source, it, thumbnail = true) }
    val media = encrypted(plain)

    assertArrayEquals(plain, decrypt(media))
    assertThrows(AEADBadTagException::class.java) { decrypt(thumb) }
    val out = tmp.newFile()
    CloudCrypto.decryptFile(key, "vault", "item", thumb, out, thumbnail = true)
    assertArrayEquals(plain, out.readBytes())
    assertThrows(AEADBadTagException::class.java) {
      CloudCrypto.decryptFile(key, "vault", "item", media, tmp.newFile(), thumbnail = true)
    }
  }

  private fun assertRejected(sealed: File, thumbnail: Boolean = false) {
    assertThrows(Exception::class.java) {
      CloudCrypto.decryptFile(key, "vault", "item", sealed, tmp.newFile(), thumbnail)
    }
  }

  private fun withBytes(file: File, change: (ByteArray) -> ByteArray) = file.also { it.writeBytes(change(it.readBytes())) }

  @Test
  fun appendedFullChunkIsRejected() {
    val sealed = encrypted(ByteArray(2 * CHUNK_SIZE + 10) { 3 })
    assertRejected(withBytes(sealed) { it + ByteArray(sealedChunk).also(Random(2)::nextBytes) })
    val duplicated = encrypted(ByteArray(CHUNK_SIZE) { 3 })
    assertRejected(withBytes(duplicated) { it + it.copyOfRange(5, it.size) })
  }

  @Test
  fun trailingGarbageIsRejected() {
    for (extra in listOf(5, 40)) {
      assertRejected(withBytes(encrypted(ByteArray(100) { 3 })) { it + ByteArray(extra) { 9 } })
      assertRejected(withBytes(encrypted(ByteArray(CHUNK_SIZE + 100) { 3 })) { it + ByteArray(extra) { 9 } })
    }
  }

  @Test
  fun deletedMiddleChunkIsRejected() {
    val sealed = encrypted(ByteArray(2 * CHUNK_SIZE + 10) { 3 })
    assertRejected(withBytes(sealed) { it.copyOfRange(0, 5 + sealedChunk) + it.copyOfRange(5 + 2 * sealedChunk, it.size) })
  }

  @Test
  fun tamperedThumbnailIsRejected() {
    val source = tmp.newFile().apply { writeBytes(ByteArray(500) { 4 }) }
    val thumb = tmp.newFile().also { CloudCrypto.encryptFile(key, "vault", "item", source, it, thumbnail = true) }
    assertRejected(withBytes(thumb) { it.also { b -> b[40] = (b[40] + 1).toByte() } }, thumbnail = true)
  }

  @Test
  fun unknownFormatVersionIsRejected() {
    val sealed = encrypted(ByteArray(50) { 1 })
    sealed.writeBytes(sealed.readBytes().also { it[0] = 2 })
    assertThrows(IOException::class.java) { decrypt(sealed) }
  }

  @Test
  fun catalogRoundTripsAndRejectsTampering() {
    val plain = "catalog".toByteArray()
    val sealed = CloudCrypto.encryptCatalog(key, "vault", plain)
    assertArrayEquals(plain, CloudCrypto.decryptCatalog(key, "vault", sealed))
    sealed[sealed.size - 1] = (sealed.last() + 1).toByte()
    assertThrows(AEADBadTagException::class.java) { CloudCrypto.decryptCatalog(key, "vault", sealed) }
    val fresh = CloudCrypto.encryptCatalog(key, "vault", plain)
    assertThrows(AEADBadTagException::class.java) { CloudCrypto.decryptCatalog(key, "other", fresh) }
  }
}
