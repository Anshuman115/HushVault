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

private const val DEFAULT_SVG_SIZE = 512f

/** The size of a [width] x [height] image scaled to fit [limit] px on its long side; it is never enlarged. */
internal fun fitWithin(width: Int, height: Int, limit: Int): Pair<Int, Int> {
  val scale = limit / max(width, height).toFloat()
  if (scale >= 1f) return width to height
  return (width * scale).roundToInt().coerceAtLeast(1) to (height * scale).roundToInt().coerceAtLeast(1)
}

/** The SVG's own size, else its viewBox size, else 512x512; a non-positive or non-finite value is a missing size. */
internal fun svgSize(width: Float, height: Float, viewBoxWidth: Float, viewBoxHeight: Float): Pair<Int, Int> {
  fun valid(w: Float, h: Float) = w > 0f && w.isFinite() && h > 0f && h.isFinite()
  val (w, h) = when {
    valid(width, height) -> width to height
    valid(viewBoxWidth, viewBoxHeight) -> viewBoxWidth to viewBoxHeight
    else -> DEFAULT_SVG_SIZE to DEFAULT_SVG_SIZE
  }
  return w.roundToInt().coerceAtLeast(1) to h.roundToInt().coerceAtLeast(1)
}

/**
 * Draws an SVG [file] on white, fitted to [limit] px. The platform image decoders do not read SVG, and the
 * thumbnail is a JPEG that also goes to the cloud, so it cannot be left to the viewer to draw.
 */
internal fun renderSvg(file: File, limit: Int): Bitmap {
  try {
    val svg = file.inputStream().use { SVG.getFromInputStream(it) }
    val viewBox = svg.documentViewBox
    val (sourceWidth, sourceHeight) = svgSize(
      svg.documentWidth,
      svg.documentHeight,
      viewBox?.width() ?: 0f,
      viewBox?.height() ?: 0f,
    )
    val (width, height) = fitWithin(sourceWidth, sourceHeight, limit)
    val picture = svg.renderToPicture(width, height)
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    try {
      Canvas(bitmap).apply {
        drawColor(Color.WHITE)
        drawPicture(picture)
      }
    } catch (t: Throwable) {
      bitmap.recycle()
      throw t
    }
    return bitmap
  } catch (e: IOException) {
    throw e
  } catch (e: SVGParseException) {
    throw IOException("Not a readable SVG", e)
  } catch (e: Exception) {
    throw IOException("Not a readable SVG", e)
  }
}
