package com.hushvault.cloud

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private const val KEY_ALIAS = "hushvault-storage-spaces"
private const val IV_BYTES = 12

/** A connected storage space. [credential] is what the provider adapter needs to get an access token again. */
data class SpaceRecord(val info: SpaceInfo, val credential: String)

/**
 * The connected storage spaces, in a file sealed with an AES-GCM [key]. On the phone the key lives
 * in the Android Keystore, so the file is useless when copied off the device.
 */
class SpaceStore(private val file: File, private val key: SecretKey) {
  @Synchronized
  fun list(): List<SpaceRecord> {
    if (!file.exists()) return emptyList()
    val sealed = file.readBytes()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, IV_BYTES))
    val records = JSONArray(String(cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES)))
    return List(records.length()) {
      val record = records.getJSONObject(it)
      SpaceRecord(
        SpaceInfo(record.getString("key"), record.getString("type"), record.getString("label")),
        record.getString("credential"),
      )
    }
  }

  /** Adds [record], replacing the one with the same space key in place. */
  @Synchronized
  fun add(record: SpaceRecord) {
    val records = list()
    write(if (records.any { it.info.key == record.info.key }) records.map { if (it.info.key == record.info.key) record else it } else records + record)
  }

  @Synchronized
  fun remove(spaceKey: String) = write(list().filter { it.info.key != spaceKey })

  private fun write(records: List<SpaceRecord>) {
    val json = JSONArray(
      records.map {
        JSONObject()
          .put("key", it.info.key)
          .put("type", it.info.type)
          .put("label", it.info.label)
          .put("credential", it.credential)
      },
    )
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key)
    file.parentFile!!.mkdirs()
    val temp = File(file.path + ".tmp")
    temp.writeBytes(cipher.iv + cipher.doFinal(json.toString().toByteArray()))
    check(temp.renameTo(file)) { "Could not save storage spaces" }
  }

  companion object {
    fun of(context: Context) = SpaceStore(File(context.filesDir, "cloud/spaces.bin"), keystoreKey())

    private fun keystoreKey(): SecretKey {
      val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      (keyStore.getKey(KEY_ALIAS, null) as SecretKey?)?.let { return it }
      return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        .apply {
          init(
            KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
              .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
              .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
              .setKeySize(256)
              .build(),
          )
        }
        .generateKey()
    }
  }
}
