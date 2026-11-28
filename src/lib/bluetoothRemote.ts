import type { RemoteButtonKey } from '../types/remoteFlash.ts';

export type BluetoothConnectionMode = 'disconnected' | 'web_ble' | 'native_android_ble' | 'hid_keyboard';

export interface BluetoothRemoteStatus {
  mode: BluetoothConnectionMode;
  connected: boolean;
  deviceName: string | null;
  batteryPct: number | null;
  webBluetoothSupported: boolean;
  nativeAndroidAvailable: boolean;
  compatibilityNote: string;
}

interface WebBluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<WebBluetoothServerLike>;
    disconnect: () => void;
  };
  addEventListener: (event: string, cb: () => void) => void;
}

interface WebBluetoothServerLike {
  getPrimaryService: (service: string | number) => Promise<WebBluetoothServiceLike>;
  getPrimaryServices: () => Promise<WebBluetoothServiceLike[]>;
}

interface WebBluetoothServiceLike {
  getCharacteristic: (char: string | number) => Promise<WebBluetoothCharacteristicLike>;
  getCharacteristics: () => Promise<WebBluetoothCharacteristicLike[]>;
}

interface WebBluetoothCharacteristicLike {
  properties: { notify?: boolean; indicate?: boolean; read?: boolean };
  readValue: () => Promise<DataView>;
  startNotifications: () => Promise<void>;
  addEventListener: (event: string, cb: (ev: Event) => void) => void;
}

declare global {
  interface Window {
    __magicMindOnNativeBleButton?: (button: string) => void;
    __magicMindOnNativeBleStatus?: (json: string) => void;
  }
}

export function inspectBluetoothCompatibility(): {
  webBluetoothSupported: boolean;
  nativeAndroidAvailable: boolean;
  note: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      webBluetoothSupported: false,
      nativeAndroidAvailable: false,
      note: 'Bluetooth APIs are unavailable outside a browser runtime.',
    };
  }

  const nativeAndroidAvailable = Boolean(window.MagicMindAndroid?.connectBleRemote);
  const webBluetoothSupported = 'bluetooth' in navigator;

  if (nativeAndroidAvailable) {
    return {
      webBluetoothSupported,
      nativeAndroidAvailable: true,
      note: 'Native Android BLE module detected — full GATT & battery monitoring supported.',
    };
  }

  if (webBluetoothSupported) {
    return {
      webBluetoothSupported: true,
      nativeAndroidAvailable: false,
      note: 'Web Bluetooth (BLE) + Bluetooth HID remote keys supported on this Chromium browser.',
    };
  }

  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) {
    return {
      webBluetoothSupported: false,
      nativeAndroidAvailable: false,
      note: 'iOS Safari does not support Web Bluetooth BLE. Pair a Bluetooth HID remote/keyboard (uses HID Key Listener) or use Android Native BLE.',
    };
  }

  return {
    webBluetoothSupported: false,
    nativeAndroidAvailable: false,
    note: 'Web Bluetooth BLE is not supported by this browser. Use Chrome on Android/Desktop, Android Native BLE, or a Bluetooth HID remote.',
  };
}

/**
 * Maps standard Bluetooth HID remote / camera shutter / presenter / keyboard keys
 * to Buttons A, B, C, D.
 */
export function mapKeyboardEventToRemoteButton(e: KeyboardEvent): RemoteButtonKey | null {
  const key = e.key;
  const code = e.code;

  // Avoid stealing typing when user is focused inside an input/textarea/select
  const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return null;
  }

  if (key === 'a' || key === 'A' || key === 'AudioVolumeUp' || key === 'PageUp' || code === 'ArrowUp') {
    return 'A';
  }
  if (key === 'b' || key === 'B' || key === 'AudioVolumeDown' || key === 'PageDown' || code === 'ArrowDown') {
    return 'B';
  }
  if (key === 'c' || key === 'C' || key === 'Enter' || key === 'MediaPlayPause' || code === 'ArrowRight') {
    return 'C';
  }
  if (key === 'd' || key === 'D' || key === 'Escape' || code === 'ArrowLeft' || key === 'Backspace') {
    return 'D';
  }
  return null;
}

export class BluetoothRemoteManager {
  private bleDevice: WebBluetoothDeviceLike | null = null;
  private status: BluetoothRemoteStatus;
  private onStatusChange: (status: BluetoothRemoteStatus) => void;
  private onButtonPress: (button: RemoteButtonKey, rawLabel: string) => void;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;

  constructor(
    onStatusChange: (status: BluetoothRemoteStatus) => void,
    onButtonPress: (button: RemoteButtonKey, rawLabel: string) => void
  ) {
    this.onStatusChange = onStatusChange;
    this.onButtonPress = onButtonPress;
    const compat = inspectBluetoothCompatibility();
    this.status = {
      mode: 'disconnected',
      connected: false,
      deviceName: null,
      batteryPct: null,
      webBluetoothSupported: compat.webBluetoothSupported,
      nativeAndroidAvailable: compat.nativeAndroidAvailable,
      compatibilityNote: compat.note,
    };

    // Hook Native Android BLE callbacks if running inside Android WebView shell
    if (typeof window !== 'undefined') {
      window.__magicMindOnNativeBleButton = (btn: string) => {
        const clean = btn.toUpperCase() as RemoteButtonKey;
        if (clean === 'A' || clean === 'B' || clean === 'C' || clean === 'D') {
          this.onButtonPress(clean, `Android BLE Button ${clean}`);
        }
      };
      window.__magicMindOnNativeBleStatus = (jsonStr: string) => {
        try {
          const parsed = JSON.parse(jsonStr) as {
            connected?: boolean;
            deviceName?: string;
            batteryPct?: number | null;
          };
          this.updateStatus({
            mode: parsed.connected ? 'native_android_ble' : 'disconnected',
            connected: Boolean(parsed.connected),
            deviceName: parsed.deviceName || null,
            batteryPct: typeof parsed.batteryPct === 'number' ? parsed.batteryPct : null,
          });
        } catch {
          // ignore malformed bridge JSON
        }
      };
    }
  }

  getStatus(): BluetoothRemoteStatus {
    return { ...this.status };
  }

  private updateStatus(partial: Partial<BluetoothRemoteStatus>) {
    this.status = { ...this.status, ...partial };
    this.onStatusChange({ ...this.status });
  }

  async connectBle(): Promise<{ ok: boolean; message: string }> {
    if (typeof window === 'undefined') {
      return { ok: false, message: 'Browser context required.' };
    }

    // Path 1: Native Android BLE module
    if (window.MagicMindAndroid?.connectBleRemote) {
      window.MagicMindAndroid.connectBleRemote();
      return { ok: true, message: 'Native Android BLE pairing initiated.' };
    }

    // Path 2: Web Bluetooth API (Chromium Android / Desktop)
    const navBt = (navigator as unknown as {
      bluetooth?: {
        requestDevice: (opts: unknown) => Promise<WebBluetoothDeviceLike>;
      };
    }).bluetooth;

    if (!navBt) {
      return {
        ok: false,
        message:
          'Web Bluetooth BLE is unsupported in this browser. Connect a Bluetooth HID remote instead, or use Chrome / Android Native app.',
      };
    }

    try {
      const device = await navBt.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['battery_service', 0x180f, 0xffe0, 0x1812],
      });
      this.bleDevice = device;

      device.addEventListener('gattserverdisconnected', () => {
        this.updateStatus({
          mode: 'disconnected',
          connected: false,
          deviceName: null,
          batteryPct: null,
        });
      });

      const server = await device.gatt?.connect();
      if (!server) {
        throw new Error('Could not establish GATT connection.');
      }

      let batteryPct: number | null = null;
      try {
        const battService = await server.getPrimaryService('battery_service');
        const battChar = await battService.getCharacteristic('battery_level');
        const val = await battChar.readValue();
        batteryPct = val.getUint8(0);
        if (battChar.properties.notify) {
          await battChar.startNotifications();
          battChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
            const target = ev.target as unknown as { value?: DataView };
            if (target?.value) {
              this.updateStatus({ batteryPct: target.value.getUint8(0) });
            }
          });
        }
      } catch {
        // Battery service optional on BLE remotes
      }

      // Subscribe to generic BLE button notification service (0xFFE0 / custom notify characteristics)
      try {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties.notify) {
              await ch.startNotifications();
              ch.addEventListener('characteristicvaluechanged', (ev: Event) => {
                const target = ev.target as unknown as { value?: DataView };
                const byteVal = target?.value?.byteLength ? target.value.getUint8(0) : 1;
                const mapped: RemoteButtonKey =
                  byteVal % 4 === 1
                    ? 'A'
                    : byteVal % 4 === 2
                    ? 'B'
                    : byteVal % 4 === 3
                    ? 'C'
                    : 'D';
                this.onButtonPress(mapped, `BLE Notify 0x${byteVal.toString(16).toUpperCase()}`);
              });
            }
          }
        }
      } catch {
        // Some HID-over-GATT devices route button presses via OS HID keyboard layer
      }

      this.attachHidKeyListener();
      this.updateStatus({
        mode: 'web_ble',
        connected: true,
        deviceName: device.name || 'BLE Remote',
        batteryPct,
      });

      return {
        ok: true,
        message: `Connected to ${device.name || 'BLE Remote'}${
          batteryPct !== null ? ` (Battery ${batteryPct}%)` : ''
        }.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bluetooth pairing cancelled or failed.';
      return { ok: false, message: msg };
    }
  }

  connectHidMode(): { ok: boolean; message: string } {
    this.attachHidKeyListener();
    this.updateStatus({
      mode: 'hid_keyboard',
      connected: true,
      deviceName: 'Bluetooth HID Remote / Shutter',
      batteryPct: null,
    });
    return {
      ok: true,
      message:
        'Bluetooth HID Remote listener active (Keys: A / Vol+ / Up = Button A, B / Vol- / Down = Button B, C / Enter / Right = Button C, D / Esc / Left = Button D).',
    };
  }

  private attachHidKeyListener() {
    if (this.keyListener || typeof window === 'undefined') return;
    this.keyListener = (e: KeyboardEvent) => {
      const mapped = mapKeyboardEventToRemoteButton(e);
      if (!mapped) return;
      e.preventDefault();
      this.onButtonPress(mapped, `HID Key "${e.key}" -> Button ${mapped}`);
    };
    window.addEventListener('keydown', this.keyListener);
  }

  private detachHidKeyListener() {
    if (this.keyListener && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.keyListener);
      this.keyListener = null;
    }
  }

  disconnect() {
    this.detachHidKeyListener();
    if (window.MagicMindAndroid?.disconnectBleRemote) {
      window.MagicMindAndroid.disconnectBleRemote();
    }
    if (this.bleDevice?.gatt?.connected) {
      this.bleDevice.gatt.disconnect();
    }
    this.bleDevice = null;
    this.updateStatus({
      mode: 'disconnected',
      connected: false,
      deviceName: null,
      batteryPct: null,
    });
  }

  dispose() {
    this.disconnect();
    if (typeof window !== 'undefined') {
      delete window.__magicMindOnNativeBleButton;
      delete window.__magicMindOnNativeBleStatus;
    }
  }
}
