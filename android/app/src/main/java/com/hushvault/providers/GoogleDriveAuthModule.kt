package com.hushvault.providers

import android.accounts.Account
import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.google.android.gms.auth.api.identity.AuthorizationClient
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.auth.api.identity.RevokeAccessRequest
import com.google.android.gms.auth.GoogleAuthException
import com.google.android.gms.auth.GoogleAuthUtil
import com.google.android.gms.auth.GooglePlayServicesAvailabilityException
import com.google.android.gms.auth.UserRecoverableAuthException
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import java.io.IOException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

private const val GOOGLE_ACCOUNT_TYPE = "com.google"
private const val DRIVE_FILE_SCOPE =
  "https://www.googleapis.com/auth/drive.file"
private const val AUTH_REQUEST_CODE = 4107

class GoogleDriveAuthModule(
  private val context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context), ActivityEventListener, LifecycleEventListener {

  private val authorizationClient: AuthorizationClient =
    Identity.getAuthorizationClient(context)
  private var pendingPromise: Promise? = null
  private var pendingRequestCode: Int? = null
  private var requestGeneration = 0L
  private var pendingGeneration: Long? = null
  private var pendingIdentityRecovery: IdentityRecovery? = null
  private var nextRequestCode = AUTH_REQUEST_CODE
  private var invalidated = false
  private val identityExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val mainHandler = Handler(Looper.getMainLooper())

  private data class IdentityRecovery(
    val accountName: String,
    val accountLabel: String,
    val accessToken: String,
    val grantedScopes: List<String>,
    val requestCode: Int,
    val generation: Long,
  )

  init {
    context.addActivityEventListener(this)
    context.addLifecycleEventListener(this)
  }

  override fun getName(): String = "GoogleDriveAuth"

  @ReactMethod
  fun connect(promise: Promise) {
    authorize(
      accountName = null,
      interactive = true,
      prompt = AuthorizationRequest.Prompt.SELECT_ACCOUNT,
      promise = promise,
    )
  }

  @ReactMethod
  fun acquire(accountName: String, interactive: Boolean, promise: Promise) {
    if (accountName.isBlank()) {
      promise.reject("configuration", "Google account identity is missing")
      return
    }
    authorize(
      accountName = accountName,
      interactive = interactive,
      prompt = AuthorizationRequest.Prompt.NOT_SET,
      promise = promise,
    )
  }

  @ReactMethod
  fun disconnect(accountId: String, accountName: String, promise: Promise) {
    if (accountId.isBlank() || accountName.isBlank()) {
      promise.reject("configuration", "Google account identity is missing")
      return
    }
    identityExecutor.execute {
      try {
        @Suppress("DEPRECATION")
        val resolvedAccountId = GoogleAuthUtil.getAccountId(context, accountName)
        mainHandler.post {
          if (resolvedAccountId != accountId) {
            promise.reject(
              "account-mismatch",
              "Google account identity no longer matches the saved connection",
            )
            return@post
          }
          if (!hasPlayServices(promise)) return@post
          val request = RevokeAccessRequest.builder()
            .setAccount(Account(accountName, GOOGLE_ACCOUNT_TYPE))
            .setScopes(listOf(Scope(DRIVE_FILE_SCOPE)))
            .build()
          authorizationClient.revokeAccess(request)
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { error -> reject(promise, error) }
        }
      } catch (error: GooglePlayServicesAvailabilityException) {
        mainHandler.post {
          promise.reject(
            "unsupported",
            "Google Play services could not verify the saved account identity",
          )
        }
      } catch (error: IOException) {
        mainHandler.post {
          promise.reject(
            "network",
            "Google account identity could not be verified",
          )
        }
      } catch (error: Exception) {
        mainHandler.post {
          promise.reject(
            "unsupported",
            "Google did not provide a stable account identity",
          )
        }
      }
    }
  }

  @ReactMethod
  fun cancel(promise: Promise) {
    val current = pendingPromise
    if (current == null) {
      promise.resolve(null)
      return
    }
    cancelPendingRequest("Google sign-in was cancelled")
    promise.resolve(null)
  }

  private fun authorize(
    accountName: String?,
    interactive: Boolean,
    prompt: Int,
    promise: Promise,
  ) {
    if (invalidated) {
      promise.reject("unsupported", "Google authorization is unavailable")
      return
    }
    if (pendingPromise != null) {
      promise.reject("busy", "A Google authorization request is already active")
      return
    }
    if (!hasPlayServices(promise)) return
    val builder = AuthorizationRequest.builder()
      .setRequestedScopes(listOf(Scope(DRIVE_FILE_SCOPE)))
      .setPrompt(prompt)
    if (accountName != null) {
      builder.setAccount(Account(accountName, GOOGLE_ACCOUNT_TYPE))
    }
    val requestCode = nextRequestCode
    val generation = ++requestGeneration
    nextRequestCode = if (nextRequestCode == 65000) AUTH_REQUEST_CODE else nextRequestCode + 1
    pendingPromise = promise
    pendingRequestCode = requestCode
    pendingGeneration = generation
    authorizationClient.authorize(builder.build())
      .addOnSuccessListener { result ->
        if (!isCurrent(requestCode, generation)) return@addOnSuccessListener
        if (result.hasResolution()) {
          if (!interactive) {
            settleFailure(
              "consent-required",
              "Google Drive permission requires consent",
              requestCode,
              generation,
            )
          } else {
            launchResolution(result, requestCode, generation)
          }
        } else {
          finish(result, requestCode, generation)
        }
      }
      .addOnFailureListener { error ->
        if (isCurrent(requestCode, generation)) settleFailure(error, requestCode, generation)
      }
  }

  private fun isCurrent(requestCode: Int, generation: Long): Boolean {
    return !invalidated &&
      pendingRequestCode == requestCode &&
      pendingGeneration == generation &&
      pendingPromise != null
  }

  private fun launchResolution(
    result: AuthorizationResult,
    requestCode: Int,
    generation: Long,
  ) {
    if (!isCurrent(requestCode, generation)) return
    val activity = context.currentActivity
    val pendingIntent = result.pendingIntent
    if (activity == null || pendingIntent == null) {
      settleFailure(
        "unsupported",
        "Google authorization is unavailable without an active Activity",
        requestCode,
        generation,
      )
      return
    }
    try {
      activity.startIntentSenderForResult(
        pendingIntent.intentSender,
        requestCode,
        null,
        0,
        0,
        0,
      )
    } catch (error: Exception) {
      settleFailure(error, requestCode, generation)
    }
  }

  private fun finish(result: AuthorizationResult, requestCode: Int, generation: Long) {
    if (!isCurrent(requestCode, generation)) return
    val accessToken = result.accessToken
    val account = result.toGoogleSignInAccount()
    val accountName = account?.account?.name
    val accountLabel = account?.displayName ?: account?.email ?: accountName
    val grantedScopes = result.grantedScopes.orEmpty()
    if (accessToken.isNullOrBlank()) {
      settleFailure("consent-required", "Google Drive access was not granted", requestCode, generation)
      return
    }
    if (accountName.isNullOrBlank() || accountLabel.isNullOrBlank()) {
      settleFailure(
        "configuration",
        "Google did not return the selected account identity",
        requestCode,
        generation,
      )
      return
    }
    if (!grantedScopes.contains(DRIVE_FILE_SCOPE)) {
      settleFailure("consent-required", "Google Drive permission was not granted", requestCode, generation)
      return
    }
    resolveStableAccountId(
      accountName,
      accountLabel,
      accessToken,
      grantedScopes,
      requestCode,
      generation,
    )
  }

  private fun resolveStableAccountId(
    accountName: String,
    accountLabel: String,
    accessToken: String,
    grantedScopes: List<String>,
    requestCode: Int,
    generation: Long,
  ) {
    identityExecutor.execute {
      try {
        @Suppress("DEPRECATION")
        val accountId = GoogleAuthUtil.getAccountId(context, accountName)
        mainHandler.post {
          if (accountId.isNullOrBlank()) {
            settleFailure(
              "unsupported",
              "Google did not return a stable account identity",
              requestCode,
              generation,
            )
            return@post
          }
          val payload = Arguments.createMap()
          payload.putString("accountId", accountId)
          payload.putString("accountName", accountName)
          payload.putString("accountLabel", accountLabel)
          payload.putString("accessToken", accessToken)
          val grantedScopesArray = Arguments.createArray()
          grantedScopes.forEach { grantedScopesArray.pushString(it) }
          payload.putArray("grantedScopes", grantedScopesArray)
          settleSuccess(payload, requestCode, generation)
        }
      } catch (error: GooglePlayServicesAvailabilityException) {
        mainHandler.post {
          settleFailure(
            "unsupported",
            "Google Play services could not provide a stable account identity",
            requestCode,
            generation,
          )
        }
      } catch (error: UserRecoverableAuthException) {
        mainHandler.post {
          if (!isCurrent(requestCode, generation)) return@post
          val recoveryIntent = error.intent
          if (recoveryIntent == null) {
            settleFailure(
              "consent-required",
              "Google account consent is required but no recovery Intent was provided",
              requestCode,
              generation,
            )
            return@post
          }
          pendingIdentityRecovery = IdentityRecovery(
            accountName,
            accountLabel,
            accessToken,
            grantedScopes,
            requestCode,
            generation,
          )
          launchRecovery(recoveryIntent, requestCode, generation)
        }
      } catch (error: IOException) {
        mainHandler.post {
          settleFailure(
            "network",
            "Google account identity could not be verified",
            requestCode,
            generation,
          )
        }
      } catch (error: GoogleAuthException) {
        mainHandler.post {
          settleFailure(
            "unsupported",
            "Google did not provide a stable account identity",
            requestCode,
            generation,
          )
        }
      } catch (error: Exception) {
        mainHandler.post {
          settleFailure(
            "unsupported",
            "Google did not provide a stable account identity",
            requestCode,
            generation,
          )
        }
      }
    }
  }

  private fun launchRecovery(
    intent: Intent,
    requestCode: Int,
    generation: Long,
  ) {
    if (!isCurrent(requestCode, generation)) return
    val activity = context.currentActivity
    try {
      if (activity == null) {
        settleFailure(
          "unsupported",
          "Google account consent is unavailable without an active Activity",
          requestCode,
          generation,
        )
        return
      }
      activity.startActivityForResult(intent, requestCode)
    } catch (error: Exception) {
      settleFailure(error, requestCode, generation)
    }
  }

  private fun hasPlayServices(promise: Promise): Boolean {
    val status = GoogleApiAvailability.getInstance()
      .isGooglePlayServicesAvailable(context)
    if (status == ConnectionResult.SUCCESS) return true
    promise.reject(
      "unsupported",
      "Google Play services are unavailable on this device",
    )
    return false
  }

  private fun reject(promise: Promise, error: Exception) {
    val apiException = error as? ApiException
    val code = if (apiException != null) statusCode(apiException.statusCode) else "network"
    promise.reject(code, error.message ?: "Google authorization failed")
  }

  private fun settleFailure(error: Exception, requestCode: Int, generation: Long) {
    val apiException = error as? ApiException
    if (apiException != null) {
      settleFailure(
        statusCode(apiException.statusCode),
        apiException.message ?: "Google authorization failed",
        requestCode,
        generation,
      )
    } else {
      settleFailure("network", error.message ?: "Google authorization failed", requestCode, generation)
    }
  }

  private fun statusCode(status: Int): String {
    return when (status) {
      CommonStatusCodes.CANCELED -> "cancelled"
      CommonStatusCodes.RESOLUTION_REQUIRED -> "consent-required"
      ConnectionResult.SERVICE_MISSING,
      ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED,
      ConnectionResult.SERVICE_DISABLED,
      ConnectionResult.API_UNAVAILABLE -> "unsupported"
      else -> "network"
    }
  }

  private fun settleFailure(
    code: String,
    message: String,
    requestCode: Int,
    generation: Long,
  ) {
    if (!isCurrent(requestCode, generation)) return
    val promise = pendingPromise ?: return
    pendingPromise = null
    pendingRequestCode = null
    pendingGeneration = null
    pendingIdentityRecovery = null
    promise.reject(code, message)
  }

  private fun settleSuccess(value: Any?, requestCode: Int, generation: Long) {
    if (!isCurrent(requestCode, generation)) return
    val promise = pendingPromise ?: return
    pendingPromise = null
    pendingRequestCode = null
    pendingGeneration = null
    pendingIdentityRecovery = null
    promise.resolve(value)
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?,
  ) {
    val generation = pendingGeneration ?: return
    if (!isCurrent(requestCode, generation)) return
    val recovery = pendingIdentityRecovery
    if (recovery != null) {
      pendingIdentityRecovery = null
      if (resultCode != Activity.RESULT_OK) {
        settleFailure(
          "consent-required",
          "Google account consent was cancelled",
          requestCode,
          generation,
        )
        return
      }
      resolveStableAccountId(
        recovery.accountName,
        recovery.accountLabel,
        recovery.accessToken,
        recovery.grantedScopes,
        recovery.requestCode,
        recovery.generation,
      )
      return
    }
    if (resultCode != Activity.RESULT_OK || data == null) {
      settleFailure("cancelled", "Google sign-in was cancelled", requestCode, generation)
      return
    }
    try {
      finish(authorizationClient.getAuthorizationResultFromIntent(data), requestCode, generation)
    } catch (error: ApiException) {
      settleFailure(error, requestCode, generation)
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun cancelPendingRequest(message: String) {
    requestGeneration += 1
    val current = pendingPromise
    pendingPromise = null
    pendingRequestCode = null
    pendingGeneration = null
    pendingIdentityRecovery = null
    current?.reject("cancelled", message)
  }

  private fun permanentlyInvalidate() {
    if (invalidated) return
    invalidated = true
    cancelPendingRequest("Google sign-in was interrupted")
    identityExecutor.shutdownNow()
    context.removeActivityEventListener(this)
    context.removeLifecycleEventListener(this)
  }

  override fun onHostResume() = Unit

  override fun onHostPause() = Unit

  override fun onHostDestroy() {
    cancelPendingRequest("Google sign-in was interrupted")
  }

  override fun invalidate() {
    permanentlyInvalidate()
    super.invalidate()
  }

  override fun onCatalystInstanceDestroy() {
    permanentlyInvalidate()
    super.onCatalystInstanceDestroy()
  }
}

class GoogleDriveAuthPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ) = listOf(GoogleDriveAuthModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
