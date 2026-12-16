package com.hushvault.providers

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

private val DROPBOX_UNAVAILABLE = unavailableAvailability(
  provider = "Dropbox",
  reason = "Dropbox native sign-in is unavailable until the supported SDK and app key are configured.",
)

/**
 * Explicit configuration facade for the Dropbox session kernel.
 *
 * Dropbox's supported Android SDK is not a dependency of this build and no
 * app key or provider callback is configured. This module intentionally never
 * opens a browser, fabricates a token, or falls back to generic OAuth.
 */
class DropboxAuthModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "DropboxAuth"

  @ReactMethod
  fun connect(promise: Promise) = rejectUnavailable(promise, DROPBOX_UNAVAILABLE)

  @ReactMethod
  fun acquire(accountId: String, interactive: Boolean, promise: Promise) =
    rejectUnavailable(promise, DROPBOX_UNAVAILABLE)

  @ReactMethod
  fun disconnect(accountId: String, promise: Promise) =
    rejectUnavailable(promise, DROPBOX_UNAVAILABLE)

  @ReactMethod
  fun cancel(promise: Promise) {
    promise.resolve(null)
  }

  @ReactMethod
  fun status(promise: Promise) =
    resolveUnavailableStatus(promise, DROPBOX_UNAVAILABLE)
}

class DropboxAuthPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ) = listOf(DropboxAuthModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
