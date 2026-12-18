package com.hushvault

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.hushvault.library.SharedMedia

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
    super.onCreate(savedInstanceState)
    // A recreated activity receives its launch intent again; its items were taken the first time.
    if (savedInstanceState == null) SharedMedia.add(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    SharedMedia.add(intent)
  }

  // ReactActivity's version disables its back callback and never re-enables it, so after one back that
  // JS leaves unhandled (Home, lock screen) every later back skips JS and leaves the app.
  override fun invokeDefaultOnBackPressed() {
    moveTaskToBack(true)
  }

  override fun getMainComponentName(): String = "HushVault"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
