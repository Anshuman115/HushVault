package com.hushvault.providers

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.hushvault.backup.FolderBackupConfig
import java.io.File
import java.io.FileNotFoundException

private const val FOLDER_REQUEST_CODE = 5107

class FolderBackupModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), ActivityEventListener {
  private var chooser: Promise? = null

  init { context.addActivityEventListener(this) }
  override fun getName() = "FolderBackup"

  @ReactMethod
  fun chooseTree(promise: Promise) {
    if (chooser != null) { promise.reject("busy", "A folder picker is already open"); return }
    val activity = context.currentActivity
    if (activity == null) { promise.reject("unsupported", "Folder picker requires an active Activity"); return }
    chooser = promise
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }
    try { activity.startActivityForResult(intent, FOLDER_REQUEST_CODE) }
    catch (error: Exception) { chooser = null; promise.reject("unsupported", error.message) }
  }

  @ReactMethod
  fun persistGrant(treeUri: String, promise: Promise) {
    try {
      val uri = Uri.parse(treeUri)
      context.contentResolver.takePersistableUriPermission(
        uri,
        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
      )
      promise.resolve(null)
    } catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was not granted") }
      catch (error: Exception) { promise.reject("configuration", "Folder access could not be saved") }
  }

  @ReactMethod
  fun configureBackground(connectionId: String, directory: String, promise: Promise) {
    try {
      if (!FolderBackupConfig.configure(context, connectionId, directory)) {
        promise.reject("storage", "Folder background configuration could not be saved")
        return
      }
      promise.resolve(null)
    } catch (error: SecurityException) {
      promise.reject("E_PERMISSION_DENIED", "Folder background access was denied")
    } catch (error: IllegalArgumentException) {
      promise.reject("configuration", error.message ?: "Folder path is invalid")
    } catch (error: Exception) {
      promise.reject("storage", "Folder background configuration could not be saved")
    }
  }

  @ReactMethod
  fun write(treeUri: String, key: String, sourceUri: String, length: Double, promise: Promise) {
    try {
      val target = resolve(treeUri, key, true)
      context.contentResolver.openOutputStream(target, "w")!!.use { output ->
        openInput(sourceUri).use { input -> input.copyTo(output) }
      }
      promise.resolve(null)
    } catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was revoked") }
      catch (error: Exception) { promise.reject("storage", "Folder write failed") }
  }

  @ReactMethod
  fun read(treeUri: String, key: String, targetUri: String, promise: Promise) {
    try {
      val source = resolve(treeUri, key, false)
      context.contentResolver.openInputStream(source)!!.use { input ->
        openOutput(targetUri).use { output -> input.copyTo(output) }
      }
      promise.resolve(null)
    } catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was revoked") }
      catch (error: Exception) { promise.reject("storage", "Folder read failed") }
  }

  @ReactMethod
  fun remove(treeUri: String, key: String, promise: Promise) {
    try { DocumentsContract.deleteDocument(context.contentResolver, resolve(treeUri, key, false)); promise.resolve(null) }
    catch (error: FileNotFoundException) { promise.resolve(null) }
    catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was revoked") }
    catch (error: Exception) { promise.reject("storage", "Folder remove failed") }
  }

  @ReactMethod
  fun list(treeUri: String, prefix: String, cursor: String?, promise: Promise) {
    try {
      val parent = if (prefix.isBlank()) root(treeUri) else resolve(treeUri, prefix, false)
      val children = DocumentsContract.buildChildDocumentsUriUsingTree(Uri.parse(treeUri),
        DocumentsContract.getDocumentId(parent))
      val keys = mutableListOf<String>()
      context.contentResolver.query(children, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { cursorRows ->
        val index = cursorRows.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        while (cursorRows.moveToNext()) keys.add(cursorRows.getString(index))
      }
      val result = Arguments.createMap(); val array = Arguments.createArray()
      keys.sorted().forEach(array::pushString); result.putArray("keys", array); promise.resolve(result)
    } catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was revoked") }
      catch (error: Exception) { promise.reject("storage", "Folder list failed") }
  }

  private fun root(treeUri: String): Uri = DocumentsContract.buildDocumentUriUsingTree(Uri.parse(treeUri), DocumentsContract.getTreeDocumentId(Uri.parse(treeUri)))

  private fun resolve(treeUri: String, key: String, create: Boolean): Uri {
    require(key.isNotBlank() && !key.startsWith("/") && !key.contains("\\") && key.split('/').none { it.isBlank() || it == "." || it == ".." })
    var parent = root(treeUri)
    key.split('/').forEachIndexed { index, part ->
      val children = DocumentsContract.buildChildDocumentsUriUsingTree(Uri.parse(treeUri), DocumentsContract.getDocumentId(parent))
      var found: Uri? = null
      context.contentResolver.query(children, arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { rows ->
        val idIndex = rows.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
        val nameIndex = rows.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
        while (rows.moveToNext()) if (rows.getString(nameIndex) == part) found = DocumentsContract.buildDocumentUriUsingTree(Uri.parse(treeUri), rows.getString(idIndex))
      }
      if (found == null) {
        if (!create) throw java.io.FileNotFoundException(part)
        found = DocumentsContract.createDocument(context.contentResolver, parent,
          if (index == key.split('/').lastIndex) "application/octet-stream" else DocumentsContract.Document.MIME_TYPE_DIR, part)
          ?: throw java.io.IOException("Could not create document")
      }
      parent = found!!
    }
    return parent
  }

  private fun openInput(value: String) = if (value.startsWith("file://")) File(Uri.parse(value).path!!).inputStream() else context.contentResolver.openInputStream(Uri.parse(value))!!
  private fun openOutput(value: String) = if (value.startsWith("file://")) File(Uri.parse(value).path!!).outputStream() else context.contentResolver.openOutputStream(Uri.parse(value), "w")!!

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != FOLDER_REQUEST_CODE) return
    val promise = chooser ?: return; chooser = null
    if (resultCode != Activity.RESULT_OK || data?.data == null) { promise.resolve(null); return }
    val uri = data.data!!
    try {
      context.contentResolver.takePersistableUriPermission(uri, data.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
      val result = Arguments.createMap(); result.putString("uri", uri.toString()); result.putString("label", uri.lastPathSegment ?: "Selected folder"); promise.resolve(result)
    } catch (error: SecurityException) { promise.reject("E_PERMISSION_DENIED", "Folder access was not granted") }
  }
  override fun onNewIntent(intent: Intent) = Unit
}

class FolderBackupPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext) = listOf(FolderBackupModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
