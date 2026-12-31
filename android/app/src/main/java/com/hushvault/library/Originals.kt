package com.hushvault.library

import java.net.URLDecoder

/** A row of the media store; its [id] is the same in the image, video and file collections of the [volume]. */
data class MediaRow(val volume: String, val id: Long)

private val MEDIA_STORE = Regex("content://media/([^/]+)/(?:images/media|video/media|file)/(\\d+)")

// Google Photos wraps the media store URI. ORIGINAL/NONE says the shared bytes are the original without edits, and
// REQUIRE_ORIGINAL the same with its location, sent to an app that has the media location permission. For anything
// else the vault holds a different picture, so the original must stay.
private val GOOGLE_PHOTOS =
  Regex("content://com\\.google\\.android\\.apps\\.photos\\.contentprovider/[^/]+/[^/]+/([^/]+)/(?:REQUIRE_)?ORIGINAL/NONE/.*")

// The Downloads view of the Files app names a file by its media store id.
private val DOWNLOADS = Regex("content://com\\.android\\.providers\\.downloads\\.documents/document/msf%3A(\\d+)")

/** The media store row that [uri] names by itself, or null when it names none. */
fun mediaRow(uri: String): MediaRow? {
  DOWNLOADS.matchEntire(uri)?.let { return MediaRow("external", it.groupValues[1].toLong()) }
  val plain = GOOGLE_PHOTOS.matchEntire(uri)?.let { URLDecoder.decode(it.groupValues[1], "UTF-8") } ?: uri
  return MEDIA_STORE.matchEntire(plain)?.let { MediaRow(it.groupValues[1], it.groupValues[2].toLong()) }
}

/** What [map] resolves for the [picked] URIs; one that cannot be mapped (null or an exception) is left out. */
fun <T : Any> mappable(picked: List<String>, map: (String) -> T?): List<T> =
  picked.mapNotNull {
    try {
      map(it)
    } catch (_: Exception) {
      null
    }
  }
