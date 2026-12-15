import crypto from 'crypto';
import type { WebSocket } from 'ws';

export type CalcTheme = 'ios' | 'android';
export type CalcForceMode = 'toxic_sum' | 'direct_equals';
export type CalcIdleLook = 'calculator' | 'blank';
export type CalcShatterMode = 'auto_after_view' | 'manual_remote';
export type CalcAfterVanish = 'google_replace' | 'blank';
export type CalcThrowDirection = 'left' | 'right' | 'up' | 'down';
export type CalcPhase = 'idle' | 'teleported' | 'shattering' | 'vanished';

export interface CalcConfig {
  theme: CalcTheme;
  forceEnabled: boolean;
  forceValue: string;
  forceMode: CalcForceMode;
  toxicStepTrigger: number;
  spectatorIdleLook: CalcIdleLook;
  shatterMode: CalcShatterMode;
  shatterDelaySec: number;
  afterVanishAction: CalcAfterVanish;
}

export interface CalcTeleportPayload {
  eventId: string;
  value: string;
  expression: string;
  theme: CalcTheme;
  throwDirection: CalcThrowDirection;
  shatterMode: CalcShatterMode;
  shatterDelaySec: number;
  afterVanishAction: CalcAfterVanish;
  triggeredAt: number;
}

export interface CalcHubPublicState {
  config: CalcConfig;
  spectatorCount: number;
  phase: CalcPhase;
  lastTeleport: CalcTeleportPayload | null;
  shatterRequestedAt: number | null;
}

interface CalcSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

function sanitizeCalcNumber(raw: string): string {
  const cleaned = raw.replace(/[^0-9.\-]/g, '').slice(0, 14);
  return cleaned || '14082026';
}

export class CalcTeleportHub {
  private config: CalcConfig = {
    theme: 'ios',
    forceEnabled: true,
    forceValue: '14082026',
    forceMode: 'toxic_sum',
    toxicStepTrigger: 2,
    spectatorIdleLook: 'calculator',
    shatterMode: 'auto_after_view',
    shatterDelaySec: 5,
    afterVanishAction: 'google_replace',
  };

  private phase: CalcPhase = 'idle';
  private lastTeleport: CalcTeleportPayload | null = null;
  private shatterRequestedAt: number | null = null;
  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, CalcSpectatorEntry>();

  getPublicState(): CalcHubPublicState {
    return {
      config: { ...this.config },
      spectatorCount: this.spectators.size,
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
      theme: this.config.theme,
      spectatorIdleLook: this.config.spectatorIdleLook,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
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
    if (patch.theme === 'ios' || patch.theme === 'android') {
      this.config.theme = patch.theme;
    }
    if (typeof patch.forceEnabled === 'boolean') {
      this.config.forceEnabled = patch.forceEnabled;
    }
    if (typeof patch.forceValue === 'string') {
      this.config.forceValue = sanitizeCalcNumber(patch.forceValue);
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

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'calc:config_sync',
        theme: this.config.theme,
        spectatorIdleLook: this.config.spectatorIdleLook,
        shatterMode: this.config.shatterMode,
        shatterDelaySec: this.config.shatterDelaySec,
        afterVanishAction: this.config.afterVanishAction,
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  triggerTeleport(params: {
    value: string;
    expression?: string;
    theme?: CalcTheme;
    throwDirection?: CalcThrowDirection;
  }): { teleport: CalcTeleportPayload; deliveredCount: number; state: CalcHubPublicState } {
    const cleanVal = String(params.value || '0').replace(/[\r\n\t]+/g, '').trim().slice(0, 20) || '0';
    const cleanExpr = String(params.expression || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
    const dir: CalcThrowDirection =
      params.throwDirection === 'left' ||
      params.throwDirection === 'right' ||
      params.throwDirection === 'up' ||
      params.throwDirection === 'down'
        ? params.throwDirection
        : 'up';
    const theme: CalcTheme =
      params.theme === 'ios' || params.theme === 'android' ? params.theme : this.config.theme;

    const payload: CalcTeleportPayload = {
      eventId: `ct_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      value: cleanVal,
      expression: cleanExpr,
      theme,
      throwDirection: dir,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
      triggeredAt: Date.now(),
    };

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

  resetRoutine(): CalcHubPublicState {
    this.phase = 'idle';
    this.lastTeleport = null;
    this.shatterRequestedAt = null;
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'calc:reset',
        theme: this.config.theme,
        spectatorIdleLook: this.config.spectatorIdleLook,
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(sinceTs: number): {
    theme: CalcTheme;
    spectatorIdleLook: CalcIdleLook;
    shatterMode: CalcShatterMode;
    shatterDelaySec: number;
    afterVanishAction: CalcAfterVanish;
    teleport?: CalcTeleportPayload;
    shatterRequestedAt?: number | null;
  } {
    const now = Date.now();
    const base = {
      theme: this.config.theme,
      spectatorIdleLook: this.config.spectatorIdleLook,
      shatterMode: this.config.shatterMode,
      shatterDelaySec: this.config.shatterDelaySec,
      afterVanishAction: this.config.afterVanishAction,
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
