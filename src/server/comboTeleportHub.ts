import crypto from 'crypto';
import type { WebSocket } from 'ws';
import {
  isValidCalcTheme,
  type CalcConfig,
  type CalcTeleportHub,
  type CalcTeleportPayload,
  type CalcTheme,
  type CalcThrowDirection,
} from './calcTeleportHub.ts';
import {
  ALL_CARD_RANKS,
  ALL_CARD_SUITS,
  type CardRank,
  type CardSuit,
  type DeckAfterVanish,
  type DeckConfig,
  type DeckTeleportHub,
  type DeckTeleportPayload,
  type DeckThrowDirection,
  type DeckVibrationMode,
} from './deckTeleportHub.ts';

export type ComboPhase =
  | 'calc_idle'
  | 'calc_teleported'
  | 'calc_shattering'
  | 'calc_vanished'
  | 'card_active'
  | 'card_teleported'
  | 'card_revealed'
  | 'card_shattering'
  | 'card_vanished';

export interface ComboHubPublicState {
  calcConfig: CalcConfig;
  deckConfig: DeckConfig;
  spectatorCount: number;
  routineLocked: boolean;
  phase: ComboPhase;
  lastCalcTeleport: CalcTeleportPayload | null;
  calcShatterRequestedAt: number | null;
  cardActivatedAt: number | null;
  lastCardTeleport: DeckTeleportPayload | null;
  cardShatterRequestedAt: number | null;
}

interface ComboSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

function isRank(v: unknown): v is CardRank {
  return typeof v === 'string' && (ALL_CARD_RANKS as string[]).includes(v);
}

function isSuit(v: unknown): v is CardSuit {
  return typeof v === 'string' && (ALL_CARD_SUITS as string[]).includes(v);
}

export class ComboTeleportHub {
  private calcHub: CalcTeleportHub;
  private deckHub: DeckTeleportHub;

  private routineLocked = true;
  private phase: ComboPhase = 'calc_idle';
  private lastCalcTeleport: CalcTeleportPayload | null = null;
  private calcShatterRequestedAt: number | null = null;
  private cardActivatedAt: number | null = null;
  private lastCardTeleport: DeckTeleportPayload | null = null;
  private cardShatterRequestedAt: number | null = null;

  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, ComboSpectatorEntry>();

  constructor(calcHub: CalcTeleportHub, deckHub: DeckTeleportHub) {
    this.calcHub = calcHub;
    this.deckHub = deckHub;
  }

  getPublicState(): ComboHubPublicState {
    return {
      calcConfig: this.calcHub.getPublicState().config,
      deckConfig: this.deckHub.getPublicState().config,
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      lastCalcTeleport: this.lastCalcTeleport ? { ...this.lastCalcTeleport } : null,
      calcShatterRequestedAt: this.calcShatterRequestedAt,
      cardActivatedAt: this.cardActivatedAt,
      lastCardTeleport: this.lastCardTeleport ? { ...this.lastCardTeleport } : null,
      cardShatterRequestedAt: this.cardShatterRequestedAt,
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicianSockets.add(ws);
    this.send(ws, { type: 'combo:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): ComboSpectatorEntry {
    const entry: ComboSpectatorEntry = {
      id: `cmbsp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    const calcCfg = this.calcHub.getPublicState().config;
    const deckCfg = this.deckHub.getPublicState().config;

    this.send(ws, {
      type: 'combo:ready',
      spectatorId: entry.id,
      joinedAt: entry.joinedAt,
      routineLocked: this.routineLocked,
      phase: this.phase,
      calcConfig: {
        theme: calcCfg.theme,
        spectatorIdleLook: calcCfg.spectatorIdleLook,
        shatterMode: calcCfg.shatterMode,
        shatterDelaySec: calcCfg.shatterDelaySec,
        spectatorVibration: calcCfg.spectatorVibration,
      },
      deckConfig: {
        shatterDelaySec: deckCfg.shatterDelaySec,
        brightLightFlash: deckCfg.brightLightFlash,
        spectatorVibration: deckCfg.spectatorVibration,
        afterVanishAction: deckCfg.afterVanishAction,
      },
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

  updateConfig(params: {
    calc?: Partial<CalcConfig>;
    deck?: Partial<DeckConfig>;
  }): ComboHubPublicState {
    if (params.calc) {
      this.calcHub.updateConfig(params.calc);
    }
    if (params.deck) {
      this.deckHub.updateConfig(params.deck);
    }

    const calcCfg = this.calcHub.getPublicState().config;
    const deckCfg = this.deckHub.getPublicState().config;

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'combo:config_sync',
        calcConfig: {
          theme: calcCfg.theme,
          spectatorIdleLook: calcCfg.spectatorIdleLook,
          shatterMode: calcCfg.shatterMode,
          shatterDelaySec: calcCfg.shatterDelaySec,
          spectatorVibration: calcCfg.spectatorVibration,
        },
        deckConfig: {
          shatterDelaySec: deckCfg.shatterDelaySec,
          brightLightFlash: deckCfg.brightLightFlash,
          spectatorVibration: deckCfg.spectatorVibration,
          afterVanishAction: deckCfg.afterVanishAction,
        },
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  // Phase 1: Teleport Calculator -> /x (after vanish, /x ALWAYS stays pure black)
  triggerCalcTeleport(params: {
    eventId?: string;
    value: string;
    expression?: string;
    theme?: CalcTheme;
    throwDirection?: CalcThrowDirection;
  }): { teleport: CalcTeleportPayload; deliveredCount: number; state: ComboHubPublicState } {
    const calcCfg = this.calcHub.getPublicState().config;
    const cleanEventId =
      typeof params.eventId === 'string' && params.eventId.trim()
        ? params.eventId.trim().slice(0, 64)
        : `cct_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (this.lastCalcTeleport && this.lastCalcTeleport.eventId === cleanEventId) {
      return {
        teleport: this.lastCalcTeleport,
        deliveredCount: this.spectators.size,
        state: this.getPublicState(),
      };
    }

    const cleanVal = String(params.value || '0').replace(/[\r\n\t]+/g, '').trim().slice(0, 20) || '0';
    const cleanExpr = String(params.expression || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
    const dir: CalcThrowDirection =
      params.throwDirection === 'left' ||
      params.throwDirection === 'right' ||
      params.throwDirection === 'up' ||
      params.throwDirection === 'down'
        ? params.throwDirection
        : 'up';
    const theme: CalcTheme = isValidCalcTheme(params.theme) ? params.theme : calcCfg.theme;

    const payload: CalcTeleportPayload = {
      eventId: cleanEventId,
      value: cleanVal,
      expression: cleanExpr,
      theme,
      throwDirection: dir,
      shatterMode: calcCfg.shatterMode,
      shatterDelaySec: calcCfg.shatterDelaySec,
      afterVanishAction: 'blank',
      spectatorVibration: calcCfg.spectatorVibration,
      triggeredAt: Date.now(),
    };

    this.routineLocked = true;
    this.phase = 'calc_teleported';
    this.lastCalcTeleport = payload;
    this.calcShatterRequestedAt = null;

    let delivered = 0;
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, { type: 'combo:calc_teleported', teleport: payload });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { teleport: payload, deliveredCount: delivered, state: this.getPublicState() };
  }

  triggerCalcShatter(): ComboHubPublicState {
    if (this.phase === 'calc_teleported' || this.lastCalcTeleport) {
      this.phase = 'calc_shattering';
      this.calcShatterRequestedAt = Date.now();
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'combo:calc_shatter_now',
          eventId: this.lastCalcTeleport?.eventId ?? null,
          shatterRequestedAt: this.calcShatterRequestedAt,
        });
      }
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  markCalcVanished(): ComboHubPublicState {
    if (
      this.phase === 'calc_idle' ||
      this.phase === 'calc_teleported' ||
      this.phase === 'calc_shattering'
    ) {
      this.phase = 'calc_vanished';
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  // Magician long-presses upper side on black vanished screen -> activates Card trick seamlessly
  activateCardPhase(): ComboHubPublicState {
    this.routineLocked = true;
    this.phase = 'card_active';
    this.cardActivatedAt = Date.now();
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'combo:card_armed',
        activatedAt: this.cardActivatedAt,
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  // Phase 2: Teleport Bicycle Card -> /x
  triggerCardTeleport(params: {
    eventId?: string;
    rank?: CardRank;
    suit?: CardSuit;
    throwDirection?: DeckThrowDirection;
  }): { teleport: DeckTeleportPayload; deliveredCount: number; state: ComboHubPublicState } {
    const deckCfg = this.deckHub.getPublicState().config;
    const cleanEventId =
      typeof params.eventId === 'string' && params.eventId.trim()
        ? params.eventId.trim().slice(0, 64)
        : `cdt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (this.lastCardTeleport && this.lastCardTeleport.eventId === cleanEventId) {
      return {
        teleport: this.lastCardTeleport,
        deliveredCount: this.spectators.size,
        state: this.getPublicState(),
      };
    }

    const rank: CardRank = isRank(params.rank) ? params.rank : deckCfg.forceRank;
    const suit: CardSuit = isSuit(params.suit) ? params.suit : deckCfg.forceSuit;
    const dir: DeckThrowDirection =
      params.throwDirection === 'left' ||
      params.throwDirection === 'right' ||
      params.throwDirection === 'up' ||
      params.throwDirection === 'down'
        ? params.throwDirection
        : 'right';

    const payload: DeckTeleportPayload = {
      eventId: cleanEventId,
      rank,
      suit,
      throwDirection: dir,
      shatterDelaySec: deckCfg.shatterDelaySec,
      brightLightFlash: deckCfg.brightLightFlash,
      spectatorVibration: deckCfg.spectatorVibration,
      afterVanishAction: deckCfg.afterVanishAction,
      triggeredAt: Date.now(),
    };

    this.routineLocked = true;
    this.phase = 'card_teleported';
    this.lastCardTeleport = payload;
    this.cardShatterRequestedAt = null;

    let delivered = 0;
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, { type: 'combo:card_teleported', teleport: payload });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { teleport: payload, deliveredCount: delivered, state: this.getPublicState() };
  }

  markCardRevealed(): ComboHubPublicState {
    if (this.phase === 'card_teleported') {
      this.phase = 'card_revealed';
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  triggerCardShatter(): ComboHubPublicState {
    if (
      this.phase === 'card_teleported' ||
      this.phase === 'card_revealed' ||
      this.lastCardTeleport
    ) {
      this.phase = 'card_shattering';
      this.cardShatterRequestedAt = Date.now();
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'combo:card_shatter_now',
          eventId: this.lastCardTeleport?.eventId ?? null,
          shatterRequestedAt: this.cardShatterRequestedAt,
        });
      }
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  markCardVanished(): ComboHubPublicState {
    this.phase = 'card_vanished';
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): ComboHubPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'combo:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): ComboHubPublicState {
    const calcCfg = this.calcHub.getPublicState().config;
    this.routineLocked = true;
    this.phase = 'calc_idle';
    this.lastCalcTeleport = null;
    this.calcShatterRequestedAt = null;
    this.cardActivatedAt = null;
    this.lastCardTeleport = null;
    this.cardShatterRequestedAt = null;

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'combo:reset',
        routineLocked: true,
        theme: calcCfg.theme,
        spectatorIdleLook: calcCfg.spectatorIdleLook,
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(sinceTs: number): {
    serverNow: number;
    routineLocked: boolean;
    phase: ComboPhase;
    calcConfig: {
      theme: CalcTheme;
      spectatorIdleLook: CalcConfig['spectatorIdleLook'];
      shatterMode: CalcConfig['shatterMode'];
      shatterDelaySec: number;
      spectatorVibration: CalcConfig['spectatorVibration'];
    };
    deckConfig: {
      shatterDelaySec: number;
      brightLightFlash: boolean;
      spectatorVibration: DeckVibrationMode;
      afterVanishAction: DeckAfterVanish;
    };
    calcTeleport?: CalcTeleportPayload;
    calcShatterRequestedAt?: number | null;
    cardActivatedAt?: number | null;
    cardTeleport?: DeckTeleportPayload;
    cardShatterRequestedAt?: number | null;
  } {
    const now = Date.now();
    const calcCfg = this.calcHub.getPublicState().config;
    const deckCfg = this.deckHub.getPublicState().config;

    const result: ReturnType<ComboTeleportHub['pollForSpectator']> = {
      serverNow: now,
      routineLocked: this.routineLocked,
      phase: this.phase,
      calcConfig: {
        theme: calcCfg.theme,
        spectatorIdleLook: calcCfg.spectatorIdleLook,
        shatterMode: calcCfg.shatterMode,
        shatterDelaySec: calcCfg.shatterDelaySec,
        spectatorVibration: calcCfg.spectatorVibration,
      },
      deckConfig: {
        shatterDelaySec: deckCfg.shatterDelaySec,
        brightLightFlash: deckCfg.brightLightFlash,
        spectatorVibration: deckCfg.spectatorVibration,
        afterVanishAction: deckCfg.afterVanishAction,
      },
      cardActivatedAt: this.cardActivatedAt,
    };

    const skewGraceMs = 15_000;
    if (
      this.lastCalcTeleport &&
      (sinceTs <= 0 || this.lastCalcTeleport.triggeredAt >= sinceTs - skewGraceMs) &&
      now - this.lastCalcTeleport.triggeredAt <= 180_000
    ) {
      result.calcTeleport = this.lastCalcTeleport;
      result.calcShatterRequestedAt = this.calcShatterRequestedAt;
    }

    if (
      this.lastCardTeleport &&
      (sinceTs <= 0 || this.lastCardTeleport.triggeredAt >= sinceTs - skewGraceMs) &&
      now - this.lastCardTeleport.triggeredAt <= 180_000
    ) {
      result.cardTeleport = this.lastCardTeleport;
      result.cardShatterRequestedAt = this.cardShatterRequestedAt;
    }

    return result;
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicianSockets) {
      this.send(ws, { type: 'combo:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
