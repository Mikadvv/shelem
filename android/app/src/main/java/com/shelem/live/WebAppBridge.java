package com.shelem.live;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Set;

/**
 * JavaScript bridge exposed to the web app as `window.ShelemNative`.
 * Gives the SPA access to the phone's contacts (for the friends/contacts list)
 * and to native saved-file / share helpers.
 */
public class WebAppBridge {
    private static final String TAG = "ShelemLive";
    private final MainActivity activity;
    private final WebView webView;

    public WebAppBridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public String getPlatform() {
        return "android";
    }

    @JavascriptInterface
    public String getAppVersion() {
        return BuildConfig.VERSION_NAME;
    }

    @JavascriptInterface
    public boolean hasContactsPermission() {
        if (Build.VERSION.SDK_INT < 23) return true;
        return activity.checkSelfPermission(Manifest.permission.READ_CONTACTS)
                == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestContactsPermission() {
        activity.requestAppPermissions();
    }

    /**
     * Returns the device contacts as a JSON array string: [{"id":"..","name":"..","phone":".."}, ...]
     * Returns "[]" when the READ_CONTACTS permission has not been granted yet.
     */
    @JavascriptInterface
    public String getContacts() {
        if (!hasContactsPermission()) return "[]";
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        Cursor cursor = null;
        try {
            ContentResolver cr = activity.getContentResolver();
            cursor = cr.query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[]{
                            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER
                    },
                    null, null, null);
            if (cursor != null) {
                int idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                while (cursor.moveToNext() && out.length() < 3000) {
                    String number = numIdx >= 0 ? cursor.getString(numIdx) : "";
                    if (number == null) number = "";
                    String digits = number.replaceAll("[^0-9+]", "");
                    if (digits.length() < 7) continue;
                    if (!seen.add(digits)) continue;
                    String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                    if (name == null) name = "";
                    JSONObject o = new JSONObject();
                    o.put("id", "cnt_" + (idIdx >= 0 ? cursor.getString(idIdx) : String.valueOf(out.length())));
                    o.put("name", name.trim());
                    o.put("phone", number.trim());
                    out.put(o);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "getContacts failed: " + e.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
        return out.toString();
    }

    /** Saves a base64 data payload into the public Downloads folder. */
    @JavascriptInterface
    public boolean saveBase64ToDownloads(String base64Data, String fileName, String mimeType) {
        try {
            String pure = base64Data;
            int comma = pure.indexOf(',');
            if (comma >= 0) pure = pure.substring(comma + 1);
            byte[] bytes = Base64.decode(pure, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = activity.getContentResolver()
                        .insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (java.io.OutputStream os = activity.getContentResolver().openOutputStream(uri)) {
                    if (os == null) return false;
                    os.write(bytes);
                }
                return true;
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File out = new File(dir, fileName);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                }
                return true;
            }
        } catch (Exception e) {
            Log.w(TAG, "saveBase64ToDownloads failed: " + e.getMessage());
            return false;
        }
    }

    @JavascriptInterface
    public void openExternal(String url) {
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
        }
    }

    @JavascriptInterface
    public void vibrate(int ms) {
        try {
            Vibrator v = (Vibrator) activity.getSystemService(MainActivity.VIBRATOR_SERVICE);
            if (v == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(ms);
            }
        } catch (Exception ignored) {
        }
    }
}
