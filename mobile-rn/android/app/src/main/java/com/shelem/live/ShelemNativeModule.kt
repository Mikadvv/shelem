package com.shelem.live

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.AudioManager
import android.media.ExifInterface
import android.net.Uri
import android.provider.ContactsContract
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Small native bridge for things React Native has no built-in API for:
 *  - device contacts (read-only, to match registered players on the server)
 *  - persistent preferences (auth token + last session so the user stays logged in)
 *  - profile picture picker + circular crop/rotate/zoom export for avatars
 */
class ShelemNativeModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  override fun getName(): String = "ShelemNative"

  private var pickPromise: Promise? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  // ---------------------------------------------------------------------------
  // Network latency probe (native, off the JS thread so UI jank cannot inflate it)
  // ---------------------------------------------------------------------------
  @ReactMethod
  fun pingMs(url: String, promise: Promise) {
    pingPool.execute {
      var conn: HttpURLConnection? = null
      try {
        val start = System.nanoTime()
        conn = (URL(url).openConnection() as HttpURLConnection)
        conn.connectTimeout = 5000
        conn.readTimeout = 5000
        conn.requestMethod = "GET"
        conn.useCaches = false
        conn.setRequestProperty("Accept-Encoding", "identity")
        conn.connect()
        val code = conn.responseCode
        // Drain so the connection can be pooled and reused by the next probe.
        try {
          conn.inputStream.use { it.readBytes() }
        } catch (_: Exception) {
        }
        val ms = ((System.nanoTime() - start) / 1_000_000L).toInt()
        if (code in 200..399) promise.resolve(ms) else promise.resolve(null)
      } catch (e: Exception) {
        promise.resolve(null)
      } finally {
        try {
          conn?.disconnect()
        } catch (_: Exception) {
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Voice call audio routing (fixes quiet earpiece playback in react-native-webrtc)
  // ---------------------------------------------------------------------------
  @ReactMethod
  fun setSpeakerphoneOn(enabled: Boolean, promise: Promise) {
    try {
      val am = reactApplicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      if (enabled) {
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        @Suppress("DEPRECATION")
        am.isSpeakerphoneOn = true
        val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_VOICE_CALL)
        val curVol = am.getStreamVolume(AudioManager.STREAM_VOICE_CALL)
        val target = (maxVol * 0.85f).toInt().coerceAtLeast(1)
        if (curVol < target) {
          am.setStreamVolume(AudioManager.STREAM_VOICE_CALL, target, 0)
        }
      } else {
        @Suppress("DEPRECATION")
        am.isSpeakerphoneOn = false
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun resetAudioMode(promise: Promise) {
    try {
      val am = reactApplicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      @Suppress("DEPRECATION")
      am.isSpeakerphoneOn = false
      am.mode = AudioManager.MODE_NORMAL
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun setActiveFaceSkin(skin: String?, promise: Promise) {
    try {
      ShelemFaceProcessorRegistry.ensureRegistered()
      ShelemFaceProcessorRegistry.activeSkin = skin?.trim().takeIf { !it.isNullOrEmpty() } ?: "none"
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Profile picture picker + avatar crop (rotate / pan / zoom -> square JPEG)
  // ---------------------------------------------------------------------------
  private fun bitmapToDataUrl(bmp: Bitmap, quality: Int = 88): String {
    val baos = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
    return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
  }

  private fun readExifRotation(resolver: android.content.ContentResolver, uri: Uri): Int {
    return try {
      resolver.openInputStream(uri)?.use { stream ->
        val exif = ExifInterface(stream)
        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90
          ExifInterface.ORIENTATION_ROTATE_180 -> 180
          ExifInterface.ORIENTATION_ROTATE_270 -> 270
          else -> 0
        }
      } ?: 0
    } catch (e: Exception) {
      0
    }
  }

  @ReactMethod
  fun pickImage(promise: Promise) {
    val activity = currentActivity
    if (activity == null) {
      promise.reject("no_activity", "No active activity")
      return
    }
    if (pickPromise != null) {
      promise.reject("pick_busy", "Image picker already open")
      return
    }
    pickPromise = promise
    try {
      val intent = Intent(Intent.ACTION_GET_CONTENT)
      intent.type = "image/*"
      intent.addCategory(Intent.CATEGORY_OPENABLE)
      activity.startActivityForResult(Intent.createChooser(intent, ""), PICK_IMAGE_REQUEST)
    } catch (e: Exception) {
      pickPromise = null
      promise.reject("pick_failed", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != PICK_IMAGE_REQUEST) return
    val promise = pickPromise ?: return
    pickPromise = null
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.reject("cancelled", "Cancelled")
      return
    }
    imagePool.execute {
      try {
        val resolver = reactApplicationContext.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        val maxSide = maxOf(bounds.outWidth, bounds.outHeight)
        while (maxSide / sample > 1024) sample *= 2
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        var bmp = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
          ?: throw Exception("decode failed")
        val rotation = readExifRotation(resolver, uri)
        if (rotation != 0) {
          val m = Matrix()
          m.postRotate(rotation.toFloat())
          val rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
          if (rotated != bmp) {
            bmp.recycle()
            bmp = rotated
          }
        }
        val out = Arguments.createMap()
        out.putString("dataUrl", bitmapToDataUrl(bmp, 90))
        out.putInt("width", bmp.width)
        out.putInt("height", bmp.height)
        promise.resolve(out)
      } catch (e: Exception) {
        promise.reject("pick_decode_failed", e)
      }
    }
  }

  override fun onNewIntent(intent: Intent) {}

  /**
   * Renders the picked picture exactly like the in-app circular cropper shows it
   * (cover fit + zoom + rotation + pan around the viewport centre) into a square
   * 256px JPEG and returns it as a data URL.
   */
  @ReactMethod
  fun cropAvatar(options: ReadableMap, promise: Promise) {
    imagePool.execute {
      try {
        val dataUrl = options.getString("dataUrl") ?: throw Exception("missing image")
        val b64 = dataUrl.substringAfter("base64,", dataUrl)
        val raw = Base64.decode(b64, Base64.DEFAULT)
        val src = BitmapFactory.decodeByteArray(raw, 0, raw.size) ?: throw Exception("decode failed")
        val viewport = options.getDouble("viewport").toFloat()
        val density = if (options.hasKey("density")) options.getDouble("density").toFloat() else 1f
        val zoom = if (options.hasKey("zoom")) options.getDouble("zoom").toFloat() else 1f
        val offsetX = (if (options.hasKey("offsetX")) options.getDouble("offsetX") else 0.0).toFloat() * density
        val offsetY = (if (options.hasKey("offsetY")) options.getDouble("offsetY") else 0.0).toFloat() * density
        val rotation = (if (options.hasKey("rotation")) options.getDouble("rotation") else 0.0).toFloat()
        val outSize = 256
        val vp = viewport * density
        val cover = maxOf(vp / src.width, vp / src.height)
        val scale = cover * zoom

        val out = Bitmap.createBitmap(outSize, outSize, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        canvas.drawColor(Color.parseColor("#071b22"))
        val m = Matrix()
        // Order applied to a source pixel: centre → scale → rotate → pan → viewport centre → output scale.
        m.postTranslate(-src.width / 2f, -src.height / 2f)
        m.postScale(scale, scale)
        m.postRotate(rotation)
        m.postTranslate(offsetX, offsetY)
        m.postTranslate(vp / 2f, vp / 2f)
        m.postScale(outSize / vp, outSize / vp)
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG or android.graphics.Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(src, m, paint)
        val result = Arguments.createMap()
        result.putString("dataUrl", bitmapToDataUrl(out, 88))
        result.putInt("width", outSize)
        result.putInt("height", outSize)
        promise.resolve(result)
      } catch (e: Exception) {
        promise.reject("crop_failed", e)
      }
    }
  }

  private fun prefs() =
    reactApplicationContext.getSharedPreferences("shelem_prefs", Context.MODE_PRIVATE)

  @ReactMethod
  fun getContacts(promise: Promise) {
    try {
      val out = Arguments.createArray()
      val seen = HashSet<String>()
      val cursor = reactApplicationContext.contentResolver.query(
        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
        arrayOf(
          ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
          ContactsContract.CommonDataKinds.Phone.NUMBER
        ),
        null,
        null,
        null
      )
      cursor?.use { c ->
        val nameIdx = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
        val numIdx = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
        while (c.moveToNext()) {
          val name = if (nameIdx >= 0) c.getString(nameIdx) ?: "" else ""
          val phone = if (numIdx >= 0) c.getString(numIdx) ?: "" else ""
          if (phone.isNotBlank() && seen.add(phone)) {
            val item = Arguments.createMap()
            item.putString("name", name)
            item.putString("phone", phone)
            out.pushMap(item)
            if (out.size() >= 2000) break
          }
        }
      }
      promise.resolve(out)
    } catch (e: Exception) {
      promise.reject("contacts_error", e)
    }
  }

  @ReactMethod
  fun getPref(key: String, promise: Promise) {
    try {
      promise.resolve(prefs().getString(key, null))
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun setPref(key: String, value: String, promise: Promise) {
    try {
      prefs().edit().putString(key, value).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun removePref(key: String, promise: Promise) {
    try {
      prefs().edit().remove(key).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Local asset cache: downloads the game artwork (cards, UI kits, avatars) once
  // into filesDir/assets so RN can load them from disk (fast + offline).
  // ---------------------------------------------------------------------------
  private fun assetRoot(): File {
    val dir = File(reactApplicationContext.filesDir, "assets")
    if (!dir.exists()) dir.mkdirs()
    return dir
  }

  @ReactMethod
  fun getAssetCacheDir(promise: Promise) {
    try {
      promise.resolve(assetRoot().absolutePath)
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun listCachedAssets(promise: Promise) {
    try {
      val root = assetRoot()
      val out = Arguments.createArray()
      fun walk(dir: File, rel: String) {
        val children = dir.listFiles() ?: return
        for (f in children) {
          val key = if (rel.isEmpty()) f.name else "$rel/${f.name}"
          if (f.isDirectory) {
            walk(f, key)
          } else if (f.isFile && !f.name.endsWith(".part") && f.length() > 0L) {
            out.pushString(key)
          }
        }
      }
      walk(root, "")
      promise.resolve(out)
    } catch (e: Exception) {
      promise.resolve(Arguments.createArray())
    }
  }

  @ReactMethod
  fun downloadAsset(url: String, relPath: String, promise: Promise) {
    downloadPool.execute {
      var tmp: File? = null
      try {
        val root = assetRoot()
        val dest = File(root, relPath)
        if (!dest.canonicalPath.startsWith(root.canonicalPath + File.separator)) {
          promise.reject("asset_bad_path", "Invalid asset path")
          return@execute
        }
        if (dest.isFile && dest.length() > 0L) {
          promise.resolve(true)
          return@execute
        }
        dest.parentFile?.mkdirs()
        tmp = File(dest.parentFile, dest.name + ".part")
        val conn = (URL(url).openConnection() as HttpURLConnection)
        try {
          conn.connectTimeout = 20000
          conn.readTimeout = 45000
          conn.instanceFollowRedirects = true
          conn.setRequestProperty("Accept-Encoding", "identity")
          val code = conn.responseCode
          if (code < 200 || code >= 300) {
            promise.reject("asset_http_$code", "HTTP $code")
            return@execute
          }
          conn.inputStream.use { input ->
            FileOutputStream(tmp).use { out ->
              val buf = ByteArray(64 * 1024)
              while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                out.write(buf, 0, n)
              }
              out.flush()
            }
          }
        } finally {
          conn.disconnect()
        }
        if (!tmp.isFile || tmp.length() <= 0L) {
          tmp.delete()
          promise.reject("asset_empty", "Empty asset response")
          return@execute
        }
        if (dest.exists()) dest.delete()
        if (!tmp.renameTo(dest)) {
          tmp.copyTo(dest, overwrite = true)
          tmp.delete()
        }
        promise.resolve(true)
      } catch (e: Exception) {
        try {
          tmp?.delete()
        } catch (_: Exception) {
        }
        promise.reject("asset_download_error", e)
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Room-link sharing: installed messengers + share intent + clipboard
  // ---------------------------------------------------------------------------
  @ReactMethod
  fun getShareTargets(promise: Promise) {
    try {
      val pm = reactApplicationContext.packageManager
      val intent = Intent(Intent.ACTION_SEND).apply { type = "text/plain" }
      val resolved = pm.queryIntentActivities(intent, 0)
      val out = Arguments.createArray()
      val seen = HashSet<String>()
      val selfPkg = reactApplicationContext.packageName
      for (ri in resolved) {
        val pkg = ri.activityInfo?.packageName ?: continue
        if (pkg == selfPkg || !seen.add(pkg)) continue
        val label = try {
          pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) {
          pkg
        }
        var iconUrl: String? = null
        try {
          val d = pm.getApplicationIcon(pkg)
          val bmp = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888)
          val canvas = Canvas(bmp)
          d.setBounds(0, 0, 64, 64)
          d.draw(canvas)
          val baos = ByteArrayOutputStream()
          bmp.compress(Bitmap.CompressFormat.PNG, 100, baos)
          iconUrl = "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
        }
        val map = Arguments.createMap()
        map.putString("packageName", pkg)
        map.putString("label", label)
        if (iconUrl != null) map.putString("icon", iconUrl) else map.putNull("icon")
        out.pushMap(map)
        if (out.size() >= 16) break
      }
      promise.resolve(out)
    } catch (e: Exception) {
      promise.resolve(Arguments.createArray())
    }
  }

  @ReactMethod
  fun shareText(packageName: String?, title: String, text: String, promise: Promise) {
    try {
      val activity = currentActivity
      if (activity == null) {
        promise.resolve(false)
        return
      }
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
        if (!title.isNullOrEmpty()) putExtra(Intent.EXTRA_SUBJECT, title)
      }
      val launch = if (!packageName.isNullOrEmpty()) {
        Intent(intent).apply { setPackage(packageName) }
      } else {
        Intent.createChooser(intent, title ?: "")
      }
      activity.runOnUiThread {
        try {
          activity.startActivity(launch)
          promise.resolve(true)
        } catch (e: Exception) {
          promise.resolve(false)
        }
      }
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun setClipboard(text: String, promise: Promise) {
    try {
      val cm = reactApplicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
      cm.setPrimaryClip(android.content.ClipData.newPlainText("shelem-room", text))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  companion object {
    private val downloadPool = Executors.newFixedThreadPool(6)
    private val imagePool = Executors.newSingleThreadExecutor()
    private val pingPool = Executors.newSingleThreadExecutor()
    private const val PICK_IMAGE_REQUEST = 4711
  }
}
