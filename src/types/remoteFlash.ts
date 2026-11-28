export type RemotePerformanceMode =
  | 'bluetooth_remote'
  | 'sound_trigger'
  | 'qr_remote'
  | 'screen_illusion';

export type RemoteActionType =
  | 'flashlight_on'
  | 'flashlight_off'
  | 'flashlight_once'
  | 'flashlight_twice'
  | 'flashlight_continuous'
  | 'screen_flash_once'
  | 'screen_flash_double'
  | 'screen_flash_pulse'
  | 'screen_black'
  | 'custom_reveal'
  | 'reset'
  | 'emergency_stop';

export type RemoteButtonKey = 'A' | 'B' | 'C' | 'D';

export type ButtonMapping = Record<RemoteButtonKey, RemoteActionType>;

export type FlashPattern =
  | 'instant'
  | 'double_pulse'
  | 'heartbeat'
  | 'fade_glow'
  | 'strobe_safe';

export type FlashlightHardwareCapability =
  | 'native_android'
  | 'browser_torch'
  | 'unsupported';

export type FlashlightLiveState = 'off' | 'on' | 'flashing' | 'unsupported';

export interface FlashlightSettings {
  pulseMs: number;
  doubleGapMs: number;
  continuousDurationMs: number;
}

export interface ScreenFlashSettings {
  durationMs: number;
  brightnessPct: number;
  pattern: FlashPattern;
  smoothTransition: boolean;
  reducedFlashSafeMode: boolean;
  touchTriggerEnabled: boolean;
  revealText: string;
}

export interface SoundTriggerSettings {
  sensitivity: number; // 1 - 100
  noiseFilter: number; // 0 - 100
  minIntervalMs: number; // 250 - 3000
  targetAction: RemoteActionType;
}

export interface RemoteTriggerEvent {
  id: string;
  timestamp: number;
  source: 'magician' | 'bluetooth' | 'sound' | 'spectator' | 'system';
  action: RemoteActionType | 'paired' | 'disconnected' | 'mode_change' | 'settings_updated';
  summary: string;
}

export interface RemoteSpectatorDevice {
  deviceId: string;
  label: string;
  connected: boolean;
  torchCapability: FlashlightHardwareCapability;
  flashlightState: FlashlightLiveState;
  screenState: 'black' | 'flashing' | 'reveal' | 'standby';
  reducedFlashSafeMode: boolean;
  lastSeenAt: number;
}

export interface ActiveFlashCommand {
  seq: number;
  action: RemoteActionType;
  issuedAt: number;
  source: 'magician' | 'bluetooth' | 'sound' | 'spectator';
  flashlight: FlashlightSettings;
  screen: ScreenFlashSettings;
}

export interface RemoteFlashSessionState {
  sessionId: string;
  pathWords: [string, string, string, string];
  pathString: string; // e.g. /magic/remote/flash/control
  mode: RemotePerformanceMode;
  selectedEffect: RemoteActionType;
  status: 'active' | 'expired' | 'ended';
  emergencyStopped: boolean;
  createdAt: number;
  expiresAt: number;
  magicianConnected: boolean;
  flashlight: FlashlightSettings;
  screen: ScreenFlashSettings;
  sound: SoundTriggerSettings;
  buttonMapping: ButtonMapping;
  lastCommand: ActiveFlashCommand | null;
  devices: RemoteSpectatorDevice[];
  history: RemoteTriggerEvent[];
}

export interface RemoteSpectatorView {
  sessionId: string;
  pathString: string;
  mode: RemotePerformanceMode;
  status: 'active' | 'expired' | 'ended';
  emergencyStopped: boolean;
  expiresAt: number;
  flashlight: FlashlightSettings;
  screen: ScreenFlashSettings;
  lastCommand: ActiveFlashCommand | null;
}

export const DEFAULT_BUTTON_MAPPING: ButtonMapping = {
  A: 'flashlight_on',
  B: 'flashlight_off',
  C: 'screen_flash_once',
  D: 'reset',
};

export const REMOTE_ACTION_LABELS: Record<RemoteActionType, string> = {
  flashlight_on: 'Flashlight ON',
  flashlight_off: 'Flashlight OFF',
  flashlight_once: 'Flashlight Flash Once',
  flashlight_twice: 'Flashlight Flash Twice',
  flashlight_continuous: 'Flashlight Continuous',
  screen_flash_once: 'Screen White Flash',
  screen_flash_double: 'Screen Double Flash',
  screen_flash_pulse: 'Screen Pattern Flash',
  screen_black: 'Screen Pure Black',
  custom_reveal: 'Custom Reveal Animation',
  reset: 'Reset Stage',
  emergency_stop: 'Emergency Stop',
};
