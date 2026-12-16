package com.hushvault

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.hushvault.providers.GoogleDriveAuthPackage
import com.hushvault.providers.FolderBackupPackage
import com.hushvault.providers.DropboxAuthPackage
import com.hushvault.providers.MicrosoftAuthPackage
import com.hushvault.backup.BackupConsentRequiredException
import com.hushvault.backup.BackupQueuePackage
import com.hushvault.backup.BackupTransportFactory
import com.hushvault.backup.BackupTransportRegistry
import com.hushvault.backup.FolderBackupConfig
import com.hushvault.backup.FolderBackupTransport
import com.hushvault.media.MediaDurationPackage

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
