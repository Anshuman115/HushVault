package com.hushvault.cloud

import android.accounts.AccountManager
import android.app.Activity
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Intent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.uimanager.ViewManager
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes
import com.google.android.gms.common.AccountPicker
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.hushvault.library.LibraryStore
import com.hushvault.library.jobProgress
import org.json.JSONObject
import java.io.IOException
import java.util.Base64
import java.util.concurrent.Executors
import kotlin.coroutines.cancellation.CancellationException

private const val PICK_ACCOUNT = 7101
private const val AUTHORIZE = 7102
private val CANCEL_CODES = setOf(CommonStatusCodes.CANCELED, GoogleSignInStatusCodes.SIGN_IN_CANCELLED)

class CloudVaultModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  // One thread runs every call that blocks, in the order JS made them.
  private val executor = Executors.newSingleThreadExecutor()

  // Thumbnails load on their own thread so a download or a cancel never waits behind a screenful of them.
  private val thumbnailExecutor = Executors.newSingleThreadExecutor()

  // Reset when a removal is requested, not when it starts, so a cancel that arrives while it is still queued is kept.
  @Volatile
  private var jobCancelRequested = false

  @Volatile
  private var connecting: Promise? = null

  @Volatile
  private var connectingAccount = ""

  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if (connecting == null) return
      try {
        when (requestCode) {
          PICK_ACCOUNT -> {
            val account = data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
            if (resultCode == Activity.RESULT_OK && account != null) authorize(activity, account) else finishConnect(null)
          }
          AUTHORIZE -> {
            val token = authorizedToken(activity, resultCode, data)
            if (token != null) saveAccount(token) else finishConnect(null)
          }
        }
      } catch (e: Exception) {
        failConnect(e)
      }
    }
  }

  init {
    context.addActivityEventListener(activityListener)
  }

  override fun getName(): String = "CloudVault"

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(activityListener)
    executor.shutdown()
    thumbnailExecutor.shutdown()
  }

  /** [vaultConfigJson] is the stored vault config, which carries the vaultId; it becomes `vault.json`. */
  @ReactMethod
  fun setSession(vaultKeyBase64: String, vaultConfigJson: String, promise: Promise) {
    // Not queued: the session must change in the order JS asked, even while a download holds the executor.
    settle(promise) {
      CloudSession.replace(session(vaultKeyBase64, vaultConfigJson))
      // A publish that failed or was cut short last session is repaired at every unlock.
      executor.execute {
        try {
          republishStale()
        } catch (_: Exception) {
          // Offline now; the next unlock or catalog edit tries again.
        }
      }
      null
    }
  }

  /** The `vault.json` text of every vault in the connected account [spaceKey]. */
  @ReactMethod
  fun findVaults(spaceKey: String, promise: Promise) {
    run(promise) {
      val record = SpaceStore.of(reactApplicationContext).list().first { it.info.key == spaceKey }
      Arguments.fromList(
        findVaultConfigs({ openSpace(reactApplicationContext, record, it) }, cloudTempDir(reactApplicationContext)),
      )
    }
  }

  /**
   * New phone: [vaultKeyBase64] unlocked the config [vaultConfigJson] found in a connected account.
   * Reads the newest catalog, fills the library with Cloud only items and writes the vault to every connected account.
   */
  @ReactMethod
  fun openVault(vaultKeyBase64: String, vaultConfigJson: String, promise: Promise) {
    run(promise) {
      session(vaultKeyBase64, vaultConfigJson).engine(reactApplicationContext).open()
      null
    }
  }

  /** The vault was unlocked with its recovery key and given a new password: [vaultConfigJson] is the new config. */
  @ReactMethod
  fun publishVault(vaultKeyBase64: String, vaultConfigJson: String, promise: Promise) {
    run(promise) {
      check(!UploadState.status.running) { "Wait for the upload to finish." }
      session(vaultKeyBase64, vaultConfigJson).engine(reactApplicationContext).publishVault()
      null
    }
  }

  /**
   * The vault password changed: [vaultConfigJson] is the new config. It becomes this session's config and `vault.json`
   * in every connected space, whose older `vault.json` versions are deleted. Rejects while an upload runs.
   */
  @ReactMethod
  fun changeVaultPassword(vaultKeyBase64: String, vaultConfigJson: String, promise: Promise) {
    run(promise) {
      check(!UploadState.status.running) { "Wait for the upload to finish." }
      val next = session(vaultKeyBase64, vaultConfigJson)
      CloudSession.replace(next)
      next.sharedEngine(reactApplicationContext).changeVaultPassword()
      null
    }
  }

  /**
   * Sends the local catalog to every connected space after a folder edit. Does nothing without a connected space
   * or while an upload runs; that run's own catalog write carries the edit.
   */
  @ReactMethod
  fun publishCatalog(promise: Promise) {
    run(promise) {
      republishStale()
      null
    }
  }

  private fun republishStale() {
    val session = unlockedSession()
    if (!UploadState.status.running && SpaceStore.of(reactApplicationContext).list().isNotEmpty()) {
      session.sharedEngine(reactApplicationContext).republishIfStale()
    }
  }

  /** Resolves the thumbnail file URI once the encrypted thumbnail is downloaded and decrypted. */
  @ReactMethod
  fun loadThumbnail(id: String, promise: Promise) {
    thumbnailExecutor.execute {
      settle(promise) {
        unlockedSession().thumbnailEngine(reactApplicationContext).downloadThumbnail(id)
        "file://${LibraryStore.of(reactApplicationContext).thumbFile(id).absolutePath}"
      }
    }
  }

  @ReactMethod
  fun clearSession(promise: Promise) {
    settle(promise) {
      CloudSession.replace(null)
      null
    }
  }

  @ReactMethod
  fun listSpaces(promise: Promise) {
    run(promise) {
      val vaultId = unlockedSession().vaultId
      val spaces = Arguments.createArray()
      for (record in SpaceStore.of(reactApplicationContext).list()) {
        // A space that cannot be reached still shows, so it can be disconnected offline.
        val free = try {
          openSpace(reactApplicationContext, record, vaultId).freeBytes()
        } catch (_: Exception) {
          null
        }
        spaces.pushMap(spaceMap(record.info, free, record.limitBytes))
      }
      spaces
    }
  }

  /** Resolves the connected space, or null when the user cancelled Google sign-in. */
  @ReactMethod
  fun connectGoogleDrive(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null || connecting != null) {
      promise.reject("E_CLOUD", "Google sign-in is not available right now.")
      return
    }
    // A new account is merged into the catalog, which an upload in progress would overwrite.
    if (CloudSession.current != null && UploadState.status.running) {
      promise.reject("E_CLOUD", "Wait for the upload to finish.")
      return
    }
    connecting = promise
    // The chooser is shown every time so a second account can be picked.
    val chooser = AccountPicker.newChooseAccountIntent(
      AccountPicker.AccountChooserOptions.Builder()
        .setAllowableAccountsTypes(listOf("com.google"))
        .setAlwaysShowAccountPicker(true)
        .build(),
    )
    activity.startActivityForResult(chooser, PICK_ACCOUNT)
  }

  /**
   * [values] holds accountId, accessKeyId, secretAccessKey, bucket and limitBytes. Checks the keys against the bucket,
   * saves the space and resolves it. Rejects with a message the user can act on when Cloudflare refuses the keys.
   */
  @ReactMethod
  fun connectR2(values: ReadableMap, promise: Promise) {
    val credential = R2Credential(
      values.getString("accountId")!!,
      values.getString("accessKeyId")!!,
      values.getString("secretAccessKey")!!,
      values.getString("bucket")!!,
      values.getDouble("limitBytes").toLong(),
    )
    connectS3Space(SpaceRecord(r2SpaceInfo(credential), credential.toJson()), promise)
  }

  /**
   * [values] holds endpoint, region, accessKeyId, secretAccessKey, bucket and limitBytes. The endpoint must be https.
   * Checks the keys against the bucket, saves the space and resolves it. Rejects with a message the user can act on.
   */
  @ReactMethod
  fun connectS3(values: ReadableMap, promise: Promise) {
    val credential = try {
      S3Credential(
        httpsEndpoint(values.getString("endpoint")!!),
        values.getString("region")!!,
        values.getString("accessKeyId")!!,
        values.getString("secretAccessKey")!!,
        values.getString("bucket")!!,
        values.getDouble("limitBytes").toLong(),
      )
    } catch (e: IOException) {
      promise.reject("E_CLOUD", e)
      return
    }
    connectS3Space(SpaceRecord(s3SpaceInfo(credential), credential.toJson()), promise)
  }

  private fun connectS3Space(record: SpaceRecord, promise: Promise) {
    // A new space is merged into the catalog, which an upload in progress would overwrite.
    if (CloudSession.current != null && UploadState.status.running) {
      promise.reject("E_CLOUD", "Wait for the upload to finish.")
      return
    }
    run(promise) {
      val credential = record.s3Credential()
      S3Space(record.info, "", credential).verify()
      saveAndAttach(record)
      spaceMap(record.info, null, credential.limitBytes)
    }
  }

  /** Changes the size limit of the R2 or S3 space [spaceKey], and with it the free space placement sees. */
  @ReactMethod
  fun setSpaceLimit(spaceKey: String, limitBytes: Double, promise: Promise) {
    run(promise) {
      val store = SpaceStore.of(reactApplicationContext)
      store.add(store.list().first { it.info.key == spaceKey }.withLimit(limitBytes.toLong()))
      CloudSession.current?.dropSharedEngine()
      null
    }
  }

  @ReactMethod
  fun disconnectSpace(spaceKey: String, promise: Promise) {
    run(promise) {
      check(!UploadState.status.running) { "Wait for the upload to finish." }
      SpaceStore.of(reactApplicationContext).remove(spaceKey)
      CloudSession.current?.dropSharedEngine()
      LibraryStore.of(reactApplicationContext).spacesChanged()
      null
    }
  }

  /** Uploads the Phone only items among [ids] to the space [spaceKey], or to the one with the most free space when it is null; rejects while a run is active. */
  @ReactMethod
  fun startUpload(ids: ReadableArray, spaceKey: String?, promise: Promise) {
    val wanted = List(ids.size()) { ids.getString(it)!! }.toSet()
    run(promise) {
      unlockedSession()
      check(!UploadState.status.running) { "An upload is already running." }
      val spaces = SpaceStore.of(reactApplicationContext).list()
      check(spaceKey == null || spaces.any { it.info.key == spaceKey }) { "That storage space is not connected." }
      val items = LibraryStore.of(reactApplicationContext).state().items.filter { it.spaceKey == null && it.id in wanted }
      if (items.isEmpty()) return@run null
      val bytes = items.sumOf { it.size }
      UploadState.begin(items.map { it.id }, bytes, spaceKey)
      val job = JobInfo.Builder(UPLOAD_JOB_ID, ComponentName(reactApplicationContext, UploadJobService::class.java))
        .setUserInitiated(true)
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setEstimatedNetworkBytes(0, bytes)
        .build()
      if (reactApplicationContext.getSystemService(JobScheduler::class.java).schedule(job) != JobScheduler.RESULT_SUCCESS) {
        UploadState.status = UploadStatus()
        error("The upload could not be started.")
      }
      null
    }
  }

  @ReactMethod
  fun cancelUpload(promise: Promise) {
    UploadState.cancelRequested = true
    // A job that is still waiting, for example for a network, never runs to see the flag.
    if (UploadState.cancelBeforeStart()) {
      reactApplicationContext.getSystemService(JobScheduler::class.java).cancel(UPLOAD_JOB_ID)
    }
    promise.resolve(null)
  }

  /** The user has seen the finished upload's summary; [uploadStatus] is idle from now on. */
  @ReactMethod
  fun acknowledgeUpload(promise: Promise) {
    UploadState.acknowledge()
    promise.resolve(null)
  }

  @ReactMethod
  fun downloadItem(id: String, promise: Promise) {
    // Reset here, not when the download starts, so a cancel that arrives while it is still queued is kept.
    DownloadState.begin()
    run(promise) {
      val engine = engine()
      if (DownloadState.cancelRequested) throw CancellationException()
      engine.download(id) { received, total ->
        DownloadState.progress = DownloadProgress(received, total)
        if (DownloadState.cancelRequested) throw CancellationException()
      }
      null
    }
  }

  @ReactMethod
  fun cancelDownload(promise: Promise) {
    DownloadState.cancelRequested = true
    promise.resolve(null)
  }

  @ReactMethod
  fun downloadStatus(promise: Promise) {
    val progress = DownloadState.progress
    promise.resolve(
      Arguments.createMap().apply {
        putDouble("receivedBytes", progress.receivedBytes.toDouble())
        putDouble("totalBytes", progress.totalBytes.toDouble())
      },
    )
  }

  /** Rejects while an upload runs. Resolves `{ done, skipped, failed, cancelled }`; reports `removeFromCloud` job progress. */
  @ReactMethod
  fun removeFromCloud(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    jobCancelRequested = false
    run(promise) {
      val progress = jobProgress(reactApplicationContext, "removeFromCloud")
      unlockedSession().sharedEngine(reactApplicationContext).removeFromCloud(list, { jobCancelRequested }, progress::report).toMap()
    }
  }

  /** Rejects while an upload runs. Resolves `{ done, skipped, failed, cancelled }`; reports `delete` job progress. */
  @ReactMethod
  fun deleteFromBoth(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    jobCancelRequested = false
    run(promise) {
      val progress = jobProgress(reactApplicationContext, "delete")
      unlockedSession().sharedEngine(reactApplicationContext).deleteFromBoth(list, { jobCancelRequested }, progress::report).toMap()
    }
  }

  /** Stops the running removal or delete before its next chunk of items; the chunks it finished stay done. */
  @ReactMethod
  fun cancelJob(promise: Promise) {
    jobCancelRequested = true
    promise.resolve(null)
  }

  @ReactMethod
  fun uploadStatus(promise: Promise) {
    val status = UploadState.status
    promise.resolve(
      Arguments.createMap().apply {
        putBoolean("running", status.running)
        putInt("doneItems", status.doneItems)
        putInt("totalItems", status.totalItems)
        putDouble("sentBytes", status.sentBytes.toDouble())
        putDouble("totalBytes", status.totalBytes.toDouble())
        putArray("runIds", Arguments.fromList(status.runIds))
        putArray("sentIds", Arguments.fromList(status.sentIds))
        putArray("currentIds", Arguments.fromList(status.currentIds))
        putMap(
          "itemProgress",
          Arguments.createMap().apply {
            status.itemProgress.forEach { (id, progress) ->
              putMap(
                id,
                Arguments.createMap().apply {
                  putDouble("sent", progress.first.toDouble())
                  putDouble("total", progress.second.toDouble())
                },
              )
            }
          },
        )
        putArray("noRoom", Arguments.fromList(status.noRoom))
        putBoolean("stopped", status.stopped)
        putString("error", status.error)
      },
    )
  }

  private fun unlockedSession() = checkNotNull(CloudSession.current) { "Unlock HushVault first." }

  private fun session(vaultKeyBase64: String, vaultConfigJson: String) = CloudSession.Session(
    JSONObject(vaultConfigJson).getString("vaultId"),
    Base64.getDecoder().decode(vaultKeyBase64),
    vaultConfigJson.toByteArray(),
  )

  // The upload job runs its own engine in parallel, and two engines must not write the catalog together.
  private fun engine(): CloudEngine {
    val session = unlockedSession()
    check(!UploadState.status.running) { "Wait for the upload to finish." }
    return session.sharedEngine(reactApplicationContext)
  }

  private fun authorize(activity: Activity, account: String) {
    connectingAccount = account
    Identity.getAuthorizationClient(activity).authorize(GoogleAuth.request(account))
      .addOnSuccessListener { result ->
        try {
          if (result.hasResolution()) {
            activity.startIntentSenderForResult(result.pendingIntent!!.intentSender, AUTHORIZE, null, 0, 0, 0)
          } else {
            saveAccount(result.accessToken!!)
          }
        } catch (e: Exception) {
          failConnect(e)
        }
      }
      .addOnFailureListener { failConnect(googleDenied(it)) }
  }

  /** The access token, or null when the user cancelled. A denied or blocked authorization throws. */
  private fun authorizedToken(activity: Activity, resultCode: Int, data: Intent?): String? {
    if (resultCode != Activity.RESULT_OK && data == null) return null
    try {
      return Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data).accessToken!!
    } catch (e: ApiException) {
      if (resultCode != Activity.RESULT_OK && e.statusCode in CANCEL_CODES) return null
      throw googleDenied(e)
    }
  }

  // Google's own message says why, for example access_denied when the app is not verified or the account is not a test user.
  private fun googleDenied(cause: Exception) =
    Exception("Google did not allow HushVault to use this account. ${cause.message}", cause)

  private fun saveAccount(accessToken: String) {
    val account = connectingAccount
    executor.execute {
      try {
        val info = fetchGoogleAccount(accessToken)
        saveAndAttach(SpaceRecord(info, account))
        finishConnect(spaceMap(info, null, null))
      } catch (e: Exception) {
        failConnect(e)
      }
    }
  }

  /** Saves a verified space and, when it is the first of its kind, merges its catalog into the open vault; a failed attach removes it again. */
  private fun saveAndAttach(record: SpaceRecord) {
    val store = SpaceStore.of(reactApplicationContext)
    val first = store.list().none { it.info.key == record.info.key }
    store.add(record)
    // Without a session this is Open existing vault, which has no vault key yet and reads the catalog itself.
    val session = CloudSession.current
    session?.dropSharedEngine()
    if (first && session != null) {
      try {
        session.sharedEngine(reactApplicationContext).attach(record.info.key)
      } catch (e: Exception) {
        store.remove(record.info.key)
        session.dropSharedEngine()
        throw e
      }
      LibraryStore.of(reactApplicationContext).spacesChanged()
    }
  }

  /** A space as the JS side sees it; [limitBytes] is set for an R2 or S3 space only. */
  private fun spaceMap(info: SpaceInfo, freeBytes: Long?, limitBytes: Long?) = Arguments.createMap().apply {
    putString("key", info.key)
    putString("type", info.type)
    putString("label", info.label)
    if (freeBytes == null) putNull("freeBytes") else putDouble("freeBytes", freeBytes.toDouble())
    if (limitBytes != null) putDouble("limitBytes", limitBytes.toDouble())
  }

  private fun finishConnect(space: Any?) {
    val promise = connecting ?: return
    connecting = null
    promise.resolve(space)
  }

  private fun failConnect(error: Exception) {
    val promise = connecting ?: return
    connecting = null
    promise.reject("E_CLOUD", error)
  }

  private fun run(promise: Promise, block: () -> Any?) = executor.execute { settle(promise, block) }

  // Blocks must return null, not Unit: the bridge cannot convert kotlin.Unit and the promise would never settle.
  private fun settle(promise: Promise, block: () -> Any?) {
    try {
      promise.resolve(block())
    } catch (e: Exception) {
      promise.reject("E_CLOUD", e)
    }
  }
}

class CloudVaultPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ): List<NativeModule> = listOf(CloudVaultModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
