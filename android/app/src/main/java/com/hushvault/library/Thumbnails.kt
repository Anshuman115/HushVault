package com.hushvault.library

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import com.caverock.androidsvg.SVG
import com.caverock.androidsvg.SVGParseException
import java.io.File
import java.io.IOException
import kotlin.math.max
import kotlin.math.roundToInt

internal const val SVG_MIME = "image/svg+xml"

/** The size of a [width] x [height] image scaled to fit [limit] px on its long side; it is never enlarged. */
internal fun fitWithin(width: Int, height: Int, limit: Int): Pair<Int, Int> {
  val scale = limit / max(width, height).toFloat()
  if (scale >= 1f) return width to height
  return (width * scale).roundToInt().coerceAtLeast(1) to (height * scale).roundToInt().coerceAtLeast(1)
}

/**
 * Draws an SVG [file] on white, fitted to [limit] px. The platform image decoders do not read SVG, and the
 * thumbnail is a JPEG that also goes to the cloud, so it cannot be left to the viewer to draw.
 */
internal fun renderSvg(file: File, limit: Int): Bitmap {
  val picture = try {
    file.inputStream().use { SVG.getFromInputStream(it) }.renderToPicture()
  } catch (e: SVGParseException) {
    throw IOException("Not a readable SVG", e)
  }
  val (width, height) = fitWithin(picture.width, picture.height, limit)
  val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
  Canvas(bitmap).apply {
    drawColor(Color.WHITE)
    scale(width / picture.width.toFloat(), height / picture.height.toFloat())
    drawPicture(picture)
  }
  return bitmap
}
