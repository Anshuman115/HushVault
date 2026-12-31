package com.hushvault.library

import android.app.Activity
import android.content.ContentUris
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.hushvault.cloud.CatalogFolder
import com.hushvault.cloud.SpaceStore
import java.io.File
import java.util.concurrent.Executors

private const val DELETE_ORIGINALS = 7201

/** The event that carries a [LibraryChange] to JS. */
private const val LIBRARY_CHANGED = "HushVaultLibraryChanged"

/** The delete request Android is asking the user to confirm; the counts are what the result reports. */
private class PendingDelete(val promise: Promise, val deleted: Int, val notDeleted: Int)

class LocalLibraryModule(
  context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  // Store calls block on file work, so they stay off the bridge thread.
  private val executor = Executors.newSingleThreadExecutor()
  private val lazyStore = lazy { LibraryStore.of(context).also { it.onChange = ::emitChange } }
  private val store get() = lazyStore.value

  // One renderer is open at a time and draws one page at a time, so PDF calls share one thread.
  private val pdfExecutor = Executors.newSingleThreadExecutor()
  private val pdf = PdfViewer(File(context.cacheDir, "pdf"))

  // Reset when a job is requested, not when it starts, so a cancel that arrives while it is still queued is kept.
  @Volatile
  private var cancelRequested = false

  @Volatile
  private var pendingDelete: PendingDelete? = null

  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != DELETE_ORIGINALS) return
      val request = pendingDelete ?: return
      pendingDelete = null
      if (resultCode == Activity.RESULT_OK) {
        request.promise.resolve(deleteCounts(request.deleted, request.notDeleted))
      } else {
        request.promise.reject("E_CANCELLED", "The originals were kept.")
      }
    }
  }

  init {
    context.addActivityEventListener(activityListener)
    SharedMedia.onShared = {
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("HushVaultShared", null)
    }
  }

  override fun getName(): String = "LocalLibrary"

  override fun invalidate() {
    SharedMedia.onShared = null
    if (lazyStore.isInitialized()) store.onChange = null
    reactApplicationContext.removeActivityEventListener(activityListener)
    executor.shutdown()
    pdfExecutor.execute(pdf::close)
    pdfExecutor.shutdown()
  }

  /** Resolves the content URIs of the photos, videos and PDFs shared to the app since the last call, and forgets them. */
  @ReactMethod
  fun takeSharedUris(promise: Promise) {
    promise.resolve(Arguments.fromList(SharedMedia.take()))
  }

  /**
   * Deletes the originals of the picked or shared [uris] through one system request that the user confirms.
   * Resolves `{ deleted, notDeleted }`; a URI that is not a photo or video of the media store is not deleted.
   * Rejects with `E_CANCELLED` when the user declines the request.
   */
  @ReactMethod
  fun deleteOriginals(uris: ReadableArray, promise: Promise) {
    val picked = List(uris.size()) { uris.getString(it)!! }
    executor.execute {
      try {
        val mapped = mappable(picked, ::originalUri).distinct()
        if (mapped.isEmpty()) {
          promise.resolve(deleteCounts(0, picked.size))
          return@execute
        }
        val request = MediaStore.createDeleteRequest(reactApplicationContext.contentResolver, mapped)
        pendingDelete = PendingDelete(promise, mapped.size, picked.size - mapped.size)
        checkNotNull(reactApplicationContext.currentActivity)
          .startIntentSenderForResult(request.intentSender, DELETE_ORIGINALS, null, 0, 0, 0)
      } catch (e: Exception) {
        pendingDelete = null
        promise.reject("E_LIBRARY", e)
      }
    }
  }

  // Android refuses a whole delete request over one URI that is not in the image or video collection.
  private fun originalUri(uri: String): Uri? {
    val source = Uri.parse(uri)
    val row = mediaRow(uri) ?: mediaRow(MediaStore.getMediaUri(reactApplicationContext, source).toString()) ?: return null
    val type = reactApplicationContext.contentResolver.getType(source).orEmpty()
    val collection = when {
      type.startsWith("image/") -> MediaStore.Images.Media.getContentUri(row.volume)
      type.startsWith("video/") -> MediaStore.Video.Media.getContentUri(row.volume)
      else -> return null
    }
    return ContentUris.withAppendedId(collection, row.id)
  }

  private fun deleteCounts(deleted: Int, notDeleted: Int): WritableMap = Arguments.createMap().apply {
    putInt("deleted", deleted)
    putInt("notDeleted", notDeleted)
  }

  /**
   * The new items go into the folder [folderId] when it is given. `stored` lists the picked URIs whose content
   * is in the vault: added, or already stored. Unsupported and failed URIs are not in it. A [cancelJob] stops
   * before the next file; `cancelled` counts the files not started. Progress goes out as `import` job events.
   */
  @ReactMethod
  fun importUris(uris: ReadableArray, folderId: String?, promise: Promise) {
    val list = List(uris.size()) { uris.getString(it)!! }
    cancelRequested = false
    run(promise) {
      val added = Arguments.createArray()
      val stored = Arguments.createArray()
      val progress = jobProgress(reactApplicationContext, "import")
      val outcome = runItems(list, { cancelRequested }, progress::report, "The file could not be read") { uri ->
        val imported = store.importUri(reactApplicationContext.contentResolver, Uri.parse(uri), folderId)
        if (imported != null) stored.pushString(uri)
        if (imported?.added == true) added.pushMap(imported.item.toMap())
        imported?.added == true
      }
      Arguments.createMap().apply {
        putArray("added", added)
        putArray("stored", stored)
        putInt("skipped", outcome.skipped.size)
        putInt("failed", outcome.failed.size)
        putInt("cancelled", outcome.cancelled.size)
      }
    }
  }

  /** Stops the running import or export before its next item; the items it finished stay done. */
  @ReactMethod
  fun cancelJob(promise: Promise) {
    cancelRequested = true
    promise.resolve(null)
  }

  @ReactMethod
  fun list(promise: Promise) {
    run(promise) {
      val (version, catalog) = store.snapshot()
      Arguments.createMap().apply {
        putDouble("version", version.toDouble())
        putArray("items", itemMaps(catalog.items, catalog))
        putArray("order", Arguments.fromList(catalog.order))
        putArray("folders", folderMaps(catalog.folders))
      }
    }
  }

  // Runs on the thread that saved, which holds the store's lock, so events arrive in save order.
  private fun emitChange(change: LibraryChange) {
    // The upload job can save while the app has no JS context; the next load reads the library.
    if (!reactApplicationContext.hasActiveReactInstance()) return
    val event = Arguments.createMap().apply {
      putDouble("version", change.version.toDouble())
      putArray("items", itemMaps(change.changed, change.catalog))
      putArray("removed", Arguments.fromList(change.removed))
      change.order?.let { putArray("order", Arguments.fromList(it)) }
      change.folders?.let { putArray("folders", folderMaps(it)) }
    }
    reactApplicationContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(LIBRARY_CHANGED, event)
  }

  private fun itemMaps(items: List<StoredItem>, catalog: StoredCatalog): WritableArray {
    // Reading the connected spaces opens the keystore, so it is skipped when no item is in the cloud.
    val connected = if (items.any { it.spaceKey != null }) SpaceStore.of(reactApplicationContext).list().map { it.info.key }.toSet() else emptySet()
    return Arguments.createArray().also { array -> items.forEach { array.pushMap(it.toMap(catalog, connected)) } }
  }

  private fun folderMaps(folders: List<CatalogFolder>): WritableArray =
    Arguments.createArray().also { array -> folders.forEach { array.pushMap(it.toMap()) } }

  @ReactMethod
  fun setFavourite(id: String, favourite: Boolean, promise: Promise) = run(promise) {
    store.setFavourite(id, favourite)
    null
  }

  @ReactMethod
  fun rotateItem(id: String, promise: Promise) = run(promise) {
    store.rotateItem(id)
    null
  }

  @ReactMethod
  fun renameItem(id: String, name: String, promise: Promise) = run(promise) {
    store.renameItem(id, name)
    null
  }

  @ReactMethod
  fun createFolder(name: String, promise: Promise) = run(promise) { store.createFolder(name).toMap() }

  @ReactMethod
  fun renameFolder(id: String, name: String, promise: Promise) = run(promise) {
    store.renameFolder(id, name)
    null
  }

  /** Rejects while the folder holds items. */
  @ReactMethod
  fun deleteFolder(id: String, promise: Promise) = run(promise) {
    store.deleteFolder(id)
    null
  }

  @ReactMethod
  fun addToFolder(id: String, itemIds: ReadableArray, promise: Promise) {
    val list = List(itemIds.size()) { itemIds.getString(it)!! }
    run(promise) {
      store.addToFolder(id, list)
      null
    }
  }

  @ReactMethod
  fun removeFromFolder(id: String, itemIds: ReadableArray, promise: Promise) {
    val list = List(itemIds.size()) { itemIds.getString(it)!! }
    run(promise) {
      store.removeFromFolder(id, list)
      null
    }
  }

  @ReactMethod
  fun moveToFolder(fromId: String, toId: String, itemIds: ReadableArray, promise: Promise) {
    val list = List(itemIds.size()) { itemIds.getString(it)!! }
    run(promise) {
      store.moveToFolder(fromId, toId, list)
      null
    }
  }

  @ReactMethod
  fun setFolderOrder(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) {
      store.setFolderOrder(list)
      null
    }
  }

  @ReactMethod
  fun setFolderCover(id: String, itemId: String, promise: Promise) = run(promise) {
    store.setFolderCover(id, itemId)
    null
  }

  @ReactMethod
  fun setOrder(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) {
      store.setOrder(list)
      null
    }
  }

  /** Resolves `{ done, skipped, failed, cancelled }`; only Uploaded items are removed. */
  @ReactMethod
  fun removeFromPhone(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    run(promise) { store.removeLocalCopies(list).toMap() }
  }

  /** Resolves `{ done, skipped, failed, cancelled }`; items without a local copy are skipped. Reports `export` job progress. */
  @ReactMethod
  fun exportToPhone(ids: ReadableArray, promise: Promise) {
    val list = List(ids.size()) { ids.getString(it)!! }
    cancelRequested = false
    run(promise) {
      val progress = jobProgress(reactApplicationContext, "export")
      store.exportToPhone(reactApplicationContext.contentResolver, list, { cancelRequested }, progress::report).toMap()
    }
  }

  /** Opens the PDF [id] for the viewer and resolves the size of each page as `{ w, h }`; rejects a protected or damaged file. */
  @ReactMethod
  fun openPdf(id: String, promise: Promise) = runPdf(promise) {
    Arguments.createArray().also { sizes ->
      pdf.open(id, store.mediaFile(id)).forEach { (w, h) ->
        sizes.pushMap(Arguments.createMap().apply { putInt("w", w); putInt("h", h) })
      }
    }
  }

  /** Resolves the file URI of page [page] of the open PDF [id], drawn [widthPx] px wide. */
  @ReactMethod
  fun renderPdfPage(id: String, page: Int, widthPx: Int, promise: Promise) = runPdf(promise) {
    "file://${pdf.render(id, page, widthPx).absolutePath}"
  }

  /** Closes the open PDF and deletes the pages drawn from it. */
  @ReactMethod
  fun closePdf(promise: Promise) = runPdf(promise) {
    pdf.close()
    null
  }

  private fun runPdf(promise: Promise, block: () -> Any?) {
    pdfExecutor.execute {
      try {
        promise.resolve(block())
      } catch (e: Throwable) {
        promise.reject("E_LIBRARY", e)
      }
    }
  }

  // Blocks must return null, not Unit: the bridge cannot convert kotlin.Unit and the promise would never settle.
  private fun run(promise: Promise, block: () -> Any?) {
    executor.execute {
      try {
        promise.resolve(block())
      } catch (e: Exception) {
        promise.reject("E_LIBRARY", e)
      }
    }
  }

  private fun CatalogFolder.toMap(): WritableMap = Arguments.createMap().apply {
    putString("id", id)
    putString("name", name)
    putArray("itemIds", Arguments.fromList(itemIds))
    putString("coverId", coverId)
  }

  private fun StoredItem.toMap(
    catalog: StoredCatalog = store.catalog,
    connected: Set<String> = emptySet(),
  ): WritableMap = Arguments.createMap().apply {
    val media = store.mediaFile(this@toMap)
    val thumb = store.thumbFile(this@toMap)
    putString("id", id)
    putString("name", name)
    putBoolean("favourite", favourite)
    putInt("rotation", rotation)
    putString("kind", kind)
    putString("mimeType", mimeType)
    putDouble("size", size.toDouble())
    putString("takenAt", takenAt)
    if (durationMs != null) putDouble("durationMs", durationMs.toDouble())
    putString("fileUri", "file://${media.absolutePath}")
    putString("thumbUri", if (thumb.exists()) "file://${thumb.absolutePath}" else null)
    putString("state", if (spaceKey == null) "onPhone" else if (hasLocalCopy) "uploaded" else "cloudOnly")
    putBoolean("spaceConnected", spaceKey in connected)
    putString("spaceLabel", catalog.spaces.firstOrNull { it.key == spaceKey }?.label)
  }
}

class LocalLibraryPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext,
  ): List<NativeModule> = listOf(LocalLibraryModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext,
  ): List<ViewManager<*, *>> = emptyList()
}
