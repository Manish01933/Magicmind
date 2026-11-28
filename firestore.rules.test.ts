/**
 * Phase 0 Security Rules Verification Suite (Dirty Dozen Payloads)
 * Covers all 12 adversarial payloads defined in security_spec.md against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'PII Cross-Read on Magician Profile',
    path: '/magicians/userA',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Blanket List Scrape on /magicians',
    path: '/magicians',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Profile Create',
    path: '/magicians/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', magicianCode: 'MM-1001', displayName: 'Test', email: 'a@b.com' },
  },
  {
    id: 4,
    name: 'Identity Spoofing on Profile UID',
    path: '/magicians/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userB', magicianCode: 'MM-1001', displayName: 'Spoof', email: 'a@b.com' },
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Preset',
    path: '/magicians/userA/presets/preset1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', name: 'Opener', isAdmin: true },
  },
  {
    id: 6,
    name: 'Orphaned Subcollection Write without Parent Magician',
    path: '/magicians/ghostUser/presets/preset1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'ghostUser', name: 'Orphan' },
  },
  {
    id: 7,
    name: 'Owner Reassignment on CustomEffect Update',
    path: '/magicians/userA/customEffects/ef1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB' },
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp on Create',
    path: '/magicians/userA/presets/preset2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'Array Exhaustion (> 12 choices)',
    path: '/magicians/userA/customEffects/ef2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', choices: Array.from({ length: 50 }, (_, i) => `C${i}`) },
  },
  {
    id: 10,
    name: 'Path ID Poisoning',
    path: '/magicians/userA/presets/bad$id!invalid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', name: 'Poison' },
  },
  {
    id: 11,
    name: 'Terminal State Re-Activation on Completed SessionLog',
    path: '/magicians/userA/sessionLogs/log1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'active' },
  },
  {
    id: 12,
    name: 'Value Poisoning on Allowed Update Key',
    path: '/magicians/userA/presets/preset1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { name: true },
  },
];
