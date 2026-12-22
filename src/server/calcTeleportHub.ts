import crypto from 'crypto';
import type { WebSocket } from 'ws';

export type ResolvedCalcTheme = 'ios' | 'android' | 'samsung' | 'xiaomi' | 'oneplus';
export type CalcTheme = 'auto' | ResolvedCalcTheme;
export const CALC_THEMES: readonly CalcTheme[] = [
  'auto',
  'ios',
  'android',
  'samsung',
  'xiaomi',
  'oneplus',
] as const;

export function isValidCalcTheme(val: unknown): val is CalcTheme {
  return typeof val === 'string' && (CALC_THEMES as readonly string[]).includes(val);
}

export type CalcForceMode = 'toxic_sum' | 'direct_equals';
export type CalcPresetId = 'dob' | 'today' | 'custom' | 'live_time' | 'spectator_wish';
export type CalcRevealType = 'number' | 'message';
export type CalcTodayFormat = 'DDMMYYYY' | 'DDMMYY' | 'YYYYMMDD';
export type CalcLiveTimeFormat = 'HHMM' | 'hhmm' | 'DDMMHHMM';
export type CalcIdleLook = 'calculator' | 'blank';
export type CalcShatterMode = 'auto_after_view' | 'manual_remote';
export type CalcAfterVanish = 'google_replace' | 'blank';
export type CalcSpectatorVibration = 'strong' | 'subtle' | 'off';
export type CalcThrowDirection = 'left' | 'right' | 'up' | 'down';
export type CalcPhase = 'idle' | 'teleported' | 'shattering' | 'vanished';

export interface CalcConfig {
  theme: CalcTheme;
  forceEnabled: boolean;
  /** Which of the 4 customizable presets is currently armed */
  activePreset: CalcPresetId;
  /** Preset 1: Date of Birth (customizable, e.g. 14081998) */
  dobValue: string;
  /** Preset 2: Today's Date (Day + Month + Year format + optional custom override) */
  todayFormat: CalcTodayFormat;
  todayCustomOverride: string;
  /** Preset 3: Custom free number prediction */
  customValue: string;
  /** Preset 4: Live Time (format + minute offset + optional custom override) */
  liveTimeFormat: CalcLiveTimeFormat;
  liveTimeOffsetMin: number;
  liveTimeCustomOverride: string;
  /** Preset 5: Spectator Wish reveal message shown on spectator calculator screen after teleport gesture */
  wishRevealMessage: string;
  /** How many times '=' must be pressed to reveal the forced value (1-10) */
  equalsPressTrigger: number;
  /** Legacy/fallback mirror of resolved force value */
  forceValue: string;
  forceMode: CalcForceMode;
  toxicStepTrigger: number;
  spectatorIdleLook: CalcIdleLook;
  shatterMode: CalcShatterMode;
  shatterDelaySec: number;
  afterVanishAction: CalcAfterVanish;
  spectatorVibration: CalcSpectatorVibration;
}

export interface CalcTeleportPayload {
  eventId: string;
  value: string;
  expression: string;
  revealType?: CalcRevealType;
  theme: CalcTheme;
  throwDirection: CalcThrowDirection;
  shatterMode: CalcShatterMode;
  shatterDelaySec: number;
  afterVanishAction: CalcAfterVanish;
  spectatorVibration: CalcSpectatorVibration;
  triggeredAt: number;
}

export interface CalcHubPublicState {
  config: CalcConfig;
  spectatorCount: number;
  routineLocked: boolean;
  phase: CalcPhase;
  lastTeleport: CalcTeleportPayload | null;
  shatterRequestedAt: number | null;
}

interface CalcSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

function sanitizeDigits(raw: string, maxLen = 14): string {
  return raw.replace(/[^0-9.\-]/g, '').slice(0, maxLen);
}

export function resolveActivePresetValue(config: CalcConfig, nowInput?: Date): string {
  const now = nowInput || new Date();

  if (config.activePreset === 'spectator_wish') {
    return 'LIVE';
  }

  if (config.activePreset === 'dob') {
    return sanitizeDigits(config.dobValue || '') || '14081998';
  }

  if (config.activePreset === 'today') {
    const custom = sanitizeDigits(config.todayCustomOverride || '');
    if (custom) return custom;
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = String(now.getFullYear());
    const yy = yyyy.slice(-2);
    if (config.todayFormat === 'DDMMYY') return `${dd}${mm}${yy}`;
    if (config.todayFormat === 'YYYYMMDD') return `${yyyy}${mm}${dd}`;
    return `${dd}${mm}${yyyy}`;
  }

  if (config.activePreset === 'live_time') {
    const custom = sanitizeDigits(config.liveTimeCustomOverride || '');
    if (custom) return custom;
    const offsetMs = (Number(config.liveTimeOffsetMin) || 0) * 60_000;
    const target = new Date(now.getTime() + offsetMs);
    const dd = String(target.getDate()).padStart(2, '0');
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    const hh24 = String(target.getHours()).padStart(2, '0');
    const h12Num = target.getHours() % 12 || 12;
    const hh12 = String(h12Num).padStart(2, '0');
    const min = String(target.getMinutes()).padStart(2, '0');
    if (config.liveTimeFormat === 'hhmm') return `${hh12}${min}`;
    if (config.liveTimeFormat === 'DDMMHHMM') return `${dd}${mm}${hh24}${min}`;
    return `${hh24}${min}`;
  }

  // Preset 3: Custom
  return sanitizeDigits(config.customValue || config.forceValue || '') || '786042';
}

export class CalcTeleportHub {
  private config: CalcConfig = {
    theme: 'auto',
    forceEnabled: true,
    activePreset: 'dob',
    dobValue: '14081998',
    todayFormat: 'DDMMYYYY',
    todayCustomOverride: '',
    customValue: '786042',
    liveTimeFormat: 'HHMM',
    liveTimeOffsetMin: 0,
    liveTimeCustomOverride: '',
    wishRevealMessage: 'THIS IS REAL MENTALISM BY MANISH',
    equalsPressTrigger: 2,
    forceValue: '14081998',
    forceMode: 'direct_equals',
    toxicStepTrigger: 2,
    spectatorIdleLook: 'calculator',
    shatterMode: 'auto_after_view',
    shatterDelaySec: 5,
    afterVanishAction: 'google_replace',
    spectatorVibration: 'strong',
  };

  private routineLocked = true;
  private phase: CalcPhase = 'idle';
  private lastTeleport: CalcTeleportPayload | null = null;
  private shatterRequestedAt: number | null = null;
  private liveMirrorValue = '0';
  private liveMirrorExpression = '';
  private liveMirrorUpdatedAt = 0;
  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, CalcSpectatorEntry>();

  getPublicState(): CalcHubPublicState {
    return {
      config: { ...this.config },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      lastTeleport: this.lastTeleport ? { ...this.lastTeleport } : null,
      shatterRequestedAt: this.shatterRequestedAt,
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicianSockets.add(ws);
    this.send(ws, { type: 'calc:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): CalcSpectatorEntry {
    const entry: CalcSpectatorEntry = {
      id: `csp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    this.send(ws, {
      type: 'calc:ready',
      spectatorId: entry.id,
      joinedAt: entry.joinedAt,
      routineLocked: this.routineLocked,
      theme: this.config.theme,
      activePreset: this.config.activePreset,
      spectatorIdleLook: this.config.spectatorIdleLook,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
      spectatorVibration: this.config.spectatorVibration,
      mirrorValue: this.liveMirrorValue,
      mirrorExpression: this.liveMirrorExpression,
      mirrorUpdatedAt: this.liveMirrorUpdatedAt,
    });

    this.broadcastMagicians();
    return entry;
  }

  unregister(ws: WebSocket) {
    const removedMag = this.magicianSockets.delete(ws);
    const removedSpec = this.spectators.delete(ws);
    if (removedMag || removedSpec) {
      this.broadcastMagicians();
    }
  }

  updateConfig(patch: Partial<CalcConfig>): CalcHubPublicState {
    if (isValidCalcTheme(patch.theme)) {
      this.config.theme = patch.theme;
    }
    if (typeof patch.forceEnabled === 'boolean') {
      this.config.forceEnabled = patch.forceEnabled;
    }
    if (
      patch.activePreset === 'dob' ||
      patch.activePreset === 'today' ||
      patch.activePreset === 'custom' ||
      patch.activePreset === 'live_time' ||
      patch.activePreset === 'spectator_wish'
    ) {
      this.config.activePreset = patch.activePreset;
    }
    if (typeof patch.dobValue === 'string') {
      this.config.dobValue = sanitizeDigits(patch.dobValue);
    }
    if (
      patch.todayFormat === 'DDMMYYYY' ||
      patch.todayFormat === 'DDMMYY' ||
      patch.todayFormat === 'YYYYMMDD'
    ) {
      this.config.todayFormat = patch.todayFormat;
    }
    if (typeof patch.todayCustomOverride === 'string') {
      this.config.todayCustomOverride = sanitizeDigits(patch.todayCustomOverride);
    }
    if (typeof patch.customValue === 'string') {
      this.config.customValue = sanitizeDigits(patch.customValue);
    }
    if (
      patch.liveTimeFormat === 'HHMM' ||
      patch.liveTimeFormat === 'hhmm' ||
      patch.liveTimeFormat === 'DDMMHHMM'
    ) {
      this.config.liveTimeFormat = patch.liveTimeFormat;
    }
    if (typeof patch.liveTimeOffsetMin === 'number' && Number.isFinite(patch.liveTimeOffsetMin)) {
      this.config.liveTimeOffsetMin = Math.max(-60, Math.min(60, Math.round(patch.liveTimeOffsetMin)));
    }
    if (typeof patch.liveTimeCustomOverride === 'string') {
      this.config.liveTimeCustomOverride = sanitizeDigits(patch.liveTimeCustomOverride);
    }
    if (typeof patch.wishRevealMessage === 'string') {
      const cleanedMsg = patch.wishRevealMessage.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
      this.config.wishRevealMessage = cleanedMsg || 'THIS IS REAL MENTALISM BY MANISH';
    }
    if (typeof patch.equalsPressTrigger === 'number' && Number.isFinite(patch.equalsPressTrigger)) {
      this.config.equalsPressTrigger = Math.max(1, Math.min(10, Math.round(patch.equalsPressTrigger)));
    }
    if (typeof patch.forceValue === 'string') {
      const clean = sanitizeDigits(patch.forceValue);
      if (clean) this.config.forceValue = clean;
    } else {
      this.config.forceValue = resolveActivePresetValue(this.config);
    }
    if (patch.forceMode === 'toxic_sum' || patch.forceMode === 'direct_equals') {
      this.config.forceMode = patch.forceMode;
    }
    if (typeof patch.toxicStepTrigger === 'number' && Number.isFinite(patch.toxicStepTrigger)) {
      this.config.toxicStepTrigger = Math.max(1, Math.min(4, Math.round(patch.toxicStepTrigger)));
    }
    if (patch.spectatorIdleLook === 'calculator' || patch.spectatorIdleLook === 'blank') {
      this.config.spectatorIdleLook = patch.spectatorIdleLook;
    }
    if (patch.shatterMode === 'auto_after_view' || patch.shatterMode === 'manual_remote') {
      this.config.shatterMode = patch.shatterMode;
    }
    if (typeof patch.shatterDelaySec === 'number' && Number.isFinite(patch.shatterDelaySec)) {
      this.config.shatterDelaySec = Math.max(2, Math.min(12, Math.round(patch.shatterDelaySec)));
    }
    if (patch.afterVanishAction === 'google_replace' || patch.afterVanishAction === 'blank') {
      this.config.afterVanishAction = patch.afterVanishAction;
    }
    if (
      patch.spectatorVibration === 'strong' ||
      patch.spectatorVibration === 'subtle' ||
      patch.spectatorVibration === 'off'
    ) {
      this.config.spectatorVibration = patch.spectatorVibration;
    }

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'calc:config_sync',
        theme: this.config.theme,
        activePreset: this.config.activePreset,
        spectatorIdleLook: this.config.spectatorIdleLook,
        shatterMode: this.config.shatterMode,
        shatterDelaySec: this.config.shatterDelaySec,
        afterVanishAction: this.config.afterVanishAction,
        spectatorVibration: this.config.spectatorVibration,
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  broadcastMirror(params: { value: string; expression?: string }): void {
    const cleanVal = String(params.value ?? '0').replace(/[\r\n\t]+/g, '').trim().slice(0, 24) || '0';
    const cleanExpr = String(params.expression ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
    this.liveMirrorValue = cleanVal;
    this.liveMirrorExpression = cleanExpr;
    this.liveMirrorUpdatedAt = Date.now();
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'calc:mirror',
        value: this.liveMirrorValue,
        expression: this.liveMirrorExpression,
        updatedAt: this.liveMirrorUpdatedAt,
      });
    }
  }

  triggerTeleport(params: {
    value: string;
    expression?: string;
    revealType?: CalcRevealType;
    theme?: CalcTheme;
    throwDirection?: CalcThrowDirection;
  }): { teleport: CalcTeleportPayload; deliveredCount: number; state: CalcHubPublicState } {
    const isMsgReveal =
      params.revealType === 'message' || this.config.activePreset === 'spectator_wish';
    const rawVal = isMsgReveal
      ? String(params.value || this.config.wishRevealMessage || 'THIS IS REAL MENTALISM BY MANISH')
      : String(params.value || '0');
    const cleanVal = rawVal.replace(/[\r\n\t]+/g, ' ').trim().slice(0, isMsgReveal ? 120 : 20) || '0';
    const cleanExpr = String(params.expression || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
    const dir: CalcThrowDirection =
      params.throwDirection === 'left' ||
      params.throwDirection === 'right' ||
      params.throwDirection === 'up' ||
      params.throwDirection === 'down'
        ? params.throwDirection
        : 'up';
    const theme: CalcTheme = isValidCalcTheme(params.theme) ? params.theme : this.config.theme;

    const payload: CalcTeleportPayload = {
      eventId: `ct_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      value: cleanVal,
      expression: isMsgReveal ? '' : cleanExpr,
      revealType: isMsgReveal ? 'message' : 'number',
      theme,
      throwDirection: dir,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
      spectatorVibration: this.config.spectatorVibration,
      triggeredAt: Date.now(),
    };

    this.routineLocked = true;
    this.phase = 'teleported';
    this.lastTeleport = payload;
    this.shatterRequestedAt = null;

    let delivered = 0;
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, { type: 'calc:teleported', teleport: payload });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { teleport: payload, deliveredCount: delivered, state: this.getPublicState() };
  }

  triggerShatter(): CalcHubPublicState {
    if (this.phase === 'teleported' || this.lastTeleport) {
      this.phase = 'shattering';
      this.shatterRequestedAt = Date.now();
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'calc:shatter_now',
          eventId: this.lastTeleport?.eventId ?? null,
          shatterRequestedAt: this.shatterRequestedAt,
        });
      }
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  markSpectatorVanished(): CalcHubPublicState {
    this.phase = 'vanished';
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): CalcHubPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'calc:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): CalcHubPublicState {
    this.routineLocked = true;
    this.phase = 'idle';
    this.lastTeleport = null;
    this.shatterRequestedAt = null;
    this.liveMirrorValue = '0';
    this.liveMirrorExpression = '';
    this.liveMirrorUpdatedAt = 0;
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'calc:reset',
        routineLocked: true,
        theme: this.config.theme,
        activePreset: this.config.activePreset,
        spectatorIdleLook: this.config.spectatorIdleLook,
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(sinceTs: number): {
    routineLocked: boolean;
    theme: CalcTheme;
    activePreset: CalcPresetId;
    spectatorIdleLook: CalcIdleLook;
    shatterMode: CalcShatterMode;
    shatterDelaySec: number;
    afterVanishAction: CalcAfterVanish;
    spectatorVibration: CalcSpectatorVibration;
    mirrorValue?: string;
    mirrorExpression?: string;
    mirrorUpdatedAt?: number;
    teleport?: CalcTeleportPayload;
    shatterRequestedAt?: number | null;
  } {
    const now = Date.now();
    const base = {
      routineLocked: this.routineLocked,
      theme: this.config.theme,
      activePreset: this.config.activePreset,
      spectatorIdleLook: this.config.spectatorIdleLook,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
      spectatorVibration: this.config.spectatorVibration,
      mirrorValue: this.liveMirrorValue,
      mirrorExpression: this.liveMirrorExpression,
      mirrorUpdatedAt: this.liveMirrorUpdatedAt,
    };

    if (
      this.lastTeleport &&
      this.lastTeleport.triggeredAt >= sinceTs &&
      now - this.lastTeleport.triggeredAt <= 180_000
    ) {
      return {
        ...base,
        teleport: this.lastTeleport,
        shatterRequestedAt: this.shatterRequestedAt,
      };
    }

    return base;
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicianSockets) {
      this.send(ws, { type: 'calc:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
