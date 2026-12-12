import {
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DEF_STYLE, type CoinWalletState, type PlayerStyle, type UserProfile } from '../game/types';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';

export type CoinTxCategory = 'bonus' | 'charge' | 'shop' | 'vip' | 'fish' | 'reward' | 'other';

export interface CloudAccountSnapshot {
  profile: UserProfile;
  style: PlayerStyle;
  unlocked: string[];
  ownedPasses: Record<string, number>;
  blockedUsers: string[];
  wallet: CoinWalletState;
  friends: UserProfile[];
  email: string;
}

export interface CloudAccountWriteInput {
  profile: UserProfile;
  style: PlayerStyle;
  unlocked: string[];
  ownedPasses: Record<string, number>;
  blockedUsers: string[];
  wallet: CoinWalletState;
  email: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampRequiredString(val: unknown, minLen: number, maxLen: number, fallback: string): string {
  const s = clampString(val, maxLen, fallback);
  if (s.length < minLen) return fallback.slice(0, maxLen);
  return s;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeStringList(list: unknown, maxItems: number, maxItemLen = 64): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeStyle(st: Partial<PlayerStyle> | undefined): PlayerStyle {
  const gender: 'male' | 'female' = st?.gender === 'female' ? 'female' : 'male';
  return {
    gender,
    skinTone: clampRequiredString(st?.skinTone, 1, 24, DEF_STYLE.skinTone),
    action: clampRequiredString(st?.action, 1, 32, DEF_STYLE.action),
    hair: clampRequiredString(st?.hair, 1, 32, DEF_STYLE.hair),
    hairColor: clampRequiredString(st?.hairColor, 1, 24, DEF_STYLE.hairColor),
    top: clampRequiredString(st?.top, 1, 32, DEF_STYLE.top),
    topColor: clampRequiredString(st?.topColor, 1, 24, DEF_STYLE.topColor),
    bottom: clampRequiredString(st?.bottom, 1, 32, DEF_STYLE.bottom),
    bottomColor: clampRequiredString(st?.bottomColor, 1, 24, DEF_STYLE.bottomColor),
    shoe: clampRequiredString(st?.shoe, 1, 32, DEF_STYLE.shoe),
    shoeColor: clampRequiredString(st?.shoeColor, 1, 24, DEF_STYLE.shoeColor),
    face: clampRequiredString(st?.face, 1, 32, DEF_STYLE.face),
  };
}

function sanitizeOwnedPasses(passes: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!passes || typeof passes !== 'object') return out;
  const entries = Object.entries(passes);
  for (const [key, val] of entries) {
    if (Object.keys(out).length >= 40) break;
    const safeKey = key.trim().slice(0, 48);
    if (!safeKey) continue;
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      out[safeKey] = Math.floor(val);
    }
  }
  return out;
}

function todayKeyFallback(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const VALID_GAME_UID_RE = /^#[a-zA-Z0-9]{4,12}$/;

function sanitizeGameUid(val: unknown): string {
  const s = clampString(val, 16, '');
  if (VALID_GAME_UID_RE.test(s)) return s;
  const digits = s.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  const candidate = `#${digits.length >= 4 ? digits : '00000'}`;
  return VALID_GAME_UID_RE.test(candidate) ? candidate : '#00000';
}

function sanitizeDailyDate(val: unknown): string {
  const s = clampString(val, 10, '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayKeyFallback();
}

function sanitizeWalletForCloud(w: Partial<CoinWalletState> | undefined) {
  const dailyDate = sanitizeDailyDate(w?.dailyDate);
  return {
    balance: clampInt(w?.balance, 0, 1000000000, 0),
    dailyEarned: clampInt(w?.dailyEarned, 0, 15000, 0),
    dailyDate,
    welcomeClaimed: Boolean(w?.welcomeClaimed ?? true),
    freeItemTickets: clampInt(w?.freeItemTickets, 0, 10000, 0),
    unlockedDmUids: sanitizeStringList(w?.unlockedDmUids, 200, 64),
  };
}

function normalizeGender(val: unknown): '남성' | '여성' {
  return val === '여성' ? '여성' : '남성';
}

export function toFriendDocId(friendUid: string): string {
  const cleaned = friendUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = `f_${cleaned || 'unknown'}`.slice(0, 64);
  return VALID_ID_RE.test(id) ? id : 'f_member';
}

export function classifyCoinCategory(label: string, delta: number): CoinTxCategory {
  const l = label.toLowerCase();
  if (l.includes('충전')) return 'charge';
  if (l.includes('웰컴') || l.includes('보너스') || l.includes('무료 교환권')) return 'bonus';
  if (l.includes('vip') || l.includes('테이블') || l.includes('전광판') || l.includes('샴페인')) return 'vip';
  if (l.includes('낚시') || l.includes('어종') || l.includes('물고기') || l.includes('교환')) return 'fish';
  if (l.includes('우승') || l.includes('상금') || l.includes('승리') || l.includes('리워드')) return 'reward';
  if (delta < 0 || l.includes('구매') || l.includes('결제') || l.includes('스타일') || l.includes('차량')) return 'shop';
  return 'other';
}

let recaptchaVerifier: RecaptchaVerifier | null = null;
let pendingPhoneConfirmation: ConfirmationResult | null = null;

export function toKoreanE164(rawDigits: string): string {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (/^01[016789]\d{7,8}$/.test(digits)) {
    return `+82${digits.slice(1)}`;
  }
  if (/^821[016789]\d{7,8}$/.test(digits)) {
    return `+${digits}`;
  }
  return `+82${digits}`;
}

export function maskKoreanPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('82') && local.length >= 11) {
    local = `0${local.slice(2)}`;
  }
  if (local.length === 11) return `${local.slice(0, 3)}-****-${local.slice(7)}`;
  if (local.length === 10) return `${local.slice(0, 3)}-***-${local.slice(6)}`;
  return '본인인증 완료';
}

export function clearPhoneAuthSession(): void {
  pendingPhoneConfirmation = null;
  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch {
      /* ignore */
    }
    recaptchaVerifier = null;
  }
  const container = document.getElementById('firebase-recaptcha-container');
  if (container) container.innerHTML = '';
}

function getOrCreateRecaptcha(containerId = 'firebase-recaptcha-container'): RecaptchaVerifier {
  if (recaptchaVerifier) return recaptchaVerifier;
  const el = document.getElementById(containerId);
  if (!el) {
    throw new Error('reCAPTCHA container missing');
  }
  el.innerHTML = '';
  auth.languageCode = 'ko';
  recaptchaVerifier = new RecaptchaVerifier(auth, el, {
    size: 'invisible',
  });
  return recaptchaVerifier;
}

export async function sendFirebasePhoneOtp(rawDigits: string): Promise<void> {
  const phoneE164 = toKoreanE164(rawDigits);
  clearPhoneAuthSession();
  const verifier = getOrCreateRecaptcha();
  try {
    pendingPhoneConfirmation = await signInWithPhoneNumber(auth, phoneE164, verifier);
  } catch (err) {
    clearPhoneAuthSession();
    throw err;
  }
}

export async function verifyFirebasePhoneOtp(code: string): Promise<User> {
  if (!pendingPhoneConfirmation) {
    throw new Error('auth/missing-verification-id');
  }
  const cred = await pendingPhoneConfirmation.confirm(code.trim());
  pendingPhoneConfirmation = null;
  clearPhoneAuthSession();
  return cred.user;
}

export function formatPhoneAuthError(err: unknown): string {
  const code =
    (err as { code?: string; message?: string } | null)?.code ||
    (err instanceof Error ? err.message : '');
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Firebase 콘솔에서 [전화(Phone) 로그인]을 먼저 활성화해야 SMS 인증을 사용할 수 있습니다.';
    case 'auth/unauthorized-domain':
      return 'Firebase 콘솔의 [승인된 도메인]에 현재 웹사이트 주소를 추가해주세요.';
    case 'auth/invalid-phone-number':
      return '올바른 휴대폰 번호 형식(예: 010-1234-5678)으로 입력해주세요.';
    case 'auth/invalid-verification-code':
      return '인증번호가 일치하지 않습니다. 문자로 받은 6자리 숫자를 다시 확인해주세요.';
    case 'auth/code-expired':
      return '인증번호가 만료되었습니다. [인증번호] 버튼을 눌러 다시 받아주세요.';
    case 'auth/too-many-requests':
      return '잠시 동안 요청 횟수가 너무 많습니다. 몇 분 후 다시 시도해주세요.';
    case 'auth/quota-exceeded':
      return '일일 SMS 발송 한도에 도달했습니다. 잠시 후 다시 시도하거나 Google 로그인을 이용해주세요.';
    case 'auth/missing-verification-id':
      return '먼저 [인증번호] 버튼을 눌러 SMS 인증번호를 받아주세요.';
    case 'auth/captcha-check-failed':
      return '보안 확인(reCAPTCHA)에 실패했습니다. 페이지를 새로고침 후 다시 시도해주세요.';
    default:
      return '휴대폰 SMS 인증 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

export async function loadCloudAccount(userId: string): Promise<{
  exists: boolean;
  publicProfileExists: boolean;
  snapshot: CloudAccountSnapshot | null;
  friendDocIds: string[];
}> {
  if (!VALID_ID_RE.test(userId)) {
    return { exists: false, publicProfileExists: false, snapshot: null, friendDocIds: [] };
  }

  const userPath = `users/${userId}`;
  const publicPath = `publicProfiles/${userId}`;
  const friendsPath = `users/${userId}/friends`;
  const txPath = `users/${userId}/transactions`;

  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let publicProfileExists = false;
  try {
    const pubSnap = await getDoc(doc(db, 'publicProfiles', userId));
    publicProfileExists = pubSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, publicPath);
  }

  if (!userSnap.exists()) {
    return { exists: false, publicProfileExists, snapshot: null, friendDocIds: [] };
  }

  const data = userSnap.data() as Record<string, unknown>;

  const friends: UserProfile[] = [];
  const friendDocIds: string[] = [];
  try {
    const fq = query(
      collection(db, 'users', userId, 'friends'),
      where('ownerId', '==', userId),
      limit(50)
    );
    const fSnap = await getDocs(fq);
    fSnap.forEach((docSnap) => {
      friendDocIds.push(docSnap.id);
      const fd = docSnap.data() as Record<string, unknown>;
      friends.push({
        uid: clampRequiredString(fd.friendUid, 1, 32, '#00000'),
        name: clampRequiredString(fd.name, 1, 24, '친구'),
        age: clampInt(fd.age, 19, 80, 25),
        gender: normalizeGender(fd.gender),
        mbti: clampString(fd.mbti, 8, 'ENFP'),
        ideal: clampString(fd.ideal, 60, ''),
        interest: clampString(fd.interest, 80, ''),
        status: '',
        oneLiner: clampString(fd.oneLiner, 80, ''),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, friendsPath);
  }

  const history: { at: number; delta: number; label: string }[] = [];
  try {
    const tq = query(
      collection(db, 'users', userId, 'transactions'),
      where('ownerId', '==', userId),
      limit(30)
    );
    const tSnap = await getDocs(tq);
    tSnap.forEach((docSnap) => {
      const td = docSnap.data() as Record<string, unknown>;
      history.push({
        at: timestampToMs(td.createdAt),
        delta: typeof td.delta === 'number' ? td.delta : 0,
        label: clampRequiredString(td.label, 1, 100, '코인 변동'),
      });
    });
    history.sort((a, b) => b.at - a.at);
    if (history.length > 30) history.length = 30;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, txPath);
  }

  const rawWallet = (data.wallet as Partial<CoinWalletState> | undefined) || {};
  const walletClean = sanitizeWalletForCloud(rawWallet);
  const wallet: CoinWalletState = {
    ...walletClean,
    history,
  };

  const profile: UserProfile = {
    uid: sanitizeGameUid(data.gameUid),
    name: clampRequiredString(data.nickname, 1, 24, '유저'),
    age: clampInt(data.age, 19, 80, 25),
    gender: normalizeGender(data.gender),
    mbti: clampRequiredString(data.mbti, 2, 8, 'ENFP'),
    ideal: clampString(data.ideal, 60, ''),
    interest: clampString(data.interest, 80, ''),
    status: clampString(data.status, 60, ''),
    address: clampString(data.address, 40, ''),
    oneLiner: clampString(data.oneLiner, 80, ''),
  };

  return {
    exists: true,
    publicProfileExists,
    friendDocIds,
    snapshot: {
      profile,
      style: sanitizeStyle(data.style as Partial<PlayerStyle> | undefined),
      unlocked: sanitizeStringList(data.unlocked, 160, 64),
      ownedPasses: sanitizeOwnedPasses(data.ownedPasses as Record<string, number> | undefined),
      blockedUsers: sanitizeStringList(data.blockedUsers, 100, 64),
      wallet,
      friends,
      email: clampString(data.email, 120, ''),
    },
  };
}

export async function saveCloudAccount(
  userId: string,
  input: CloudAccountWriteInput,
  flags: { isNewUserDoc: boolean; isNewPublicDoc: boolean }
): Promise<void> {
  if (!VALID_ID_RE.test(userId)) return;

  const userPath = `users/${userId}`;
  const publicPath = `publicProfiles/${userId}`;
  const userRef = doc(db, 'users', userId);
  const publicRef = doc(db, 'publicProfiles', userId);

  const authEmail = clampString(auth.currentUser?.email || '', 120, '');
  const safeEmail = input.email && input.email === authEmail ? authEmail : authEmail;

  const mutableAccountFields = {
    gameUid: sanitizeGameUid(input.profile.uid),
    nickname: clampRequiredString(input.profile.name, 1, 24, '유저'),
    age: clampInt(input.profile.age, 19, 80, 25),
    gender: normalizeGender(input.profile.gender),
    mbti: clampRequiredString(input.profile.mbti, 2, 8, 'ENFP'),
    ideal: clampString(input.profile.ideal, 60, ''),
    interest: clampString(input.profile.interest, 80, ''),
    status: clampString(input.profile.status, 60, ''),
    address: clampString(input.profile.address, 40, ''),
    oneLiner: clampString(input.profile.oneLiner, 80, ''),
    email: safeEmail,
    style: sanitizeStyle(input.style),
    unlocked: sanitizeStringList(input.unlocked, 160, 64),
    ownedPasses: sanitizeOwnedPasses(input.ownedPasses),
    blockedUsers: sanitizeStringList(input.blockedUsers, 100, 64),
    wallet: sanitizeWalletForCloud(input.wallet),
    updatedAt: serverTimestamp(),
  };

  try {
    if (flags.isNewUserDoc) {
      await setDoc(userRef, {
        ownerId: userId,
        ...mutableAccountFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, mutableAccountFields);
    }
  } catch (err) {
    handleFirestoreError(err, flags.isNewUserDoc ? OperationType.CREATE : OperationType.UPDATE, userPath);
  }

  const mutablePublicFields = {
    gameUid: mutableAccountFields.gameUid,
    nickname: mutableAccountFields.nickname,
    gender: mutableAccountFields.gender,
    mbti: mutableAccountFields.mbti,
    oneLiner: mutableAccountFields.oneLiner,
    updatedAt: serverTimestamp(),
  };

  try {
    if (flags.isNewPublicDoc) {
      await setDoc(publicRef, {
        ownerId: userId,
        ...mutablePublicFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, mutablePublicFields);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      flags.isNewPublicDoc ? OperationType.CREATE : OperationType.UPDATE,
      publicPath
    );
  }
}

export async function syncCloudFriends(
  userId: string,
  friends: UserProfile[],
  knownDocIds: Set<string>
): Promise<Set<string>> {
  if (!VALID_ID_RE.test(userId)) return knownDocIds;

  const nextDocIds = new Set<string>();
  const capped = friends.slice(0, 50);

  for (const fr of capped) {
    if (!fr?.uid) continue;
    const docId = toFriendDocId(fr.uid);
    nextDocIds.add(docId);
    const friendPath = `users/${userId}/friends/${docId}`;
    const ref = doc(db, 'users', userId, 'friends', docId);
    const isExisting = knownDocIds.has(docId);

    const mutableFields = {
      friendUid: clampRequiredString(fr.uid, 1, 32, '#00000'),
      name: clampRequiredString(fr.name, 1, 24, '친구'),
      age: clampInt(fr.age, 19, 80, 25),
      gender: normalizeGender(fr.gender),
      mbti: clampString(fr.mbti, 8, ''),
      ideal: clampString(fr.ideal, 60, ''),
      interest: clampString(fr.interest, 80, ''),
      oneLiner: clampString(fr.oneLiner, 80, ''),
      updatedAt: serverTimestamp(),
    };

    try {
      if (isExisting) {
        await updateDoc(ref, mutableFields);
      } else {
        await setDoc(ref, {
          ownerId: userId,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, isExisting ? OperationType.UPDATE : OperationType.CREATE, friendPath);
    }
  }

  for (const oldId of knownDocIds) {
    if (!nextDocIds.has(oldId) && VALID_ID_RE.test(oldId)) {
      const friendPath = `users/${userId}/friends/${oldId}`;
      try {
        await deleteDoc(doc(db, 'users', userId, 'friends', oldId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, friendPath);
      }
    }
  }

  return nextDocIds;
}

export async function appendCloudCoinTransaction(
  userId: string,
  delta: number,
  balanceAfter: number,
  label: string,
  category?: CoinTxCategory
): Promise<void> {
  if (!VALID_ID_RE.test(userId)) return;
  const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const txPath = `users/${userId}/transactions/${txId}`;
  const cat = category || classifyCoinCategory(label, delta);

  try {
    await setDoc(doc(db, 'users', userId, 'transactions', txId), {
      ownerId: userId,
      delta: clampInt(delta, -5000000, 3500000, 0),
      balanceAfter: clampInt(balanceAfter, 0, 1000000000, 0),
      label: clampRequiredString(label, 1, 100, '코인 변동'),
      category: cat,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, txPath);
  }
}

const ALLOWED_REPORT_REASONS = new Set([
  '욕설 / 비하 표현',
  '부적절한 만남 유도',
  '도배 / 스팸',
  '기타 불쾌한 행위',
]);

export async function submitUserReport(
  userId: string,
  reporterGameUid: string,
  targetName: string,
  reason: string,
  detail: string
): Promise<void> {
  if (!VALID_ID_RE.test(userId)) return;
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const reportPath = `reports/${reportId}`;
  const safeReason = ALLOWED_REPORT_REASONS.has(reason) ? reason : '기타 불쾌한 행위';

  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId: userId,
      reporterGameUid: clampString(reporterGameUid, 16, ''),
      targetName: clampRequiredString(targetName, 1, 24, '알수없음'),
      reason: safeReason,
      detail: clampString(detail, 400, ''),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, reportPath);
  }
}
