package com.veilbox

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.veilbox.providers.GoogleDriveAuthPackage
import com.veilbox.providers.FolderBackupPackage
import com.veilbox.providers.DropboxAuthPackage
import com.veilbox.providers.MicrosoftAuthPackage
import com.veilbox.backup.BackupConsentRequiredException
import com.veilbox.backup.BackupQueuePackage
import com.veilbox.backup.BackupTransportFactory
import com.veilbox.backup.BackupTransportRegistry
import com.veilbox.backup.FolderBackupConfig
import com.veilbox.backup.FolderBackupTransport
import com.veilbox.media.MediaDurationPackage

class MainApplication : Application(), ReactApplication {

  override val reactNativeHost: ReactNativeHost =
      object : DefaultReactNativeHost(this) {
        override fun getPackages(): List<ReactPackage> =
            PackageList(this).packages.apply {
              add(GoogleDriveAuthPackage())
              add(FolderBackupPackage())
              add(DropboxAuthPackage())
              add(MicrosoftAuthPackage())
              add(BackupQueuePackage())
              add(MediaDurationPackage())
            }

        override fun getJSMainModuleName(): String = "index"

        override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

        override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
        override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
      }

  override val reactHost: ReactHost
    get() = getDefaultReactHost(applicationContext, reactNativeHost)

  override fun onCreate() {
    super.onCreate()
    BackupTransportRegistry.install(
      BackupTransportFactory { context, connectionId ->
        if (FolderBackupConfig.isConfigured(context, connectionId)) {
          FolderBackupTransport(context, connectionId)
        } else {
          throw BackupConsentRequiredException(
            "No background provider transport is configured",
          )
        }
      },
    )
    loadReactNative(this)
  }
}
