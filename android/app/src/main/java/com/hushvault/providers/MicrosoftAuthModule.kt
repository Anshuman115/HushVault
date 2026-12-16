package com.hushvault.providers

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

private val MICROSOFT_UNAVAILABLE = unavailableAvailability(
  provider = "Microsoft",
  reason = "Microsoft native sign-in is unavailable until MSAL, a public client ID, and the Android redirect are configured.",
)

/**
 * Explicit configuration facade for the Microsoft session kernel.
 *
 * MSAL is not a dependency of this build and no Entra client ID or signing
 * hash is configured. This module intentionally never opens a browser,
 * fabricates a token, or falls back to generic OAuth.
 */
class MicrosoftAuthModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "MicrosoftAuth"

  @ReactMethod
  fun connect(promise: Promise) = rejectUnavailable(promise, MICROSOFT_UNAVAILABLE)

  @ReactMethod
  fun acquire(accountName: String, interactive: Boolean, promise: Promise) =
    rejectUnavailable(promise, MICROSOFT_UNAVAILABLE)

  @ReactMethod
  fun disconnect(accountName: String, promise: Promise) =
    rejectUnavailable(promise, MICROSOFT_UNAVAILABLE)

  @ReactMethod
  fun cancel(promise: Promise) {
    promise.resolve(null)
  }

  @ReactMethod
  fun status(promise: Promise) =
    resolveUnavailableStatus(promise, MICROSOFT_UNAVAILABLE)
}

class MicrosoftAuthPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ) = listOf(MicrosoftAuthModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
