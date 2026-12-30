export interface VesperRadioTrackMeta {
  id: string;
  name: string;
  artist?: string;
  frequency: string;
  mimeType: string;
  size: number;
  durationSec?: number;
  createdAt: number;
  isBuiltin?: boolean;
  builtinUrl?: string;
}

export interface VesperRadioSettings {
  revealDelaySec: number; // strictly defaults to 30 seconds
  language: 'en-IN' | 'hi-IN' | 'en-US';
  errorIntensity: number; // 0.3 - 1.0
  duckVolume: number; // 0.05 - 0.5
  speakFullWordAtEnd: boolean;
  hideSecretWord: boolean;
  selectedTrackId: string;
  repeatOnce: boolean;
}

export const BUILTIN_FM_TRACK: VesperRadioTrackMeta = {
  id: 'builtin-jaadugar',
  name: 'Woh Jaadugar Aaya Hai',
  artist: '98.3 FM Midnight Replay',
  frequency: '98.3',
  mimeType: 'audio/mpeg',
  size: 0,
  createdAt: 0,
  isBuiltin: true,
  builtinUrl: '/assets/aistudio/_____1__0fc8d993.mp3',
};

export const FM_FREQUENCY_PRESETS = ['98.3', '93.5', '91.1', '95.0', '104.0', '106.4', '92.7', '101.3'];

const DB_NAME = 'vesper_fm_radio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
const SETTINGS_KEY = 'vesper_fm_settings_v1';

export const DEFAULT_RADIO_SETTINGS: VesperRadioSettings = {
  revealDelaySec: 30,
  language: 'en-IN',
  errorIntensity: 0.72,
  duckVolume: 0.16,
  speakFullWordAtEnd: true,
  hideSecretWord: true,
  selectedTrackId: BUILTIN_FM_TRACK.id,
  repeatOnce: false,
};

interface StoredTrackRecord extends VesperRadioTrackMeta {
  blob: Blob;
}

export function loadRadioSettings(): VesperRadioSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_RADIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<VesperRadioSettings>;
    return {
      ...DEFAULT_RADIO_SETTINGS,
      ...parsed,
      revealDelaySec:
        typeof parsed.revealDelaySec === 'number' && Number.isFinite(parsed.revealDelaySec)
          ? Math.max(3, Math.min(180, Math.round(parsed.revealDelaySec)))
          : DEFAULT_RADIO_SETTINGS.revealDelaySec,
      errorIntensity:
        typeof parsed.errorIntensity === 'number' && Number.isFinite(parsed.errorIntensity)
          ? Math.max(0.2, Math.min(1, parsed.errorIntensity))
          : DEFAULT_RADIO_SETTINGS.errorIntensity,
      duckVolume:
        typeof parsed.duckVolume === 'number' && Number.isFinite(parsed.duckVolume)
          ? Math.max(0.05, Math.min(0.6, parsed.duckVolume))
          : DEFAULT_RADIO_SETTINGS.duckVolume,
    };
  } catch {
    return { ...DEFAULT_RADIO_SETTINGS };
  }
}

export function saveRadioSettings(settings: VesperRadioSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

function openRadioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open radio DB'));
  });
}

export async function listUploadedRadioTracks(): Promise<VesperRadioTrackMeta[]> {
  try {
    const db = await openRadioDb();
    return await new Promise<VesperRadioTrackMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredTrackRecord[]) || [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            artist: r.artist,
            frequency: r.frequency,
            mimeType: r.mimeType,
            size: r.size,
            durationSec: r.durationSec,
            createdAt: r.createdAt,
            isBuiltin: false,
          }))
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveUploadedRadioTrack(
  file: File,
  frequency: string,
  durationSec?: number
): Promise<VesperRadioTrackMeta> {
  const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Song';
  const record: StoredTrackRecord = {
    id: `fm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName.slice(0, 80),
    artist: `${frequency} FM Playlist`,
    frequency,
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    durationSec,
    createdAt: Date.now(),
    blob: file,
  };

  try {
    const db = await openRadioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Allow in-memory playback fallback even if IndexedDB is blocked
  }

  return {
    id: record.id,
    name: record.name,
    artist: record.artist,
    frequency: record.frequency,
    mimeType: record.mimeType,
    size: record.size,
    durationSec: record.durationSec,
    createdAt: record.createdAt,
    isBuiltin: false,
  };
}

export async function getUploadedRadioTrackBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openRadioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const row = req.result as StoredTrackRecord | undefined;
        resolve(row?.blob || null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteUploadedRadioTrack(id: string): Promise<void> {
  try {
    const db = await openRadioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function formatRadioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
