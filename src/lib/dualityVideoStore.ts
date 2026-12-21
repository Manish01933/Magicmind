export interface StoredDualityVideoMeta {
  name: string;
  size: number;
  type: string;
  durationSec: number;
  updatedAt: number;
}

export interface StoredDualityVideoRecord {
  blob: Blob;
  meta: StoredDualityVideoMeta;
}

const DB_NAME = 'm01_duality_video_db';
const STORE_NAME = 'clips';
const PRIMARY_KEY = 'primary_clip';

function openVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open video storage'));
  });
}

export async function saveCustomDualityVideo(
  file: File,
  durationSec: number
): Promise<StoredDualityVideoMeta> {
  const meta: StoredDualityVideoMeta = {
    name: file.name || 'prediction.mp4',
    size: file.size,
    type: file.type || 'video/mp4',
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 10,
    updatedAt: Date.now(),
  };
  const db = await openVideoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ blob: file, meta } satisfies StoredDualityVideoRecord, PRIMARY_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save video'));
  });
  db.close();
  return meta;
}

export async function loadCustomDualityVideo(): Promise<StoredDualityVideoRecord | null> {
  try {
    const db = await openVideoDb();
    const record = await new Promise<StoredDualityVideoRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(PRIMARY_KEY);
      req.onsuccess = () => resolve((req.result as StoredDualityVideoRecord | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('Failed to read video'));
    });
    db.close();
    if (!record || !(record.blob instanceof Blob)) return null;
    return record;
  } catch {
    return null;
  }
}

export async function deleteCustomDualityVideo(): Promise<void> {
  try {
    const db = await openVideoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(PRIMARY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete video'));
    });
    db.close();
  } catch {
    // ignore
  }
}

export function probeVideoDuration(blobOrUrl: Blob | string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    let revoked = false;
    const src = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      if (typeof blobOrUrl !== 'string' && !revoked) {
        revoked = true;
        URL.revokeObjectURL(src);
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(10);
    }, 5000);
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      cleanup();
      resolve(d);
    };
    video.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve(10);
    };
    video.src = src;
  });
}
