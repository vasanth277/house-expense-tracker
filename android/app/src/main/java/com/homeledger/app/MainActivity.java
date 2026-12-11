package com.homeledger.app;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

public class MainActivity extends Activity {

    private static final String VIRTUAL_HOST = "appassets.androidplatform.net";
    private static final int KEYGUARD_REQUEST_CODE = 9001;
    private static final int NOTIFICATION_PERM_REQUEST_CODE = 9002;
    private static final String INSURANCE_CHANNEL_ID = "homeledger_insurance_due";
    private WebView webView;
    private boolean biometricInProgress = false;
    private boolean suppressNextAutoLock = false;

    private void ensureNotificationChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            INSURANCE_CHANNEL_ID,
            "Insurance Due Reminders",
            NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("Alerts when an insurance policy premium is due soon or overdue");
        nm.createNotificationChannel(ch);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setSupportZoom(false);

        webView.addJavascriptInterface(new NativeBridge(), "HomeLedgerNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url != null && VIRTUAL_HOST.equalsIgnoreCase(url.getHost())) {
                    String path = url.getPath();
                    if (path == null || path.equals("/") || path.isEmpty()) {
                        path = "/index.html";
                    }
                    String assetPath = "public" + path;
                    try {
                        InputStream is = getAssets().open(assetPath);
                        return new WebResourceResponse(guessMimeType(path), "UTF-8", is);
                    } catch (IOException ignored) {
                        return null;
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if ("upi".equals(scheme) || "tez".equals(scheme) || "phonepe".equals(scheme) || "paytmmp".equals(scheme)) {
                    suppressNextAutoLock = true;
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        startActivity(intent);
                    } catch (Exception e) {
                        suppressNextAutoLock = false;
                        Toast.makeText(MainActivity.this, "No UPI app found to handle payment", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                if (!VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                    suppressNextAutoLock = true;
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                        suppressNextAutoLock = false;
                    }
                    return true;
                }
                return false;
            }
        });

        setContentView(createInsetAwareContainer());
        configureSystemBars();
        webView.loadUrl("https://" + VIRTUAL_HOST + "/index.html");
    }

    private FrameLayout createInsetAwareContainer() {
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.parseColor("#16143B"));
        container.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        container.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        container.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            int left = 0;
            int top = 0;
            int right = 0;
            int bottom = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = windowInsets.getInsets(
                    WindowInsets.Type.statusBars()
                        | WindowInsets.Type.navigationBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime()
                );
                left = bars.left;
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
                view.setPadding(left, top, right, bottom);
                return WindowInsets.CONSUMED;
            } else {
                left = windowInsets.getSystemWindowInsetLeft();
                top = windowInsets.getSystemWindowInsetTop();
                right = windowInsets.getSystemWindowInsetRight();
                bottom = windowInsets.getSystemWindowInsetBottom();
                view.setPadding(left, top, right, bottom);
                return windowInsets.consumeSystemWindowInsets();
            }
        });
        container.requestApplyInsets();
        return container;
    }

    @SuppressWarnings("deprecation")
    private void configureSystemBars() {
        Window window = getWindow();
        if (window == null) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(Color.parseColor("#16143B"));
            window.setNavigationBarColor(Color.parseColor("#16143B"));
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(
                    0,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                );
            }
        } else {
            View decor = window.getDecorView();
            if (decor != null) {
                int flags = decor.getSystemUiVisibility();
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
                decor.setSystemUiVisibility(flags);
            }
        }
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js")) return "application/javascript";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    @Override
    protected void onResume() {
        super.onResume();
        suppressNextAutoLock = false;
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!suppressNextAutoLock && !isChangingConfigurations() && webView != null) {
            webView.evaluateJavascript("window.__homeledgerOnAppBackground && window.__homeledgerOnAppBackground();", null);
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
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == KEYGUARD_REQUEST_CODE) {
            String proof = resultCode == RESULT_OK ? UUID.randomUUID().toString() : "";
            notifyBiometricResult(resultCode == RESULT_OK, resultCode == RESULT_OK ? "" : "Authentication cancelled", proof);
        }
    }

    private void notifyBiometricResult(final boolean success, final String message, final String proof) {
        runOnUiThread(() -> {
            biometricInProgress = false;
            if (webView != null) {
                String safeMsg = message == null ? "" : message.replace("'", "\\'");
                String safeProof = proof == null ? "" : proof.replace("'", "\\'");
                webView.evaluateJavascript("window.__homeledgerBioResolve && window.__homeledgerBioResolve(" + success + ", '" + safeMsg + "', '" + safeProof + "');", null);
            }
        });
    }

    public class NativeBridge {
        @JavascriptInterface
        public boolean isBiometricAvailable() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                BiometricManager bm = getSystemService(BiometricManager.class);
                if (bm != null) {
                    return bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
                        || bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS;
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                BiometricManager bm = getSystemService(BiometricManager.class);
                if (bm != null) {
                    return bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
                }
            }
            return getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
        }

        @JavascriptInterface
        public void verifyBiometric(final String title, final String subtitle) {
            runOnUiThread(() -> {
                if (biometricInProgress) {
                    return;
                }
                if (!isBiometricAvailable()) {
                    notifyBiometricResult(false, "No fingerprint / biometric enrolled in Android Settings.", "");
                    return;
                }
                biometricInProgress = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    try {
                        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(MainActivity.this)
                            .setTitle(title != null ? title : "HomeLedger Fingerprint")
                            .setSubtitle(subtitle != null ? subtitle : "Touch your fingerprint sensor to unlock")
                            .setNegativeButton("Cancel", getMainExecutor(), (dialog, which) ->
                                notifyBiometricResult(false, "Fingerprint cancelled", ""));

                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            builder.setConfirmationRequired(true);
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            BiometricManager bm = getSystemService(BiometricManager.class);
                            int authType = (bm != null && bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS)
                                ? BiometricManager.Authenticators.BIOMETRIC_STRONG
                                : BiometricManager.Authenticators.BIOMETRIC_WEAK;
                            builder.setAllowedAuthenticators(authType);
                        }

                        BiometricPrompt prompt = builder.build();
                        suppressNextAutoLock = true;
                        prompt.authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                notifyBiometricResult(true, "", UUID.randomUUID().toString());
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                notifyBiometricResult(false, errString != null ? errString.toString() : "Fingerprint error", "");
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Keep prompt open for another finger attempt
                            }
                        });
                        return;
                    } catch (Exception e) {
                        notifyBiometricResult(false, "Fingerprint prompt failed: " + e.getMessage(), "");
                        return;
                    }
                }
                notifyBiometricResult(false, "Fingerprint prompt requires Android 9+ or Security PIN.", "");
            });
        }

        @JavascriptInterface
        public boolean showNotification(final String title, final String message) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERM_REQUEST_CODE);
                    }
                }
                ensureNotificationChannel();
                NotificationManager nm = getSystemService(NotificationManager.class);
                if (nm == null) return;
                Intent launchIntent = new Intent(MainActivity.this, MainActivity.class);
                launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(
                    MainActivity.this,
                    0,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                Notification notification = new Notification.Builder(MainActivity.this, INSURANCE_CHANNEL_ID)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(title != null && !title.isEmpty() ? title : "VittaNest Insurance Due")
                    .setContentText(message != null ? message : "")
                    .setStyle(new Notification.BigTextStyle().bigText(message != null ? message : ""))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();
                int notifyId = (int) (System.currentTimeMillis() & 0x7fffffff);
                nm.notify(notifyId, notification);
            });
            return true;
        }

        @JavascriptInterface
        public boolean shareBackup(final String filename, final String jsonContent) {
            runOnUiThread(() -> {
                suppressNextAutoLock = true;
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("application/json");
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, filename != null ? filename : "vittanest-backup.json");
                    sendIntent.putExtra(Intent.EXTRA_TEXT, jsonContent != null ? jsonContent : "{}");
                    startActivity(Intent.createChooser(sendIntent, "Save or Share VittaNest Backup"));
                } catch (Exception e) {
                    suppressNextAutoLock = false;
                    Toast.makeText(MainActivity.this, "No share target available", Toast.LENGTH_SHORT).show();
                }
            });
            return true;
        }
    }
}
