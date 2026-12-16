package com.hushvault.backup

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.ReactMethod

private const val MODULE_NAME = "BackupQueue"
private const val INVALID_BATCH_CODE = "invalid_batch"
private const val QUEUE_ERROR_CODE = "queue_error"
private const val INVALID_BATCH_MESSAGE = "Invalid encrypted backup batch"
private const val QUEUE_ERROR_MESSAGE = "Backup queue operation failed"

/** React Native bridge for the durable, ciphertext-only Android backup queue. */
class BackupQueueModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private val scheduler = BackupScheduler(reactContext)

  override fun getName(): String = MODULE_NAME

  @ReactMethod
  fun enqueue(value: ReadableMap, promise: Promise) {
    try {
      val batch = parseBatch(value)
      // The JS contract has no mobile-data override. Keep queued work Wi-Fi-only.
      scheduler.enqueue(batch, allowMobileData = false)
      promise.resolve(null)
    } catch (error: IllegalArgumentException) {
      promise.reject(INVALID_BATCH_CODE, INVALID_BATCH_MESSAGE)
    } catch (error: Exception) {
      promise.reject(QUEUE_ERROR_CODE, QUEUE_ERROR_MESSAGE)
    }
  }

  @ReactMethod
  fun cancel(connectionId: String, promise: Promise) {
    try {
      scheduler.cancel(connectionId)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject(QUEUE_ERROR_CODE, QUEUE_ERROR_MESSAGE)
    }
  }

  @ReactMethod
  fun status(promise: Promise) {
    try {
      val result = Arguments.createArray()
      scheduler.status().forEach { status ->
        result.pushMap(Arguments.createMap().apply {
          putString("id", status.id)
          putString("state", status.state)
        })
      }
      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject(QUEUE_ERROR_CODE, QUEUE_ERROR_MESSAGE)
    }
  }

  private fun parseBatch(value: ReadableMap): PreparedBackupBatch {
    assertKeys(value, BATCH_KEYS)
    return PreparedBackupBatch(
      id = requiredString(value, "id"),
      connectionId = requiredString(value, "connectionId"),
      generation = requiredWholeNumber(value, "generation"),
      blobs = requiredArray(value, "blobs").let { array ->
        if (array.size() > MAX_BLOBS) throw InvalidBatchException()
        buildList(array.size()) {
          for (index in 0 until array.size()) {
            if (array.isNull(index) || array.getType(index) != ReadableType.Map) {
              throw InvalidBatchException()
            }
            add(parseReference(array.getMap(index) ?: throw InvalidBatchException()))
          }
        }
      },
      snapshot = parseReference(requiredMap(value, "snapshot")),
    )
  }

  private fun parseReference(value: ReadableMap): BackupFileReference {
    assertKeys(value, REFERENCE_KEYS)
    return BackupFileReference(
      key = requiredString(value, "key"),
      uri = requiredString(value, "uri"),
      length = requiredWholeNumber(value, "length"),
      ciphertextDigest = requiredString(value, "ciphertextDigest"),
    )
  }

  private fun requiredString(value: ReadableMap, key: String): String {
    if (!value.hasKey(key) || value.isNull(key) || value.getType(key) != ReadableType.String) {
      throw InvalidBatchException()
    }
    return value.getString(key)?.takeIf { it.isNotEmpty() } ?: throw InvalidBatchException()
  }

  private fun requiredWholeNumber(value: ReadableMap, key: String): Long {
    if (!value.hasKey(key) || value.isNull(key) || value.getType(key) != ReadableType.Number) {
      throw InvalidBatchException()
    }
    val number = value.getDouble(key)
    if (!number.isFinite() || number < 0 || number % 1.0 != 0.0 || number > Long.MAX_VALUE.toDouble()) {
      throw InvalidBatchException()
    }
    return number.toLong()
  }

  private fun requiredArray(value: ReadableMap, key: String): ReadableArray {
    if (!value.hasKey(key) || value.isNull(key) || value.getType(key) != ReadableType.Array) {
      throw InvalidBatchException()
    }
    return value.getArray(key) ?: throw InvalidBatchException()
  }

  private fun requiredMap(value: ReadableMap, key: String): ReadableMap {
    if (!value.hasKey(key) || value.isNull(key) || value.getType(key) != ReadableType.Map) {
      throw InvalidBatchException()
    }
    return value.getMap(key) ?: throw InvalidBatchException()
  }

  private fun assertKeys(value: ReadableMap, allowed: Set<String>) {
    val iterator = value.keySetIterator()
    while (iterator.hasNextKey()) {
      if (!allowed.contains(iterator.nextKey())) throw InvalidBatchException()
    }
    if (allowed.any { !value.hasKey(it) || value.isNull(it) }) throw InvalidBatchException()
  }

  private class InvalidBatchException : IllegalArgumentException()

  companion object {
    private const val MAX_BLOBS = 10_000
    private val BATCH_KEYS = setOf("id", "connectionId", "generation", "blobs", "snapshot")
    private val REFERENCE_KEYS = setOf("key", "uri", "length", "ciphertextDigest")
  }
}
