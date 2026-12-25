package com.shelem.live

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.media.FaceDetector
import com.oney.WebRTCModule.videoEffects.ProcessorProvider
import com.oney.WebRTCModule.videoEffects.VideoFrameProcessor
import com.oney.WebRTCModule.videoEffects.VideoFrameProcessorFactoryInterface
import org.webrtc.JavaI420Buffer
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Shared state + factory registration for pre-publish native WebRTC video processing:
 *  - Smoothly detects & tracks the player's face, cropping/zooming into a 160x160 square portrait
 *  - Bakes the user's active AR eyewear skin directly into outgoing video frames before encoding
 *  - Caps output processing cadence at max 10 FPS (~95ms interval) for ultra-low bandwidth
 */
object ShelemFaceProcessorRegistry {
  const val PROCESSOR_NAME = "shelem_face"
  @Volatile
  var activeSkin: String = "none"

  @Volatile
  private var registered = false

  fun ensureRegistered() {
    if (registered) return
    synchronized(this) {
      if (registered) return
      try {
        ProcessorProvider.addProcessor(
          PROCESSOR_NAME,
          VideoFrameProcessorFactoryInterface { ShelemFaceProcessor() }
        )
        registered = true
      } catch (_: Throwable) {
      }
    }
  }
}

private class ShelemFaceProcessor : VideoFrameProcessor {
  companion object {
    private const val OUT_SIZE = 160
    private const val MIN_OUTPUT_INTERVAL_NS = 95_000_000L // ~10 fps max
    private const val DETECT_INTERVAL_MS = 0L // Run detection on every outgoing frame for zero panning lag
    private const val HOLD_VALID_MS = 2000L
  }

  private var cachedOutBuf: JavaI420Buffer? = null
  private var lastOutputNs: Long = 0L
  private var lastDetectMs: Long = 0L
  private var lastValidMs: Long = 0L
  private var hasValidFace: Boolean = false

  private var srcW: Int = 0
  private var srcH: Int = 0
  private var srcPixels: IntArray = IntArray(0)
  private var srcBitmap: Bitmap? = null

  private var detW: Int = 0
  private var detH: Int = 0
  private var detBitmap: Bitmap? = null
  private var faceDetector: FaceDetector? = null
  private val detectedFaces = arrayOfNulls<FaceDetector.Face>(1)
  private val midPoint = PointF()

  private val outBitmap: Bitmap = Bitmap.createBitmap(OUT_SIZE, OUT_SIZE, Bitmap.Config.ARGB_8888)
  private val outCanvas: Canvas = Canvas(outBitmap)
  private val outPixels: IntArray = IntArray(OUT_SIZE * OUT_SIZE)
  private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val arFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val arStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val srcRect = Rect()
  private val dstRect = Rect(0, 0, OUT_SIZE, OUT_SIZE)
  private val ovalRect = RectF()
  private val workPath = Path()

  private var cropInitialized = false
  private var smoothCropX = 0f
  private var smoothCropY = 0f
  private var smoothCropSize = 0f
  private var smoothEyeCx = 0.5f
  private var smoothEyeCy = 0.42f
  private var smoothEyeDistNorm = 0.22f
  private var smoothRollDeg = 0f

  override fun process(frame: VideoFrame, textureHelper: SurfaceTextureHelper?): VideoFrame {
    val nowNs = System.nanoTime()
    val prev = cachedOutBuf
    if (prev != null && (nowNs - lastOutputNs) < MIN_OUTPUT_INTERVAL_NS) {
      prev.retain()
      return VideoFrame(prev, 0, frame.timestampNs)
    }

    val i420 = frame.buffer.toI420()
    if (i420 == null) {
      if (prev != null) {
        prev.retain()
        return VideoFrame(prev, 0, frame.timestampNs)
      }
      frame.retain()
      return frame
    }

    try {
      decodeRotatedRgb(i420, frame.rotation)
      if (srcW < 16 || srcH < 16 || srcBitmap == null) {
        if (prev != null) {
          prev.retain()
          return VideoFrame(prev, 0, frame.timestampNs)
        }
        frame.retain()
        return frame
      }

      val skin = ShelemFaceProcessorRegistry.activeSkin
      updateTrackingAndCrop(skin)
      renderCroppedAndArFrame(skin)

      val nextBuf = encodeOutBitmapToI420()
      cachedOutBuf?.release()
      cachedOutBuf = nextBuf
      lastOutputNs = nowNs

      nextBuf.retain()
      return VideoFrame(nextBuf, 0, frame.timestampNs)
    } catch (_: Throwable) {
      if (prev != null) {
        prev.retain()
        return VideoFrame(prev, 0, frame.timestampNs)
      }
      frame.retain()
      return frame
    } finally {
      i420.release()
    }
  }

  override fun release() {
    cachedOutBuf?.release()
    cachedOutBuf = null
    srcBitmap?.recycle()
    srcBitmap = null
    detBitmap?.recycle()
    detBitmap = null
    outBitmap.recycle()
  }

  private fun decodeRotatedRgb(i420: VideoFrame.I420Buffer, rotationRaw: Int) {
    val bw = i420.width
    val bh = i420.height
    if (bw <= 0 || bh <= 0) return

    val rot = ((rotationRaw % 360) + 360) % 360
    val uprightW = if (rot == 90 || rot == 270) bh else bw
    val uprightH = if (rot == 90 || rot == 270) bw else bh
    val step = max(1, min(uprightW, uprightH) / 220)
    val targetW = max(16, uprightW / step)
    val targetH = max(16, uprightH / step)

    if (targetW != srcW || targetH != srcH || srcBitmap == null) {
      srcW = targetW
      srcH = targetH
      srcPixels = IntArray(srcW * srcH)
      srcBitmap?.recycle()
      srcBitmap = Bitmap.createBitmap(srcW, srcH, Bitmap.Config.ARGB_8888)
      cropInitialized = false
    }

    val yPlane: ByteBuffer = i420.dataY
    val uPlane: ByteBuffer = i420.dataU
    val vPlane: ByteBuffer = i420.dataV
    val yStride = i420.strideY
    val uStride = i420.strideU
    val vStride = i420.strideV
    val maxSx = bw - 1
    val maxSy = bh - 1
    val maxChromaX = ((bw + 1) / 2) - 1
    val maxChromaY = ((bh + 1) / 2) - 1

    var outIdx = 0
    for (dy in 0 until srcH) {
      val uy = dy * step
      for (dx in 0 until srcW) {
        val ux = dx * step
        val sx: Int
        val sy: Int
        when (rot) {
          90 -> {
            sx = min(maxSx, uy)
            sy = (bh - 1 - ux).coerceIn(0, maxSy)
          }
          180 -> {
            sx = (bw - 1 - ux).coerceIn(0, maxSx)
            sy = (bh - 1 - uy).coerceIn(0, maxSy)
          }
          270 -> {
            sx = (bw - 1 - uy).coerceIn(0, maxSx)
            sy = min(maxSy, ux)
          }
          else -> {
            sx = min(maxSx, ux)
            sy = min(maxSy, uy)
          }
        }

        val yVal = (yPlane.get(sy * yStride + sx).toInt() and 0xFF) - 16
        val cx = min(maxChromaX, sx shr 1)
        val cy = min(maxChromaY, sy shr 1)
        val uVal = (uPlane.get(cy * uStride + cx).toInt() and 0xFF) - 128
        val vVal = (vPlane.get(cy * vStride + cx).toInt() and 0xFF) - 128

        val yScaled = if (yVal < 0) 0 else 1192 * yVal
        val r = ((yScaled + 1634 * vVal) shr 10).coerceIn(0, 255)
        val g = ((yScaled - 833 * vVal - 400 * uVal) shr 10).coerceIn(0, 255)
        val b = ((yScaled + 2066 * uVal) shr 10).coerceIn(0, 255)
        srcPixels[outIdx++] = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    srcBitmap?.setPixels(srcPixels, 0, srcW, 0, 0, srcW, srcH)
  }

  private fun updateTrackingAndCrop(skin: String) {
    val minDim = min(srcW, srcH).toFloat()
    if (!cropInitialized) {
      smoothCropSize = minDim * 0.86f
      smoothCropX = (srcW - smoothCropSize) * 0.5f
      smoothCropY = (srcH * 0.52f - smoothCropSize * 0.5f).coerceIn(0f, max(0f, srcH - smoothCropSize))
      cropInitialized = true
    }

    val nowMs = System.currentTimeMillis()
    if ((nowMs - lastDetectMs) < DETECT_INTERVAL_MS) return
    lastDetectMs = nowMs

    var detEyeCx: Float? = null
    var detEyeCy: Float? = null
    var detEyeDistNorm = 0.22f
    var detRollDeg = 0f

    val bmp = srcBitmap
    if (bmp != null) {
      val scaleDet = min(1f, 180f / minDim)
      var targetDetW = (srcW * scaleDet).toInt().coerceAtLeast(32)
      if (targetDetW % 2 != 0) targetDetW += 1
      val targetDetH = ((srcH * targetDetW.toFloat()) / srcW).toInt().coerceAtLeast(32)

      if (targetDetW != detW || targetDetH != detH || detBitmap == null) {
        detW = targetDetW
        detH = targetDetH
        detBitmap?.recycle()
        detBitmap = Bitmap.createBitmap(detW, detH, Bitmap.Config.RGB_565)
        faceDetector = FaceDetector(detW, detH, 1)
      }

      val dBmp = detBitmap
      val detector = faceDetector
      if (dBmp != null && detector != null) {
        val c = Canvas(dBmp)
        c.drawBitmap(bmp, null, Rect(0, 0, detW, detH), bitmapPaint)
        detectedFaces[0] = null
        val found = try {
          detector.findFaces(dBmp, detectedFaces)
        } catch (_: Throwable) {
          0
        }
        val face = if (found > 0) detectedFaces[0] else null
        if (face != null) {
          face.getMidPoint(midPoint)
          val minDet = min(detW, detH).toFloat()
          val rawDist = (face.eyesDistance() / minDet).coerceIn(0.09f, 0.52f)
          if (midPoint.x > 0f && midPoint.y > 0f) {
            detEyeCx = (midPoint.x / detW).coerceIn(0.08f, 0.92f)
            detEyeCy = (midPoint.y / detH).coerceIn(0.08f, 0.90f)
            detEyeDistNorm = rawDist
            detRollDeg = try {
              (-face.pose(FaceDetector.Face.EULER_Z)).coerceIn(-25f, 25f)
            } catch (_: Throwable) {
              0f
            }
          }
        }
      }
    }

    if (detEyeCx == null) {
      val fallback = detectSkinHeadCentroid()
      if (fallback != null) {
        detEyeCx = fallback.eyeCx
        detEyeCy = fallback.eyeCy
        detEyeDistNorm = fallback.eyeDistNorm
        detRollDeg = 0f
      }
    }

    var targetSize = minDim * 0.86f
    var targetX = (srcW - targetSize) * 0.5f
    var targetY = (srcH * 0.50f - targetSize * 0.5f).coerceIn(0f, max(0f, srcH - targetSize))
    var shouldEase = true
    val wasLocked = hasValidFace

    if (detEyeCx != null && detEyeCy != null) {
      hasValidFace = true
      lastValidMs = nowMs

      val faceCenterX = detEyeCx * srcW
      val faceCenterY = detEyeCy * srcH + detEyeDistNorm * minDim * 0.24f
      val estFaceSizePx = max(minDim * 0.20f, detEyeDistNorm * minDim * 2.45f)
      targetSize = (estFaceSizePx * 2.05f).coerceIn(minDim * 0.48f, minDim * 0.95f)
      targetX = (faceCenterX - targetSize * 0.5f).coerceIn(0f, max(0f, srcW - targetSize))
      targetY = (faceCenterY - targetSize * 0.48f).coerceIn(0f, max(0f, srcH - targetSize))

      val jump = max(
        max(abs(targetX - smoothCropX), abs(targetY - smoothCropY)),
        abs(targetSize - smoothCropSize)
      )
      if (!wasLocked || jump > minDim * 0.055f) {
        // Immediate zero-lag snap on first face lock or real movement across top/middle/bottom
        smoothEyeCx = detEyeCx
        smoothEyeCy = detEyeCy
        smoothEyeDistNorm = detEyeDistNorm
        smoothRollDeg = detRollDeg
        smoothCropSize = targetSize
        smoothCropX = targetX
        smoothCropY = targetY
        shouldEase = false
      } else {
        val eyeAlpha = 0.78f
        smoothEyeCx += (detEyeCx - smoothEyeCx) * eyeAlpha
        smoothEyeCy += (detEyeCy - smoothEyeCy) * eyeAlpha
        smoothEyeDistNorm += (detEyeDistNorm - smoothEyeDistNorm) * eyeAlpha
        smoothRollDeg += (detRollDeg - smoothRollDeg) * 0.45f
      }
    } else if ((nowMs - lastValidMs) < HOLD_VALID_MS) {
      shouldEase = false
    } else {
      hasValidFace = false
    }

    if (shouldEase) {
      val delta = max(
        max(abs(targetX - smoothCropX), abs(targetY - smoothCropY)),
        abs(targetSize - smoothCropSize)
      )
      if (delta > minDim * 0.012f) {
        val cropAlpha = 0.78f
        smoothCropSize += (targetSize - smoothCropSize) * cropAlpha
        smoothCropX += (targetX - smoothCropX) * cropAlpha
        smoothCropY += (targetY - smoothCropY) * cropAlpha
      }
    }
  }

  private data class SkinHeadResult(val eyeCx: Float, val eyeCy: Float, val eyeDistNorm: Float)

  private fun detectSkinHeadCentroid(): SkinHeadResult? {
    val rowCount = IntArray(srcH)
    val rowSumX = FloatArray(srcH)
    val rowMinX = IntArray(srcH) { srcW }
    val rowMaxX = IntArray(srcH) { -1 }
    var totalSkin = 0
    var totalSamples = 0

    for (y in 0 until srcH step 2) {
      val rowOffset = y * srcW
      var rCnt = 0
      var rSumX = 0f
      var rMinX = srcW
      var rMaxX = -1
      for (x in 0 until srcW step 2) {
        totalSamples++
        val px = srcPixels[rowOffset + x]
        val r = (px ushr 16) and 0xFF
        val g = (px ushr 8) and 0xFF
        val b = px and 0xFF
        val yVal = 0.299f * r + 0.587f * g + 0.114f * b
        val cb = 128f - 0.168736f * r - 0.331264f * g + 0.5f * b
        val cr = 128f + 0.5f * r - 0.418688f * g - 0.081312f * b
        if (yVal > 35f && cb in 74f..132f && cr in 130f..178f && r > b + 6 && r >= g - 4) {
          totalSkin++
          rCnt++
          rSumX += x
          if (x < rMinX) rMinX = x
          if (x > rMaxX) rMaxX = x
        }
      }
      rowCount[y] = rCnt
      rowSumX[y] = rSumX
      rowMinX[y] = rMinX
      rowMaxX[y] = rMaxX
    }

    if (totalSkin == 0 || totalSamples == 0) return null
    val frac = totalSkin.toFloat() / totalSamples
    if (frac < 0.012f || frac > 0.62f) return null

    // Find strongest compact head-sized vertical band so neck/hands don't drag vertical pan off the face
    val minDim = min(srcW, srcH)
    val winH = (minDim * 0.46f).toInt().coerceIn(16, srcH)
    var bestScore = -1f
    var bestStartY = 0
    var curSum = 0
    for (y in 0 until srcH) {
      curSum += rowCount[y]
      if (y >= winH) curSum -= rowCount[y - winH]
      if (y >= winH - 1) {
        val y0 = y - winH + 1
        val topBias = 1.0f - (y0.toFloat() / max(1, srcH)) * 0.14f
        val score = curSum * topBias
        if (score > bestScore) {
          bestScore = score
          bestStartY = y0
        }
      }
    }
    if (bestScore <= 0f) return null

    val bestEndY = min(srcH - 1, bestStartY + winH - 1)
    var sumX = 0f
    var sumY = 0f
    var count = 0
    var minX = srcW
    var maxX = 0
    var minY = bestEndY
    var maxY = bestStartY

    for (y in bestStartY..bestEndY) {
      val cnt = rowCount[y]
      if (cnt <= 0) continue
      sumX += rowSumX[y]
      sumY += y * cnt
      count += cnt
      if (rowMinX[y] < minX) minX = rowMinX[y]
      if (rowMaxX[y] > maxX) maxX = rowMaxX[y]
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    if (count <= 0) return null

    val spanX = max(0, maxX - minX).toFloat() / srcW
    val spanY = max(0, maxY - minY).toFloat() / srcH
    val faceCx = (sumX / count) / srcW
    val faceCy = ((sumY / count) / srcH - spanY * 0.06f).coerceIn(0.06f, 0.94f)
    val faceSizeRel = max(spanX * (srcW.toFloat() / minDim), spanY * 0.85f * (srcH.toFloat() / minDim)).coerceIn(0.24f, 0.65f)
    return SkinHeadResult(
      eyeCx = faceCx.coerceIn(0.08f, 0.92f),
      eyeCy = (faceCy - faceSizeRel * 0.11f).coerceIn(0.06f, 0.88f),
      eyeDistNorm = (faceSizeRel * 0.39f).coerceIn(0.10f, 0.38f)
    )
  }

  private fun renderCroppedAndArFrame(skin: String) {
    val bmp = srcBitmap ?: return
    val minDim = min(srcW, srcH).toFloat()
    val safeSize = smoothCropSize.coerceIn(16f, minDim)
    val safeX = smoothCropX.coerceIn(0f, max(0f, srcW - safeSize))
    val safeY = smoothCropY.coerceIn(0f, max(0f, srcH - safeSize))

    srcRect.set(
      safeX.toInt(),
      safeY.toInt(),
      (safeX + safeSize).toInt().coerceAtMost(srcW),
      (safeY + safeSize).toInt().coerceAtMost(srcH)
    )
    outCanvas.drawColor(Color.BLACK)
    outCanvas.drawBitmap(bmp, srcRect, dstRect, bitmapPaint)

    if (skin == "none" || !hasValidFace) return

    val eyeXOut = ((smoothEyeCx * srcW - safeX) / safeSize) * OUT_SIZE
    val eyeYOut = ((smoothEyeCy * srcH - safeY) / safeSize) * OUT_SIZE
    val eyeDistOut = max(14f, ((smoothEyeDistNorm * minDim) / safeSize) * OUT_SIZE)
    drawEyewearSkin(skin, eyeXOut, eyeYOut, eyeDistOut, smoothRollDeg)
  }

  private fun drawEyewearSkin(
    skin: String,
    cx: Float,
    cy: Float,
    eyeDist: Float,
    rollDeg: Float
  ) {
    val nowMs = System.currentTimeMillis()
    outCanvas.save()
    outCanvas.translate(cx, cy)
    outCanvas.rotate(rollDeg)

    when (skin) {
      "thug_glasses" -> {
        val px = max(1.4f, eyeDist * 0.068f)
        val frameW = px * 26f
        arFillPaint.shader = null
        arFillPaint.color = Color.parseColor("#0a0a0c")
        outCanvas.drawRect(-frameW * 0.5f, -px * 2.2f, frameW * 0.5f, -px * 0.9f, arFillPaint)

        for (side in intArrayOf(-1, 1)) {
          val lx = side * px * 7.2f
          arFillPaint.color = Color.parseColor("#0a0a0c")
          outCanvas.drawRect(lx - px * 5.2f, -px * 1.2f, lx + px * 5.2f, px * 1.0f, arFillPaint)
          outCanvas.drawRect(lx - px * 4.2f, px * 1.0f, lx + px * 4.2f, px * 2.1f, arFillPaint)
          outCanvas.drawRect(lx - px * 3.0f, px * 2.1f, lx + px * 3.0f, px * 3.1f, arFillPaint)

          arFillPaint.color = Color.WHITE
          outCanvas.drawRect(lx - px * 3.6f, -px * 0.7f, lx - px * 2.4f, px * 0.5f, arFillPaint)
          outCanvas.drawRect(lx - px * 2.2f, px * 0.5f, lx - px * 1.1f, px * 1.6f, arFillPaint)
          outCanvas.drawRect(lx - px * 0.8f, -px * 0.7f, lx + px * 0.3f, px * 0.4f, arFillPaint)
          outCanvas.drawRect(lx + px * 0.5f, px * 0.5f, lx + px * 1.5f, px * 1.5f, arFillPaint)
        }

        arFillPaint.color = Color.parseColor("#18181b")
        outCanvas.drawRect(-frameW * 0.5f - px * 3f, -px * 2.2f, -frameW * 0.5f, -px * 1.1f, arFillPaint)
        outCanvas.drawRect(frameW * 0.5f, -px * 2.2f, frameW * 0.5f + px * 3f, -px * 1.1f, arFillPaint)
      }

      "heart_glasses" -> {
        val lensS = eyeDist * 0.58f
        val bridgeOffset = eyeDist * 0.5f
        arStrokePaint.shader = null
        arStrokePaint.color = Color.parseColor("#fde68a")
        arStrokePaint.strokeWidth = max(1.6f, eyeDist * 0.048f)
        workPath.reset()
        workPath.moveTo(-bridgeOffset * 0.36f, -lensS * 0.14f)
        workPath.quadTo(0f, -lensS * 0.28f, bridgeOffset * 0.36f, -lensS * 0.14f)
        outCanvas.drawPath(workPath, arStrokePaint)

        for (side in intArrayOf(-1, 1)) {
          val lx = side * bridgeOffset
          outCanvas.save()
          outCanvas.translate(lx, -lensS * 0.44f)
          workPath.reset()
          workPath.moveTo(0f, lensS * 0.28f)
          workPath.cubicTo(-lensS * 0.72f, -lensS * 0.32f, -lensS * 1.05f, lensS * 0.36f, 0f, lensS * 0.98f)
          workPath.cubicTo(lensS * 1.05f, lensS * 0.36f, lensS * 0.72f, -lensS * 0.32f, 0f, lensS * 0.28f)
          workPath.close()

          arFillPaint.shader = LinearGradient(
            0f, 0f, 0f, lensS,
            Color.argb(194, 244, 114, 182),
            Color.argb(166, 219, 39, 119),
            Shader.TileMode.CLAMP
          )
          outCanvas.drawPath(workPath, arFillPaint)

          arStrokePaint.color = Color.parseColor("#fef08a")
          arStrokePaint.strokeWidth = max(1.6f, eyeDist * 0.045f)
          outCanvas.drawPath(workPath, arStrokePaint)

          arFillPaint.shader = null
          arFillPaint.color = Color.argb(110, 255, 255, 255)
          ovalRect.set(-lensS * 0.42f, lensS * 0.15f, -lensS * 0.12f, lensS * 0.31f)
          outCanvas.drawOval(ovalRect, arFillPaint)
          outCanvas.restore()
        }
      }

      "gold_shades" -> {
        val lensW = eyeDist * 0.66f
        val lensH = eyeDist * 0.48f
        val bridgeOffset = eyeDist * 0.48f
        val glintPhase = ((nowMs % 2800L) / 2800f) * 2f - 0.5f

        outCanvas.save()
        outCanvas.translate(0f, eyeDist * 0.04f)
        arStrokePaint.shader = null
        arStrokePaint.color = Color.parseColor("#f8df8c")
        arStrokePaint.strokeWidth = max(1.6f, eyeDist * 0.052f)
        workPath.reset()
        workPath.moveTo(-eyeDist * 0.16f, -lensH * 0.34f)
        workPath.quadTo(0f, -lensH * 0.48f, eyeDist * 0.16f, -lensH * 0.34f)
        workPath.moveTo(-eyeDist * 0.13f, -lensH * 0.12f)
        workPath.quadTo(0f, -lensH * 0.20f, eyeDist * 0.13f, -lensH * 0.12f)
        workPath.moveTo(-bridgeOffset - lensW * 0.52f, -lensH * 0.28f)
        workPath.lineTo(-bridgeOffset - lensW * 0.78f, -lensH * 0.34f)
        workPath.moveTo(bridgeOffset + lensW * 0.52f, -lensH * 0.28f)
        workPath.lineTo(bridgeOffset + lensW * 0.78f, -lensH * 0.34f)
        outCanvas.drawPath(workPath, arStrokePaint)

        for (side in intArrayOf(-1, 1)) {
          val lx = side * bridgeOffset
          outCanvas.save()
          outCanvas.translate(lx, 0f)
          workPath.reset()
          workPath.moveTo(-lensW * 0.5f, -lensH * 0.42f)
          workPath.quadTo(0f, -lensH * 0.54f, lensW * 0.5f, -lensH * 0.38f)
          workPath.cubicTo(lensW * 0.56f, lensH * 0.34f, lensW * 0.24f, lensH * 0.58f, 0f, lensH * 0.54f)
          workPath.cubicTo(-lensW * 0.28f, lensH * 0.58f, -lensW * 0.56f, lensH * 0.30f, -lensW * 0.5f, -lensH * 0.42f)
          workPath.close()

          arFillPaint.shader = LinearGradient(
            -lensW * 0.4f, -lensH * 0.5f, lensW * 0.4f, lensH * 0.5f,
            intArrayOf(
              Color.argb(230, 26, 18, 6),
              Color.argb(214, 54, 36, 10),
              Color.argb(209, 130, 92, 22)
            ),
            floatArrayOf(0f, 0.55f, 1f),
            Shader.TileMode.CLAMP
          )
          outCanvas.drawPath(workPath, arFillPaint)

          outCanvas.save()
          outCanvas.clipPath(workPath)
          val sweepX = glintPhase * lensW * 1.4f
          arFillPaint.shader = null
          arFillPaint.color = Color.argb(72, 255, 245, 200)
          val glintPath = Path()
          glintPath.moveTo(sweepX - lensW * 0.22f, -lensH)
          glintPath.lineTo(sweepX + lensW * 0.08f, -lensH)
          glintPath.lineTo(sweepX - lensW * 0.28f, lensH)
          glintPath.lineTo(sweepX - lensW * 0.58f, lensH)
          glintPath.close()
          outCanvas.drawPath(glintPath, arFillPaint)
          outCanvas.restore()

          arStrokePaint.shader = LinearGradient(
            0f, -lensH * 0.5f, 0f, lensH * 0.55f,
            intArrayOf(
              Color.parseColor("#fff3bf"),
              Color.parseColor("#d4af37"),
              Color.parseColor("#8c6114")
            ),
            floatArrayOf(0f, 0.5f, 1f),
            Shader.TileMode.CLAMP
          )
          arStrokePaint.strokeWidth = max(1.8f, eyeDist * 0.055f)
          outCanvas.drawPath(workPath, arStrokePaint)
          outCanvas.restore()
        }
        outCanvas.restore()
      }

      "cyber_visor" -> {
        val visorW = eyeDist * 2.25f
        val visorH = eyeDist * 0.56f
        val scanPhase = ((nowMs % 1800L) / 1800f) * visorW - visorW * 0.5f

        workPath.reset()
        workPath.moveTo(-visorW * 0.5f, -visorH * 0.42f)
        workPath.lineTo(visorW * 0.5f, -visorH * 0.42f)
        workPath.lineTo(visorW * 0.43f, visorH * 0.44f)
        workPath.lineTo(eyeDist * 0.14f, visorH * 0.22f)
        workPath.lineTo(0f, visorH * 0.42f)
        workPath.lineTo(-eyeDist * 0.14f, visorH * 0.22f)
        workPath.lineTo(-visorW * 0.43f, visorH * 0.44f)
        workPath.close()

        arFillPaint.shader = LinearGradient(
          -visorW * 0.5f, 0f, visorW * 0.5f, 0f,
          intArrayOf(
            Color.argb(184, 45, 212, 191),
            Color.argb(158, 14, 165, 233),
            Color.argb(184, 45, 212, 191)
          ),
          floatArrayOf(0f, 0.5f, 1f),
          Shader.TileMode.CLAMP
        )
        outCanvas.drawPath(workPath, arFillPaint)

        outCanvas.save()
        outCanvas.clipPath(workPath)
        arFillPaint.shader = null
        arFillPaint.color = Color.argb(115, 220, 255, 250)
        outCanvas.drawRect(scanPhase - eyeDist * 0.08f, -visorH, scanPhase + eyeDist * 0.08f, visorH, arFillPaint)
        outCanvas.restore()

        arStrokePaint.shader = null
        arStrokePaint.color = Color.parseColor("#99f6e4")
        arStrokePaint.strokeWidth = max(1.6f, eyeDist * 0.045f)
        outCanvas.drawPath(workPath, arStrokePaint)
      }
    }

    outCanvas.restore()
  }

  private fun encodeOutBitmapToI420(): JavaI420Buffer {
    outBitmap.getPixels(outPixels, 0, OUT_SIZE, 0, 0, OUT_SIZE, OUT_SIZE)
    val buf = JavaI420Buffer.allocate(OUT_SIZE, OUT_SIZE)
    val dstY = buf.dataY
    val dstU = buf.dataU
    val dstV = buf.dataV
    val strideY = buf.strideY
    val strideU = buf.strideU
    val strideV = buf.strideV

    for (y in 0 until OUT_SIZE) {
      val rowIn = y * OUT_SIZE
      val rowY = y * strideY
      val evenRow = (y and 1) == 0
      val rowU = (y shr 1) * strideU
      val rowV = (y shr 1) * strideV
      for (x in 0 until OUT_SIZE) {
        val px = outPixels[rowIn + x]
        val r = (px ushr 16) and 0xFF
        val g = (px ushr 8) and 0xFF
        val b = px and 0xFF

        val yVal = (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).coerceIn(0, 255)
        dstY.put(rowY + x, yVal.toByte())

        if (evenRow && (x and 1) == 0) {
          val uVal = (((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).coerceIn(0, 255)
          val vVal = (((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).coerceIn(0, 255)
          val cx = x shr 1
          dstU.put(rowU + cx, uVal.toByte())
          dstV.put(rowV + cx, vVal.toByte())
        }
      }
    }
    return buf
  }
}
