package com.hushvault.media

import android.media.MediaMetadataRetriever
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

private const val MODULE_NAME = "MediaDuration"

class MediaDurationModule(
  private val context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = MODULE_NAME

  @ReactMethod
  fun getDurationMs(uri: String, promise: Promise) {
    if (!uri.startsWith("content://") && !uri.startsWith("file://")) {
      promise.resolve(null)
      return
    }

    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, Uri.parse(uri))
      val durationMs = retriever
        .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
        ?.toLongOrNull()
        ?.takeIf { it >= 0 }
      promise.resolve(durationMs)
    } catch (_: Exception) {
      promise.resolve(null)
    } finally {
      retriever.release()
    }
  }
}

class MediaDurationPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ): List<NativeModule> = listOf(MediaDurationModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
