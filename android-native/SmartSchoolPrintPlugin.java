package com.smartschool.followup;

import android.app.Activity;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "SmartSchoolPrint")
public class SmartSchoolPrintPlugin extends Plugin {

    private static final String PRINT_BASE_URL = "https://smartschool.local/";
    private static final long LOAD_TIMEOUT_MS = 8000L;

    private WebView activePrintWebView;
    private FrameLayout activePrintHost;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", true);
        res.put("engine", "AndroidPrintManagerA4-AttachedWebView");
        call.resolve(res);
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html", "");
        final String rawName = call.getString("jobName", "SmartSchool");
        final String orientation = call.getString("orientation", "portrait");

        if (html == null || html.trim().isEmpty()) {
            call.reject("Empty print HTML content.");
            return;
        }

        final String jobName = sanitizeJobName(rawName);
        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Android activity is not available for printing.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                cleanupPreviousPrintWebView();

                WebView printWebView = new WebView(activity);
                WebSettings settings = printWebView.getSettings();
                settings.setJavaScriptEnabled(false);
                settings.setLoadsImagesAutomatically(true);
                settings.setAllowFileAccess(false);
                settings.setAllowContentAccess(false);
                settings.setDefaultTextEncodingName("UTF-8");
                settings.setUseWideViewPort(true);
                settings.setLoadWithOverviewMode(true);
                settings.setBuiltInZoomControls(false);

                // Attach printWebView to the Activity's content view as INVISIBLE (alpha 0, non-interactive)
                // so Android System WebView 120+ properly attaches a compositor surface and never produces blank PDFs.
                int w = "landscape".equalsIgnoreCase(orientation) ? 1527 : 1080;
                int h = "landscape".equalsIgnoreCase(orientation) ? 1080 : 1527;

                FrameLayout host = new FrameLayout(activity);
                host.setVisibility(View.INVISIBLE);
                host.setAlpha(0f);
                host.setClickable(false);
                host.setFocusable(false);

                FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(w, h);
                printWebView.setVisibility(View.INVISIBLE);
                printWebView.setClickable(false);
                printWebView.setFocusable(false);
                host.addView(printWebView, webParams);

                ViewGroup contentRoot = activity.findViewById(android.R.id.content);
                if (contentRoot != null) {
                    contentRoot.addView(host, new ViewGroup.LayoutParams(1, 1));
                } else {
                    printWebView.measure(
                            View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY)
                    );
                    printWebView.layout(0, 0, w, h);
                }

                final AtomicBoolean settled = new AtomicBoolean(false);
                final Handler mainHandler = new Handler(Looper.getMainLooper());
                final Runnable timeoutGuard = () -> {
                    if (settled.compareAndSet(false, true)) {
                        call.reject("Timed out while rendering printable report in Android WebView.");
                    }
                };
                mainHandler.postDelayed(timeoutGuard, LOAD_TIMEOUT_MS);

                final Runnable triggerNativePrint = () -> {
                    if (!settled.compareAndSet(false, true)) {
                        return;
                    }
                    mainHandler.removeCallbacks(timeoutGuard);
                    try {
                        launchPrintManagerJob(activity, printWebView, jobName, orientation);
                        JSObject res = new JSObject();
                        res.put("ok", true);
                        res.put("jobName", jobName);
                        res.put("orientation", "landscape".equalsIgnoreCase(orientation) ? "landscape" : "portrait");
                        call.resolve(res);
                    } catch (Exception ex) {
                        call.reject("Failed to open Android print dialog: " + ex.getMessage());
                    }
                };

                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (url != null && "about:blank".equalsIgnoreCase(url.trim())) {
                            return;
                        }
                        if (settled.get()) {
                            return;
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            final AtomicBoolean frameCommitted = new AtomicBoolean(false);
                            view.postVisualStateCallback(System.nanoTime(), new WebView.VisualStateCallback() {
                                @Override
                                public void onComplete(long requestId) {
                                    if (frameCommitted.compareAndSet(false, true)) {
                                        mainHandler.postDelayed(triggerNativePrint, 120);
                                    }
                                }
                            });
                            // Fallback if visual state callback does not fire on an invisible surface
                            mainHandler.postDelayed(() -> {
                                if (frameCommitted.compareAndSet(false, true)) {
                                    triggerNativePrint.run();
                                }
                            }, 350);
                        } else {
                            mainHandler.postDelayed(triggerNativePrint, 280);
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                        if (request != null && request.isForMainFrame() && settled.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutGuard);
                            call.reject("Print WebView failed to load report content.");
                        }
                    }
                });

                activePrintHost = host;
                activePrintWebView = printWebView;
                printWebView.loadDataWithBaseURL(PRINT_BASE_URL, html, "text/html; charset=utf-8", "UTF-8", "about:blank");
            } catch (Exception ex) {
                call.reject("Unable to initialize Android print WebView: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void printCurrentWebView(PluginCall call) {
        final String rawName = call.getString("jobName", "SmartSchool");
        final String orientation = call.getString("orientation", "portrait");
        final String jobName = sanitizeJobName(rawName);
        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Android activity is not available for printing.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                WebView mainWebView = getBridge() != null ? getBridge().getWebView() : null;
                if (mainWebView == null) {
                    call.reject("Capacitor WebView is not available.");
                    return;
                }
                launchPrintManagerJob(activity, mainWebView, jobName, orientation);
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("jobName", jobName);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Failed to print current WebView: " + ex.getMessage());
            }
        });
    }

    private void launchPrintManagerJob(Activity activity, WebView webView, String jobName, String orientation) {
        PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) {
            throw new IllegalStateException("Android PrintManager service is unavailable on this device.");
        }
        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
        PrintAttributes.MediaSize mediaSize = "landscape".equalsIgnoreCase(orientation)
                ? PrintAttributes.MediaSize.ISO_A4.asLandscape()
                : PrintAttributes.MediaSize.ISO_A4.asPortrait();
        PrintAttributes attributes = new PrintAttributes.Builder()
                .setMediaSize(mediaSize)
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                .build();
        printManager.print(jobName, adapter, attributes);
    }

    private void cleanupPreviousPrintWebView() {
        if (activePrintWebView != null) {
            try {
                activePrintWebView.stopLoading();
            } catch (Exception ignored) {
            }
            activePrintWebView = null;
        }
        if (activePrintHost != null) {
            try {
                ViewParent parent = activePrintHost.getParent();
                if (parent instanceof ViewGroup) {
                    ((ViewGroup) parent).removeView(activePrintHost);
                }
            } catch (Exception ignored) {
            }
            activePrintHost = null;
        }
    }

    private String sanitizeJobName(String rawName) {
        if (rawName == null) return "SmartSchool";
        String cleaned = rawName.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", "_").trim();
        if (cleaned.isEmpty()) return "SmartSchool";
        return cleaned.length() > 80 ? cleaned.substring(0, 80) : cleaned;
    }

    @Override
    protected void handleOnDestroy() {
        WebView oldWebView = activePrintWebView;
        cleanupPreviousPrintWebView();
        if (oldWebView != null) {
            try {
                oldWebView.destroy();
            } catch (Exception ignored) {
            }
        }
        super.handleOnDestroy();
    }
}
