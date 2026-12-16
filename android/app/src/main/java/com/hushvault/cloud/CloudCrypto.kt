package com.hushvault.cloud

import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

const val CHUNK_SIZE = 1 shl 20
private const val FORMAT_VERSION: Byte = 1
private const val HEADER_SIZE = 5
private const val NONCE_SIZE = 12
private const val TAG_BYTES = 16

/** Cloud-only encryption. Every file is a header followed by 1 MiB AES-256-GCM chunks, each `nonce + ciphertext + tag`. */
object CloudCrypto {
  private val random = SecureRandom()

  /** HKDF-SHA256 with an empty salt, 32 bytes of output. */
  fun hkdf(ikm: ByteArray, info: ByteArray): ByteArray {
    val prk = hmac(ByteArray(32), ikm)
    return hmac(prk, info + 1.toByte())
  }

  /** The size of the file [encryptFile] writes for [plainSize] bytes of media or thumbnail. */
  fun encryptedSize(plainSize: Long) =
    HEADER_SIZE + plainSize + chunkCount(plainSize, CHUNK_SIZE.toLong()) * (NONCE_SIZE + TAG_BYTES)

  fun encryptFile(vaultKey: ByteArray, vaultId: String, itemId: String, source: File, dest: File, thumbnail: Boolean = false) {
    val key = fileKey(vaultKey, itemId, thumbnail)
    val chunks = chunkCount(source.length(), CHUNK_SIZE.toLong())
    source.inputStream().use { input ->
      dest.outputStream().buffered().use { out ->
        out.write(ByteBuffer.allocate(HEADER_SIZE).put(FORMAT_VERSION).putInt(CHUNK_SIZE).array())
        val buffer = ByteArray(CHUNK_SIZE)
        for (index in 0 until chunks) {
          val read = input.readNBytes(buffer, 0, CHUNK_SIZE)
          val nonce = ByteArray(NONCE_SIZE).also(random::nextBytes)
          val aad = mediaAad(vaultId, itemId, index, index == chunks - 1)
          out.write(nonce)
          out.write(cipher(Cipher.ENCRYPT_MODE, key, nonce, aad).doFinal(buffer, 0, read))
        }
      }
    }
  }

  /** Throws when any chunk fails authentication; [dest] then holds a partial result the caller must delete. */
  fun decryptFile(vaultKey: ByteArray, vaultId: String, itemId: String, source: File, dest: File, thumbnail: Boolean = false) {
    val key = fileKey(vaultKey, itemId, thumbnail)
    val sealedChunk = CHUNK_SIZE + NONCE_SIZE + TAG_BYTES
    val chunks = chunkCount(source.length() - HEADER_SIZE, sealedChunk.toLong())
    source.inputStream().use { input ->
      val header = input.readNBytes(HEADER_SIZE)
      if (header.size != HEADER_SIZE || header[0] != FORMAT_VERSION || ByteBuffer.wrap(header, 1, 4).int != CHUNK_SIZE) {
        throw IOException("Unsupported cloud file")
      }
      dest.outputStream().buffered().use { out ->
        val buffer = ByteArray(sealedChunk)
        for (index in 0 until chunks) {
          val read = input.readNBytes(buffer, 0, sealedChunk)
          if (read < NONCE_SIZE + TAG_BYTES) throw IOException("Truncated cloud file")
          val aad = mediaAad(vaultId, itemId, index, index == chunks - 1)
          out.write(cipher(Cipher.DECRYPT_MODE, key, buffer, aad).doFinal(buffer, NONCE_SIZE, read - NONCE_SIZE))
        }
      }
    }
  }

  fun encryptCatalog(vaultKey: ByteArray, vaultId: String, plain: ByteArray): ByteArray {
    val nonce = ByteArray(NONCE_SIZE).also(random::nextBytes)
    val cipher = cipher(Cipher.ENCRYPT_MODE, catalogKey(vaultKey), nonce, vaultId.toByteArray())
    return nonce + cipher.doFinal(plain)
  }

  fun decryptCatalog(vaultKey: ByteArray, vaultId: String, sealed: ByteArray): ByteArray {
    if (sealed.size < NONCE_SIZE + TAG_BYTES) throw IOException("Truncated catalog")
    val cipher = cipher(Cipher.DECRYPT_MODE, catalogKey(vaultKey), sealed, vaultId.toByteArray())
    return cipher.doFinal(sealed, NONCE_SIZE, sealed.size - NONCE_SIZE)
  }

  // Thumbnails have their own key so a swapped media and thumbnail file never decrypts as the other.
  private fun fileKey(vaultKey: ByteArray, itemId: String, thumbnail: Boolean) =
    SecretKeySpec(hkdf(vaultKey, "hushvault-${if (thumbnail) "thumb" else "item"}:$itemId".toByteArray()), "AES")

  private fun catalogKey(vaultKey: ByteArray) = SecretKeySpec(hkdf(vaultKey, "hushvault-catalog".toByteArray()), "AES")

  /** The nonce is the first [NONCE_SIZE] bytes of [nonceBuffer]. */
  private fun cipher(mode: Int, key: SecretKeySpec, nonceBuffer: ByteArray, aad: ByteArray) =
    Cipher.getInstance("AES/GCM/NoPadding").apply {
      init(mode, key, GCMParameterSpec(TAG_BYTES * 8, nonceBuffer, 0, NONCE_SIZE))
      updateAAD(aad)
    }

  private fun hmac(key: ByteArray, data: ByteArray): ByteArray =
    Mac.getInstance("HmacSHA256").run {
      init(SecretKeySpec(key, "HmacSHA256"))
      doFinal(data)
    }

  // An empty file is still one (final) chunk.
  private fun chunkCount(bytes: Long, perChunk: Long) = maxOf(1L, (bytes + perChunk - 1) / perChunk).toInt()

  private fun mediaAad(vaultId: String, itemId: String, index: Int, final: Boolean): ByteArray {
    val bytes = ByteArrayOutputStream()
    DataOutputStream(bytes).apply {
      writeUTF(vaultId)
      writeUTF(itemId)
      writeInt(index)
      writeBoolean(final)
    }
    return bytes.toByteArray()
  }
}
