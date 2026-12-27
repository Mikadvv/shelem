package com.shelem.live;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * Native Android shell for Shah Shelem Live (package com.shelem.live).
 *
 * Hosts the web app in a WebView, grants the WebView camera/microphone access
 * (getUserMedia), wires native runtime permissions (camera, microphone, contacts,
 * storage) and exposes the phone contacts to the web app through the
 * `ShelemNative` JavaScript bridge (window.ShelemNative.getContacts()).
 */
public class MainActivity extends Activity {
    private static final String TAG = "ShelemLive";
    private static final int REQ_PERMISSIONS = 1001;
    private static final int REQ_FILE_CHOOSER = 1002;
    private static final String[] RUNTIME_PERMISSIONS = new String[]{
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.READ_CONTACTS
    };

    private WebView webView;
    private View rootContainer;
    private ViewTreeObserver.OnGlobalLayoutListener kbLayoutListener;
    private int lastReportedKbCss = -1;
    private int baselineVisibleBottom = 0;
    private ValueCallback<Uri[]> pendingFileCallback;
    private PermissionRequest pendingWebPermission;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        getWindow().setStatusBarColor(Color.parseColor("#051c17"));
        getWindow().setNavigationBarColor(Color.parseColor("#051c17"));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#051c17"));
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rootContainer = root;

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#051c17"));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        kbLayoutListener = () -> {
            if (rootContainer == null || webView == null) return;
            int kbPx = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsets insets = rootContainer.getRootWindowInsets();
                if (insets != null) {
                    int imeBottom = insets.getInsets(WindowInsets.Type.ime()).bottom;
                    int navBottom = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                    kbPx = Math.max(0, imeBottom - navBottom);
                }
            }
            if (kbPx == 0) {
                Rect r = new Rect();
                rootContainer.getWindowVisibleDisplayFrame(r);
                if (r.bottom > baselineVisibleBottom) {
                    baselineVisibleBottom = r.bottom;
                }
                int diff = baselineVisibleBottom - r.bottom;
                int screenH = rootContainer.getRootView().getHeight();
                if (screenH > 0 && diff > Math.round(screenH * 0.14f)) {
                    kbPx = diff;
                }
            }
            float density = getResources().getDisplayMetrics().density;
            int kbCss = density > 0f ? Math.round(kbPx / density) : 0;
            if (kbCss != lastReportedKbCss) {
                lastReportedKbCss = kbCss;
                webView.post(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(
                                "window.__onNativeKeyboardHeight && window.__onNativeKeyboardHeight(" + kbCss + ");",
                                null);
                    }
                });
            }
        };
        root.getViewTreeObserver().addOnGlobalLayoutListener(kbLayoutListener);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setGeolocationEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 21) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        s.setUserAgentString(s.getUserAgentString() + " ShelemLive/1.0 (Android)");

        if (Build.VERSION.SDK_INT >= 21) {
            android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }
        android.webkit.CookieManager.getInstance().setAcceptCookie(true);

        webView.addJavascriptInterface(new WebAppBridge(this, webView), "ShelemNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                String appHost = Uri.parse(BuildConfig.APP_URL).getHost();
                if (host != null && (host.equalsIgnoreCase(appHost) || host.endsWith(".seshen.ir")
                        || host.endsWith(".ccmaker.ir") || host.endsWith(".sslip.io"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.d(TAG, "page finished: " + url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                String[] resources = request.getResources();
                boolean wantsAudio = false;
                boolean wantsVideo = false;
                if (resources != null) {
                    for (String r : resources) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) wantsAudio = true;
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsVideo = true;
                    }
                }
                if ((wantsAudio && !hasPermission(Manifest.permission.RECORD_AUDIO))
                        || (wantsVideo && !hasPermission(Manifest.permission.CAMERA))) {
                    pendingWebPermission = request;
                    requestAppPermissions();
                    return;
                }
                request.grant(resources);
            }

            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams params) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                try {
                    Intent intent = params.createIntent();
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(Intent.createChooser(intent, "انتخاب تصویر"), REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    pendingFileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, "console: " + consoleMessage.message());
                return true;
            }
        });

        webView.loadUrl(BuildConfig.APP_URL);
        requestAppPermissions();
    }

    /** Called from the JS bridge when the web app asks for a permission (e.g. contacts). */
    public void requestAppPermissions() {
        runOnUiThread(this::requestRuntimePermissions);
    }

    private boolean hasPermission(String permission) {
        if (Build.VERSION.SDK_INT < 23) return true;
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestRuntimePermissions() {
        if (Build.VERSION.SDK_INT < 23) return;
        java.util.List<String> missing = new java.util.ArrayList<>();
        for (String p : RUNTIME_PERMISSIONS) {
            if (!hasPermission(p)) missing.add(p);
        }
        if (!missing.isEmpty()) {
            requestPermissions(missing.toArray(new String[0]), REQ_PERMISSIONS);
        } else if (pendingWebPermission != null) {
            try {
                pendingWebPermission.grant(pendingWebPermission.getResources());
            } catch (Exception ignored) {
            }
            pendingWebPermission = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERMISSIONS && pendingWebPermission != null) {
            PermissionRequest req = pendingWebPermission;
            pendingWebPermission = null;
            boolean ok = true;
            for (String r : req.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !hasPermission(Manifest.permission.RECORD_AUDIO)) ok = false;
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !hasPermission(Manifest.permission.CAMERA)) ok = false;
            }
            if (ok) {
                try {
                    req.grant(req.getResources());
                } catch (Exception ignored) {
                }
            } else {
                try {
                    req.deny();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            if (pendingFileCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            pendingFileCallback.onReceiveValue(results);
            pendingFileCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (rootContainer != null && kbLayoutListener != null) {
            rootContainer.getViewTreeObserver().removeOnGlobalLayoutListener(kbLayoutListener);
            kbLayoutListener = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
