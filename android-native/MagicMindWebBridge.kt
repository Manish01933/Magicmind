package com.magicmind.remote

import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject

/**
 * WebView JavaScript Bridge exposing `window.MagicMindAndroid` to the Magic Mind React PWA.
 * Register via:
 *   webView.addJavascriptInterface(bridge, "MagicMindAndroid")
 */
class MagicMindWebBridge(
    private val webView: WebView,
    private val flashlight: MagicMindFlashlightController,
    private val bleManager: MagicMindBleManager
) {
    private var lastBleStatusJson: String =
        JSONObject(mapOf("connected" to false, "deviceName" to null, "batteryPct" to null)).toString()

    fun emitBleButtonToWeb(button: String) {
        val safeBtn = button.uppercase().take(1)
        webView.post {
            webView.evaluateJavascript(
                "window.__magicMindOnNativeBleButton && window.__magicMindOnNativeBleButton('$safeBtn');",
                null
            )
        }
    }

    fun emitBleStatusToWeb(connected: Boolean, deviceName: String?, batteryPct: Int?) {
        val json = JSONObject().apply {
            put("connected", connected)
            put("deviceName", deviceName ?: JSONObject.NULL)
            put("batteryPct", batteryPct ?: JSONObject.NULL)
        }.toString()
        lastBleStatusJson = json
        val escaped = JSONObject.quote(json)
        webView.post {
            webView.evaluateJavascript(
                "window.__magicMindOnNativeBleStatus && window.__magicMindOnNativeBleStatus($escaped);",
                null
            )
        }
    }

    @JavascriptInterface
    fun hasFlashlight(): Boolean = flashlight.hasFlashlight()

    @JavascriptInterface
    fun setTorch(on: Boolean): Boolean = flashlight.setTorch(on)

    @JavascriptInterface
    fun flashOnce(durationMs: Int) {
        flashlight.flashOnce(durationMs.toLong())
    }

    @JavascriptInterface
    fun flashTwice(pulseMs: Int, gapMs: Int) {
        flashlight.flashTwice(pulseMs.toLong(), gapMs.toLong())
    }

    @JavascriptInterface
    fun flashContinuous(durationMs: Int) {
        flashlight.flashContinuous(durationMs.toLong())
    }

    @JavascriptInterface
    fun emergencyStop() {
        flashlight.emergencyStop()
    }

    @JavascriptInterface
    fun connectBleRemote() {
        bleManager.startScanAndConnect()
    }

    @JavascriptInterface
    fun disconnectBleRemote() {
        bleManager.disconnect()
    }

    @JavascriptInterface
    fun getBleStatusJson(): String = lastBleStatusJson
}
