package com.hushvault.library

import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.Executors

class LocalLibraryModule(
  context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  // One thread runs every store call, so catalog.json has a single writer.
  private val executor = Executors.newSingleThreadExecutor()
  private val store by lazy { LibraryStore(context) }

  override fun getName(): String = "LocalLibrary"

  init {
    executor.execute { store }
  }

  @ReactMethod
  fun importUris(uris: ReadableArray, promise: Promise) {
    val list = List(uris.size()) { uris.getString(it)!! }
    run(promise) {
      val added = Arguments.createArray()
      var skipped = 0
      for (uri in list) {
        val item = try {
          store.importUri(Uri.parse(uri))
        } catch (_: Exception) {
          null
        }
        if (item == null) skipped += 1 else added.pushMap(item.toMap())
      }
      Arguments.createMap().apply {
        putArray("added", added)
        putInt("skipped", skipped)
      }
    }
  }

  @ReactMethod
  fun list(promise: Promise) {
    run(promise) {
      val items = Arguments.createArray()
      store.catalog.items.forEach { items.pushMap(it.toMap()) }
      val order = Arguments.createArray()
      store.catalog.order.forEach { order.pushString(it) }
      Arguments.createMap().apply {
        putArray("items", items)
        putArray("order", order)
      }
    }
  }

  @ReactMethod
  fun setOrder(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) { store.setOrder(list) }
  }

  @ReactMethod
  fun removeLocalCopy(id: String, promise: Promise) {
    run(promise) { store.removeLocalCopy(id) }
  }

  @ReactMethod
  fun deleteItem(id: String, promise: Promise) {
    run(promise) { store.deleteItem(id) }
  }

  private fun run(promise: Promise, block: () -> Any?) {
    executor.execute {
      try {
        promise.resolve(block())
      } catch (e: Exception) {
        promise.reject("E_LIBRARY", e)
      }
    }
  }

  private fun StoredItem.toMap(): WritableMap = Arguments.createMap().apply {
    val media = store.mediaFile(this@toMap)
    val thumb = store.thumbFile(this@toMap)
    putString("id", id)
    putString("name", name)
    putString("kind", kind)
    putString("mimeType", mimeType)
    putDouble("size", size.toDouble())
    putString("takenAt", takenAt)
    putString("importedAt", importedAt)
    if (durationMs != null) putDouble("durationMs", durationMs.toDouble())
    putString("digest", digest)
    putBoolean("hasLocalCopy", hasLocalCopy)
    putString("spaceKey", spaceKey)
    putString("pendingSpaceKey", pendingSpaceKey)
    putString("fileUri", if (hasLocalCopy) "file://${media.absolutePath}" else null)
    putString("thumbUri", if (thumb.exists()) "file://${thumb.absolutePath}" else null)
  }
}

class LocalLibraryPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ): List<NativeModule> = listOf(LocalLibraryModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
