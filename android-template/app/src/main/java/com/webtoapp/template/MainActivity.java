package com.webtoapp.template;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {

    private WebView webView;
    private ProgressBar progressBar;

    // 这些值会在构建时被替换
    private static final String APP_ID = "{{APP_ID}}";
    private static final String DEFAULT_URL = "{{WEBSITE_URL}}";
    // 域名API地址，如果为空则直接使用DEFAULT_URL
    private static final String DOMAIN_API = "{{DOMAIN_API}}";
    
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        
        // 设置全屏
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN
        );
        
        setContentView(R.layout.activity_main);
        
        webView = findViewById(R.id.webview);
        progressBar = findViewById(R.id.progressBar);
        
        // 配置WebView
        setupWebView();
        
        // 加载URL
        loadWebsite();
    }
    
    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        
        // 启用JavaScript
        settings.setJavaScriptEnabled(true);
        
        // 启用DOM存储
        settings.setDomStorageEnabled(true);
        
        // 启用数据库
        settings.setDatabaseEnabled(true);
        
        // 设置缓存模式
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        
        // 支持缩放
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        
        // 自适应屏幕
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        
        // 支持自动加载图片
        settings.setLoadsImagesAutomatically(true);
        
        // 设置User-Agent
        settings.setUserAgentString(settings.getUserAgentString() + " WebToApp/1.0");
        
        // WebViewClient处理页面导航
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // 检查URL协议
                if (url == null) {
                    return false;
                }

                Uri uri = Uri.parse(url);
                String scheme = uri.getScheme();

                // 只允许 http 和 https 协议
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    view.loadUrl(url);
                    return true;
                }

                // 对于 tel:, mailto:, sms: 等常见协议，尝试用系统应用打开
                if ("tel".equalsIgnoreCase(scheme) ||
                    "mailto".equalsIgnoreCase(scheme) ||
                    "sms".equalsIgnoreCase(scheme)) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        startActivity(intent);
                    } catch (Exception e) {
                        e.printStackTrace();
                    }
                    return true;
                }

                // 拦截其他所有自定义协议（如 baiduboxapp://, weixin:// 等）
                // 直接忽略，不做任何处理
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                // 页面加载完成,隐藏进度条
                progressBar.setVisibility(View.GONE);
            }
        });
        
        // 隐藏滚动条
        webView.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
    }
    
    private void loadWebsite() {
        progressBar.setVisibility(View.VISIBLE);

        // 如果没有配置域名API，直接使用默认URL
        if (DOMAIN_API == null || DOMAIN_API.isEmpty() || DOMAIN_API.equals("{{DOMAIN_API}}")) {
            webView.loadUrl(DEFAULT_URL);
            return;
        }

        // 在后台线程获取配置
        new Thread(() -> {
            String url = getConfiguredUrl();

            // 在主线程加载URL
            runOnUiThread(() -> {
                webView.loadUrl(url);
            });
        }).start();
    }

    /**
     * 从域名API获取最新URL
     * API返回格式: {"url": "https://example.com", "code": 0}
     */
    private String getConfiguredUrl() {
        try {
            URL url = new URL(DOMAIN_API);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);

            int responseCode = conn.getResponseCode();
            if (responseCode == 200) {
                BufferedReader reader = new BufferedReader(
                    new InputStreamReader(conn.getInputStream())
                );
                StringBuilder response = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    response.append(line);
                }
                reader.close();

                JSONObject json = new JSONObject(response.toString());
                String configuredUrl = json.optString("url", DEFAULT_URL);

                // 验证URL格式
                if (configuredUrl != null && (configuredUrl.startsWith("http://") || configuredUrl.startsWith("https://"))) {
                    // 保存到本地缓存
                    getSharedPreferences("app_config", MODE_PRIVATE)
                        .edit()
                        .putString("website_url", configuredUrl)
                        .apply();

                    return configuredUrl;
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

        // 如果获取失败,尝试从本地缓存读取
        String cachedUrl = getSharedPreferences("app_config", MODE_PRIVATE)
            .getString("website_url", DEFAULT_URL);

        return cachedUrl;
    }
    
    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
