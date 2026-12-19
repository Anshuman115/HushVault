package com.hushvault.crypto

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Test

class VaultKdfTest {
  private fun b64(bytes: ByteArray) = Base64.getEncoder().encodeToString(bytes)

  private fun hex(base64: String) =
    Base64.getDecoder().decode(base64).joinToString("") { "%02x".format(it) }

  @Test
  fun matchesRfc7914Vector() {
    val key = scryptBase64(b64("password".toByteArray()), b64("NaCl".toByteArray()), 1024, 8, 16, 64)
    assertEquals(
      "fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b373162" +
        "2eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640",
      hex(key),
    )
  }

  // Expected value produced by @noble/hashes scrypt, the previous JavaScript implementation.
  @Test
  fun matchesNobleVectorForVaultParameters() {
    val salt = ByteArray(16) { it.toByte() }
    val key = scryptBase64(b64("correct horse battery staple".toByteArray()), b64(salt), 16384, 8, 1, 32)
    assertEquals("d7590aca2c9801cf06eeba772a69dc31ce3862591d96522ac4e6bba6ad1f31a5", hex(key))
  }
}
