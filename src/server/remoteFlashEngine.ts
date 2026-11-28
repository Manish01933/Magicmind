import crypto from 'crypto';
import type { WebSocket } from 'ws';
import {
  DEFAULT_BUTTON_MAPPING,
  REMOTE_ACTION_LABELS,
  type ActiveFlashCommand,
  type ButtonMapping,
  type FlashlightHardwareCapability,
  type FlashlightLiveState,
  type FlashlightSettings,
  type RemoteActionType,
  type RemoteFlashSessionState,
  type RemotePerformanceMode,
  type RemoteSpectatorDevice,
  type RemoteSpectatorView,
  type RemoteTriggerEvent,
  type ScreenFlashSettings,
  type SoundTriggerSettings,
} from '../types/remoteFlash.ts';

interface InternalRemoteSession {
  state: RemoteFlashSessionState;
  controlSecret: string;
  magicianSockets: Set<WebSocket>;
  deviceSockets: Map<string, Set<WebSocket>>;
  commandSeq: number;
}

const WORD_BANK_1 = ['magic', 'velvet', 'stage', 'royal', 'shadow', 'lunar', 'silver', 'mystic', 'amber', 'crystal'];
const WORD_BANK_2 = ['remote', 'signal', 'mirror', 'cipher', 'portal', 'beacon', 'prism', 'pulse', 'phantom', 'orbit'];
const WORD_BANK_3 = ['flash', 'spark', 'light', 'glow', 'beam', 'flare', 'aura', 'shine', 'ray', 'nova'];
const WORD_BANK_4 = ['control', 'direct', 'sync', 'focus', 'live', 'vision', 'echo', 'wave', 'shift', 'play'];

const RESERVED_ROOT_SEGMENTS = new Set(['api', 'ws', 'r', 'a', 'go', 's', 'm', 'src', 'assets', 'public', 'manifest.webmanifest']);

function randomToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function randomPick(list: string[]): string {
  const idx = crypto.randomInt(0, list.length);
  return list[idx];
}

function sanitizePathWord(raw: string, fallback: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function normalizeFourPathWords(
  input?: string[]
): [string, string, string, string] {
  if (Array.isArray(input) && input.length === 4) {
    const w1 = sanitizePathWord(input[0], 'magic');
    const safeW1 = RESERVED_ROOT_SEGMENTS.has(w1) ? 'magic' : w1;
    const w2 = sanitizePathWord(input[1], 'remote');
    const w3 = sanitizePathWord(input[2], 'flash');
    const w4 = sanitizePathWord(input[3], 'control');
    return [safeW1, w2, w3, w4];
  }
  return [
    randomPick(WORD_BANK_1),
    randomPick(WORD_BANK_2),
    randomPick(WORD_BANK_3),
    randomPick(WORD_BANK_4),
  ];
}

function formatPathString(words: [string, string, string, string]): string {
  return `/${words[0]}/${words[1]}/${words[2]}/${words[3]}`;
}

export class RemoteFlashEngine {
  private sessions = new Map<string, InternalRemoteSession>();
  private pathToSessionId = new Map<string, string>();
  private cleanupTimer: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupTimer = setInterval(() => this.checkExpirations(), 15_000);
  }

  dispose() {
    clearInterval(this.cleanupTimer);
  }

  createSession(params?: {
    mode?: RemotePerformanceMode;
    expiryMinutes?: number;
    pathWords?: string[];
  }) {
    const sessionId = `RF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const controlSecret = randomToken(20);
    const now = Date.now();
    const expiryMinutes = Math.max(5, Math.min(240, Number(params?.expiryMinutes) || 45));

    let pathWords = normalizeFourPathWords(params?.pathWords);
    let pathString = formatPathString(pathWords);

    // Ensure uniqueness across active sessions when auto-generating
    let attempts = 0;
    while (
      !params?.pathWords &&
      this.pathToSessionId.has(pathString) &&
      attempts < 20
    ) {
      pathWords = normalizeFourPathWords();
      pathString = formatPathString(pathWords);
      attempts += 1;
    }

    const validModes: RemotePerformanceMode[] = [
      'bluetooth_remote',
      'sound_trigger',
      'qr_remote',
      'screen_illusion',
    ];
    const mode: RemotePerformanceMode = validModes.includes(params?.mode as RemotePerformanceMode)
      ? (params?.mode as RemotePerformanceMode)
      : 'qr_remote';

    const state: RemoteFlashSessionState = {
      sessionId,
      pathWords,
      pathString,
      mode,
      selectedEffect: 'screen_flash_once',
      status: 'active',
      emergencyStopped: false,
      createdAt: now,
      expiresAt: now + expiryMinutes * 60_000,
      magicianConnected: false,
      flashlight: {
        pulseMs: 220,
        doubleGapMs: 180,
        continuousDurationMs: 2500,
      },
      screen: {
        durationMs: 260,
        brightnessPct: 95,
        pattern: 'instant',
        smoothTransition: true,
        reducedFlashSafeMode: false,
        touchTriggerEnabled: true,
        revealText: 'LOOK AT THE LIGHT',
      },
      sound: {
        sensitivity: 68,
        noiseFilter: 45,
        minIntervalMs: 850,
        targetAction: 'screen_flash_once',
      },
      buttonMapping: { ...DEFAULT_BUTTON_MAPPING },
      lastCommand: null,
      devices: [],
      history: [],
    };

    const internal: InternalRemoteSession = {
      state,
      controlSecret,
      magicianSockets: new Set(),
      deviceSockets: new Map(),
      commandSeq: 0,
    };

    this.pushHistory(internal, {
      source: 'system',
      action: 'paired',
      summary: `Remote Flash session ${sessionId} created at ${pathString}`,
    });

    this.sessions.set(sessionId, internal);
    this.pathToSessionId.set(pathString, sessionId);

    return {
      sessionId,
      controlSecret,
      pathWords,
      pathString,
      state: this.cloneState(state),
    };
  }

  getSession(sessionId: string): InternalRemoteSession | undefined {
    const internal = this.sessions.get(sessionId.toUpperCase());
    if (!internal) return undefined;
    if (internal.state.status === 'active' && Date.now() > internal.state.expiresAt) {
      internal.state.status = 'expired';
      this.broadcastAll(internal);
    }
    return internal;
  }

  resolveByPathWords(w1: string, w2: string, w3: string, w4: string): RemoteSpectatorView | null {
    const key = `/${w1.toLowerCase()}/${w2.toLowerCase()}/${w3.toLowerCase()}/${w4.toLowerCase()}`;
    const id = this.pathToSessionId.get(key);
    if (!id) return null;
    const internal = this.getSession(id);
    if (!internal) return null;
    return this.buildSpectatorView(internal.state);
  }

  getPublicMeta(sessionId: string) {
    const internal = this.getSession(sessionId);
    if (!internal) return null;
    return this.buildSpectatorView(internal.state);
  }

  verifyControlSecret(sessionId: string, secret: string): boolean {
    const internal = this.getSession(sessionId);
    if (!internal || !secret) return false;
    const a = Buffer.from(internal.controlSecret);
    const b = Buffer.from(secret);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  registerMagicianSocket(sessionId: string, secret: string, ws: WebSocket): boolean {
    if (!this.verifyControlSecret(sessionId, secret)) return false;
    const internal = this.getSession(sessionId)!;
    internal.magicianSockets.add(ws);
    internal.state.magicianConnected = internal.magicianSockets.size > 0;
    this.sendJson(ws, { type: 'remote:sync', state: this.cloneState(internal.state) });
    this.broadcastToMagicians(internal);
    return true;
  }

  registerSpectatorSocket(
    sessionId: string,
    ws: WebSocket,
    requestedDeviceId?: string,
    label?: string,
    torchCapability?: FlashlightHardwareCapability
  ): { deviceId: string } | null {
    const internal = this.getSession(sessionId);
    if (!internal) return null;

    let device = requestedDeviceId
      ? internal.state.devices.find((d) => d.deviceId === requestedDeviceId)
      : undefined;

    if (!device) {
      const deviceId =
        requestedDeviceId && /^[a-zA-Z0-9_\-]{4,40}$/.test(requestedDeviceId)
          ? requestedDeviceId
          : `dev_${randomToken(5)}`;
      const index = internal.state.devices.length + 1;
      device = {
        deviceId,
        label: (label || `Spectator Device ${index}`).trim().slice(0, 48),
        connected: true,
        torchCapability: torchCapability || 'unsupported',
        flashlightState: torchCapability === 'unsupported' ? 'unsupported' : 'off',
        screenState: 'standby',
        reducedFlashSafeMode: false,
        lastSeenAt: Date.now(),
      };
      internal.state.devices.push(device);
      this.pushHistory(internal, {
        source: 'spectator',
        action: 'paired',
        summary: `${device.label} paired securely (${device.torchCapability})`,
      });
    } else {
      device.connected = true;
      device.lastSeenAt = Date.now();
      if (torchCapability) device.torchCapability = torchCapability;
    }

    if (!internal.deviceSockets.has(device.deviceId)) {
      internal.deviceSockets.set(device.deviceId, new Set());
    }
    internal.deviceSockets.get(device.deviceId)!.add(ws);

    this.sendJson(ws, {
      type: 'remote:spectator_view',
      deviceId: device.deviceId,
      view: this.buildSpectatorView(internal.state),
    });
    this.broadcastToMagicians(internal);
    return { deviceId: device.deviceId };
  }

  unregisterSocket(
    sessionId: string,
    role: 'magician' | 'spectator',
    ws: WebSocket,
    deviceId?: string
  ) {
    const internal = this.sessions.get(sessionId.toUpperCase());
    if (!internal) return;

    if (role === 'magician') {
      internal.magicianSockets.delete(ws);
      internal.state.magicianConnected = internal.magicianSockets.size > 0;
      this.broadcastToMagicians(internal);
    } else if (role === 'spectator' && deviceId) {
      const set = internal.deviceSockets.get(deviceId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          internal.deviceSockets.delete(deviceId);
          const dev = internal.state.devices.find((d) => d.deviceId === deviceId);
          if (dev) {
            dev.connected = false;
            dev.lastSeenAt = Date.now();
            this.pushHistory(internal, {
              source: 'spectator',
              action: 'disconnected',
              summary: `${dev.label} disconnected`,
            });
          }
          this.broadcastToMagicians(internal);
        }
      }
    }
  }

  updateDeviceStatus(
    sessionId: string,
    deviceId: string,
    payload: {
      torchCapability?: FlashlightHardwareCapability;
      flashlightState?: FlashlightLiveState;
      screenState?: 'black' | 'flashing' | 'reveal' | 'standby';
      reducedFlashSafeMode?: boolean;
      label?: string;
    }
  ) {
    const internal = this.getSession(sessionId);
    if (!internal) return;
    const dev = internal.state.devices.find((d) => d.deviceId === deviceId);
    if (!dev) return;

    if (payload.torchCapability) dev.torchCapability = payload.torchCapability;
    if (payload.flashlightState) dev.flashlightState = payload.flashlightState;
    if (payload.screenState) dev.screenState = payload.screenState;
    if (typeof payload.reducedFlashSafeMode === 'boolean') {
      dev.reducedFlashSafeMode = payload.reducedFlashSafeMode;
    }
    if (typeof payload.label === 'string' && payload.label.trim()) {
      dev.label = payload.label.trim().slice(0, 48);
    }
    dev.lastSeenAt = Date.now();
    this.broadcastToMagicians(internal);
  }

  handleSpectatorTouch(sessionId: string, deviceId: string, action?: RemoteActionType) {
    const internal = this.getSession(sessionId);
    if (!internal || internal.state.status !== 'active' || internal.state.emergencyStopped) return;
    const dev = internal.state.devices.find((d) => d.deviceId === deviceId);
    const triggerAction: RemoteActionType = action || 'screen_flash_once';
    this.pushHistory(internal, {
      source: 'spectator',
      action: triggerAction,
      summary: `${dev?.label || 'Spectator'} triggered ${REMOTE_ACTION_LABELS[triggerAction]} via screen touch`,
    });
    this.broadcastToMagicians(internal);
  }

  handleControllerCommand(
    sessionId: string,
    command: string,
    payload: Record<string, unknown> = {}
  ): RemoteFlashSessionState | null {
    const internal = this.getSession(sessionId);
    if (!internal) return null;
    const { state } = internal;

    if (command === 'end_session') {
      state.status = 'ended';
      state.emergencyStopped = true;
      internal.commandSeq += 1;
      state.lastCommand = {
        seq: internal.commandSeq,
        action: 'emergency_stop',
        issuedAt: Date.now(),
        source: 'magician',
        flashlight: { ...state.flashlight },
        screen: { ...state.screen },
      };
      this.pushHistory(internal, {
        source: 'magician',
        action: 'emergency_stop',
        summary: `Session ${state.sessionId} ended and all flashes halted`,
      });
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    if (command === 'emergency_stop') {
      state.emergencyStopped = true;
      internal.commandSeq += 1;
      state.lastCommand = {
        seq: internal.commandSeq,
        action: 'emergency_stop',
        issuedAt: Date.now(),
        source: 'magician',
        flashlight: { ...state.flashlight },
        screen: { ...state.screen },
      };
      for (const dev of state.devices) {
        if (dev.flashlightState !== 'unsupported') dev.flashlightState = 'off';
        dev.screenState = 'black';
      }
      this.pushHistory(internal, {
        source: 'magician',
        action: 'emergency_stop',
        summary: 'EMERGENCY STOP activated — flashlight OFF & screen cleared',
      });
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    if (state.status !== 'active') return this.cloneState(state);

    if (command === 'trigger_action') {
      const action = String(payload.action || state.selectedEffect) as RemoteActionType;
      const source = (['magician', 'bluetooth', 'sound', 'spectator'].includes(String(payload.source))
        ? String(payload.source)
        : 'magician') as ActiveFlashCommand['source'];

      state.emergencyStopped = false;
      internal.commandSeq += 1;
      state.lastCommand = {
        seq: internal.commandSeq,
        action,
        issuedAt: Date.now(),
        source,
        flashlight: { ...state.flashlight },
        screen: { ...state.screen },
      };

      const label = REMOTE_ACTION_LABELS[action] || action;
      const note = typeof payload.note === 'string' && payload.note.trim() ? ` (${payload.note.trim().slice(0, 60)})` : '';
      this.pushHistory(internal, {
        source,
        action,
        summary: `Triggered ${label} via ${source}${note}`,
      });
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    if (command === 'reset_session') {
      state.emergencyStopped = false;
      internal.commandSeq += 1;
      state.lastCommand = {
        seq: internal.commandSeq,
        action: 'reset',
        issuedAt: Date.now(),
        source: 'magician',
        flashlight: { ...state.flashlight },
        screen: { ...state.screen },
      };
      for (const dev of state.devices) {
        if (dev.flashlightState !== 'unsupported') dev.flashlightState = 'off';
        dev.screenState = 'black';
      }
      this.pushHistory(internal, {
        source: 'magician',
        action: 'reset',
        summary: 'One-click session reset — lights off & screen reset to pure black',
      });
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    if (command === 'set_mode') {
      const validModes: RemotePerformanceMode[] = [
        'bluetooth_remote',
        'sound_trigger',
        'qr_remote',
        'screen_illusion',
      ];
      const nextMode = String(payload.mode || '') as RemotePerformanceMode;
      if (validModes.includes(nextMode)) {
        state.mode = nextMode;
        this.pushHistory(internal, {
          source: 'magician',
          action: 'mode_change',
          summary: `Performance mode switched to ${nextMode.replace(/_/g, ' ')}`,
        });
        this.broadcastAll(internal);
      }
      return this.cloneState(state);
    }

    if (command === 'update_path_words') {
      const rawWords = Array.isArray(payload.pathWords)
        ? payload.pathWords.map((w) => String(w))
        : undefined;
      const nextWords = normalizeFourPathWords(rawWords);
      const nextPath = formatPathString(nextWords);
      if (nextPath !== state.pathString) {
        this.pathToSessionId.delete(state.pathString);
        state.pathWords = nextWords;
        state.pathString = nextPath;
        this.pathToSessionId.set(nextPath, state.sessionId);
        this.pushHistory(internal, {
          source: 'magician',
          action: 'settings_updated',
          summary: `4-word spectator path updated to ${nextPath}`,
        });
        this.broadcastAll(internal);
      }
      return this.cloneState(state);
    }

    if (command === 'update_settings') {
      if (typeof payload.selectedEffect === 'string') {
        state.selectedEffect = payload.selectedEffect as RemoteActionType;
      }
      if (payload.flashlight && typeof payload.flashlight === 'object') {
        const f = payload.flashlight as Partial<FlashlightSettings>;
        if (typeof f.pulseMs === 'number') state.flashlight.pulseMs = Math.max(60, Math.min(2000, f.pulseMs));
        if (typeof f.doubleGapMs === 'number') state.flashlight.doubleGapMs = Math.max(60, Math.min(1500, f.doubleGapMs));
        if (typeof f.continuousDurationMs === 'number') {
          state.flashlight.continuousDurationMs = Math.max(500, Math.min(15000, f.continuousDurationMs));
        }
      }
      if (payload.screen && typeof payload.screen === 'object') {
        const s = payload.screen as Partial<ScreenFlashSettings>;
        if (typeof s.durationMs === 'number') state.screen.durationMs = Math.max(80, Math.min(3000, s.durationMs));
        if (typeof s.brightnessPct === 'number') state.screen.brightnessPct = Math.max(15, Math.min(100, s.brightnessPct));
        if (typeof s.pattern === 'string') state.screen.pattern = s.pattern;
        if (typeof s.smoothTransition === 'boolean') state.screen.smoothTransition = s.smoothTransition;
        if (typeof s.reducedFlashSafeMode === 'boolean') {
          state.screen.reducedFlashSafeMode = s.reducedFlashSafeMode;
        }
        if (typeof s.touchTriggerEnabled === 'boolean') {
          state.screen.touchTriggerEnabled = s.touchTriggerEnabled;
        }
        if (typeof s.revealText === 'string') {
          state.screen.revealText = s.revealText.slice(0, 120);
        }
      }
      if (payload.sound && typeof payload.sound === 'object') {
        const sn = payload.sound as Partial<SoundTriggerSettings>;
        if (typeof sn.sensitivity === 'number') state.sound.sensitivity = Math.max(5, Math.min(100, sn.sensitivity));
        if (typeof sn.noiseFilter === 'number') state.sound.noiseFilter = Math.max(0, Math.min(100, sn.noiseFilter));
        if (typeof sn.minIntervalMs === 'number') {
          state.sound.minIntervalMs = Math.max(250, Math.min(4000, sn.minIntervalMs));
        }
        if (typeof sn.targetAction === 'string') state.sound.targetAction = sn.targetAction;
      }
      if (payload.buttonMapping && typeof payload.buttonMapping === 'object') {
        const bm = payload.buttonMapping as Partial<ButtonMapping>;
        if (bm.A) state.buttonMapping.A = bm.A;
        if (bm.B) state.buttonMapping.B = bm.B;
        if (bm.C) state.buttonMapping.C = bm.C;
        if (bm.D) state.buttonMapping.D = bm.D;
      }
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    if (command === 'extend_expiry') {
      const addMinutes = Math.max(5, Math.min(180, Number(payload.minutes) || 30));
      state.expiresAt = Math.max(state.expiresAt, Date.now()) + addMinutes * 60_000;
      this.pushHistory(internal, {
        source: 'magician',
        action: 'settings_updated',
        summary: `Session extended by ${addMinutes} minutes`,
      });
      this.broadcastAll(internal);
      return this.cloneState(state);
    }

    return this.cloneState(state);
  }

  private buildSpectatorView(state: RemoteFlashSessionState): RemoteSpectatorView {
    return {
      sessionId: state.sessionId,
      pathString: state.pathString,
      mode: state.mode,
      status: state.status,
      emergencyStopped: state.emergencyStopped,
      expiresAt: state.expiresAt,
      flashlight: { ...state.flashlight },
      screen: { ...state.screen },
      lastCommand: state.lastCommand ? { ...state.lastCommand } : null,
    };
  }

  private pushHistory(
    internal: InternalRemoteSession,
    entry: Omit<RemoteTriggerEvent, 'id' | 'timestamp'>
  ) {
    const evt: RemoteTriggerEvent = {
      id: `rf_evt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: Date.now(),
      ...entry,
    };
    internal.state.history.unshift(evt);
    if (internal.state.history.length > 80) {
      internal.state.history.length = 80;
    }
  }

  private broadcastToMagicians(internal: InternalRemoteSession) {
    const msg = { type: 'remote:sync', state: this.cloneState(internal.state) };
    internal.magicianSockets.forEach((ws) => this.sendJson(ws, msg));
  }

  private broadcastToDevices(internal: InternalRemoteSession) {
    const view = this.buildSpectatorView(internal.state);
    internal.deviceSockets.forEach((sockets, deviceId) => {
      const msg = { type: 'remote:spectator_view', deviceId, view };
      sockets.forEach((ws) => this.sendJson(ws, msg));
    });
  }

  private broadcastAll(internal: InternalRemoteSession) {
    this.broadcastToMagicians(internal);
    this.broadcastToDevices(internal);
  }

  private sendJson(ws: WebSocket, data: unknown) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  private cloneState(state: RemoteFlashSessionState): RemoteFlashSessionState {
    return JSON.parse(JSON.stringify(state)) as RemoteFlashSessionState;
  }

  private checkExpirations() {
    const now = Date.now();
    this.sessions.forEach((internal) => {
      if (internal.state.status === 'active' && now > internal.state.expiresAt) {
        internal.state.status = 'expired';
        this.pushHistory(internal, {
          source: 'system',
          action: 'emergency_stop',
          summary: `Session ${internal.state.sessionId} expired automatically`,
        });
        this.broadcastAll(internal);
      }
    });
  }
}
