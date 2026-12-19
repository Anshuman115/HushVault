package com.hushvault.library

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.math.sqrt

internal const val PDF_MIME = "application/pdf"

/** The longest side of a rendered page; a page of an extreme shape is drawn smaller than asked. */
private const val MAX_PAGE_PX = 4096

/** The most pixels one page may allocate, about 2400 x 3400 ARGB pixels. */
private const val MAX_PAGE_PIXELS = 2400 * 3400

/** The item kind and MIME type a picked file is stored as, or null when the vault does not take it. */
internal fun mediaKind(mimeType: String, name: String): Pair<String, String>? = when {
  mimeType.startsWith("image/") -> "photo" to mimeType
  mimeType.startsWith("video/") -> "video" to mimeType
  // Some pickers hand a PDF over as an unknown binary.
  mimeType == PDF_MIME || (mimeType == "application/octet-stream" && name.endsWith(".pdf", ignoreCase = true)) ->
    "document" to PDF_MIME
  else -> null
}

/** Runs [block] on the open PDF [file]; a protected or damaged file is an [IOException]. */
internal fun <T> withPdf(file: File, block: (PdfRenderer) -> T): T {
  try {
    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
      PdfRenderer(descriptor).use { return block(it) }
    }
  } catch (e: SecurityException) {
    throw IOException("The PDF is password protected", e)
  } catch (e: IllegalStateException) {
    throw IOException("Not a readable PDF", e)
  }
}

/** [width] x [height] scaled down to at most [maxPixels] pixels, keeping its shape. */
internal fun fitPixels(width: Int, height: Int, maxPixels: Int): Pair<Int, Int> {
  val pixels = width.toLong() * height
  if (pixels <= maxPixels) return width to height
  val scale = sqrt(maxPixels.toDouble() / pixels)
  return floor(width * scale).toInt().coerceAtLeast(1) to floor(height * scale).toInt().coerceAtLeast(1)
}

/** The page [index] drawn on white, [width] px wide, as tall as the page's shape asks. */
internal fun renderPdfPage(renderer: PdfRenderer, index: Int, width: Int): Bitmap = renderer.openPage(index).use { page ->
  val (fittedWidth, fittedHeight) = fitWithin(
    width,
    (width * page.height / page.width.toFloat()).roundToInt().coerceAtLeast(1),
    MAX_PAGE_PX,
  )
  val (w, h) = fitPixels(fittedWidth, fittedHeight, MAX_PAGE_PIXELS)
  val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
  try {
    bitmap.eraseColor(Color.WHITE)
    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
  } catch (t: Throwable) {
    bitmap.recycle()
    throw t
  }
  bitmap
}

/** Page one of the PDF [file], its long side [limit] px. */
internal fun renderPdfThumbnail(file: File, limit: Int): Bitmap = withPdf(file) { renderer ->
  val (width, height) = renderer.openPage(0).use { it.width to it.height }
  renderPdfPage(renderer, 0, (limit * minOf(1f, width / height.toFloat())).roundToInt().coerceAtLeast(1))
}

/**
 * The PDF open in the viewer: one renderer for the whole viewing, because opening a document is the slow part.
 * A page is drawn once per width into a JPEG in [cacheDir], which is plain content and so is deleted when the viewer is
 * created and on [close]. The file
 * name holds the document id, so an image cache never serves a page of another document.
 * A renderer holds one page at a time, so callers run on one thread.
 */
internal class PdfViewer(private val cacheDir: File) {
  private var open: Triple<String, ParcelFileDescriptor, PdfRenderer>? = null

  init {
    cacheDir.deleteRecursively()
  }

  /** Opens [file] as [id], closing the PDF open before; returns the (width, height) of every page. */
  fun open(id: String, file: File): List<Pair<Int, Int>> {
    close()
    val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    try {
      val renderer = PdfRenderer(descriptor)
      open = Triple(id, descriptor, renderer)
      return List(renderer.pageCount) { index -> renderer.openPage(index).use { it.width to it.height } }
    } catch (e: Exception) {
      close()
      descriptor.close()
      throw if (e is SecurityException || e is IllegalStateException) IOException("Not a readable PDF", e) else e
    }
  }

  fun render(id: String, index: Int, width: Int): File {
    val renderer = checkNotNull(open?.takeIf { it.first == id }) { "The PDF is not open" }.third
    val page = File(cacheDir, "$id-$index-$width.jpg")
    if (!page.exists()) {
      cacheDir.mkdirs()
      val bitmap = renderPdfPage(renderer, index, width)
      try {
        FileOutputStream(page).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 90, it) }
      } finally {
        bitmap.recycle()
      }
    }
    return page
  }

  fun close() {
    open?.let {
      it.third.close()
      it.second.close()
    }
    open = null
    cacheDir.deleteRecursively()
  }
}
