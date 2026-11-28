package com.magicmind.remote

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import java.util.UUID

/**
 * Reliable Native Android Bluetooth Low Energy (BLE) Remote Manager.
 * - Handles Android 12+ BLUETOOTH_SCAN & BLUETOOTH_CONNECT runtime permission checks
 * - Reads standard Battery Service (0x180F / 0x2A19) when supported by the remote
 * - Subscribes to GATT notify characteristics and maps incoming payloads to Buttons A / B / C / D
 */
class MagicMindBleManager(
    private val context: Context,
    private val onButtonEvent: (button: String) -> Unit,
    private val onStatusUpdate: (connected: Boolean, deviceName: String?, batteryPct: Int?) -> Unit
) {

    companion object {
        private val BATTERY_SERVICE_UUID = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb")
        private val BATTERY_LEVEL_CHAR_UUID = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb")
        private val CCCD_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    private val bluetoothManager =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    private val adapter: BluetoothAdapter? = bluetoothManager?.adapter
    private var gatt: BluetoothGatt? = null
    private var connectedName: String? = null
    private var batteryLevel: Int? = null
    private var scanning = false

    fun hasBlePermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) ==
                PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    @SuppressLint("MissingPermission")
    fun startScanAndConnect(): Boolean {
        val btAdapter = adapter ?: return false
        if (!btAdapter.isEnabled || !hasBlePermissions()) return false
        val scanner = btAdapter.bluetoothLeScanner ?: return false

        stopScan()
        scanning = true
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()
        scanner.startScan(null, settings, scanCallback)
        return true
    }

    @SuppressLint("MissingPermission")
    fun stopScan() {
        if (!scanning) return
        scanning = false
        try {
            adapter?.bluetoothLeScanner?.stopScan(scanCallback)
        } catch (_: Exception) {
            // ignore
        }
    }

    @SuppressLint("MissingPermission")
    fun disconnect() {
        stopScan()
        gatt?.disconnect()
        gatt?.close()
        gatt = null
        connectedName = null
        batteryLevel = null
        onStatusUpdate(false, null, null)
    }

    private val scanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val device: BluetoothDevice = result.device
            val name = device.name ?: return
            // Connect to recognized BLE remotes / shutters / clickers
            val lowered = name.lowercase()
            if (
                lowered.contains("remote") ||
                lowered.contains("shutter") ||
                lowered.contains("ab shutter") ||
                lowered.contains("magic") ||
                lowered.contains("ble") ||
                lowered.contains("hid")
            ) {
                stopScan()
                connectedName = name
                gatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
            }
        }
    }

    private val gattCallback = object : BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                onStatusUpdate(true, connectedName ?: g.device.name ?: "BLE Remote", batteryLevel)
                g.discoverServices()
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                batteryLevel = null
                onStatusUpdate(false, null, null)
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) return

            // 1. Read standard Battery Level if advertised
            val battChar = g.getService(BATTERY_SERVICE_UUID)?.getCharacteristic(BATTERY_LEVEL_CHAR_UUID)
            if (battChar != null) {
                g.readCharacteristic(battChar)
            }

            // 2. Subscribe to notify characteristics for remote button presses
            g.services.forEach { svc ->
                svc.characteristics.forEach { ch ->
                    val props = ch.properties
                    if ((props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) {
                        g.setCharacteristicNotification(ch, true)
                        val desc = ch.getDescriptor(CCCD_UUID)
                        if (desc != null) {
                            desc.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                            g.writeDescriptor(desc)
                        }
                    }
                }
            }
        }

        @Deprecated("Deprecated in API 33, kept for broad Android compatibility")
        override fun onCharacteristicRead(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int
        ) {
            if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == BATTERY_LEVEL_CHAR_UUID) {
                val pct = characteristic.value?.firstOrNull()?.toInt()?.and(0xFF)
                batteryLevel = pct
                onStatusUpdate(true, connectedName, batteryLevel)
            }
        }

        @Deprecated("Deprecated in API 33, kept for broad Android compatibility")
        override fun onCharacteristicChanged(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic
        ) {
            val raw = characteristic.value ?: return
            if (raw.isEmpty()) return
            if (characteristic.uuid == BATTERY_LEVEL_CHAR_UUID) {
                batteryLevel = raw[0].toInt() and 0xFF
                onStatusUpdate(true, connectedName, batteryLevel)
                return
            }
            val code = raw[0].toInt() and 0xFF
            val button = when (code % 4) {
                1 -> "A"
                2 -> "B"
                3 -> "C"
                else -> "D"
            }
            onButtonEvent(button)
        }
    }
}
