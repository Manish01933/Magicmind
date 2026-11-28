import type {
  FlashlightHardwareCapability,
  FlashlightLiveState,
  FlashlightSettings,
} from '../types/remoteFlash.ts';

export interface NativeAndroidBridge {
  hasFlashlight?: () => boolean;
  setTorch?: (on: boolean) => boolean;
  flashOnce?: (durationMs: number) => void;
  flashTwice?: (pulseMs: number, gapMs: number) => void;
  flashContinuous?: (durationMs: number) => void;
  emergencyStop?: () => void;
  connectBleRemote?: () => void;
  disconnectBleRemote?: () => void;
  getBleStatusJson?: () => string;
}

declare global {
  interface Window {
    MagicMindAndroid?: NativeAndroidBridge;
  }
}

export interface FlashlightControllerCallbacks {
  onStateChange?: (state: FlashlightLiveState) => void;
  onError?: (message: string) => void;
}

/**
 * Hardware Flashlight Controller with honest cross-platform capability checks:
 * 1) Native Android Kotlin bridge (window.MagicMindAndroid -> CameraManager.setTorchMode)
 * 2) Local browser ImageCapture/MediaStreamTrack torch constraint (Android Chrome only, after explicit Camera permission)
 * 3) Graceful unsupported reporting on iOS Safari / Desktop browsers (never falsely claims universal remote torch control)
 */
export class FlashlightController {
  private stream: MediaStream | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  private timers: number[] = [];
  private state: FlashlightLiveState = 'off';
  private capability: FlashlightHardwareCapability = 'unsupported';
  private callbacks: FlashlightControllerCallbacks;

  constructor(callbacks: FlashlightControllerCallbacks = {}) {
    this.callbacks = callbacks;
    this.capability = this.detectStaticCapability();
    if (this.capability === 'unsupported') {
      this.state = 'unsupported';
    }
  }

  detectStaticCapability(): FlashlightHardwareCapability {
    if (typeof window === 'undefined') return 'unsupported';
    if (window.MagicMindAndroid && typeof window.MagicMindAndroid.setTorch === 'function') {
      if (!window.MagicMindAndroid.hasFlashlight || window.MagicMindAndroid.hasFlashlight()) {
        return 'native_android';
      }
      return 'unsupported';
    }
    const isAndroidChrome =
      typeof navigator !== 'undefined' &&
      /android/i.test(navigator.userAgent) &&
      Boolean(navigator.mediaDevices?.getUserMedia);
    if (isAndroidChrome) {
      return 'browser_torch';
    }
    return 'unsupported';
  }

  getCapability(): FlashlightHardwareCapability {
    return this.capability;
  }

  getState(): FlashlightLiveState {
    return this.state;
  }

  private setState(next: FlashlightLiveState) {
    this.state = next;
    this.callbacks.onStateChange?.(next);
  }

  private clearTimers() {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
  }

  /**
   * Explicitly requests camera permission for local Android Chrome torch control,
   * or verifies the Native Android bridge.
   */
  async requestPermissionAndInit(): Promise<{
    supported: boolean;
    capability: FlashlightHardwareCapability;
    message: string;
  }> {
    if (typeof window === 'undefined') {
      return { supported: false, capability: 'unsupported', message: 'Browser environment required.' };
    }

    if (window.MagicMindAndroid && typeof window.MagicMindAndroid.setTorch === 'function') {
      const hasHw = window.MagicMindAndroid.hasFlashlight ? window.MagicMindAndroid.hasFlashlight() : true;
      this.capability = hasHw ? 'native_android' : 'unsupported';
      this.setState(hasHw ? 'off' : 'unsupported');
      return {
        supported: hasHw,
        capability: this.capability,
        message: hasHw
          ? 'Native Android CameraManager flashlight ready.'
          : 'This Android device does not report a hardware LED flash unit.',
      };
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.capability = 'unsupported';
      this.setState('unsupported');
      return {
        supported: false,
        capability: 'unsupported',
        message:
          'This browser does not expose camera torch APIs. Use the Android Native app for hardware flashlight control, or use Screen Flash Illusion mode.',
      };
    }

    try {
      if (!this.videoTrack || this.videoTrack.readyState !== 'live') {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        this.videoTrack = this.stream.getVideoTracks()[0] || null;
      }

      if (!this.videoTrack) {
        throw new Error('No rear camera track available.');
      }

      const caps = (this.videoTrack.getCapabilities?.() || {}) as MediaTrackCapabilities & {
        torch?: boolean;
      };

      if (!caps.torch) {
        this.releaseCamera();
        this.capability = 'unsupported';
        this.setState('unsupported');
        return {
          supported: false,
          capability: 'unsupported',
          message:
            'Hardware torch is unavailable in this browser (common on iOS Safari and desktop). Use the Android Native module or Screen Flash Illusion.',
        };
      }

      this.capability = 'browser_torch';
      this.setState('off');
      return {
        supported: true,
        capability: 'browser_torch',
        message: 'Local Android Chrome camera torch authorized and ready.',
      };
    } catch (err) {
      this.releaseCamera();
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or hardware torch is unsupported.';
      this.callbacks.onError?.(msg);
      return {
        supported: false,
        capability: this.capability,
        message: `Flashlight permission not granted: ${msg}`,
      };
    }
  }

  private async setHardwareTorch(on: boolean): Promise<boolean> {
    if (this.capability === 'native_android' && window.MagicMindAndroid?.setTorch) {
      const ok = window.MagicMindAndroid.setTorch(on);
      if (ok) this.setState(on ? 'on' : 'off');
      return ok;
    }

    if (!this.videoTrack || this.videoTrack.readyState !== 'live') {
      const init = await this.requestPermissionAndInit();
      if (!init.supported) {
        this.callbacks.onError?.(init.message);
        return false;
      }
    }

    if (this.videoTrack) {
      try {
        await this.videoTrack.applyConstraints({
          advanced: [{ torch: on } as MediaTrackConstraintSet],
        });
        this.setState(on ? 'on' : 'off');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to toggle hardware torch.';
        this.callbacks.onError?.(msg);
        return false;
      }
    }
    return false;
  }

  async turnOn(): Promise<boolean> {
    this.clearTimers();
    return this.setHardwareTorch(true);
  }

  async turnOff(): Promise<boolean> {
    this.clearTimers();
    if (this.capability === 'native_android' && window.MagicMindAndroid?.setTorch) {
      window.MagicMindAndroid.setTorch(false);
      this.setState('off');
      return true;
    }
    if (!this.videoTrack || this.videoTrack.readyState !== 'live') {
      if (this.capability !== 'unsupported') this.setState('off');
      return true;
    }
    return this.setHardwareTorch(false);
  }

  async flashOnce(settings: FlashlightSettings): Promise<boolean> {
    this.clearTimers();
    if (this.capability === 'native_android' && window.MagicMindAndroid?.flashOnce) {
      this.setState('flashing');
      window.MagicMindAndroid.flashOnce(settings.pulseMs);
      this.timers.push(window.setTimeout(() => this.setState('off'), settings.pulseMs + 40));
      return true;
    }
    const ok = await this.setHardwareTorch(true);
    if (!ok) return false;
    this.setState('flashing');
    this.timers.push(
      window.setTimeout(() => {
        void this.setHardwareTorch(false);
      }, settings.pulseMs)
    );
    return true;
  }

  async flashTwice(settings: FlashlightSettings): Promise<boolean> {
    this.clearTimers();
    if (this.capability === 'native_android' && window.MagicMindAndroid?.flashTwice) {
      this.setState('flashing');
      window.MagicMindAndroid.flashTwice(settings.pulseMs, settings.doubleGapMs);
      const total = settings.pulseMs * 2 + settings.doubleGapMs + 50;
      this.timers.push(window.setTimeout(() => this.setState('off'), total));
      return true;
    }

    const ok = await this.setHardwareTorch(true);
    if (!ok) return false;
    this.setState('flashing');
    this.timers.push(
      window.setTimeout(() => {
        void this.setHardwareTorch(false);
      }, settings.pulseMs)
    );
    this.timers.push(
      window.setTimeout(() => {
        void this.setHardwareTorch(true);
      }, settings.pulseMs + settings.doubleGapMs)
    );
    this.timers.push(
      window.setTimeout(() => {
        void this.setHardwareTorch(false);
      }, settings.pulseMs * 2 + settings.doubleGapMs)
    );
    return true;
  }

  async flashContinuous(settings: FlashlightSettings): Promise<boolean> {
    this.clearTimers();
    if (this.capability === 'native_android' && window.MagicMindAndroid?.flashContinuous) {
      this.setState('flashing');
      window.MagicMindAndroid.flashContinuous(settings.continuousDurationMs);
      this.timers.push(
        window.setTimeout(() => this.setState('off'), settings.continuousDurationMs + 50)
      );
      return true;
    }

    const ok = await this.setHardwareTorch(true);
    if (!ok) return false;
    this.setState('flashing');
    this.timers.push(
      window.setTimeout(() => {
        void this.setHardwareTorch(false);
      }, settings.continuousDurationMs)
    );
    return true;
  }

  emergencyStop() {
    this.clearTimers();
    if (window.MagicMindAndroid?.emergencyStop) {
      window.MagicMindAndroid.emergencyStop();
    } else if (window.MagicMindAndroid?.setTorch) {
      window.MagicMindAndroid.setTorch(false);
    }
    if (this.videoTrack && this.videoTrack.readyState === 'live') {
      void this.videoTrack
        .applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] })
        .catch(() => undefined);
    }
    if (this.capability !== 'unsupported') {
      this.setState('off');
    }
  }

  releaseCamera() {
    this.clearTimers();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
    }
    this.stream = null;
    this.videoTrack = null;
  }
}
