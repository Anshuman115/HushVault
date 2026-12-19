package com.hushvault.library

import android.media.ExifInterface
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

private val EXIF_DATE = DateTimeFormatter.ofPattern("yyyy:MM:dd HH:mm:ss")

// Video containers without a real creation date report 1904 or 1970.
private val EARLIEST_DATE: Instant = Instant.parse("1990-01-01T00:00:00Z")

// Date-time tag and its offset tag, best first.
private val EXIF_TAGS = listOf(
  ExifInterface.TAG_DATETIME_ORIGINAL to ExifInterface.TAG_OFFSET_TIME_ORIGINAL,
  ExifInterface.TAG_DATETIME_DIGITIZED to ExifInterface.TAG_OFFSET_TIME_DIGITIZED,
  ExifInterface.TAG_DATETIME to ExifInterface.TAG_OFFSET_TIME,
)

// Groups are year, month, day and, when present, hour, minute, second; a name with only a date means noon.
private val NAME_DATES = listOf(
  Regex("(?:IMG|VID|PXL)_(\\d{4})(\\d{2})(\\d{2})_(\\d{2})(\\d{2})(\\d{2})", RegexOption.IGNORE_CASE),
  Regex("Screenshot_(\\d{4})(\\d{2})(\\d{2})-(\\d{2})(\\d{2})(\\d{2})", RegexOption.IGNORE_CASE),
  Regex("(?:Screenshot_|signal-)(\\d{4})-(\\d{2})-(\\d{2})-(\\d{2})-?(\\d{2})-?(\\d{2})", RegexOption.IGNORE_CASE),
  Regex("(?:IMG|VID)-(\\d{4})(\\d{2})(\\d{2})-WA", RegexOption.IGNORE_CASE),
)

/** The EXIF dates in order of preference; a tag that is missing or unreadable gives null. [read] returns a tag's text. */
internal fun exifDates(read: (String) -> String?, zone: ZoneId = ZoneId.systemDefault()): Sequence<Instant?> =
  EXIF_TAGS.asSequence().map { (tag, offsetTag) ->
    runCatching {
      val raw = read(tag) ?: return@runCatching null
      val offsetZone = read(offsetTag)?.let { runCatching { ZoneOffset.of(it) }.getOrNull() }
      LocalDateTime.parse(raw, EXIF_DATE).atZone(offsetZone ?: zone).toInstant()
    }.getOrNull()
  }

/** The local date in a file name such as IMG_20240131_235959 or IMG-20240131-WA0001, or null. */
internal fun dateFromFileName(name: String, zone: ZoneId = ZoneId.systemDefault()): Instant? {
  val groups = NAME_DATES.firstNotNullOfOrNull { it.find(name) }?.groupValues?.drop(1)?.map { it.toInt() } ?: return null
  return runCatching {
    val time = if (groups.size == 6) groups.subList(3, 6) else listOf(12, 0, 0)
    LocalDateTime.of(groups[0], groups[1], groups[2], time[0], time[1], time[2]).atZone(zone).toInstant()
  }.getOrNull()
}

/**
 * The first plausible date: [fromFile] (metadata inside the file), then the file [name], then [modified], the source's
 * last-modified time. A date before 1990 or more than a day after [now] is skipped. Null when none is left.
 */
internal fun pickTakenAt(
  now: Instant,
  fromFile: Sequence<Instant?>,
  name: String,
  modified: () -> Instant?,
): Instant? =
  (fromFile + sequence { yield(dateFromFileName(name)); yield(modified()) })
    .firstOrNull { it != null && it.isAfter(EARLIEST_DATE) && !it.isAfter(now.plus(Duration.ofDays(1))) }
