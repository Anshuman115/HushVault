package com.hushvault.crypto

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.util.Base64
import java.util.concurrent.Executors
import org.bouncycastle.crypto.generators.SCrypt

fun scryptBase64(
  passwordUtf8Base64: String,
  saltBase64: String,
  n: Int,
  r: Int,
  p: Int,
  dkLen: Int,
): String {
  val decoder = Base64.getDecoder()
  val key = SCrypt.generate(
    decoder.decode(passwordUtf8Base64),
    decoder.decode(saltBase64),
    n,
    r,
    p,
    dkLen,
  )
  return Base64.getEncoder().encodeToString(key)
}

class VaultKdfModule(
  context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  private val executor = Executors.newSingleThreadExecutor()

  override fun getName(): String = "VaultKdf"

  override fun invalidate() {
    executor.shutdown()
  }

  @ReactMethod
  fun scrypt(
    passwordUtf8Base64: String,
    saltBase64: String,
    n: Int,
    r: Int,
    p: Int,
    dkLen: Int,
    promise: Promise,
  ) {
    executor.execute {
      try {
        promise.resolve(scryptBase64(passwordUtf8Base64, saltBase64, n, r, p, dkLen))
      } catch (e: Exception) {
        promise.reject("E_KDF", e)
      }
    }
  }
}

class VaultKdfPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ): List<NativeModule> = listOf(VaultKdfModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
