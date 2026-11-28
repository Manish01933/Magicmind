import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  CustomEffectRecord,
  MagicianProfileRecord,
  PerformanceMode,
  PerformancePresetRecord,
  RevealAnimationStyle,
  SessionLogRecord,
  TriggerCondition,
} from '../types/magic.ts';

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function generateMagicianCode(uid: string): string {
  const suffix = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || '7701';
  return `MG-${suffix}`;
}

export async function ensureMagicianProfile(params: {
  uid: string;
  displayName: string;
  email: string;
}): Promise<MagicianProfileRecord> {
  const path = `magicians/${params.uid}`;
  const ref = doc(db, 'magicians', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as MagicianProfileRecord;
    }
    const newProfile = {
      uid: params.uid,
      magicianCode: generateMagicianCode(params.uid),
      displayName: (params.displayName || 'Performer').slice(0, 100),
      email: (params.email || 'magician@example.com').slice(0, 200),
      defaultExpiryMinutes: 45,
      stealthBlackout: false,
      hapticCues: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() || newProfile) as MagicianProfileRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMagicianPreferences(
  uid: string,
  updates: Partial<Pick<MagicianProfileRecord, 'displayName' | 'defaultExpiryMinutes' | 'stealthBlackout' | 'hapticCues'>>
) {
  const path = `magicians/${uid}`;
  const ref = doc(db, 'magicians', uid);
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.displayName === 'string') {
      clean.displayName = updates.displayName.trim().slice(0, 100) || 'Performer';
    }
    if (typeof updates.defaultExpiryMinutes === 'number') {
      clean.defaultExpiryMinutes = Math.max(5, Math.min(240, Math.round(updates.defaultExpiryMinutes)));
    }
    if (typeof updates.stealthBlackout === 'boolean') {
      clean.stealthBlackout = updates.stealthBlackout;
    }
    if (typeof updates.hapticCues === 'boolean') {
      clean.hapticCues = updates.hapticCues;
    }
    await updateDoc(ref, clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribePresets(
  uid: string,
  onData: (presets: PerformancePresetRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `magicians/${uid}/presets`;
  const q = query(collection(db, 'magicians', uid, 'presets'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PerformancePresetRecord, 'id'>) }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export async function savePreset(
  uid: string,
  input: {
    id?: string;
    name: string;
    mode: PerformanceMode;
    effectId: string;
    forceEnabled: boolean;
    forceValue: string;
    revealStyle: RevealAnimationStyle;
    notes: string;
  }
): Promise<string> {
  const presetId = input.id || generateId('preset');
  const path = `magicians/${uid}/presets/${presetId}`;
  const ref = doc(db, 'magicians', uid, 'presets', presetId);
  try {
    if (input.id) {
      await updateDoc(ref, {
        name: input.name.trim().slice(0, 100) || 'Untitled Preset',
        mode: input.mode,
        effectId: input.effectId.slice(0, 64),
        forceEnabled: Boolean(input.forceEnabled),
        forceValue: input.forceValue.slice(0, 300),
        revealStyle: input.revealStyle,
        notes: input.notes.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        name: input.name.trim().slice(0, 100) || 'Untitled Preset',
        mode: input.mode,
        effectId: input.effectId.slice(0, 64),
        forceEnabled: Boolean(input.forceEnabled),
        forceValue: input.forceValue.slice(0, 300),
        revealStyle: input.revealStyle,
        notes: input.notes.slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return presetId;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deletePreset(uid: string, presetId: string): Promise<void> {
  const path = `magicians/${uid}/presets/${presetId}`;
  try {
    await deleteDoc(doc(db, 'magicians', uid, 'presets', presetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCustomEffects(
  uid: string,
  onData: (effects: CustomEffectRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `magicians/${uid}/customEffects`;
  const q = query(collection(db, 'magicians', uid, 'customEffects'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomEffectRecord, 'id'>) }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export async function saveCustomEffect(
  uid: string,
  input: {
    id?: string;
    title: string;
    category: string;
    predictionText: string;
    imageUrl: string;
    choices: string[];
    triggerCondition: TriggerCondition;
    revealAnimation: RevealAnimationStyle;
    script: string;
    setupInstructions: string;
  }
): Promise<string> {
  const effectId = input.id || generateId('fx');
  const path = `magicians/${uid}/customEffects/${effectId}`;
  const ref = doc(db, 'magicians', uid, 'customEffects', effectId);
  const cleanChoices = input.choices
    .map((c) => c.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 12);

  const payload = {
    title: input.title.trim().slice(0, 100) || 'Untitled Illusion',
    category: input.category.trim().slice(0, 50) || 'Custom',
    predictionText: input.predictionText.slice(0, 500),
    imageUrl: input.imageUrl.slice(0, 150000),
    choices: cleanChoices,
    triggerCondition: input.triggerCondition,
    revealAnimation: input.revealAnimation,
    script: input.script.slice(0, 2000),
    setupInstructions: input.setupInstructions.slice(0, 1500),
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return effectId;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCustomEffect(uid: string, effectId: string): Promise<void> {
  const path = `magicians/${uid}/customEffects/${effectId}`;
  try {
    await deleteDoc(doc(db, 'magicians', uid, 'customEffects', effectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSessionLogs(
  uid: string,
  onData: (logs: SessionLogRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `magicians/${uid}/sessionLogs`;
  const q = query(collection(db, 'magicians', uid, 'sessionLogs'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SessionLogRecord, 'id'>) }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export async function createSessionLog(
  uid: string,
  input: { sessionCode: string; mode: PerformanceMode; effectId: string }
): Promise<string> {
  const logId = generateId('log');
  const path = `magicians/${uid}/sessionLogs/${logId}`;
  const ref = doc(db, 'magicians', uid, 'sessionLogs', logId);
  try {
    await setDoc(ref, {
      ownerId: uid,
      sessionCode: input.sessionCode.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 32),
      mode: input.mode,
      effectId: input.effectId.slice(0, 64),
      spectatorCount: 0,
      eventsCount: 1,
      lastReveal: '',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function finalizeSessionLog(
  uid: string,
  logId: string,
  updates: {
    effectId: string;
    spectatorCount: number;
    eventsCount: number;
    lastReveal: string;
    status: 'completed' | 'expired';
  }
): Promise<void> {
  const path = `magicians/${uid}/sessionLogs/${logId}`;
  const ref = doc(db, 'magicians', uid, 'sessionLogs', logId);
  try {
    await updateDoc(ref, {
      effectId: updates.effectId.slice(0, 64),
      spectatorCount: Math.max(0, Math.min(500, updates.spectatorCount)),
      eventsCount: Math.max(0, Math.min(10000, updates.eventsCount)),
      lastReveal: updates.lastReveal.slice(0, 500),
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
