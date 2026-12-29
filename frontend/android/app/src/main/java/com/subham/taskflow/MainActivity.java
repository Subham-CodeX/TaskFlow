package com.subham.taskflow;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(
            Bundle savedInstanceState
    ) {

        registerPlugin(
                BackgroundSyncPlugin.class
        );

        registerPlugin(
                ProductivitySyncPlugin.class
        );

        super.onCreate(
                savedInstanceState
        );
    }


    @Override
    public void onResume() {

        super.onResume();

        if (getBridge() == null) {
            return;
        }

        WebView webView =
                getBridge().getWebView();

        if (webView == null) {
            return;
        }

        webView.post(
                () -> webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('taskflow:android-resume'));",
                        null
                )
        );
    }
}
