import type { WebSocket } from 'ws';

export type MasterTargetPath =
  | '/s'
  | '/c'
  | '/d'
  | '/x'
  | '/p'
  | '/t'
  | '/v'
  | '/n'
  | '/call'
  | '/doodle'
  | '/stats'
  | '/g'
  | '/vdeck'
  | '/air'
  | '/ip';

export interface MasterTargetOption {
  path: MasterTargetPath;
  code: string;
  label: string;
}

export const MASTER_TARGET_OPTIONS: MasterTargetOption[] = [
  { path: '/s', code: '01', label: 'Web Prediction' },
  { path: '/c', code: '02', label: 'Calculator Teleport' },
  { path: '/d', code: '03', label: 'Card Teleport' },
  { path: '/x', code: '04', label: 'Calc + Card Combo' },
  { path: '/p', code: '05', label: 'Contacts Peek' },
  { path: '/t', code: '06', label: 'Video Transmitter' },
  { path: '/v', code: '07', label: 'Voice Vanish' },
  { path: '/n', code: '08', label: 'Voice Notepad' },
  { path: '/call', code: '09', label: 'Stranger Dialer' },
  { path: '/doodle', code: '09+', label: 'Doodle Pad' },
  { path: '/stats', code: '10', label: 'Vesper Stats' },
  { path: '/g', code: '10G', label: 'Google Bridge' },
  { path: '/vdeck', code: '10D', label: 'Virtual Deck' },
  { path: '/air', code: '11', label: 'Magic in the Air' },
  { path: '/ip', code: '14', label: 'InkPaper Reveal' },
];

const VALID_PATHS = new Set<string>(MASTER_TARGET_OPTIONS.map((o) => o.path));

export interface MasterLinkState {
  target: MasterTargetPath;
  label: string;
  updatedAt: number;
  spectatorCount: number;
}

export class MasterLinkHub {
  // Default armed trick: 2nd Calculator Teleport (/c)
  private target: MasterTargetPath = '/c';
  private updatedAt: number = Date.now();
  private magicians = new Set<WebSocket>();
  private spectators = new Set<WebSocket>();

  getLabel(path: MasterTargetPath = this.target): string {
    return MASTER_TARGET_OPTIONS.find((o) => o.path === path)?.label || 'Calculator Teleport';
  }

  getState(): MasterLinkState {
    return {
      target: this.target,
      label: this.getLabel(this.target),
      updatedAt: this.updatedAt,
      spectatorCount: this.spectators.size,
    };
  }

  register(ws: WebSocket, role: 'magician' | 'spectator'): void {
    if (role === 'magician') {
      this.magicians.add(ws);
      this.send(ws, { type: 'master:state', state: this.getState() });
      return;
    }
    this.spectators.add(ws);
    this.send(ws, {
      type: 'master:target',
      target: this.target,
      label: this.getLabel(this.target),
      updatedAt: this.updatedAt,
    });
    this.broadcastMagicians();
  }

  unregister(ws: WebSocket): void {
    const changed = this.spectators.delete(ws);
    this.magicians.delete(ws);
    if (changed) this.broadcastMagicians();
  }

  setTarget(rawTarget: unknown): MasterLinkState {
    const clean = String(rawTarget ?? '').trim().toLowerCase();
    if (!VALID_PATHS.has(clean)) {
      return this.getState();
    }
    this.target = clean as MasterTargetPath;
    this.updatedAt = Date.now();
    this.broadcastSpectators();
    this.broadcastMagicians();
    return this.getState();
  }

  private broadcastMagicians(): void {
    const state = this.getState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'master:state', state });
    }
  }

  private broadcastSpectators(): void {
    const payload = {
      type: 'master:target',
      target: this.target,
      label: this.getLabel(this.target),
      updatedAt: this.updatedAt,
    };
    for (const ws of this.spectators) {
      this.send(ws, payload);
    }
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore broken socket
      }
    }
  }
}
