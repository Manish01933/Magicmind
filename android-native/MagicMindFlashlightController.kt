package com.magicmind.remote

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Reliable Native Android Hardware Flashlight Controller using CameraManager.setTorchMode.
 * Supports:
 * - Turn ON / OFF
 * - Flash Once (configurable pulseMs)
 * - Flash Twice (configurable pulseMs + gapMs)
 * - Continuous Duration (configurable durationMs)
 * - Immediate Emergency Stop (cancels any active coroutine pattern and turns LED off)
 */
class MagicMindFlashlightController(private val context: Context) {

    private val cameraManager: CameraManager =
        context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var activeJob: Job? = null
    private var backCameraId: String? = resolveFlashCameraId()

    private fun resolveFlashCameraId(): String? {
        return try {
            cameraManager.cameraIdList.firstOrNull { id ->
                val chars = cameraManager.getCameraCharacteristics(id)
                val hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                val facingBack =
                    chars.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
                hasFlash && facingBack
            } ?: cameraManager.cameraIdList.firstOrNull { id ->
                cameraManager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
        } catch (_: CameraAccessException) {
            null
        }
    }

    fun hasFlashlight(): Boolean {
        val featureAvailable = context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)
        return featureAvailable && backCameraId != null
    }

    fun setTorch(enabled: Boolean): Boolean {
        activeJob?.cancel()
        return setTorchInternal(enabled)
    }

    private fun setTorchInternal(enabled: Boolean): Boolean {
        val camId = backCameraId ?: return false
        return try {
            cameraManager.setTorchMode(camId, enabled)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun flashOnce(durationMs: Long = 220L) {
        val safeMs = durationMs.coerceIn(60L, 3000L)
        activeJob?.cancel()
        activeJob = scope.launch {
            if (setTorchInternal(true)) {
                delay(safeMs)
                setTorchInternal(false)
            }
        }
    }

    fun flashTwice(pulseMs: Long = 220L, gapMs: Long = 180L) {
        val safePulse = pulseMs.coerceIn(60L, 2000L)
        val safeGap = gapMs.coerceIn(60L, 1500L)
        activeJob?.cancel()
        activeJob = scope.launch {
            if (setTorchInternal(true)) {
                delay(safePulse)
                setTorchInternal(false)
                delay(safeGap)
                setTorchInternal(true)
                delay(safePulse)
                setTorchInternal(false)
            }
        }
    }

    fun flashContinuous(durationMs: Long = 2500L) {
        val safeDuration = durationMs.coerceIn(500L, 15000L)
        activeJob?.cancel()
        activeJob = scope.launch {
            if (setTorchInternal(true)) {
                delay(safeDuration)
                setTorchInternal(false)
            }
        }
    }

    fun emergencyStop() {
        activeJob?.cancel()
        activeJob = null
        setTorchInternal(false)
    }
}
