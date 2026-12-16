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
import com.hushvault.cloud.SpaceStore
import java.util.concurrent.Executors

class LocalLibraryModule(
  context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  // Store calls block on file work, so they stay off the bridge thread.
  private val executor = Executors.newSingleThreadExecutor()
  private val store by lazy { LibraryStore.of(context) }

  override fun getName(): String = "LocalLibrary"

  override fun invalidate() {
    executor.shutdown()
  }

  @ReactMethod
  fun importUris(uris: ReadableArray, promise: Promise) {
    val list = List(uris.size()) { uris.getString(it)!! }
    run(promise) {
      val added = Arguments.createArray()
      var skipped = 0
      var failed = 0
      for (uri in list) {
        try {
          val item = store.importUri(reactApplicationContext.contentResolver, Uri.parse(uri))
          if (item == null) skipped += 1 else added.pushMap(item.toMap())
        } catch (_: Exception) {
          failed += 1
        }
      }
      Arguments.createMap().apply {
        putArray("added", added)
        putInt("skipped", skipped)
        putInt("failed", failed)
      }
    }
  }

  @ReactMethod
  fun list(promise: Promise) {
    run(promise) {
      val connected = SpaceStore.of(reactApplicationContext).list().map { it.info.key }.toSet()
      val catalog = store.catalog
      val items = Arguments.createArray()
      catalog.items.forEach { items.pushMap(it.toMap(catalog, connected)) }
      val order = Arguments.createArray()
      catalog.order.forEach { order.pushString(it) }
      Arguments.createMap().apply {
        putArray("items", items)
        putArray("order", order)
      }
    }
  }

  @ReactMethod
  fun setOrder(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) {
      store.setOrder(list)
      null
    }
  }

  /** Resolves `{ done, skipped, failed }`; only Uploaded items are removed. */
  @ReactMethod
  fun removeFromPhone(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) { store.removeLocalCopies(list).toMap() }
  }

  // Blocks must return null, not Unit: the bridge cannot convert kotlin.Unit and the promise would never settle.
  private fun run(promise: Promise, block: () -> Any?) {
    executor.execute {
      try {
        promise.resolve(block())
      } catch (e: Exception) {
        promise.reject("E_LIBRARY", e)
      }
    }
  }

  private fun StoredItem.toMap(
    catalog: StoredCatalog = store.catalog,
    connected: Set<String> = emptySet(),
  ): WritableMap = Arguments.createMap().apply {
    val media = store.mediaFile(this@toMap)
    val thumb = store.thumbFile(this@toMap)
    putString("id", id)
    putString("name", name)
    putString("kind", kind)
    putString("mimeType", mimeType)
    putDouble("size", size.toDouble())
    putString("takenAt", takenAt)
    if (durationMs != null) putDouble("durationMs", durationMs.toDouble())
    putString("fileUri", "file://${media.absolutePath}")
    putString("thumbUri", if (thumb.exists()) "file://${thumb.absolutePath}" else null)
    putString("state", if (spaceKey == null) "onPhone" else if (hasLocalCopy) "uploaded" else "cloudOnly")
    putBoolean("spaceConnected", spaceKey in connected)
    putString("spaceLabel", catalog.spaces.firstOrNull { it.key == spaceKey }?.label)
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
