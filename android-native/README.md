# Magic Mind — Native Android Module (Flashlight & BLE)

This directory contains the production-ready Kotlin module that provides reliable hardware LED flashlight control (`CameraManager.setTorchMode`) and Bluetooth Low Energy (BLE) remote pairing (`BluetoothLeScanner` + `BluetoothGatt`) for Magic Mind on Android devices.

## Included Files
- `AndroidManifest.xml` — Runtime permissions for `CAMERA`, `RECORD_AUDIO`, and Android 12+ `BLUETOOTH_SCAN` (`neverForLocation`) / `BLUETOOTH_CONNECT`.
- `MagicMindFlashlightController.kt` — Hardware LED torch controller (`setTorch`, `flashOnce`, `flashTwice`, `flashContinuous`, `emergencyStop`) with coroutine-safe timing and hardware availability detection.
- `MagicMindBleManager.kt` — BLE GATT remote scanner, Battery Service (`0x180F` / `0x2A19`) monitor, and Button A/B/C/D notification dispatcher.
- `MagicMindWebBridge.kt` — Exposes `window.MagicMindAndroid` inside Android `WebView` so the Magic Mind web dashboard automatically detects and uses native Android hardware.

## Integration Steps (Android Studio)
1. Copy these `.kt` files into your Android app module under `app/src/main/java/com/magicmind/remote/` and merge `AndroidManifest.xml` permissions.
2. Add `org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1` to `app/build.gradle.kts`.
3. Request `CAMERA`, `RECORD_AUDIO`, `BLUETOOTH_SCAN`, and `BLUETOOTH_CONNECT` runtime permissions in your `Activity`.
4. Configure your `WebView` with `settings.javaScriptEnabled = true`, `settings.domStorageEnabled = true`, and register the bridge:
   ```kotlin
   val flashlight = MagicMindFlashlightController(this)
   lateinit var bridge: MagicMindWebBridge
   val ble = MagicMindBleManager(
       context = this,
       onButtonEvent = { btn -> bridge.emitBleButtonToWeb(btn) },
       onStatusUpdate = { conn, name, batt -> bridge.emitBleStatusToWeb(conn, name, batt) }
   )
   bridge = MagicMindWebBridge(webView, flashlight, ble)
   webView.addJavascriptInterface(bridge, "MagicMindAndroid")
   webView.loadUrl("https://YOUR_DEPLOYED_MAGIC_MIND_URL/")
   ```
