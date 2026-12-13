package ir.mryamani.pasur;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * The game in a thin WebView shell. It shows the same public/ pages the
 * browser opens, so there is one game and not a second copy of the rules.
 *
 * - The table's voice chat works: the WebView's audio request is granted
 *   only after the phone's microphone permission is granted.
 * - The address is BuildConfig.SITE_URL; when the page cannot be reached
 *   the app shows an address box and keeps the new address for next time.
 * - Links to other sites open in the phone's browser, the game stays here.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "pasur";
    private static final String KEY_URL = "site_url";
    private static final int MIC_PERMISSION = 11;

    private WebView web;
    private LinearLayout errorView;
    private EditText addressInput;
    private PermissionRequest pendingVoice;
    private boolean micDeniedShown;
    private boolean mainPageFailed;
    private long lastBack;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(17, 26, 23));

        web = new WebView(this);
        web.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(Color.rgb(17, 26, 23));
        configureWebView();

        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);
        errorView.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT));

        root.addView(web);
        root.addView(errorView);
        setContentView(root);
        load(siteUrl());
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " PasurAndroid/1.0");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return !sameOrigin(request.getUrl(), Uri.parse(siteUrl()));
                return openOutside(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!mainPageFailed && sameOrigin(Uri.parse(url), Uri.parse(siteUrl()))) {
                    if (errorView != null) errorView.setVisibility(View.GONE);
                    web.setVisibility(View.VISIBLE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    mainPageFailed = true;
                    showAddressBox();
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame()) {
                    mainPageFailed = true;
                    showAddressBox();
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> grantVoice(request));
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                pendingVoice = null;
            }
        });
    }

    // The microphone: the WebView asks, the phone decides, then the WebView
    // gets exactly the audio capture it asked for (nothing else).
    private void grantVoice(PermissionRequest request) {
        if (!sameOrigin(request.getOrigin(), Uri.parse(siteUrl()))) {
            request.deny();
            return;
        }
        boolean wantsAudio = false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) wantsAudio = true;
        }
        if (!wantsAudio) {
            request.deny();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            return;
        }
        pendingVoice = request;
        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_PERMISSION);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != MIC_PERMISSION || pendingVoice == null) {
            super.onRequestPermissionsResult(code, permissions, results);
            return;
        }
        PermissionRequest request = pendingVoice;
        pendingVoice = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED
                && sameOrigin(request.getOrigin(), Uri.parse(siteUrl()))) {
            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            return;
        }
        request.deny();
        if (!micDeniedShown) {
            micDeniedShown = true;
            Toast.makeText(this, R.string.mic_denied, Toast.LENGTH_LONG).show();
        }
    }

    private boolean openOutside(Uri uri) {
        if (sameOrigin(uri, Uri.parse(siteUrl()))) return false;
        if (!isWebAddress(uri)) return true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // Nothing on the phone can open this address; stay on the table.
        }
        return true;
    }

    private boolean isWebAddress(Uri uri) {
        return uri.getHost() != null && !uri.getHost().isEmpty() && uri.getUserInfo() == null
                && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()));
    }

    private int originPort(Uri uri) {
        if (uri.getPort() != -1) return uri.getPort();
        return "https".equals(uri.getScheme()) ? 443 : 80;
    }

    private boolean sameOrigin(Uri address, Uri site) {
        return isWebAddress(address) && isWebAddress(site)
                && address.getScheme().equals(site.getScheme())
                && address.getHost().equalsIgnoreCase(site.getHost())
                && originPort(address) == originPort(site);
    }

    private String siteUrl() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String saved = prefs.getString(KEY_URL, "");
        return saved == null || saved.isEmpty() ? BuildConfig.SITE_URL : saved;
    }

    private void load(String url) {
        if (!isWebAddress(Uri.parse(url))) {
            showAddressBox();
            return;
        }
        mainPageFailed = false;
        errorView.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(url);
    }

    private void retry() {
        String typed = addressInput == null ? "" : addressInput.getText().toString().trim();
        if (!typed.isEmpty()) {
            if (!typed.startsWith("http://") && !typed.startsWith("https://")) {
                typed = "https://" + typed;
            }
            if (!isWebAddress(Uri.parse(typed))) {
                addressInput.setError(getString(R.string.address_invalid));
                return;
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_URL, typed).apply();
        }
        load(siteUrl());
    }

    // Shown only when the main page cannot be reached: the address in a box,
    // a retry button, and the current address already filled in.
    private LinearLayout buildErrorView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.rgb(17, 26, 23));
        int pad = dp(24);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(Color.rgb(255, 233, 138));
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView hint = new TextView(this);
        hint.setText(R.string.offline_hint);
        hint.setTextColor(Color.rgb(240, 226, 200));
        hint.setTextSize(14);
        hint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        hintParams.topMargin = dp(8);
        box.addView(hint, hintParams);

        addressInput = new EditText(this);
        addressInput.setSingleLine(true);
        addressInput.setHint(R.string.address_hint);
        addressInput.setText(siteUrl());
        addressInput.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams inputParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        inputParams.topMargin = dp(16);
        box.addView(addressInput, inputParams);

        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(v -> retry());
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(12);
        retryParams.gravity = Gravity.CENTER;
        box.addView(retry, retryParams);

        Button reset = new Button(this);
        reset.setText(R.string.use_default);
        reset.setOnClickListener(v -> {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_URL).apply();
            addressInput.setText(siteUrl());
            load(siteUrl());
        });
        LinearLayout.LayoutParams resetParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        resetParams.topMargin = dp(4);
        resetParams.gravity = Gravity.CENTER;
        box.addView(reset, resetParams);

        return box;
    }

    private void showAddressBox() {
        errorView.setVisibility(View.VISIBLE);
        web.setVisibility(View.GONE);
        if (addressInput != null) addressInput.setText(siteUrl());
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    // Back goes through the game's own pages first, then asks once before
    // closing the app, so a hand is never lost on one stray tap.
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            mainPageFailed = false;
            web.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBack < 2000) {
            super.onBackPressed();
            return;
        }
        lastBack = now;
        Toast.makeText(this, R.string.back_to_exit, Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
