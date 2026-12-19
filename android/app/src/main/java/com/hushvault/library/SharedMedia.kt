package com.hushvault.library

import android.content.Intent
import android.net.Uri

/** The photos, videos and PDFs other apps shared to HushVault, kept until JS takes them after the vault is unlocked. */
object SharedMedia {
  private val pending = mutableListOf<String>()

  /** Called after items are added by a new intent, so a running app imports them. */
  @Volatile
  var onShared: (() -> Unit)? = null

  /** Keeps the streams of a SEND or SEND_MULTIPLE [intent]; any other intent is ignored. */
  fun add(intent: Intent) {
    val uris = when (intent.action) {
      Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java))
      Intent.ACTION_SEND_MULTIPLE ->
        intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
      else -> return
    }
    if (uris.isEmpty()) return
    synchronized(pending) { pending += uris.map { it.toString() } }
    onShared?.invoke()
  }

  fun take(): List<String> = synchronized(pending) { pending.toList().also { pending.clear() } }
}
