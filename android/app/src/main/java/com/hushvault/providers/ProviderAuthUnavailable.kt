package com.hushvault.providers

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise

internal data class ProviderAuthAvailability(
  val provider: String,
  val reason: String,
)

internal fun unavailableAvailability(provider: String, reason: String) =
  ProviderAuthAvailability(provider = provider, reason = reason)

internal fun rejectUnavailable(promise: Promise, availability: ProviderAuthAvailability) {
  promise.reject("configuration", availability.reason)
}

internal fun resolveUnavailableStatus(
  promise: Promise,
  availability: ProviderAuthAvailability,
) {
  val status = Arguments.createMap().apply {
    putBoolean("available", false)
    putString("code", "configuration")
    putString("provider", availability.provider)
    putString("reason", availability.reason)
  }
  promise.resolve(status)
}
