/**
 * Phase 0 Security Rules Test Specification for the "Dirty Dozen" Payloads.
 * Intended to be run against the Firestore Emulator with @firebase/rules-unit-testing
 * when verifying all 12 adversarial attacks return PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read of private user account',
    operation: 'get',
    path: '/users/alice',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user PII theft',
    operation: 'get',
    path: '/users/alice',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email write spoofing',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: false },
    payload: { ownerId: 'alice', nickname: 'Alice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing via mismatched ownerId',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'bob', nickname: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow field privilege escalation (isAdmin)',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immortal field mutation (createdAt/ownerId)',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'bob', createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged timestamp (not request.time)',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'alice', createdAt: new Date(2000, 0, 1) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID poisoning with invalid path characters',
    operation: 'create',
    path: '/users/bad$id!space',
    auth: { uid: 'bad$id!space', email_verified: true },
    payload: { ownerId: 'bad$id!space' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value/size poisoning (oversized nickname & non-string array)',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', email_verified: true },
    payload: { nickname: 'A'.repeat(300), unlocked: [12345] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned subcollection write without parent UserAccount',
    operation: 'create',
    path: '/users/ghostUser/friends/f1',
    auth: { uid: 'ghostUser', email_verified: true },
    payload: { ownerId: 'ghostUser', friendUid: '#99999', name: 'Ghost' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable coin transaction ledger tampering',
    operation: 'update',
    path: '/users/alice/transactions/tx1',
    auth: { uid: 'alice', email_verified: true },
    payload: { delta: 9999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket collection scraping on /users and /publicProfiles',
    operation: 'list',
    path: '/publicProfiles',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
