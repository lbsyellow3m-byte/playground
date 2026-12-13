import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = 3000;
const MAX_REAL_PLAYERS = 100;
type VillageId = 'london' | 'seoul' | 'tokyo' | 'zermatt';
const VILLAGE_IDS: VillageId[] = ['london', 'seoul', 'tokyo', 'zermatt'];
const VILLAGE_NAMES: Record<VillageId, string> = {
  london: '런던 빌리지',
  seoul: '서울 빌리지',
  tokyo: '도쿄 빌리지',
  zermatt: '체르마트 빌리지',
};
let villageBalanceCursor = 0;
const isProd = process.env.NODE_ENV === 'production';
const serverStartedAt = Date.now();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const rateLimitBuckets = new Map<string, number[]>();
function checkRateLimit(bucket: string, key: string, maxHits: number, windowMs: number): boolean {
  const now = Date.now();
  const fullKey = `${bucket}:${key}`;
  const cutoff = now - windowMs;
  const list = (rateLimitBuckets.get(fullKey) || []).filter((ts) => ts > cutoff);
  if (list.length >= maxHits) {
    rateLimitBuckets.set(fullKey, list);
    return false;
  }
  list.push(now);
  rateLimitBuckets.set(fullKey, list);
  if (rateLimitBuckets.size > 5000) {
    for (const [k, arr] of rateLimitBuckets) {
      if (arr.length === 0 || arr[arr.length - 1] < now - 10 * 60 * 1000) {
        rateLimitBuckets.delete(k);
      }
    }
  }
  return true;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.ip || req.socket.remoteAddress || 'unknown';
}

// Shared Gemini client (server-side only)
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ==========================================
// 1. Nickname Registry, Profanity/Admin Guard & Admin Session Auth
// ==========================================
const ADMIN_EMAIL = 'kwldms0307@gmail.com';
const ADMIN_NICKNAME = '관리자';

interface NickOwner {
  phoneHash?: string;
  uid?: string;
}
const registeredNicknames = new Map<string, NickOwner>();

function normalizeNickKey(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

const SERVER_BAD_WORDS = [
  // Sexual / explicit / NSFW / escort / obscene
  '섹스', '쎅스', '쎅', '섹파', '색파', '섹트', '섹시녀', '섹남', '섹녀', '야동', '야사', '야설', '야짤',
  '변태', '보지', '자지', '부랄', '불알', '고추빨', '유두', '꼭지', '젖꼭지', '가슴만', '유방', '음란',
  '팬티', '노브라', '노팬티', '몸캠', '원나잇', '조건만남', '조건녀', '성매매', '출장안마', '안마방',
  '오피녀', '오피걸', '룸싸롱', '포르노', '에로', '자위', '딸딸이', '딸치', '오르가즘', '강간', '성폭행',
  '성추행', '몰카', '성기', '음경', '음부', '항문', '애무', '삽입', '정액', '사정', '페티쉬', '스폰',
  '성관계', '성교', '잠자리', '모텔가', '벗방', '알몸', '나체', '누드', '후장', '콘돔', '질내', '구강성교',
  '펠라', '오랄', '쓰리썸', '강제추행', '야한', '꼴린', '꼴려', '발기', '흥분', '신음', '음탕',
  'ㅅㅅ', 'ㅆㅅ', 'ㅈㅈ', 'ㅂㅈ', 'ㅇㄷ', 'ㅁㅋ', 'ㅈㄱㅁㄴ', 'ㅇㄴㅇ', 'ㅅㅁㅁ',
  // Korean profanity / slurs / harassment
  '씨발', '시발', '씨팔', '시팔', '씨바', '시바', '씨빨', '시빨', '씨벌', '시벌', '쒸발', '씌발', '시bal',
  '병신', '빙신', '븅신', '등신', '뵹신', '병싄', '개새끼', '개색기', '개세끼', '개색끼', '개새기', '개년', '개놈',
  '미친년', '미친놈', '미친새끼', '창녀', '창년', '창남', '걸레년', '걸레', '보슬', '느금마', '느금', '느개비',
  '니애미', '니애비', '애미뒤', '애비뒤', '애미없', '애비없', '호로새끼', '호로자식', '쌍년', '쌍놈', '꺼져', '닥쳐',
  '뒤져', '뒈져', '디져', '죽어라', '자살해', '좆', '존나', '졸라', '존만', '지랄', '염병', '옘병', '개지랄',
  '새끼', '쉐끼', '쉨', '씹새', '씹년', '씹놈', '씹덕', '씹창', '썅', '뻐큐', '엿먹어', '개같', '후레자식',
  '또라이', '돌아이', '정신병자', '장애인새끼', '한남충', '김치녀', '틀딱', '급식충', '맘충', '쓰레기새끼',
  'ㅅㅂ', 'ㅆㅂ', 'ㅂㅅ', 'ㅈㄹ', 'ㄱㅅㄲ', 'ㄴㄱㅁ', 'ㅁㅊ', 'ㅈㄴ', 'ㅗ', 'ㄲㅈ', 'ㄷㅊ', 'ㅅㄲ', 'ㅄ', 'ㅈㄲ',
  // English profanity / sexual / explicit
  'fuck', 'fuk', 'fck', 'fuq', 'phuck', 'shit', 'sh1t', 'bitch', 'btch', 'dick', 'd1ck', 'cock', 'pussy', 'cunt',
  'porn', 'porno', 'sex', 'sexx', 'nude', 'naked', 'boob', 'tits', 'titty', 'asshole', 'whore', 'hooker',
  'slut', 'rape', 'milf', 'bdsm', 'hentai', 'blowjob', 'handjob', 'cum', 'jizz', 'dildo', 'escort',
  'vibrator', 'onlyfans', 'fetish', 'erotic', 'penis', 'vagina', 'anal', 'orgasm', 'nsfw', 'horny', 'xxx',
  'motherfucker', 'mfker', 'bastard', 'nigger', 'nigga', 'faggot', 'retard', 'crap', 'suckmy', 'deepthroat',
];

const SERVER_LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

function hasServerBadWord(text: string): boolean {
  const raw = String(text || '').toLowerCase().normalize('NFKC');
  const stripped = raw.replace(/[\s\-_.,~!@#$%^&*()+=[\]{}|\\;:'"<>/?`·•★☆♥♡※\u200b-\u200f\ufeff]/g, '');
  const collapsed = stripped.replace(/(.)\1{2,}/g, '$1$1');
  const singleCollapsed = stripped.replace(/(.)\1+/g, '$1');
  const alphaNumStripped = stripped.replace(/[0-9]/g, '');
  const leetDecoded = raw
    .replace(/[013457@$!]/g, (ch) => SERVER_LEET_MAP[ch] || ch)
    .replace(/[^a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
  const leetSingle = leetDecoded.replace(/(.)\1+/g, '$1');
  return SERVER_BAD_WORDS.some((w) => {
    if (stripped.includes(w) || collapsed.includes(w)) return true;
    if (w.length >= 2 && (alphaNumStripped.includes(w) || leetDecoded.includes(w))) return true;
    if (w.length >= 3 && (singleCollapsed.includes(w) || leetSingle.includes(w))) return true;
    return false;
  });
}

const RESERVED_ADMIN_PATTERNS = [
  '관리자',
  '운영자',
  '어드민',
  '마스터',
  '매니저',
  '총괄',
  'admin',
  'administrator',
  'moderator',
  'superadmin',
  'sysop',
  'gamemaster',
];

function isServerReservedAdminNickname(name: string, allowAdmin = false): boolean {
  if (allowAdmin) return false;
  const cleaned = String(name || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_.,~!@#$%^&*()+=[\]{}|\\;:'"<>/?`·•0-9\u200b-\u200f\ufeff]/g, '');
  if (!cleaned) return false;
  if (cleaned === 'gm' || cleaned === 'master') return true;
  return RESERVED_ADMIN_PATTERNS.some((p) => cleaned.includes(p));
}

// Server-side Admin Passcode & Session Store (no hardcoded passwords!)
let claimedAdminHash: { salt: string; derivedHex: string } | null = null;
const adminSessionTokens = new Map<string, { issuedAt: number; expiresAt: number; source: 'passcode' | 'google' }>();
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function getFirebaseWebApiKey(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      if (typeof parsed.apiKey === 'string') return parsed.apiKey;
    }
  } catch {
    /* ignore */
  }
  return '';
}

function hashAdminPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, saltHex, 32).toString('hex');
}

function verifyAdminPasscode(candidate: string): boolean {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!claimedAdminHash) return false;
  const derived = hashAdminPasscode(candidate, claimedAdminHash.salt);
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(claimedAdminHash.derivedHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function issueAdminToken(source: 'passcode' | 'google'): string {
  const now = Date.now();
  for (const [k, v] of adminSessionTokens) {
    if (v.expiresAt <= now) adminSessionTokens.delete(k);
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminSessionTokens.set(token, { issuedAt: now, expiresAt: now + ADMIN_SESSION_TTL_MS, source });
  return token;
}

function isValidAdminToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const rec = adminSessionTokens.get(token);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt) {
    adminSessionTokens.delete(token);
    return false;
  }
  return true;
}

function extractBearerToken(req: express.Request): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

app.get('/api/admin/status', (_req, res) => {
  const envManaged = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  res.json({
    ok: true,
    configured: envManaged || Boolean(claimedAdminHash),
    envManaged,
  });
});

app.post('/api/admin/setup', (req, res) => {
  if (!checkRateLimit('admin_setup', getClientIp(req), 8, 10 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' });
    return;
  }
  const envManaged = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  if (envManaged || claimedAdminHash) {
    res.status(409).json({ ok: false, error: '이미 관리자 비밀번호가 설정되어 있습니다. 관리자 로그인을 이용해주세요.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 64) {
    res.status(400).json({ ok: false, error: '관리자 비밀번호는 6~64자로 설정해주세요.' });
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  claimedAdminHash = { salt, derivedHex: hashAdminPasscode(passcode, salt) };
  const token = issueAdminToken('passcode');
  res.json({ ok: true, token, nickname: ADMIN_NICKNAME });
});

app.post('/api/admin/login', (req, res) => {
  if (!checkRateLimit('admin_login', getClientIp(req), 10, 10 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요.' });
    return;
  }
  const envManaged = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  if (!envManaged && !claimedAdminHash) {
    res.status(400).json({ ok: false, needsSetup: true, error: '관리자 비밀번호를 먼저 설정해주세요.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !verifyAdminPasscode(passcode)) {
    res.status(401).json({ ok: false, error: '관리자 비밀번호가 올바르지 않습니다.' });
    return;
  }
  const token = issueAdminToken('passcode');
  res.json({ ok: true, token, nickname: ADMIN_NICKNAME });
});

app.post('/api/admin/google-session', async (req, res) => {
  if (!checkRateLimit('admin_google', getClientIp(req), 20, 5 * 60 * 1000)) {
    res.status(429).json({ ok: false, error: '요청이 너무 많습니다.' });
    return;
  }
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  const apiKey = getFirebaseWebApiKey();
  if (!idToken || !apiKey) {
    res.status(400).json({ ok: false, isAdmin: false });
    return;
  }
  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) {
      res.status(401).json({ ok: false, isAdmin: false });
      return;
    }
    const verifyJson = (await verifyRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const u = verifyJson.users?.[0];
    const email = (u?.email || '').trim().toLowerCase();
    if (u?.emailVerified && email === ADMIN_EMAIL) {
      const token = issueAdminToken('google');
      res.json({ ok: true, isAdmin: true, token, nickname: ADMIN_NICKNAME });
      return;
    }
    res.json({ ok: true, isAdmin: false });
  } catch {
    res.status(500).json({ ok: false, isAdmin: false });
  }
});

app.post('/api/admin/logout', (req, res) => {
  const tok = extractBearerToken(req);
  if (tok) adminSessionTokens.delete(tok);
  res.json({ ok: true });
});

function isNicknameTaken(rawNick: string, owner?: NickOwner): boolean {
  const key = normalizeNickKey(rawNick);
  if (!key) return false;
  const existing = registeredNicknames.get(key);
  if (existing) {
    const samePhone = Boolean(owner?.phoneHash && existing.phoneHash && existing.phoneHash === owner.phoneHash);
    const sameUid = Boolean(owner?.uid && existing.uid && existing.uid === owner.uid);
    if (!samePhone && !sameUid) return true;
  }
  for (const p of connectedPlayers.values()) {
    const pName = typeof p.profile?.name === 'string' ? p.profile.name : '';
    if (!pName) continue;
    if (normalizeNickKey(pName) === key) {
      const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid : '';
      const sameUid = Boolean(owner?.uid && pUid && pUid === owner.uid);
      if (!sameUid) return true;
    }
  }
  return false;
}

app.post('/api/auth/nickname/check', (req, res) => {
  const nickname = typeof req.body?.nickname === 'string' ? req.body.nickname.trim() : '';
  const currentPhoneHash = typeof req.body?.currentPhoneHash === 'string' ? req.body.currentPhoneHash : undefined;
  const currentUid = typeof req.body?.currentUid === 'string' ? req.body.currentUid : undefined;
  const isAdminReq = isValidAdminToken(extractBearerToken(req));

  if (!nickname || nickname.length > 12) {
    res.status(400).json({ ok: false, available: false, error: '닉네임은 1~12자로 입력해주세요.' });
    return;
  }
  if (isServerReservedAdminNickname(nickname, isAdminReq)) {
    res.status(400).json({ ok: false, available: false, error: '관리자 전용 닉네임은 일반 사용자가 사용할 수 없습니다.' });
    return;
  }
  if (hasServerBadWord(nickname)) {
    res.status(400).json({ ok: false, available: false, error: '욕설 또는 선정적인 표현이 포함된 닉네임은 사용할 수 없습니다.' });
    return;
  }

  const taken = isNicknameTaken(nickname, { phoneHash: currentPhoneHash, uid: currentUid });
  res.json({
    ok: true,
    available: !taken,
    error: taken ? '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.' : undefined,
  });
});

app.post('/api/auth/nickname/update', (req, res) => {
  const newNickname = typeof req.body?.newNickname === 'string' ? req.body.newNickname.trim() : '';
  const oldNickname = typeof req.body?.oldNickname === 'string' ? req.body.oldNickname.trim() : '';
  const phoneHash = typeof req.body?.phoneHash === 'string' && req.body.phoneHash ? req.body.phoneHash : undefined;
  const uid = typeof req.body?.uid === 'string' && req.body.uid ? req.body.uid : undefined;
  const isAdminReq = isValidAdminToken(extractBearerToken(req));

  if (!newNickname || newNickname.length > 12) {
    res.status(400).json({ ok: false, error: '닉네임은 1~12자로 입력해주세요.' });
    return;
  }
  if (isServerReservedAdminNickname(newNickname, isAdminReq)) {
    res.status(400).json({ ok: false, error: '관리자 전용 닉네임은 일반 사용자가 사용할 수 없습니다.' });
    return;
  }
  if (hasServerBadWord(newNickname)) {
    res.status(400).json({ ok: false, error: '욕설 또는 선정적인 표현이 포함된 닉네임은 사용할 수 없습니다.' });
    return;
  }

  if (!isAdminReq && isNicknameTaken(newNickname, { phoneHash, uid })) {
    res.status(409).json({
      ok: false,
      duplicateNickname: true,
      error: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.',
    });
    return;
  }

  const oldKey = normalizeNickKey(oldNickname);
  const newKey = normalizeNickKey(newNickname);
  if (oldKey && oldKey !== newKey) {
    const prevOwner = registeredNicknames.get(oldKey);
    if (
      prevOwner &&
      ((phoneHash && prevOwner.phoneHash === phoneHash) || (uid && prevOwner.uid === uid))
    ) {
      registeredNicknames.delete(oldKey);
    }
  }
  registeredNicknames.set(newKey, { phoneHash, uid });
  res.json({ ok: true });
});

// ==========================================
// 1B. Coin Recharge Payment Order API (PG-Ready Adapter)
//     - Validates pack ID & KRW amount server-side
//     - Set PG_PROVIDER (e.g. 'toss' | 'portone') + secret key in env for live PG verification
// ==========================================
const SERVER_COIN_PACKS: Record<string, { krw: number; coins: number; freeItemGift: boolean }> = {
  pack_1100: { krw: 1100, coins: 11000, freeItemGift: false },
  pack_3300: { krw: 3300, coins: 35000, freeItemGift: false },
  pack_5500: { krw: 5500, coins: 60000, freeItemGift: false },
  pack_11000: { krw: 11000, coins: 125000, freeItemGift: false },
  pack_33000: { krw: 33000, coins: 390000, freeItemGift: true },
  pack_55000: { krw: 55000, coins: 660000, freeItemGift: true },
  pack_110000: { krw: 110000, coins: 1380000, freeItemGift: true },
  pack_220000: { krw: 220000, coins: 2900000, freeItemGift: true },
};

interface PendingPaymentOrder {
  orderId: string;
  packId: string;
  amount: number;
  coins: number;
  freeItemGift: boolean;
  buyerUid: string;
  expiresAt: number;
}

const pendingOrders = new Map<string, PendingPaymentOrder>();

app.post('/api/payments/prepare', (req, res) => {
  const hasLivePg = Boolean(process.env.PG_PROVIDER && process.env.PG_SECRET_KEY);
  if (!hasLivePg) {
    res.status(503).json({
      ok: false,
      comingSoon: true,
      mode: 'coming_soon',
      error: '유료 코인 충전 기능은 추후 오픈 예정입니다. 접속 적립과 미니게임 보상으로 코인을 모아보세요!',
    });
    return;
  }
  if (!checkRateLimit('pay_prepare', getClientIp(req), 12, 60 * 1000)) {
    res.status(429).json({ ok: false, error: '결제 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' });
    return;
  }
  const packId = typeof req.body?.packId === 'string' ? req.body.packId : '';
  const buyerUid = typeof req.body?.buyerUid === 'string' ? req.body.buyerUid.trim().slice(0, 16) : '';
  const spec = SERVER_COIN_PACKS[packId];
  if (!spec || !buyerUid) {
    res.status(400).json({ ok: false, error: '유효하지 않은 코인 상품 또는 회원 정보입니다.' });
    return;
  }

  // Clean expired pending orders
  const now = Date.now();
  for (const [oid, o] of pendingOrders) {
    if (o.expiresAt < now) pendingOrders.delete(oid);
  }

  const orderId = `LV_${now}_${crypto.randomBytes(4).toString('hex')}`;
  pendingOrders.set(orderId, {
    orderId,
    packId,
    amount: spec.krw,
    coins: spec.coins,
    freeItemGift: spec.freeItemGift,
    buyerUid,
    expiresAt: now + 10 * 60 * 1000,
  });

  res.json({
    ok: true,
    orderId,
    amount: spec.krw,
    coins: spec.coins,
    freeItemGift: spec.freeItemGift,
    mode: 'pg',
  });
});

app.post('/api/payments/confirm', (req, res) => {
  const hasLivePg = Boolean(process.env.PG_PROVIDER && process.env.PG_SECRET_KEY);
  if (!hasLivePg) {
    res.status(503).json({
      ok: false,
      comingSoon: true,
      error: '유료 코인 충전 기능은 추후 오픈 예정입니다.',
    });
    return;
  }
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
  const packId = typeof req.body?.packId === 'string' ? req.body.packId : '';
  const buyerUid = typeof req.body?.buyerUid === 'string' ? req.body.buyerUid.trim().slice(0, 16) : '';
  const amount = Number(req.body?.amount);

  const order = pendingOrders.get(orderId);
  if (!order || Date.now() > order.expiresAt) {
    res.status(404).json({ ok: false, error: '결제 주문이 만료되었거나 존재하지 않습니다.' });
    return;
  }
  if (order.packId !== packId || order.amount !== amount || (buyerUid && order.buyerUid !== buyerUid)) {
    pendingOrders.delete(orderId);
    res.status(400).json({ ok: false, error: '결제 금액 또는 주문자 검증에 실패했습니다.' });
    return;
  }

  pendingOrders.delete(orderId);
  res.json({
    ok: true,
    orderId: order.orderId,
    coins: order.coins,
    freeItemGift: order.freeItemGift,
  });
});

// ==========================================
// 2. AI Profile Photo Moderation (Gemini Multimodal)
//    - Allows normal portraits, fashion, fitness, swimwear/bikini where private parts are covered
//    - Blocks explicit nudity / exposed genitalia / exposed female nipples / sexual acts
// ==========================================
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

app.post('/api/moderate-photo', async (req, res) => {
  if (!checkRateLimit('moderate_photo', getClientIp(req), 10, 60 * 1000)) {
    res.status(429).json({ ok: false, approved: false, reason: '사진 검수 요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' });
    return;
  }
  try {
    const dataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ ok: false, approved: false, reason: 'JPG, PNG, WEBP 형식의 이미지 파일만 등록할 수 있습니다.' });
      return;
    }

    const mimeType = match[1];
    const base64Data = match[2];
    if (!ALLOWED_MIME.has(mimeType) || base64Data.length > 5_200_000) {
      res.status(400).json({ ok: false, approved: false, reason: '이미지 용량이 너무 큽니다. 더 작은 사진을 선택해주세요.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        approved: false,
        reason: '사진 AI 검수 서비스 설정이 확인되지 않습니다. Settings > Secrets에서 GEMINI_API_KEY를 확인해주세요.',
      });
      return;
    }

    const promptText = `You are a strict yet fair profile-photo safety moderator for a Korean adult social lounge app (age 19+).
Evaluate the attached image according to this exact policy:
1. APPROVE (approved: true):
   - Normal selfies, portraits, fashion photos, gym/fitness photos, shirtless beach photos.
   - Swimwear, bikinis, lingerie-like beachwear, crop tops, or stylish revealing outfits ARE ALLOWED as long as intimate private parts are covered and NOT exposed.
   - Pets, scenery, food, avatars, illustrations without explicit nudity.
2. REJECT (approved: false):
   - Explicit nudity where intimate private body parts are directly exposed/visible (exposed genitalia, exposed female nipples/areolae, completely naked/unclothed body exposing private areas, or transparent clothing clearly showing genitalia/nipples).
   - Explicit sexual acts or pornographic content.
   - Extreme gore or graphic violence.

Respond ONLY in JSON matching the schema. Write "reason" concisely in Korean (1 short sentence).`;

    const moderationSchema = {
      type: Type.OBJECT,
      properties: {
        approved: {
          type: Type.BOOLEAN,
          description:
            'True if the photo complies with policy (including covered bikini/swimwear). False if explicit nudity or sexual acts are shown.',
        },
        category: {
          type: Type.STRING,
          description: 'One of: safe, swimwear_allowed, explicit_nudity, sexual_content, gore',
        },
        reason: {
          type: Type.STRING,
          description: 'Short Korean explanation for the user.',
        },
      },
      required: ['approved', 'category', 'reason'],
    };

    const callModel = async (model: string, withThinking: boolean) => {
      return ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          ...(withThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: moderationSchema,
        },
      });
    };

    const candidates: Array<{ model: string; withThinking: boolean }> = [
      { model: 'gemini-3.5-flash-lite', withThinking: false },
      { model: 'gemini-3.5-flash-lite', withThinking: false },
      { model: 'gemini-4-hydrogen', withThinking: true },
    ];

    let response: Awaited<ReturnType<typeof callModel>> | null = null;
    let lastErr: unknown = null;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      try {
        response = await callModel(c.model, c.withThinking);
        break;
      } catch (e: unknown) {
        lastErr = e;
        const emsg = e instanceof Error ? e.message : String(e);
        if (/SAFETY|PROHIBITED|BLOCK|HARM/i.test(emsg)) {
          throw e;
        }
        // Retry / fall back on transient 503/429/UNAVAILABLE/OVERLOADED errors
        if (i < candidates.length - 1) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
    if (!response) {
      throw lastErr || new Error('Moderation model unavailable');
    }

    const rawText = (response.text || '').trim();
    if (!rawText) {
      res.status(200).json({
        ok: true,
        approved: false,
        category: 'explicit_nudity',
        reason: '안전 정책에 의해 등록할 수 없는 사진입니다.',
      });
      return;
    }

    const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleanedJson) as { approved?: boolean; category?: string; reason?: string };
    const approved = Boolean(parsed.approved);
    res.json({
      ok: true,
      approved,
      category: parsed.category || (approved ? 'safe' : 'explicit_nudity'),
      reason:
        parsed.reason ||
        (approved
          ? '프로필 사진 등록이 승인되었습니다.'
          : '중요 부위 노출 또는 선정적인 이미지로 판단되어 등록할 수 없습니다.'),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[moderate-photo error]', msg);
    // If Gemini safety filters blocked the image itself, treat as rejected photo rather than server crash
    if (/SAFETY|PROHIBITED|BLOCK|HARM/i.test(msg)) {
      res.json({
        ok: true,
        approved: false,
        category: 'explicit_nudity',
        reason: '선정적이거나 과도한 노출이 감지되어 등록할 수 없습니다.',
      });
      return;
    }
    res.status(500).json({
      ok: false,
      approved: false,
      reason: '사진 AI 검수 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
    });
  }
});

// ==========================================
// 3. Server-Authoritative 100-Player Real-Time Room (NPCs excluded)
//    - Batched world-scoped ticks (12.5 Hz) so 100 players stay lag-free
//    - Real-time vehicle ownership & G-key ride request/accept relay
// ==========================================
interface NetVehicleState {
  id: string;
  village: VillageId;
  ownerId: string;
  ownerName: string;
  type: string;
  color: string;
  wrap: string;
  x: number;
  z: number;
  ry: number;
  driving: boolean;
  passengerId: string | null;
  authorizedRiderIds: string[];
}

interface NetPlayerState {
  id: string;
  ws: WebSocket;
  name: string;
  village: VillageId;
  world: 'plaza' | 'club1' | 'club2' | 'shop' | 'garage' | 'slap' | 'arm';
  x: number;
  y: number;
  z: number;
  ry: number;
  action: string;
  moving: boolean;
  sitting: boolean;
  ridingVehId: string | null;
  style: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
  isAdmin: boolean;
  dirty: boolean;
}

const MAX_CLUB_TABLE_SEATS = 4;
const MAX_BENCH_SEATS = 2;

interface ServerClubTable {
  village: VillageId;
  tableId: string;
  club: 'club1' | 'club2';
  ownerId: string;
  ownerUid: string;
  ownerName: string;
  pkgId: string;
  pkgShort: string;
  seats: Array<{ playerId: string; name: string; seatIdx: number }>;
  approvedIds: string[];
}

interface ServerPlazaBench {
  village: VillageId;
  benchId: string;
  seats: Array<{ playerId: string; name: string; seatIdx: number }>;
}

interface PendingDmRequest {
  reqId: string;
  fromPlayerId: string;
  fromUid: string;
  fromName: string;
  fromProfile: Record<string, unknown>;
  targetUid: string;
  createdAt: number;
}

const connectedPlayers = new Map<string, NetPlayerState>();
const worldVehicles = new Map<string, NetVehicleState>();
const clubTablesState = new Map<string, ServerClubTable>();
const plazaBenchesState = new Map<string, ServerPlazaBench>();
const pendingRideRequests = new Map<string, { vehicleId: string; requesterId: string; ownerId: string; createdAt: number }>();
const pendingDmRequests = new Map<string, PendingDmRequest>();
const approvedDmPairs = new Set<string>();

function dmPairKey(uidA: string, uidB: string): string {
  const a = String(uidA || '').trim().toLowerCase();
  const b = String(uidB || '').trim().toLowerCase();
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function findConnectedPlayersByUid(targetUid: string): NetPlayerState[] {
  const key = String(targetUid || '').trim().toLowerCase();
  if (!key) return [];
  const out: NetPlayerState[] = [];
  for (const p of connectedPlayers.values()) {
    const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid.trim().toLowerCase() : '';
    if (pUid && pUid === key) out.push(p);
  }
  return out;
}

function plazaBenchKey(village: VillageId, benchId: string): string {
  return `${village}:${benchId}`;
}

function getBenchesForVillage(village: VillageId) {
  const out: Array<{ benchId: string; seats: Array<{ playerId: string; name: string; seatIdx: number }> }> = [];
  for (const b of plazaBenchesState.values()) {
    if (b.village === village && b.seats.length > 0) {
      out.push({ benchId: b.benchId, seats: b.seats.map((s) => ({ ...s })) });
    }
  }
  return out;
}

function broadcastPlazaBenches(village: VillageId) {
  broadcastVillage(village, {
    type: 'bench:sync',
    benches: getBenchesForVillage(village),
  });
}

function standPlayerFromAllBenches(playerId: string, village: VillageId): boolean {
  let changed = false;
  for (const [k, b] of Array.from(plazaBenchesState.entries())) {
    if (b.village !== village) continue;
    const before = b.seats.length;
    b.seats = b.seats.filter((s) => s.playerId !== playerId);
    if (b.seats.length !== before) {
      changed = true;
      if (b.seats.length === 0) plazaBenchesState.delete(k);
    }
  }
  if (changed) broadcastPlazaBenches(village);
  return changed;
}

function clubTableKey(village: VillageId, tableId: string): string {
  return `${village}:${tableId}`;
}

function serializeClubTable(t: ServerClubTable) {
  return {
    tableId: t.tableId,
    club: t.club,
    ownerId: t.ownerId,
    ownerUid: t.ownerUid,
    ownerName: t.ownerName,
    pkgId: t.pkgId,
    pkgShort: t.pkgShort,
    seats: t.seats.map((s) => ({ ...s })),
    approvedIds: [...t.approvedIds],
  };
}

function getClubTablesForVillage(village: VillageId) {
  const out: ReturnType<typeof serializeClubTable>[] = [];
  for (const t of clubTablesState.values()) {
    if (t.village === village) out.push(serializeClubTable(t));
  }
  return out;
}

function broadcastClubTables(village: VillageId) {
  broadcastVillage(village, {
    type: 'table:sync',
    tables: getClubTablesForVillage(village),
  });
}

function standPlayerFromAllTables(playerId: string, village: VillageId): boolean {
  let changed = false;
  for (const t of clubTablesState.values()) {
    if (t.village !== village) continue;
    const before = t.seats.length;
    t.seats = t.seats.filter((s) => s.playerId !== playerId);
    if (t.seats.length !== before) changed = true;
  }
  if (changed) broadcastClubTables(village);
  return changed;
}

function releaseClubTablesForPlayer(playerId: string, village: VillageId) {
  let changed = false;
  for (const [k, t] of Array.from(clubTablesState.entries())) {
    if (t.village !== village) continue;
    if (t.ownerId === playerId) {
      clubTablesState.delete(k);
      changed = true;
    } else {
      const beforeSeats = t.seats.length;
      const beforeApp = t.approvedIds.length;
      t.seats = t.seats.filter((s) => s.playerId !== playerId);
      t.approvedIds = t.approvedIds.filter((id) => id !== playerId);
      if (t.seats.length !== beforeSeats || t.approvedIds.length !== beforeApp) changed = true;
    }
  }
  if (changed) broadcastClubTables(village);
}

// ==========================================
// 3B. Weekly Ranking Engine (Slap / Activity / Popularity)
//     - Resets every Monday 00:00 KST (UTC+9)
// ==========================================
interface WeeklyMemberStats {
  uid: string;
  name: string;
  slapWins: number;
  slapBestHit: number;
  activitySec: number;
  likes: number;
  isReal: boolean;
}

function getKstWeekInfo(nowMs = Date.now()): { weekKey: string; weekEndAt: number; todayKey: string } {
  const KST_OFFSET = 9 * 3600 * 1000;
  const kst = new Date(nowMs + KST_OFFSET);
  const day = kst.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  const monStartUtc =
    Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - diffToMon, 0, 0, 0, 0) - KST_OFFSET;
  const nextMonUtc = monStartUtc + 7 * 86400 * 1000;
  const monDate = new Date(monStartUtc + KST_OFFSET);
  const weekKey = `${monDate.getUTCFullYear()}-W${String(monDate.getUTCMonth() + 1).padStart(2, '0')}${String(monDate.getUTCDate()).padStart(2, '0')}`;
  const todayKey = `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')}`;
  return { weekKey, weekEndAt: nextMonUtc, todayKey };
}

let activeWeekKey = getKstWeekInfo().weekKey;
const weeklyStats = new Map<string, WeeklyMemberStats>();
const dailyLikeLedger = new Set<string>();

function ensureCurrentWeek() {
  const info = getKstWeekInfo();
  if (info.weekKey !== activeWeekKey) {
    activeWeekKey = info.weekKey;
    weeklyStats.clear();
    dailyLikeLedger.clear();
  }
  return info;
}

function getOrCreateWeeklyStat(uid: string, name: string, isReal = true): WeeklyMemberStats {
  ensureCurrentWeek();
  const cleanUid = safeStr(uid, 16, '');
  const cleanName = safeStr(name, 20, '회원');
  let rec = weeklyStats.get(cleanUid);
  if (!rec) {
    rec = {
      uid: cleanUid,
      name: cleanName,
      slapWins: 0,
      slapBestHit: 0,
      activitySec: 0,
      likes: 0,
      isReal,
    };
    weeklyStats.set(cleanUid, rec);
  } else if (cleanName) {
    rec.name = cleanName;
    if (isReal) rec.isReal = true;
  }
  return rec;
}

function fmtActivityText(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}시간 ${m}분`;
  return `${Math.max(1, m)}분`;
}

function buildWeeklyRankingSnapshot(myUid?: string) {
  const { weekKey, weekEndAt } = ensureCurrentWeek();
  const all = Array.from(weeklyStats.values());

  const slap = [...all]
    .filter((r) => r.slapWins > 0 || r.slapBestHit > 0)
    .sort((a, b) => b.slapWins - a.slapWins || b.slapBestHit - a.slapBestHit)
    .slice(0, 50)
    .map((r) => ({
      uid: r.uid,
      name: r.name,
      score: r.slapWins,
      subText: `${r.slapWins}승 · 최고 ${r.slapBestHit}점`,
      isReal: r.isReal,
    }));

  const activity = [...all]
    .filter((r) => r.activitySec > 0)
    .sort((a, b) => b.activitySec - a.activitySec)
    .slice(0, 50)
    .map((r) => ({
      uid: r.uid,
      name: r.name,
      score: r.activitySec,
      subText: fmtActivityText(r.activitySec),
      isReal: r.isReal,
    }));

  const popularity = [...all]
    .filter((r) => r.likes > 0)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 50)
    .map((r) => ({
      uid: r.uid,
      name: r.name,
      score: r.likes,
      subText: `추천 ${r.likes}회`,
      isReal: r.isReal,
    }));

  const mine = myUid ? weeklyStats.get(myUid) : undefined;
  return {
    weekKey,
    weekEndAt,
    slap,
    activity,
    popularity,
    myStats: mine
      ? {
          slapWins: mine.slapWins,
          slapBestHit: mine.slapBestHit,
          activitySec: mine.activitySec,
          likes: mine.likes,
        }
      : { slapWins: 0, slapBestHit: 0, activitySec: 0, likes: 0 },
  };
}

// ==========================================
// 3C. Server-Authoritative Slap Arena PvP & Spectating
// ==========================================
interface SlapFighterSlot {
  playerId: string;
  uid: string;
  name: string;
  hp: number;
  bestHit: number;
  style: Record<string, unknown> | null;
}

interface ActiveSlapMatch {
  matchId: string;
  left: SlapFighterSlot;
  right: SlapFighterSlot;
  turnSide: 'left' | 'right';
  round: number;
  maxRounds: number;
  turnsTaken: number;
  gaugeSpeed: number;
  phase: 'aiming' | 'animating' | 'finished';
  turnTimer: ReturnType<typeof setTimeout> | null;
}

interface SlapDuelInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
  toId: string;
  expiresAt: number;
}

interface ServerFriendRequest {
  reqId: string;
  fromId: string;
  fromUid: string;
  fromName: string;
  fromProfile: Record<string, unknown>;
  toUid: string;
  toName: string;
  createdAt: number;
}

const FRIEND_DUEL_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_FRIEND_DUELS_24H = 10;
const friendDuelTimestamps = new Map<string, number[]>();
const pendingFriendRequests = new Map<string, ServerFriendRequest>();

function getPlayerIdentityKey(p: NetPlayerState): string {
  const uid = typeof p.profile?.uid === 'string' && p.profile.uid ? p.profile.uid : '';
  return uid || p.id;
}

function getFriendDuelStatusByKey(key: string) {
  const now = Date.now();
  const cutoff = now - FRIEND_DUEL_WINDOW_MS;
  const list = (friendDuelTimestamps.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length > 0) friendDuelTimestamps.set(key, list);
  else friendDuelTimestamps.delete(key);
  const used = list.length;
  const remaining = Math.max(0, MAX_FRIEND_DUELS_24H - used);
  const nextResetMs = used >= MAX_FRIEND_DUELS_24H && list.length > 0 ? Math.max(0, list[0] + FRIEND_DUEL_WINDOW_MS - now) : 0;
  return { used, max: MAX_FRIEND_DUELS_24H, remaining, nextResetMs };
}

function formatWaitDurationKorean(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}시간 ${m}분`;
  return `${m}분`;
}

function sendFriendDuelLimit(p: NetPlayerState) {
  if (p.isAdmin) {
    sendJson(p.ws, {
      type: 'slap:friend_limit',
      used: 0,
      max: 9999,
      remaining: 9999,
      nextResetMs: 0,
    });
    return;
  }
  const st = getFriendDuelStatusByKey(getPlayerIdentityKey(p));
  sendJson(p.ws, {
    type: 'slap:friend_limit',
    used: st.used,
    max: st.max,
    remaining: st.remaining,
    nextResetMs: st.nextResetMs,
  });
}

function recordFriendDuel(p: NetPlayerState) {
  if (p.isAdmin) {
    sendFriendDuelLimit(p);
    return;
  }
  const key = getPlayerIdentityKey(p);
  const now = Date.now();
  const cutoff = now - FRIEND_DUEL_WINDOW_MS;
  const list = (friendDuelTimestamps.get(key) || []).filter((ts) => ts > cutoff);
  list.push(now);
  friendDuelTimestamps.set(key, list);
  sendFriendDuelLimit(p);
}

function matchesPlayerTarget(p: NetPlayerState, targetUid: string, targetName: string): boolean {
  const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid.toLowerCase() : '';
  const pName = p.name.toLowerCase();
  if (targetUid && pUid && pUid === targetUid.toLowerCase()) return true;
  if (targetName && pName === targetName.toLowerCase()) return true;
  return false;
}

function syncFriendRequestsForPlayer(p: NetPlayerState) {
  const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid.trim().toLowerCase() : '';
  const incoming: ServerFriendRequest[] = [];
  const outgoing: ServerFriendRequest[] = [];
  for (const req of pendingFriendRequests.values()) {
    const reqFromUid = (req.fromUid || '').trim().toLowerCase();
    if (matchesPlayerTarget(p, req.toUid, req.toName)) {
      incoming.push(req);
    } else if (req.fromId === p.id || (pUid && reqFromUid && reqFromUid === pUid)) {
      outgoing.push(req);
    }
  }
  sendJson(p.ws, { type: 'friend:sync', incoming, outgoing });
}

const slapQueue: string[] = [];
const slapInvites = new Map<string, SlapDuelInvite>();
let activeSlapMatch: ActiveSlapMatch | null = null;

function broadcastSlapArena(payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const p of connectedPlayers.values()) {
    if (p.world === 'slap' && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  }
}

function serializeSlapState() {
  return {
    type: 'slap:state',
    queueIds: [...slapQueue],
    queueNames: slapQueue.map((id) => connectedPlayers.get(id)?.name || '선수'),
    match: activeSlapMatch
      ? {
          matchId: activeSlapMatch.matchId,
          left: activeSlapMatch.left,
          right: activeSlapMatch.right,
          turnSide: activeSlapMatch.turnSide,
          round: activeSlapMatch.round,
          maxRounds: activeSlapMatch.maxRounds,
          gaugeSpeed: activeSlapMatch.gaugeSpeed,
          phase: activeSlapMatch.phase,
        }
      : null,
  };
}

function startNextSlapTurn() {
  if (!activeSlapMatch) return;
  activeSlapMatch.phase = 'aiming';
  activeSlapMatch.gaugeSpeed = Number((1.45 + Math.random() * 0.72).toFixed(2));
  if (activeSlapMatch.turnTimer) clearTimeout(activeSlapMatch.turnTimer);
  const mId = activeSlapMatch.matchId;
  const expectedTurn = activeSlapMatch.turnsTaken;
  // Auto weak hit if attacker stalls > 11 seconds
  activeSlapMatch.turnTimer = setTimeout(() => {
    if (!activeSlapMatch || activeSlapMatch.matchId !== mId || activeSlapMatch.turnsTaken !== expectedTurn) return;
    resolveSlapStrike(activeSlapMatch.turnSide === 'left' ? activeSlapMatch.left.playerId : activeSlapMatch.right.playerId, 0.22);
  }, 11000);
  broadcastSlapArena(serializeSlapState());
}

function finishSlapMatch(winnerSide: 'left' | 'right', reason: 'ko' | 'points' | 'forfeit') {
  if (!activeSlapMatch) return;
  const m = activeSlapMatch;
  if (m.turnTimer) {
    clearTimeout(m.turnTimer);
    m.turnTimer = null;
  }
  m.phase = 'finished';
  const winner = winnerSide === 'left' ? m.left : m.right;
  const loser = winnerSide === 'left' ? m.right : m.left;

  if (winner.uid) {
    const rec = getOrCreateWeeklyStat(winner.uid, winner.name, true);
    rec.slapWins += 1;
    if (winner.bestHit > rec.slapBestHit) rec.slapBestHit = winner.bestHit;
  }
  if (loser.uid && loser.bestHit > 0) {
    const rec = getOrCreateWeeklyStat(loser.uid, loser.name, true);
    if (loser.bestHit > rec.slapBestHit) rec.slapBestHit = loser.bestHit;
  }

  broadcastSlapArena({
    type: 'slap:finish',
    matchId: m.matchId,
    winnerSide,
    winnerId: winner.playerId,
    winnerName: winner.name,
    loserId: loser.playerId,
    loserName: loser.name,
    reason,
    winnerRewardCoins: 600,
    loserRewardCoins: reason === 'forfeit' ? 0 : 100,
  });

  broadcastAll({ type: 'ranking:update', snapshot: buildWeeklyRankingSnapshot() });

  setTimeout(() => {
    if (activeSlapMatch && activeSlapMatch.matchId === m.matchId) {
      activeSlapMatch = null;
      tryStartQueuedSlapMatch();
      broadcastSlapArena(serializeSlapState());
    }
  }, 3200);
}

function resolveSlapStrike(attackerId: string, rawAccuracy: number) {
  if (!activeSlapMatch || activeSlapMatch.phase !== 'aiming') return;
  const m = activeSlapMatch;
  const attackerSide = m.turnSide;
  const attacker = attackerSide === 'left' ? m.left : m.right;
  const defender = attackerSide === 'left' ? m.right : m.left;
  if (attacker.playerId !== attackerId) return;

  if (m.turnTimer) {
    clearTimeout(m.turnTimer);
    m.turnTimer = null;
  }
  m.phase = 'animating';

  const acc = clampNum(rawAccuracy, 0, 1, 0.25);
  let damage = 14;
  let grade: 'WEAK' | 'GOOD' | 'CRITICAL' | 'PERFECT' = 'WEAK';
  if (acc >= 0.94) {
    damage = Math.round(48 + (acc - 0.94) * 165);
    grade = 'PERFECT';
  } else if (acc >= 0.78) {
    damage = Math.round(35 + (acc - 0.78) * 65);
    grade = 'CRITICAL';
  } else if (acc >= 0.45) {
    damage = Math.round(22 + (acc - 0.45) * 38);
    grade = 'GOOD';
  } else {
    damage = Math.round(12 + acc * 22);
    grade = 'WEAK';
  }

  defender.hp = Math.max(0, defender.hp - damage);
  if (damage > attacker.bestHit) attacker.bestHit = damage;
  m.turnsTaken += 1;

  broadcastSlapArena({
    type: 'slap:strike',
    matchId: m.matchId,
    attackerSide,
    attackerName: attacker.name,
    defenderName: defender.name,
    damage,
    grade,
    accuracy: Number(acc.toFixed(3)),
    leftHp: m.left.hp,
    rightHp: m.right.hp,
  });

  const mId = m.matchId;
  const animWaitMs = acc >= 0.78 || defender.hp <= 0 ? 2150 : 1650;
  setTimeout(() => {
    if (!activeSlapMatch || activeSlapMatch.matchId !== mId) return;
    if (defender.hp <= 0) {
      finishSlapMatch(attackerSide, 'ko');
      return;
    }
    if (m.turnsTaken >= m.maxRounds * 2) {
      if (m.left.hp !== m.right.hp) {
        finishSlapMatch(m.left.hp > m.right.hp ? 'left' : 'right', 'points');
        return;
      }
      // Tiebreaker extra round
      m.maxRounds += 1;
    }
    m.turnSide = attackerSide === 'left' ? 'right' : 'left';
    m.round = Math.floor(m.turnsTaken / 2) + 1;
    startNextSlapTurn();
  }, animWaitMs);
}

function startSlapMatchPair(pL: NetPlayerState, pR: NetPlayerState) {
  const getUid = (p: NetPlayerState) => (typeof p.profile?.uid === 'string' ? p.profile.uid : '');
  activeSlapMatch = {
    matchId: `slap_${crypto.randomBytes(4).toString('hex')}`,
    left: { playerId: pL.id, uid: getUid(pL), name: pL.name, hp: 100, bestHit: 0, style: pL.style },
    right: { playerId: pR.id, uid: getUid(pR), name: pR.name, hp: 100, bestHit: 0, style: pR.style },
    turnSide: Math.random() < 0.5 ? 'left' : 'right',
    round: 1,
    maxRounds: 3,
    turnsTaken: 0,
    gaugeSpeed: 1.65,
    phase: 'aiming',
    turnTimer: null,
  };
  startNextSlapTurn();
}

function tryStartQueuedSlapMatch() {
  if (activeSlapMatch) return;
  // Prune disconnected or players who left slap world
  for (let i = slapQueue.length - 1; i >= 0; i--) {
    const p = connectedPlayers.get(slapQueue[i]);
    if (!p || p.world !== 'slap') slapQueue.splice(i, 1);
  }
  if (slapQueue.length < 2) return;
  const leftId = slapQueue.shift()!;
  const rightId = slapQueue.shift()!;
  const pL = connectedPlayers.get(leftId);
  const pR = connectedPlayers.get(rightId);
  if (!pL || !pR) return;
  startSlapMatchPair(pL, pR);
}

function clearSlapInvitesFor(playerId: string, notifyPeer = true) {
  for (const [invId, inv] of slapInvites) {
    if (inv.fromId === playerId || inv.toId === playerId) {
      slapInvites.delete(invId);
      if (notifyPeer) {
        const peerId = inv.fromId === playerId ? inv.toId : inv.fromId;
        const peer = connectedPlayers.get(peerId);
        if (peer) {
          sendJson(peer.ws, {
            type: 'slap:invite_cancelled',
            inviteId: invId,
            reason: '상대방의 상태가 변경되어 초대가 취소되었습니다.',
          });
        }
      }
    }
  }
}

function removeFromSlapArena(playerId: string) {
  clearSlapInvitesFor(playerId, true);
  const qIdx = slapQueue.indexOf(playerId);
  if (qIdx >= 0) {
    slapQueue.splice(qIdx, 1);
    broadcastSlapArena(serializeSlapState());
  }
  if (activeSlapMatch && activeSlapMatch.phase !== 'finished') {
    if (activeSlapMatch.left.playerId === playerId) {
      finishSlapMatch('right', 'forfeit');
    } else if (activeSlapMatch.right.playerId === playerId) {
      finishSlapMatch('left', 'forfeit');
    }
  }
}

// ==========================================
// 3D. Server-Authoritative Arm Wrestling PvP & Friend Invites
// ==========================================
interface ArmFighterSlot {
  playerId: string;
  uid: string;
  name: string;
  fever: number; // 0..100
  lastTapAt: number;
  style: Record<string, unknown> | null;
}

interface ActiveArmMatch {
  matchId: string;
  left: ArmFighterSlot;
  right: ArmFighterSlot;
  balance: number; // -100 (Right wins) .. +100 (Left wins)
  phase: 'countdown' | 'active' | 'finished';
  countdownEndAt: number;
  matchEndAt: number;
  tickTimer: ReturnType<typeof setInterval> | null;
}

interface ArmDuelInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
  toId: string;
  expiresAt: number;
}

const armQueue: string[] = [];
const armInvites = new Map<string, ArmDuelInvite>();
let activeArmMatch: ActiveArmMatch | null = null;
const armFriendDuelTimestamps = new Map<string, number[]>();

function getArmFriendDuelStatusByKey(key: string) {
  const now = Date.now();
  const cutoff = now - FRIEND_DUEL_WINDOW_MS;
  const list = (armFriendDuelTimestamps.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length > 0) armFriendDuelTimestamps.set(key, list);
  else armFriendDuelTimestamps.delete(key);
  const used = list.length;
  const remaining = Math.max(0, MAX_FRIEND_DUELS_24H - used);
  const nextResetMs =
    used >= MAX_FRIEND_DUELS_24H && list.length > 0 ? Math.max(0, list[0] + FRIEND_DUEL_WINDOW_MS - now) : 0;
  return { used, max: MAX_FRIEND_DUELS_24H, remaining, nextResetMs };
}

function sendArmFriendDuelLimit(p: NetPlayerState) {
  if (p.isAdmin) {
    sendJson(p.ws, {
      type: 'arm:friend_limit',
      used: 0,
      max: 9999,
      remaining: 9999,
      nextResetMs: 0,
    });
    return;
  }
  const st = getArmFriendDuelStatusByKey(getPlayerIdentityKey(p));
  sendJson(p.ws, {
    type: 'arm:friend_limit',
    used: st.used,
    max: st.max,
    remaining: st.remaining,
    nextResetMs: st.nextResetMs,
  });
}

function recordArmFriendDuel(p: NetPlayerState) {
  if (p.isAdmin) {
    sendArmFriendDuelLimit(p);
    return;
  }
  const key = getPlayerIdentityKey(p);
  const now = Date.now();
  const cutoff = now - FRIEND_DUEL_WINDOW_MS;
  const list = (armFriendDuelTimestamps.get(key) || []).filter((ts) => ts > cutoff);
  list.push(now);
  armFriendDuelTimestamps.set(key, list);
  sendArmFriendDuelLimit(p);
}

function broadcastArmArena(payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const p of connectedPlayers.values()) {
    if (p.world === 'arm' && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  }
}

function serializeArmState() {
  const now = Date.now();
  return {
    type: 'arm:state',
    queueIds: [...armQueue],
    queueNames: armQueue.map((id) => connectedPlayers.get(id)?.name || '선수'),
    match: activeArmMatch
      ? {
          matchId: activeArmMatch.matchId,
          left: {
            playerId: activeArmMatch.left.playerId,
            uid: activeArmMatch.left.uid,
            name: activeArmMatch.left.name,
            fever: Math.round(activeArmMatch.left.fever),
            style: activeArmMatch.left.style,
          },
          right: {
            playerId: activeArmMatch.right.playerId,
            uid: activeArmMatch.right.uid,
            name: activeArmMatch.right.name,
            fever: Math.round(activeArmMatch.right.fever),
            style: activeArmMatch.right.style,
          },
          balance: Number(activeArmMatch.balance.toFixed(1)),
          phase: activeArmMatch.phase,
          countdownSec: Math.max(0, (activeArmMatch.countdownEndAt - now) / 1000),
          timeLeftSec: Math.max(0, (activeArmMatch.matchEndAt - now) / 1000),
        }
      : null,
  };
}

function finishArmMatch(winnerSide: 'left' | 'right', reason: 'pin' | 'timeout' | 'forfeit') {
  if (!activeArmMatch || activeArmMatch.phase === 'finished') return;
  const m = activeArmMatch;
  m.phase = 'finished';
  if (m.tickTimer) {
    clearInterval(m.tickTimer);
    m.tickTimer = null;
  }
  const winner = winnerSide === 'left' ? m.left : m.right;
  const loser = winnerSide === 'left' ? m.right : m.left;

  broadcastArmArena({
    type: 'arm:finish',
    matchId: m.matchId,
    winnerSide,
    winnerId: winner.playerId,
    winnerName: winner.name,
    loserId: loser.playerId,
    loserName: loser.name,
    reason,
    balance: Number(m.balance.toFixed(1)),
    winnerRewardCoins: 600,
    loserRewardCoins: reason === 'forfeit' ? 0 : 100,
  });

  const mId = m.matchId;
  setTimeout(() => {
    if (activeArmMatch && activeArmMatch.matchId === mId) {
      activeArmMatch = null;
      tryStartQueuedArmMatch();
      broadcastArmArena(serializeArmState());
    }
  }, 3200);
}

function startArmMatchPair(pL: NetPlayerState, pR: NetPlayerState) {
  const getUid = (p: NetPlayerState) => (typeof p.profile?.uid === 'string' ? p.profile.uid : '');
  const now = Date.now();
  const countdownMs = 2400;
  const durationMs = 35000;
  const match: ActiveArmMatch = {
    matchId: `arm_${crypto.randomBytes(4).toString('hex')}`,
    left: { playerId: pL.id, uid: getUid(pL), name: pL.name, fever: 0, lastTapAt: 0, style: pL.style },
    right: { playerId: pR.id, uid: getUid(pR), name: pR.name, fever: 0, lastTapAt: 0, style: pR.style },
    balance: 0,
    phase: 'countdown',
    countdownEndAt: now + countdownMs,
    matchEndAt: now + countdownMs + durationMs,
    tickTimer: null,
  };
  activeArmMatch = match;
  broadcastArmArena(serializeArmState());

  match.tickTimer = setInterval(() => {
    if (!activeArmMatch || activeArmMatch.matchId !== match.matchId || match.phase === 'finished') return;
    const tNow = Date.now();
    if (match.phase === 'countdown') {
      if (tNow >= match.countdownEndAt) {
        match.phase = 'active';
        broadcastArmArena(serializeArmState());
      }
      return;
    }
    const timeLeftSec = Math.max(0, (match.matchEndAt - tNow) / 1000);
    if (timeLeftSec <= 0) {
      finishArmMatch(match.balance >= 0 ? 'left' : 'right', 'timeout');
      return;
    }
    broadcastArmArena({
      type: 'arm:tick',
      matchId: match.matchId,
      balance: Number(match.balance.toFixed(1)),
      leftFever: Math.round(match.left.fever),
      rightFever: Math.round(match.right.fever),
      timeLeftSec: Number(timeLeftSec.toFixed(1)),
    });
  }, 60);
}

function tryStartQueuedArmMatch() {
  if (activeArmMatch) return;
  for (let i = armQueue.length - 1; i >= 0; i--) {
    const p = connectedPlayers.get(armQueue[i]);
    if (!p || p.world !== 'arm') armQueue.splice(i, 1);
  }
  if (armQueue.length < 2) return;
  const leftId = armQueue.shift()!;
  const rightId = armQueue.shift()!;
  const pL = connectedPlayers.get(leftId);
  const pR = connectedPlayers.get(rightId);
  if (!pL || !pR) return;
  startArmMatchPair(pL, pR);
}

function clearArmInvitesFor(playerId: string, notifyPeer = true) {
  for (const [invId, inv] of armInvites) {
    if (inv.fromId === playerId || inv.toId === playerId) {
      armInvites.delete(invId);
      if (notifyPeer) {
        const peerId = inv.fromId === playerId ? inv.toId : inv.fromId;
        const peer = connectedPlayers.get(peerId);
        if (peer) {
          sendJson(peer.ws, {
            type: 'arm:invite_cancelled',
            inviteId: invId,
            reason: '상대방의 상태가 변경되어 초대가 취소되었습니다.',
          });
        }
      }
    }
  }
}

function removeFromArmArena(playerId: string) {
  clearArmInvitesFor(playerId, true);
  const qIdx = armQueue.indexOf(playerId);
  if (qIdx >= 0) {
    armQueue.splice(qIdx, 1);
    broadcastArmArena(serializeArmState());
  }
  if (activeArmMatch && activeArmMatch.phase !== 'finished') {
    if (activeArmMatch.left.playerId === playerId) {
      finishArmMatch('right', 'forfeit');
    } else if (activeArmMatch.right.playerId === playerId) {
      finishArmMatch('left', 'forfeit');
    }
  }
}

function clampNum(v: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function safeStr(v: unknown, maxLen: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, maxLen);
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getVillagePlayerCount(village: VillageId): number {
  let c = 0;
  for (const p of connectedPlayers.values()) {
    if (p.village === village) c++;
  }
  return c;
}

function getAllVillageCounts(): Record<VillageId, { current: number; max: number }> {
  return {
    london: { current: getVillagePlayerCount('london'), max: MAX_REAL_PLAYERS },
    seoul: { current: getVillagePlayerCount('seoul'), max: MAX_REAL_PLAYERS },
    tokyo: { current: getVillagePlayerCount('tokyo'), max: MAX_REAL_PLAYERS },
    zermatt: { current: getVillagePlayerCount('zermatt'), max: MAX_REAL_PLAYERS },
  };
}

function pickBalancedVillage(): VillageId | null {
  const counts = VILLAGE_IDS.map((id) => ({ id, count: getVillagePlayerCount(id) })).filter(
    (item) => item.count < MAX_REAL_PLAYERS
  );
  if (counts.length === 0) return null;
  let minCount = Infinity;
  for (const item of counts) {
    if (item.count < minCount) minCount = item.count;
  }
  const tied = counts.filter((item) => item.count === minCount);
  const chosen = tied[villageBalanceCursor % tied.length];
  villageBalanceCursor = (villageBalanceCursor + 1) % 100000;
  return chosen.id;
}

function broadcastAll(payload: unknown, excludeId?: string) {
  const msg = JSON.stringify(payload);
  for (const [id, p] of connectedPlayers) {
    if (id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  }
}

function broadcastVillage(village: VillageId, payload: unknown, excludeId?: string) {
  const msg = JSON.stringify(payload);
  for (const [id, p] of connectedPlayers) {
    if (p.village === village && id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  }
}

function serializePlayerFull(p: NetPlayerState) {
  return {
    id: p.id,
    name: p.name,
    village: p.village,
    world: p.world,
    x: Number(p.x.toFixed(2)),
    y: Number(p.y.toFixed(2)),
    z: Number(p.z.toFixed(2)),
    ry: Number(p.ry.toFixed(3)),
    action: p.action,
    moving: p.moving,
    sitting: p.sitting,
    ridingVehId: p.ridingVehId,
    isAdmin: p.isAdmin,
    style: p.style,
    profile: p.profile,
  };
}

app.get('/api/health', (_req, res) => {
  const villages = getAllVillageCounts();
  const totalPlayers = connectedPlayers.size;
  const hasLivePg = Boolean(process.env.PG_PROVIDER && process.env.PG_SECRET_KEY);
  res.json({
    ok: true,
    status: 'healthy',
    uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
    totalPlayers,
    maxTotalPlayers: MAX_REAL_PLAYERS * VILLAGE_IDS.length,
    villages,
    paymentMode: hasLivePg ? 'pg' : 'coming_soon',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/room/status', (_req, res) => {
  const villages = getAllVillageCounts();
  const totalPlayers = connectedPlayers.size;
  res.json({
    ok: true,
    currentPlayers: totalPlayers,
    maxPlayers: MAX_REAL_PLAYERS,
    totalPlayers,
    maxTotalPlayers: MAX_REAL_PLAYERS * VILLAGE_IDS.length,
    villages,
    isFull: pickBalancedVillage() === null,
  });
});

app.get('/api/rankings', (req, res) => {
  const myUid = typeof req.query?.uid === 'string' ? req.query.uid : undefined;
  res.json({ ok: true, ...buildWeeklyRankingSnapshot(myUid) });
});

app.post('/api/rankings/activity', (req, res) => {
  const uid = safeStr(req.body?.uid, 16, '');
  const name = safeStr(req.body?.name, 20, '');
  const deltaSec = clampNum(req.body?.deltaSec, 1, 60, 0);
  if (!uid || !name || deltaSec <= 0 || hasServerBadWord(name)) {
    res.status(400).json({ ok: false });
    return;
  }
  if (!checkRateLimit('rank_activity', uid, 1, 20 * 1000)) {
    res.status(429).json({ ok: false, error: '활동 기록 요청 간격이 너무 짧습니다.' });
    return;
  }
  const rec = getOrCreateWeeklyStat(uid, name, true);
  rec.activitySec += Math.round(deltaSec);
  res.json({ ok: true, activitySec: rec.activitySec });
});

app.post('/api/rankings/like', (req, res) => {
  const fromUid = safeStr(req.body?.fromUid, 16, '');
  const targetUid = safeStr(req.body?.targetUid, 16, '');
  const targetName = safeStr(req.body?.targetName, 20, '');
  if (!fromUid || !targetUid || !targetName) {
    res.status(400).json({ ok: false, error: '회원 로그인 후 추천할 수 있습니다.' });
    return;
  }
  if (fromUid === targetUid) {
    res.status(400).json({ ok: false, error: '자기 자신은 추천할 수 없습니다.' });
    return;
  }
  const { todayKey } = ensureCurrentWeek();
  const ledgerKey = `${fromUid}:${targetUid}:${todayKey}`;
  if (dailyLikeLedger.has(ledgerKey)) {
    res.status(409).json({ ok: false, alreadyLiked: true, error: '오늘은 이미 이 사용자에게 추천을 보냈습니다.' });
    return;
  }
  dailyLikeLedger.add(ledgerKey);
  const existing = weeklyStats.get(targetUid);
  const rec = getOrCreateWeeklyStat(targetUid, targetName, existing ? existing.isReal : true);
  rec.likes += 1;
  const snapshot = buildWeeklyRankingSnapshot(fromUid);
  broadcastAll({ type: 'ranking:update', snapshot });
  res.json({ ok: true, likes: rec.likes, snapshot });
});

app.post('/api/rankings/slap', (req, res) => {
  const uid = safeStr(req.body?.uid, 16, '');
  const name = safeStr(req.body?.name, 20, '');
  const won = Boolean(req.body?.won);
  const bestHit = clampNum(req.body?.bestHit, 0, 100, 0);
  if (!uid || !name || hasServerBadWord(name)) {
    res.status(400).json({ ok: false });
    return;
  }
  if (!checkRateLimit('rank_slap', uid, 1, 10 * 1000)) {
    res.status(429).json({ ok: false, error: '경기 기록 요청 간격이 너무 짧습니다.' });
    return;
  }
  const rec = getOrCreateWeeklyStat(uid, name, true);
  if (won) rec.slapWins += 1;
  if (bestHit > rec.slapBestHit) rec.slapBestHit = Math.round(bestHit);
  const snapshot = buildWeeklyRankingSnapshot(uid);
  broadcastAll({ type: 'ranking:update', snapshot });
  res.json({ ok: true, snapshot });
});

// Compact village + world-scoped tick broadcast (12.5 Hz) prevents O(N^2) message storms at 100 players per village
setInterval(() => {
  if (connectedPlayers.size <= 1) return;
  type TickPlayer = {
    id: string;
    x: number;
    y: number;
    z: number;
    ry: number;
    a: string;
    m: boolean;
    s: boolean;
    v: string | null;
  };
  const byVillageWorld: Record<VillageId, Record<string, TickPlayer[]>> = {
    london: { plaza: [], club1: [], club2: [], slap: [], arm: [] },
    seoul: { plaza: [], club1: [], club2: [], slap: [], arm: [] },
    tokyo: { plaza: [], club1: [], club2: [], slap: [], arm: [] },
    zermatt: { plaza: [], club1: [], club2: [], slap: [], arm: [] },
  };

  for (const p of connectedPlayers.values()) {
    if (p.world === 'plaza' || p.world === 'club1' || p.world === 'club2' || p.world === 'slap' || p.world === 'arm') {
      byVillageWorld[p.village][p.world].push({
        id: p.id,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        ry: Number(p.ry.toFixed(3)),
        a: p.action,
        m: p.moving,
        s: p.sitting,
        v: p.ridingVehId,
      });
    }
  }

  const vehByVillage: Record<
    VillageId,
    Array<{
      id: string;
      o: string;
      on: string;
      t: string;
      c: string;
      w: string;
      x: number;
      z: number;
      ry: number;
      d: boolean;
      p: string | null;
    }>
  > = { london: [], seoul: [], tokyo: [], zermatt: [] };
  for (const v of worldVehicles.values()) {
    vehByVillage[v.village].push({
      id: v.id,
      o: v.ownerId,
      on: v.ownerName,
      t: v.type,
      c: v.color,
      w: v.wrap,
      x: Number(v.x.toFixed(2)),
      z: Number(v.z.toFixed(2)),
      ry: Number(v.ry.toFixed(3)),
      d: v.driving,
      p: v.passengerId,
    });
  }

  for (const p of connectedPlayers.values()) {
    if (p.ws.readyState !== WebSocket.OPEN) continue;
    if (p.world === 'plaza' || p.world === 'club1' || p.world === 'club2' || p.world === 'slap' || p.world === 'arm') {
      const list = byVillageWorld[p.village][p.world];
      p.ws.send(
        JSON.stringify({
          type: 'world:tick',
          village: p.village,
          world: p.world,
          players: list,
          vehicles: p.world === 'plaza' ? vehByVillage[p.village] : undefined,
        })
      );
    }
  }
}, 80);

// ==========================================
// 4. Vite Dev Middleware / Production Static Serving + WebSocket Server
// ==========================================
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 512 * 1024 });

  wss.on('connection', (ws, req) => {
    // Honor requested village on reconnect so a transient WS drop never teleports a user to another village.
    // Only auto-balance on brand-new initial connections (no village query param) or if requested village is full.
    let requestedVillage: VillageId | null = null;
    try {
      const parsedUrl = new URL(req.url || '/ws', 'http://localhost');
      const vParam = parsedUrl.searchParams.get('village');
      if (vParam === 'london' || vParam === 'seoul' || vParam === 'tokyo' || vParam === 'zermatt') {
        requestedVillage = vParam;
      }
    } catch {
      requestedVillage = null;
    }

    let assignedVillage: VillageId | null = null;
    let wasAutoAssigned = false;
    if (requestedVillage && getVillagePlayerCount(requestedVillage) < MAX_REAL_PLAYERS) {
      assignedVillage = requestedVillage;
      wasAutoAssigned = false;
    } else {
      assignedVillage = pickBalancedVillage();
      wasAutoAssigned = true;
    }

    if (!assignedVillage) {
      sendJson(ws, {
        type: 'room:full',
        currentPlayers: MAX_REAL_PLAYERS,
        maxPlayers: MAX_REAL_PLAYERS,
        villageCounts: getAllVillageCounts(),
        error: `모든 빌리지의 최대 접속 인원(빌리지당 ${MAX_REAL_PLAYERS}명)이 가득 찼습니다. 잠시 후 다시 시도해주세요.`,
      });
      ws.close(4000, 'Room full');
      return;
    }

    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const state: NetPlayerState = {
      id: playerId,
      ws,
      name: '여행자',
      village: assignedVillage,
      world: 'plaza',
      x: 0,
      y: 0,
      z: 20,
      ry: 0,
      action: 'idle',
      moving: false,
      sitting: false,
      ridingVehId: null,
      style: null,
      profile: null,
      isAdmin: false,
      dirty: true,
    };
    connectedPlayers.set(playerId, state);

    const villageCounts = getAllVillageCounts();
    const curInVillage = villageCounts[assignedVillage].current;

    // Send initial snapshot scoped to the assigned/reconnected village
    sendJson(ws, {
      type: 'room:init',
      selfId: playerId,
      village: assignedVillage,
      autoAssigned: wasAutoAssigned,
      currentPlayers: curInVillage,
      maxPlayers: MAX_REAL_PLAYERS,
      villageCounts,
      players: Array.from(connectedPlayers.values())
        .filter((p) => p.id !== playerId && p.village === assignedVillage)
        .map(serializePlayerFull),
      vehicles: Array.from(worldVehicles.values()).filter((v) => v.village === assignedVillage),
      clubTables: getClubTablesForVillage(assignedVillage),
      benches: getBenchesForVillage(assignedVillage),
    });

    broadcastVillage(
      assignedVillage,
      {
        type: 'room:count',
        village: assignedVillage,
        currentPlayers: curInVillage,
        maxPlayers: MAX_REAL_PLAYERS,
        villageCounts,
      },
      playerId
    );
    broadcastAll({ type: 'village:counts', villageCounts }, playerId);

    let lastChatSentAt = 0;
    let wsWindowStart = Date.now();
    let wsWindowCount = 0;

    ws.on('message', (raw) => {
      const nowWs = Date.now();
      if (nowWs - wsWindowStart > 1000) {
        wsWindowStart = nowWs;
        wsWindowCount = 0;
      }
      wsWindowCount += 1;
      if (wsWindowCount > 45) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const t = typeof msg.type === 'string' ? msg.type : '';

      if (t === 'admin:auth') {
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        if (!isValidAdminToken(token)) {
          sendJson(ws, { type: 'admin:auth_err', error: '관리자 인증이 유효하지 않습니다.' });
          return;
        }
        state.isAdmin = true;
        state.name = ADMIN_NICKNAME;
        if (state.profile) {
          state.profile = { ...state.profile, name: ADMIN_NICKNAME, isAdmin: true };
        }
        sendJson(ws, { type: 'admin:auth_ok', isAdmin: true, nickname: ADMIN_NICKNAME });
        sendFriendDuelLimit(state);
        sendArmFriendDuelLimit(state);
        broadcastVillage(state.village, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
        return;
      }

      if (t === 'player:meta') {
        const rawNextName = safeStr(msg.name, 20, state.name);
        const nameAllowed =
          Boolean(rawNextName) &&
          !hasServerBadWord(rawNextName) &&
          !isServerReservedAdminNickname(rawNextName, state.isAdmin);
        const nextName = state.isAdmin ? ADMIN_NICKNAME : nameAllowed ? rawNextName : state.name;
        const worldRaw = msg.world;
        const prevWorld = state.world;
        const nextWorld =
          worldRaw === 'plaza' ||
          worldRaw === 'club1' ||
          worldRaw === 'club2' ||
          worldRaw === 'shop' ||
          worldRaw === 'garage' ||
          worldRaw === 'slap' ||
          worldRaw === 'arm'
            ? worldRaw
            : state.world;
        state.name = nextName || state.name;
        state.world = nextWorld;
        if (prevWorld === 'plaza' && nextWorld !== 'plaza') {
          standPlayerFromAllBenches(playerId, state.village);
        }
        if ((prevWorld === 'club1' || prevWorld === 'club2') && nextWorld !== prevWorld) {
          standPlayerFromAllTables(playerId, state.village);
        }
        if (prevWorld === 'slap' && nextWorld !== 'slap') {
          removeFromSlapArena(playerId);
        }
        if (prevWorld === 'arm' && nextWorld !== 'arm') {
          removeFromArmArena(playerId);
        }
        if (msg.style && typeof msg.style === 'object') {
          state.style = msg.style as Record<string, unknown>;
        }
        if (msg.profile && typeof msg.profile === 'object') {
          const prof = msg.profile as Record<string, unknown>;
          const profUid = safeStr(prof.uid, 16, '#00000');
          const rawProfName = safeStr(prof.name, 20, state.name);
          const profNameAllowed =
            Boolean(rawProfName) &&
            !hasServerBadWord(rawProfName) &&
            !isServerReservedAdminNickname(rawProfName, state.isAdmin);
          const profName = state.isAdmin ? ADMIN_NICKNAME : profNameAllowed ? rawProfName : state.name;
          const rawPhotos = Array.isArray(prof.photos) ? prof.photos : [];
          const safePhotos: string[] = [];
          const safePhotoRe = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
          for (const item of rawPhotos) {
            if (typeof item === 'string' && item.length <= 65000 && safePhotoRe.test(item)) {
              safePhotos.push(item);
              if (safePhotos.length >= 3) break;
            }
          }
          state.profile = {
            uid: profUid,
            name: profName,
            age: clampNum(prof.age, 19, 80, 25),
            gender: prof.gender === '여성' ? '여성' : '남성',
            mbti: safeStr(prof.mbti, 8, 'ENFP'),
            ideal: safeStr(prof.ideal, 45, ''),
            interest: safeStr(prof.interest, 45, ''),
            status: safeStr(prof.status, 36, ''),
            address: safeStr(prof.address, 36, ''),
            oneLiner: safeStr(prof.oneLiner, 60, ''),
            photos: safePhotos,
            isAdmin: state.isAdmin,
          };
          const memberNickKey = normalizeNickKey(profName);
          if (memberNickKey && !registeredNicknames.has(memberNickKey)) {
            registeredNicknames.set(memberNickKey, { uid: profUid });
          }
          sendFriendDuelLimit(state);
          sendArmFriendDuelLimit(state);
          syncFriendRequestsForPlayer(state);
        }
        broadcastVillage(state.village, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
        if (nextWorld === 'slap') {
          sendJson(ws, serializeSlapState());
          sendFriendDuelLimit(state);
        }
        if (nextWorld === 'arm') {
          sendJson(ws, serializeArmState());
          sendArmFriendDuelLimit(state);
        }
        return;
      }

      if (t === 'village:switch') {
        const targetRaw = msg.village;
        const targetVillage: VillageId | null =
          targetRaw === 'london' || targetRaw === 'seoul' || targetRaw === 'tokyo' || targetRaw === 'zermatt'
            ? targetRaw
            : null;
        if (!targetVillage) return;
        if (targetVillage === state.village) {
          sendJson(ws, { type: 'village:counts', villageCounts: getAllVillageCounts() });
          return;
        }
        const targetCount = getVillagePlayerCount(targetVillage);
        if (targetCount >= MAX_REAL_PLAYERS) {
          sendJson(ws, {
            type: 'village:switch_err',
            error: `${VILLAGE_NAMES[targetVillage]}의 최대 접속 인원(${MAX_REAL_PLAYERS}명)이 가득 찼습니다.`,
            villageCounts: getAllVillageCounts(),
          });
          return;
        }

        const oldVillage = state.village;
        removeFromSlapArena(playerId);
        removeFromArmArena(playerId);
        releaseClubTablesForPlayer(playerId, oldVillage);
        standPlayerFromAllBenches(playerId, oldVillage);

        // Despawn or unmount any vehicles in the old village
        for (const [vid, v] of Array.from(worldVehicles.entries())) {
          if (v.ownerId === playerId) {
            if (v.passengerId) {
              broadcastVillage(oldVillage, { type: 'ride:left', vehicleId: vid, passengerId: v.passengerId });
            }
            worldVehicles.delete(vid);
            broadcastVillage(oldVillage, { type: 'vehicle:despawn', vehicleId: vid }, playerId);
          } else if (v.passengerId === playerId) {
            v.passengerId = null;
            broadcastVillage(oldVillage, { type: 'ride:left', vehicleId: vid, passengerId: playerId });
          }
        }

        state.village = targetVillage;
        state.world = 'plaza';
        state.x = 0;
        state.y = 0;
        state.z = 23.5;
        state.ry = 0;
        state.sitting = false;
        state.ridingVehId = null;

        const nextCounts = getAllVillageCounts();
        broadcastVillage(
          oldVillage,
          {
            type: 'player:leave',
            id: playerId,
            currentPlayers: nextCounts[oldVillage].current,
            maxPlayers: MAX_REAL_PLAYERS,
          },
          playerId
        );

        sendJson(ws, {
          type: 'room:init',
          switched: true,
          selfId: playerId,
          village: targetVillage,
          currentPlayers: nextCounts[targetVillage].current,
          maxPlayers: MAX_REAL_PLAYERS,
          villageCounts: nextCounts,
          players: Array.from(connectedPlayers.values())
            .filter((p) => p.id !== playerId && p.village === targetVillage)
            .map(serializePlayerFull),
          vehicles: Array.from(worldVehicles.values()).filter((v) => v.village === targetVillage),
          clubTables: getClubTablesForVillage(targetVillage),
          benches: getBenchesForVillage(targetVillage),
        });

        broadcastVillage(targetVillage, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
        broadcastVillage(
          targetVillage,
          {
            type: 'room:count',
            village: targetVillage,
            currentPlayers: nextCounts[targetVillage].current,
            maxPlayers: MAX_REAL_PLAYERS,
            villageCounts: nextCounts,
          },
          playerId
        );
        broadcastAll({ type: 'village:counts', villageCounts: nextCounts });
        return;
      }

      if (t === 'player:move') {
        state.x = clampNum(msg.x, -160, 160, state.x);
        state.y = clampNum(msg.y, -2, 30, state.y);
        state.z = clampNum(msg.z, -160, 160, state.z);
        state.ry = clampNum(msg.ry, -Math.PI * 4, Math.PI * 4, state.ry);
        const w = msg.world;
        if (w === 'plaza' || w === 'club1' || w === 'club2' || w === 'shop' || w === 'garage' || w === 'slap' || w === 'arm') {
          if (state.world !== w) {
            if (state.world === 'plaza') {
              standPlayerFromAllBenches(playerId, state.village);
            }
            if (state.world === 'club1' || state.world === 'club2') {
              standPlayerFromAllTables(playerId, state.village);
            }
            if (state.world === 'slap') removeFromSlapArena(playerId);
            if (state.world === 'arm') removeFromArmArena(playerId);
            state.world = w;
            broadcastVillage(state.village, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
            if (w === 'slap') sendJson(ws, serializeSlapState());
            if (w === 'arm') sendJson(ws, serializeArmState());
          }
        }
        state.action = safeStr(msg.action, 20, 'idle');
        state.moving = Boolean(msg.moving);
        state.sitting = Boolean(msg.sitting);
        state.ridingVehId = typeof msg.ridingVehId === 'string' ? msg.ridingVehId.slice(0, 64) : null;
        return;
      }

      if (t === 'slap:queue') {
        if (state.world !== 'slap') return;
        if (
          activeSlapMatch &&
          (activeSlapMatch.left.playerId === playerId || activeSlapMatch.right.playerId === playerId)
        ) {
          sendJson(ws, serializeSlapState());
          return;
        }
        if (!slapQueue.includes(playerId)) {
          slapQueue.push(playerId);
        }
        tryStartQueuedSlapMatch();
        broadcastSlapArena(serializeSlapState());
        return;
      }

      if (t === 'slap:leave') {
        removeFromSlapArena(playerId);
        return;
      }

      if (t === 'slap:hit') {
        const acc = clampNum(msg.accuracy, 0, 1, 0.25);
        resolveSlapStrike(playerId, acc);
        return;
      }

      if (t === 'slap:invite') {
        const targetId = safeStr(msg.targetId, 48, '');
        if (state.world !== 'slap') {
          sendJson(ws, { type: 'slap:invite_error', error: 'SLAP ARENA 안에서만 대전을 초대할 수 있습니다.' });
          return;
        }
        if (activeSlapMatch) {
          sendJson(ws, { type: 'slap:invite_error', error: '현재 경기장 무대에서 다른 경기가 진행 중입니다.' });
          return;
        }
        const senderLimit = getFriendDuelStatusByKey(getPlayerIdentityKey(state));
        if (!state.isAdmin && senderLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'slap:invite_error',
            error: `친구 대전은 24시간 기준 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다. (약 ${formatWaitDurationKorean(senderLimit.nextResetMs)} 후 가능)`,
          });
          sendFriendDuelLimit(state);
          return;
        }
        const target = connectedPlayers.get(targetId);
        if (!target || target.id === playerId) {
          sendJson(ws, { type: 'slap:invite_error', error: '초대할 상대를 찾을 수 없습니다.' });
          return;
        }
        const targetLimit = getFriendDuelStatusByKey(getPlayerIdentityKey(target));
        if (!target.isAdmin && targetLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'slap:invite_error',
            error: `${target.name}님이 24시간 친구 대전 횟수(${MAX_FRIEND_DUELS_24H}회)를 모두 사용했습니다.`,
          });
          return;
        }
        // Clear previous outgoing invite from this player
        clearSlapInvitesFor(playerId, false);
        const inviteId = `inv_${crypto.randomBytes(4).toString('hex')}`;
        const inv: SlapDuelInvite = {
          inviteId,
          fromId: playerId,
          fromName: state.name,
          toId: target.id,
          expiresAt: Date.now() + 30000,
        };
        slapInvites.set(inviteId, inv);
        sendJson(ws, {
          type: 'slap:invite_sent',
          inviteId,
          targetId: target.id,
          targetName: target.name,
        });
        sendJson(target.ws, {
          type: 'slap:invite_received',
          inviteId,
          fromId: playerId,
          fromName: state.name,
        });
        setTimeout(() => {
          const cur = slapInvites.get(inviteId);
          if (cur) {
            slapInvites.delete(inviteId);
            const senderP = connectedPlayers.get(cur.fromId);
            const targetP = connectedPlayers.get(cur.toId);
            if (senderP) sendJson(senderP.ws, { type: 'slap:invite_cancelled', inviteId, reason: '초대 응답 시간이 만료되었습니다.' });
            if (targetP) sendJson(targetP.ws, { type: 'slap:invite_cancelled', inviteId, reason: '대전 초대가 만료되었습니다.' });
          }
        }, 30000);
        return;
      }

      if (t === 'slap:invite_accept') {
        const inviteId = safeStr(msg.inviteId, 48, '');
        const inv = slapInvites.get(inviteId);
        if (!inv || inv.toId !== playerId || Date.now() > inv.expiresAt) {
          sendJson(ws, { type: 'slap:invite_error', error: '이미 만료되었거나 취소된 초대입니다.' });
          return;
        }
        slapInvites.delete(inviteId);
        const sender = connectedPlayers.get(inv.fromId);
        if (!sender || sender.world !== 'slap') {
          sendJson(ws, { type: 'slap:invite_error', error: '초대한 유저가 SLAP ARENA를 떠났습니다.' });
          return;
        }
        if (activeSlapMatch) {
          sendJson(ws, { type: 'slap:invite_error', error: '현재 다른 경기가 진행 중입니다. 잠시 후 다시 시도해주세요.' });
          return;
        }
        const senderLimit = getFriendDuelStatusByKey(getPlayerIdentityKey(sender));
        if (!sender.isAdmin && senderLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, { type: 'slap:invite_error', error: `${sender.name}님이 24시간 친구 대전 한도(${MAX_FRIEND_DUELS_24H}회)에 도달했습니다.` });
          sendJson(sender.ws, { type: 'slap:invite_error', error: `친구 대전은 24시간 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다.` });
          return;
        }
        const accepterLimit = getFriendDuelStatusByKey(getPlayerIdentityKey(state));
        if (!state.isAdmin && accepterLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'slap:invite_error',
            error: `친구 대전은 24시간 기준 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다. (약 ${formatWaitDurationKorean(accepterLimit.nextResetMs)} 후 가능)`,
          });
          sendFriendDuelLimit(state);
          return;
        }
        // Record 24h friend-duel usage for both players (anti win-trading)
        recordFriendDuel(sender);
        recordFriendDuel(state);

        // Remove both from random queue & ensure accepter enters slap arena
        const qi1 = slapQueue.indexOf(sender.id);
        if (qi1 >= 0) slapQueue.splice(qi1, 1);
        const qi2 = slapQueue.indexOf(state.id);
        if (qi2 >= 0) slapQueue.splice(qi2, 1);
        state.world = 'slap';
        state.x = 0;
        state.y = 0;
        state.z = 5.2;
        state.ry = Math.PI;
        broadcastVillage(state.village, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
        sendJson(sender.ws, { type: 'slap:invite_accepted', inviteId, peerName: state.name });
        sendJson(ws, { type: 'slap:invite_accepted', inviteId, peerName: sender.name, autoEnter: true });
        startSlapMatchPair(sender, state);
        return;
      }

      if (t === 'slap:invite_decline') {
        const inviteId = safeStr(msg.inviteId, 48, '');
        const inv = slapInvites.get(inviteId);
        if (!inv || inv.toId !== playerId) return;
        slapInvites.delete(inviteId);
        const sender = connectedPlayers.get(inv.fromId);
        if (sender) {
          sendJson(sender.ws, {
            type: 'slap:invite_declined',
            inviteId,
            targetName: state.name,
          });
        }
        return;
      }

      if (t === 'slap:invite_cancel') {
        clearSlapInvitesFor(playerId, true);
        return;
      }

      // ---- ARM WRESTLING ARENA HANDLERS ----
      if (t === 'arm:queue') {
        if (state.world !== 'arm') return;
        if (
          activeArmMatch &&
          (activeArmMatch.left.playerId === playerId || activeArmMatch.right.playerId === playerId)
        ) {
          sendJson(ws, serializeArmState());
          return;
        }
        if (!armQueue.includes(playerId)) {
          armQueue.push(playerId);
        }
        tryStartQueuedArmMatch();
        broadcastArmArena(serializeArmState());
        return;
      }

      if (t === 'arm:leave') {
        removeFromArmArena(playerId);
        return;
      }

      if (t === 'arm:tap') {
        if (!activeArmMatch || activeArmMatch.phase !== 'active') return;
        const m = activeArmMatch;
        const nowMs = Date.now();
        let side: 'left' | 'right' | null = null;
        let slot: ArmFighterSlot | null = null;
        if (m.left.playerId === playerId) {
          side = 'left';
          slot = m.left;
        } else if (m.right.playerId === playerId) {
          side = 'right';
          slot = m.right;
        }
        if (!side || !slot) return;
        // Server-authoritative anti-macro rate cap (~14 taps/sec max)
        if (nowMs - slot.lastTapAt < 68) return;
        slot.lastTapAt = nowMs;
        slot.fever = Math.min(100, slot.fever + 9.5);
        m.balance = Math.max(-100, Math.min(100, m.balance + (side === 'left' ? 3.5 : -3.5)));
        if (m.balance >= 100) {
          finishArmMatch('left', 'pin');
        } else if (m.balance <= -100) {
          finishArmMatch('right', 'pin');
        }
        return;
      }

      if (t === 'arm:burst') {
        if (!activeArmMatch || activeArmMatch.phase !== 'active') return;
        const m = activeArmMatch;
        let side: 'left' | 'right' | null = null;
        let slot: ArmFighterSlot | null = null;
        if (m.left.playerId === playerId) {
          side = 'left';
          slot = m.left;
        } else if (m.right.playerId === playerId) {
          side = 'right';
          slot = m.right;
        }
        if (!side || !slot || slot.fever < 100) return;
        slot.fever = 0;
        m.balance = Math.max(-100, Math.min(100, m.balance + (side === 'left' ? 22 : -22)));
        broadcastArmArena({
          type: 'arm:burst',
          matchId: m.matchId,
          side,
          name: slot.name,
          balance: Number(m.balance.toFixed(1)),
        });
        if (m.balance >= 100) {
          finishArmMatch('left', 'pin');
        } else if (m.balance <= -100) {
          finishArmMatch('right', 'pin');
        }
        return;
      }

      if (t === 'arm:invite') {
        const targetId = safeStr(msg.targetId, 48, '');
        if (state.world !== 'arm') {
          sendJson(ws, { type: 'arm:invite_error', error: 'ARM ARENA(팔씨름장) 안에서만 대전을 초대할 수 있습니다.' });
          return;
        }
        if (activeArmMatch) {
          sendJson(ws, { type: 'arm:invite_error', error: '현재 팔씨름 테이블에서 다른 경기가 진행 중입니다.' });
          return;
        }
        const senderLimit = getArmFriendDuelStatusByKey(getPlayerIdentityKey(state));
        if (!state.isAdmin && senderLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'arm:invite_error',
            error: `팔씨름 친구 대전은 24시간 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다. (약 ${formatWaitDurationKorean(senderLimit.nextResetMs)} 후 가능)`,
          });
          sendArmFriendDuelLimit(state);
          return;
        }
        const target = connectedPlayers.get(targetId);
        if (!target || target.id === playerId) {
          sendJson(ws, { type: 'arm:invite_error', error: '초대할 상대를 찾을 수 없습니다.' });
          return;
        }
        const targetLimit = getArmFriendDuelStatusByKey(getPlayerIdentityKey(target));
        if (!target.isAdmin && targetLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'arm:invite_error',
            error: `${target.name}님이 24시간 팔씨름 친구 대전 한도(${MAX_FRIEND_DUELS_24H}회)를 모두 사용했습니다.`,
          });
          return;
        }
        clearArmInvitesFor(playerId, false);
        const inviteId = `ainv_${crypto.randomBytes(4).toString('hex')}`;
        const inv: ArmDuelInvite = {
          inviteId,
          fromId: playerId,
          fromName: state.name,
          toId: target.id,
          expiresAt: Date.now() + 30000,
        };
        armInvites.set(inviteId, inv);
        sendJson(ws, {
          type: 'arm:invite_sent',
          inviteId,
          targetId: target.id,
          targetName: target.name,
        });
        sendJson(target.ws, {
          type: 'arm:invite_received',
          inviteId,
          fromId: playerId,
          fromName: state.name,
        });
        setTimeout(() => {
          const cur = armInvites.get(inviteId);
          if (cur) {
            armInvites.delete(inviteId);
            const senderP = connectedPlayers.get(cur.fromId);
            const targetP = connectedPlayers.get(cur.toId);
            if (senderP) sendJson(senderP.ws, { type: 'arm:invite_cancelled', inviteId, reason: '초대 응답 시간이 만료되었습니다.' });
            if (targetP) sendJson(targetP.ws, { type: 'arm:invite_cancelled', inviteId, reason: '팔씨름 초대가 만료되었습니다.' });
          }
        }, 30000);
        return;
      }

      if (t === 'arm:invite_accept') {
        const inviteId = safeStr(msg.inviteId, 48, '');
        const inv = armInvites.get(inviteId);
        if (!inv || inv.toId !== playerId || Date.now() > inv.expiresAt) {
          sendJson(ws, { type: 'arm:invite_error', error: '이미 만료되었거나 취소된 초대입니다.' });
          return;
        }
        armInvites.delete(inviteId);
        const sender = connectedPlayers.get(inv.fromId);
        if (!sender || sender.world !== 'arm') {
          sendJson(ws, { type: 'arm:invite_error', error: '초대한 유저가 팔씨름장을 떠났습니다.' });
          return;
        }
        if (activeArmMatch) {
          sendJson(ws, { type: 'arm:invite_error', error: '현재 다른 경기가 진행 중입니다. 잠시 후 다시 시도해주세요.' });
          return;
        }
        const senderLimit = getArmFriendDuelStatusByKey(getPlayerIdentityKey(sender));
        if (!sender.isAdmin && senderLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, { type: 'arm:invite_error', error: `${sender.name}님이 24시간 친구 대전 한도에 도달했습니다.` });
          sendJson(sender.ws, { type: 'arm:invite_error', error: `팔씨름 친구 대전은 24시간 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다.` });
          return;
        }
        const accepterLimit = getArmFriendDuelStatusByKey(getPlayerIdentityKey(state));
        if (!state.isAdmin && accepterLimit.used >= MAX_FRIEND_DUELS_24H) {
          sendJson(ws, {
            type: 'arm:invite_error',
            error: `팔씨름 친구 대전은 24시간 최대 ${MAX_FRIEND_DUELS_24H}회까지 가능합니다. (약 ${formatWaitDurationKorean(accepterLimit.nextResetMs)} 후 가능)`,
          });
          sendArmFriendDuelLimit(state);
          return;
        }
        recordArmFriendDuel(sender);
        recordArmFriendDuel(state);

        const qi1 = armQueue.indexOf(sender.id);
        if (qi1 >= 0) armQueue.splice(qi1, 1);
        const qi2 = armQueue.indexOf(state.id);
        if (qi2 >= 0) armQueue.splice(qi2, 1);
        state.world = 'arm';
        state.x = 0;
        state.y = 0;
        state.z = 5.2;
        state.ry = Math.PI;
        broadcastVillage(state.village, { type: 'player:upsert', player: serializePlayerFull(state) }, playerId);
        sendJson(sender.ws, { type: 'arm:invite_accepted', inviteId, peerName: state.name });
        sendJson(ws, { type: 'arm:invite_accepted', inviteId, peerName: sender.name, autoEnter: true });
        startArmMatchPair(sender, state);
        return;
      }

      if (t === 'arm:invite_decline') {
        const inviteId = safeStr(msg.inviteId, 48, '');
        const inv = armInvites.get(inviteId);
        if (!inv || inv.toId !== playerId) return;
        armInvites.delete(inviteId);
        const sender = connectedPlayers.get(inv.fromId);
        if (sender) {
          sendJson(sender.ws, {
            type: 'arm:invite_declined',
            inviteId,
            targetName: state.name,
          });
        }
        return;
      }

      if (t === 'arm:invite_cancel') {
        clearArmInvitesFor(playerId, true);
        return;
      }

      if (t === 'friend:sync_req') {
        const msgFromUid = safeStr(msg.fromUid, 16, '');
        if (!state.profile && msgFromUid) {
          const msgFromName = safeStr(msg.fromName, 20, state.name);
          state.profile = {
            uid: msgFromUid,
            name: msgFromName || state.name,
            age: 25,
            gender: '남성',
            mbti: 'ENFP',
            ideal: '대화 잘 통하는 분',
            interest: '빌리지',
            status: '접속 중',
          };
        }
        syncFriendRequestsForPlayer(state);
        return;
      }

      if (t === 'friend:request') {
        const toUid = safeStr(msg.targetUid, 16, '');
        const toName = safeStr(msg.targetName, 20, '');
        const msgFromUid = safeStr(msg.fromUid, 16, '');
        const msgFromName = safeStr(msg.fromName, 20, state.name);
        if ((!state.profile || typeof state.profile.uid !== 'string' || !state.profile.uid) && msgFromUid) {
          const rawFp = msg.fromProfile && typeof msg.fromProfile === 'object' ? (msg.fromProfile as Record<string, unknown>) : {};
          state.profile = {
            uid: msgFromUid,
            name: safeStr(rawFp.name, 20, msgFromName || state.name),
            age: clampNum(rawFp.age, 19, 80, 25),
            gender: rawFp.gender === '여성' ? '여성' : '남성',
            mbti: safeStr(rawFp.mbti, 8, 'ENFP'),
            ideal: safeStr(rawFp.ideal, 45, ''),
            interest: safeStr(rawFp.interest, 45, ''),
            status: safeStr(rawFp.status, 36, '접속 중'),
            address: safeStr(rawFp.address, 36, ''),
            oneLiner: safeStr(rawFp.oneLiner, 60, ''),
          };
        }
        const fromUid = typeof state.profile?.uid === 'string' ? state.profile.uid.trim() : '';
        if (!fromUid) {
          sendJson(ws, { type: 'friend:error', error: '회원 로그인 후 친구 요청을 보낼 수 있습니다.' });
          return;
        }
        if (
          (!toUid && !toName) ||
          (toUid && toUid.toLowerCase() === fromUid.toLowerCase()) ||
          (toName && toName.toLowerCase() === state.name.toLowerCase())
        ) {
          sendJson(ws, { type: 'friend:error', error: '자기 자신에게는 친구 요청을 보낼 수 없습니다.' });
          return;
        }
        // Check duplicate pending request — also resync existing record to client so outgoing inbox is never missing it
        for (const existing of pendingFriendRequests.values()) {
          const sameFrom = existing.fromUid.toLowerCase() === fromUid.toLowerCase();
          const sameTo =
            (toUid && existing.toUid && existing.toUid.toLowerCase() === toUid.toLowerCase()) ||
            (toName && existing.toName.toLowerCase() === toName.toLowerCase());
          if (sameFrom && sameTo) {
            sendJson(ws, { type: 'friend:request_sent', request: existing, duplicate: true });
            return;
          }
        }
        const reqId = `freq_${crypto.randomBytes(5).toString('hex')}`;
        const fromProfile: Record<string, unknown> = state.profile || {
          uid: fromUid,
          name: state.name,
          age: 25,
          gender: '남성',
          mbti: 'ENFP',
          ideal: '대화 잘 통하는 분',
          interest: '런던 빌리지',
          status: '접속 중',
        };
        const rec: ServerFriendRequest = {
          reqId,
          fromId: playerId,
          fromUid,
          fromName: typeof state.profile?.name === 'string' && state.profile.name ? state.profile.name : state.name,
          fromProfile,
          toUid: toUid || '',
          toName: toName || toUid,
          createdAt: Date.now(),
        };
        pendingFriendRequests.set(reqId, rec);
        sendJson(ws, { type: 'friend:request_sent', request: rec });
        // Deliver real-time alarm to online recipient if connected
        for (const p of connectedPlayers.values()) {
          if (p.id !== playerId && matchesPlayerTarget(p, rec.toUid, rec.toName)) {
            sendJson(p.ws, { type: 'friend:request_received', request: rec });
          }
        }
        return;
      }

      if (t === 'friend:accept') {
        const reqId = safeStr(msg.reqId, 48, '');
        const rec = pendingFriendRequests.get(reqId);
        if (!rec || !matchesPlayerTarget(state, rec.toUid, rec.toName)) {
          sendJson(ws, { type: 'friend:error', error: '이미 처리되었거나 존재하지 않는 친구 요청입니다.' });
          return;
        }
        pendingFriendRequests.delete(reqId);
        const myProf: Record<string, unknown> = state.profile || {
          uid: rec.toUid || '#00000',
          name: state.name,
          age: 25,
          gender: '남성',
          mbti: 'ENFP',
          ideal: '대화 잘 통하는 분',
          interest: '런던 빌리지',
          status: '접속 중',
        };
        sendJson(ws, { type: 'friend:accepted', reqId, friendProfile: rec.fromProfile, byMe: true });
        for (const p of connectedPlayers.values()) {
          const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid : '';
          if (p.id === rec.fromId || (pUid && pUid.toLowerCase() === rec.fromUid.toLowerCase())) {
            sendJson(p.ws, { type: 'friend:accepted', reqId, friendProfile: myProf, byMe: false });
          }
        }
        return;
      }

      if (t === 'friend:decline') {
        const reqId = safeStr(msg.reqId, 48, '');
        const rec = pendingFriendRequests.get(reqId);
        if (!rec || !matchesPlayerTarget(state, rec.toUid, rec.toName)) return;
        pendingFriendRequests.delete(reqId);
        sendJson(ws, { type: 'friend:declined', reqId, byMe: true, targetName: rec.fromName });
        for (const p of connectedPlayers.values()) {
          const pUid = typeof p.profile?.uid === 'string' ? p.profile.uid : '';
          if (p.id === rec.fromId || (pUid && pUid.toLowerCase() === rec.fromUid.toLowerCase())) {
            sendJson(p.ws, { type: 'friend:declined', reqId, byMe: false, targetName: state.name });
          }
        }
        return;
      }

      if (t === 'friend:cancel') {
        const reqId = safeStr(msg.reqId, 48, '');
        const rec = pendingFriendRequests.get(reqId);
        const myUid = typeof state.profile?.uid === 'string' ? state.profile.uid.toLowerCase() : '';
        if (!rec) {
          sendJson(ws, { type: 'friend:cancelled', reqId });
          return;
        }
        if (rec.fromId !== playerId && (!myUid || rec.fromUid.toLowerCase() !== myUid)) return;
        pendingFriendRequests.delete(reqId);
        sendJson(ws, { type: 'friend:cancelled', reqId, targetName: rec.toName });
        for (const p of connectedPlayers.values()) {
          if (matchesPlayerTarget(p, rec.toUid, rec.toName)) {
            sendJson(p.ws, { type: 'friend:cancelled', reqId, fromName: rec.fromName });
          }
        }
        return;
      }

      if (t === 'vehicle:despawn') {
        for (const [vid, v] of Array.from(worldVehicles.entries())) {
          if (v.ownerId === playerId) {
            if (v.passengerId) {
              broadcastVillage(v.village, { type: 'ride:left', vehicleId: vid, passengerId: v.passengerId });
            }
            worldVehicles.delete(vid);
            broadcastVillage(v.village, { type: 'vehicle:despawn', vehicleId: vid }, playerId);
          }
        }
        return;
      }

      if (t === 'vehicle:spawn') {
        // Remove previous vehicle(s) owned by this player (strictly 1 active vehicle per player)
        for (const [vid, v] of Array.from(worldVehicles.entries())) {
          if (v.ownerId === playerId) {
            if (v.passengerId) {
              broadcastVillage(v.village, { type: 'ride:left', vehicleId: vid, passengerId: v.passengerId });
            }
            worldVehicles.delete(vid);
            broadcastVillage(v.village, { type: 'vehicle:despawn', vehicleId: vid }, playerId);
          }
        }
        const vid = safeStr(msg.id, 64, `veh_${playerId}_${Date.now().toString(36)}`);
        const veh: NetVehicleState = {
          id: vid,
          village: state.village,
          ownerId: playerId,
          ownerName: state.name,
          type: safeStr(msg.vType, 20, 'supercar'),
          color: safeStr(msg.color, 16, '#e8685a'),
          wrap: safeStr(msg.wrap, 24, 'none'),
          x: clampNum(msg.x, -155, 155, 0),
          z: clampNum(msg.z, -155, 155, 0),
          ry: clampNum(msg.ry, -Math.PI * 4, Math.PI * 4, 0),
          driving: Boolean(msg.driving),
          passengerId: null,
          authorizedRiderIds: [],
        };
        worldVehicles.set(vid, veh);
        broadcastVillage(state.village, { type: 'vehicle:spawn', vehicle: veh }, playerId);
        return;
      }

      if (t === 'vehicle:update') {
        const vid = safeStr(msg.id, 64, '');
        const veh = worldVehicles.get(vid);
        if (!veh || veh.village !== state.village) return;
        const isOwner = veh.ownerId === playerId;
        const isApprovedRider = veh.authorizedRiderIds.includes(playerId) && !veh.driving;
        if (!isOwner && !isApprovedRider) return;
        veh.x = clampNum(msg.x, -155, 155, veh.x);
        veh.z = clampNum(msg.z, -155, 155, veh.z);
        veh.ry = clampNum(msg.ry, -Math.PI * 4, Math.PI * 4, veh.ry);
        if (isOwner) veh.driving = Boolean(msg.driving);
        return;
      }

      if (t === 'ride:request') {
        const vid = safeStr(msg.vehicleId, 64, '');
        const veh = worldVehicles.get(vid);
        if (!veh || veh.ownerId === playerId || veh.village !== state.village) return;
        const owner = connectedPlayers.get(veh.ownerId);
        if (!owner || owner.village !== state.village) return;
        const reqKey = `${vid}:${playerId}`;
        pendingRideRequests.set(reqKey, {
          vehicleId: vid,
          requesterId: playerId,
          ownerId: owner.id,
          createdAt: Date.now(),
        });
        sendJson(owner.ws, {
          type: 'ride:request',
          vehicleId: vid,
          requesterId: playerId,
          requesterName: state.name,
        });
        return;
      }

      if (t === 'ride:accept') {
        const vid = safeStr(msg.vehicleId, 64, '');
        const reqId = safeStr(msg.requesterId, 64, '');
        const veh = worldVehicles.get(vid);
        if (!veh || veh.ownerId !== playerId) return;
        const reqKey = `${vid}:${reqId}`;
        const pending = pendingRideRequests.get(reqKey);
        if (!pending || pending.ownerId !== playerId) return;
        pendingRideRequests.delete(reqKey);
        const requester = connectedPlayers.get(reqId);
        if (!requester || requester.village !== veh.village) return;
        veh.passengerId = reqId;
        if (!veh.authorizedRiderIds.includes(reqId)) veh.authorizedRiderIds.push(reqId);
        broadcastVillage(veh.village, {
          type: 'ride:accepted',
          vehicleId: vid,
          ownerId: playerId,
          ownerName: state.name,
          ownerDriving: veh.driving,
          passengerId: reqId,
          passengerName: requester.name,
        });
        return;
      }

      if (t === 'ride:decline') {
        const vid = safeStr(msg.vehicleId, 64, '');
        const reqId = safeStr(msg.requesterId, 64, '');
        const veh = worldVehicles.get(vid);
        if (!veh || veh.ownerId !== playerId) return;
        const reqKey = `${vid}:${reqId}`;
        pendingRideRequests.delete(reqKey);
        const requester = connectedPlayers.get(reqId);
        if (requester) {
          sendJson(requester.ws, {
            type: 'ride:declined',
            vehicleId: vid,
            ownerName: state.name,
          });
        }
        return;
      }

      if (t === 'ride:leave') {
        const vid = safeStr(msg.vehicleId, 64, '');
        const veh = worldVehicles.get(vid);
        if (!veh) return;
        if (veh.passengerId === playerId || veh.ownerId === playerId) {
          const prevPass = veh.passengerId;
          veh.passengerId = null;
          broadcastVillage(veh.village, {
            type: 'ride:left',
            vehicleId: vid,
            passengerId: prevPass,
          });
        }
        return;
      }

      // ---- CLUB VIP TABLE 4-SEAT OCCUPANCY & G-KEY PERMISSION ----
      if (t === 'table:claim') {
        const club = msg.club === 'club2' ? 'club2' : 'club1';
        const tableId = safeStr(msg.tableId, 32, '');
        const pkgId = safeStr(msg.pkgId, 16, 'F');
        const pkgShort = safeStr(msg.pkgShort, 32, 'VIP');
        if (!tableId) return;
        const key = clubTableKey(state.village, tableId);
        const existing = clubTablesState.get(key);
        if (existing && existing.ownerId !== playerId) {
          sendJson(ws, { type: 'table:error', error: `${existing.ownerName}님이 이미 점유 중인 VIP 테이블입니다.` });
          return;
        }
        // Release any previous table owned by this player in this village
        for (const [k, tb] of Array.from(clubTablesState.entries())) {
          if (tb.village === state.village && tb.ownerId === playerId && tb.tableId !== tableId) {
            clubTablesState.delete(k);
          } else if (tb.village === state.village) {
            tb.seats = tb.seats.filter((s) => s.playerId !== playerId);
          }
        }
        const ownerUid = typeof state.profile?.uid === 'string' ? state.profile.uid : '';
        if (existing && existing.ownerId === playerId) {
          existing.pkgId = pkgId;
          existing.pkgShort = pkgShort;
          existing.ownerName = state.name;
          if (ownerUid) existing.ownerUid = ownerUid;
          if (!existing.seats.some((s) => s.playerId === playerId)) {
            const used = new Set(existing.seats.map((s) => s.seatIdx));
            let seatIdx = 0;
            for (let i = 0; i < MAX_CLUB_TABLE_SEATS; i++) {
              if (!used.has(i)) {
                seatIdx = i;
                break;
              }
            }
            if (existing.seats.length < MAX_CLUB_TABLE_SEATS) {
              existing.seats.push({ playerId, name: state.name, seatIdx });
              sendJson(ws, { type: 'table:seated', tableId, club, seatIdx });
            }
          }
        } else {
          clubTablesState.set(key, {
            village: state.village,
            tableId,
            club,
            ownerId: playerId,
            ownerUid,
            ownerName: state.name,
            pkgId,
            pkgShort,
            seats: [{ playerId, name: state.name, seatIdx: 0 }],
            approvedIds: [],
          });
          sendJson(ws, { type: 'table:seated', tableId, club, seatIdx: 0 });
        }
        broadcastClubTables(state.village);
        return;
      }

      if (t === 'table:sit') {
        const tableId = safeStr(msg.tableId, 32, '');
        const isFriend = Boolean(msg.isFriend);
        if (!tableId) return;
        const key = clubTableKey(state.village, tableId);
        const tb = clubTablesState.get(key);
        if (!tb) {
          sendJson(ws, { type: 'table:error', error: '아직 예약되지 않은 빈 VIP 테이블입니다.' });
          return;
        }
        const existingSeat = tb.seats.find((s) => s.playerId === playerId);
        if (existingSeat) {
          sendJson(ws, { type: 'table:seated', tableId: tb.tableId, club: tb.club, seatIdx: existingSeat.seatIdx });
          return;
        }
        const allowed = tb.ownerId === playerId || tb.approvedIds.includes(playerId) || isFriend;
        if (!allowed) {
          sendJson(ws, {
            type: 'table:error',
            error: `${tb.ownerName}님의 VIP 테이블입니다. G 키로 합석 허락을 요청하거나 친구 추가 후 이용해주세요.`,
          });
          return;
        }
        if (tb.seats.length >= MAX_CLUB_TABLE_SEATS) {
          sendJson(ws, {
            type: 'table:error',
            error: `이 테이블은 최대 ${MAX_CLUB_TABLE_SEATS}명까지 착석할 수 있어 만석입니다.`,
          });
          return;
        }
        // Stand from any other table first
        for (const other of clubTablesState.values()) {
          if (other.village === state.village) {
            other.seats = other.seats.filter((s) => s.playerId !== playerId);
          }
        }
        const used = new Set(tb.seats.map((s) => s.seatIdx));
        let freeSeatIdx = 0;
        for (let i = 0; i < MAX_CLUB_TABLE_SEATS; i++) {
          if (!used.has(i)) {
            freeSeatIdx = i;
            break;
          }
        }
        tb.seats.push({ playerId, name: state.name, seatIdx: freeSeatIdx });
        sendJson(ws, { type: 'table:seated', tableId: tb.tableId, club: tb.club, seatIdx: freeSeatIdx });
        broadcastClubTables(state.village);
        return;
      }

      if (t === 'table:stand') {
        standPlayerFromAllTables(playerId, state.village);
        return;
      }

      if (t === 'table:release') {
        let changed = false;
        for (const [k, tb] of Array.from(clubTablesState.entries())) {
          if (tb.village === state.village && tb.ownerId === playerId) {
            clubTablesState.delete(k);
            changed = true;
          }
        }
        if (changed) broadcastClubTables(state.village);
        return;
      }

      if (t === 'table:request') {
        const tableId = safeStr(msg.tableId, 32, '');
        if (!tableId) return;
        const tb = clubTablesState.get(clubTableKey(state.village, tableId));
        if (!tb || tb.ownerId === playerId) return;
        if (tb.seats.length >= MAX_CLUB_TABLE_SEATS) {
          sendJson(ws, { type: 'table:error', error: `이미 ${MAX_CLUB_TABLE_SEATS}명 만석인 테이블입니다.` });
          return;
        }
        const owner = connectedPlayers.get(tb.ownerId);
        if (!owner || owner.village !== state.village) {
          sendJson(ws, { type: 'table:error', error: '테이블 주인이 현재 접속 중이 아닙니다.' });
          return;
        }
        sendJson(owner.ws, {
          type: 'table:request',
          tableId: tb.tableId,
          club: tb.club,
          requesterId: playerId,
          requesterName: state.name,
        });
        return;
      }

      if (t === 'table:accept') {
        const tableId = safeStr(msg.tableId, 32, '');
        const reqId = safeStr(msg.requesterId, 48, '');
        if (!tableId || !reqId) return;
        const tb = clubTablesState.get(clubTableKey(state.village, tableId));
        if (!tb || tb.ownerId !== playerId) return;
        if (!tb.approvedIds.includes(reqId)) {
          tb.approvedIds.push(reqId);
        }
        const requester = connectedPlayers.get(reqId);
        if (requester && requester.village === state.village) {
          sendJson(requester.ws, {
            type: 'table:approved',
            tableId: tb.tableId,
            club: tb.club,
            ownerName: state.name,
          });
        }
        broadcastClubTables(state.village);
        return;
      }

      if (t === 'club:shoutout') {
        const club = msg.club === 'club2' ? 'club2' : msg.club === 'club1' ? 'club1' : null;
        const text = safeStr(msg.text, 44, '');
        if (!club || !text || hasServerBadWord(text)) return;
        let ownsTableInClub = false;
        for (const tb of clubTablesState.values()) {
          if (tb.village === state.village && tb.club === club && tb.ownerId === playerId) {
            ownsTableInClub = true;
            break;
          }
        }
        if (!ownsTableInClub) {
          sendJson(ws, { type: 'table:error', error: 'VIP 테이블 구매자 본인만 전광판 메시지를 송출할 수 있습니다.' });
          return;
        }
        broadcastVillage(
          state.village,
          {
            type: 'club:shoutout',
            club,
            author: state.name,
            text,
          },
          playerId
        );
        return;
      }

      // ---- PLAZA BENCH MAX-2-SEAT OCCUPANCY ----
      if (t === 'bench:sit') {
        const benchId = safeStr(msg.benchId, 24, '');
        if (!/^bench_[1-6]$/.test(benchId)) return;
        if (state.world !== 'plaza') return;
        const key = plazaBenchKey(state.village, benchId);
        let bench = plazaBenchesState.get(key);
        if (bench) {
          const already = bench.seats.find((s) => s.playerId === playerId);
          if (already) {
            sendJson(ws, { type: 'bench:seated', benchId, seatIdx: already.seatIdx });
            return;
          }
          if (bench.seats.length >= MAX_BENCH_SEATS) {
            sendJson(ws, { type: 'bench:error', error: '이 벤치는 최대 2명까지 앉을 수 있어 만석입니다.' });
            return;
          }
        }
        // Stand from any other bench first
        standPlayerFromAllBenches(playerId, state.village);
        bench = plazaBenchesState.get(key);
        if (!bench) {
          bench = { village: state.village, benchId, seats: [] };
          plazaBenchesState.set(key, bench);
        }
        if (bench.seats.length >= MAX_BENCH_SEATS) {
          sendJson(ws, { type: 'bench:error', error: '이 벤치는 최대 2명까지 앉을 수 있어 만석입니다.' });
          return;
        }
        const used = new Set(bench.seats.map((s) => s.seatIdx));
        let seatIdx = 0;
        for (let i = 0; i < MAX_BENCH_SEATS; i++) {
          if (!used.has(i)) {
            seatIdx = i;
            break;
          }
        }
        bench.seats.push({ playerId, name: state.name, seatIdx });
        state.sitting = true;
        sendJson(ws, { type: 'bench:seated', benchId, seatIdx });
        broadcastPlazaBenches(state.village);
        return;
      }

      if (t === 'bench:stand') {
        standPlayerFromAllBenches(playerId, state.village);
        state.sitting = false;
        return;
      }

      // ---- REAL-TIME 1:1 DIRECT MESSAGE (EXPLICIT APPROVAL + FRIEND INSTANT CHAT) ----
      if (t === 'dm:request') {
        const targetUid = safeStr(msg.targetUid, 16, '');
        const myUid = typeof state.profile?.uid === 'string' ? state.profile.uid.trim() : '';
        if (!myUid) {
          sendJson(ws, { type: 'dm:error', error: '회원 로그인 후 1:1 대화를 신청할 수 있습니다.' });
          return;
        }
        if (!targetUid || targetUid.toLowerCase() === myUid.toLowerCase()) {
          sendJson(ws, { type: 'dm:error', error: '올바른 대화 상대를 선택해주세요.' });
          return;
        }
        const targets = findConnectedPlayersByUid(targetUid).filter((p) => p.id !== playerId);
        if (targets.length === 0) {
          sendJson(ws, { type: 'dm:error', error: '상대방이 현재 접속 중이 아닙니다.' });
          return;
        }
        const pairKey = dmPairKey(myUid, targetUid);
        if (approvedDmPairs.has(pairKey)) {
          const targetProf = targets[0].profile || { uid: targetUid, name: targets[0].name };
          sendJson(ws, { type: 'dm:accepted', partnerProfile: targetProf, alreadyApproved: true });
          return;
        }
        const reqId = `dmr_${crypto.randomBytes(5).toString('hex')}`;
        const fromProfile: Record<string, unknown> = state.profile || {
          uid: myUid,
          name: state.name,
          age: 25,
          gender: '남성',
          mbti: 'ENFP',
          ideal: '',
          interest: '',
          status: '접속 중',
          isAdmin: state.isAdmin,
        };
        const reqRec: PendingDmRequest = {
          reqId,
          fromPlayerId: playerId,
          fromUid: myUid,
          fromName: state.name,
          fromProfile,
          targetUid,
          createdAt: Date.now(),
        };
        pendingDmRequests.set(reqId, reqRec);
        sendJson(ws, { type: 'dm:request_sent', reqId, targetUid, targetName: targets[0].name });
        for (const tp of targets) {
          sendJson(tp.ws, {
            type: 'dm:request',
            reqId,
            fromId: playerId,
            fromUid: myUid,
            fromName: state.name,
            fromProfile,
          });
        }
        setTimeout(() => {
          const cur = pendingDmRequests.get(reqId);
          if (cur) {
            pendingDmRequests.delete(reqId);
            const sender = connectedPlayers.get(cur.fromPlayerId);
            if (sender) {
              sendJson(sender.ws, { type: 'dm:declined', reqId, targetName: targets[0]?.name || targetUid, expired: true });
            }
          }
        }, 60000);
        return;
      }

      if (t === 'dm:accept') {
        const reqId = safeStr(msg.reqId, 48, '');
        const reqRec = pendingDmRequests.get(reqId);
        const myUid = typeof state.profile?.uid === 'string' ? state.profile.uid.trim() : '';
        if (!reqRec || !myUid || reqRec.targetUid.toLowerCase() !== myUid.toLowerCase()) {
          sendJson(ws, { type: 'dm:error', error: '이미 만료되었거나 처리된 대화 요청입니다.' });
          return;
        }
        pendingDmRequests.delete(reqId);
        approvedDmPairs.add(dmPairKey(reqRec.fromUid, myUid));
        const myProfile: Record<string, unknown> = state.profile || {
          uid: myUid,
          name: state.name,
          age: 25,
          gender: '남성',
          mbti: 'ENFP',
          ideal: '',
          interest: '',
          status: '접속 중',
          isAdmin: state.isAdmin,
        };
        sendJson(ws, { type: 'dm:accepted', reqId, partnerProfile: reqRec.fromProfile, byAcceptor: true });
        const senders = findConnectedPlayersByUid(reqRec.fromUid);
        for (const sp of senders) {
          sendJson(sp.ws, { type: 'dm:accepted', reqId, partnerProfile: myProfile, byAcceptor: false });
        }
        return;
      }

      if (t === 'dm:decline') {
        const reqId = safeStr(msg.reqId, 48, '');
        const reqRec = pendingDmRequests.get(reqId);
        const myUid = typeof state.profile?.uid === 'string' ? state.profile.uid.trim() : '';
        if (!reqRec || !myUid || reqRec.targetUid.toLowerCase() !== myUid.toLowerCase()) return;
        pendingDmRequests.delete(reqId);
        const senders = findConnectedPlayersByUid(reqRec.fromUid);
        for (const sp of senders) {
          sendJson(sp.ws, { type: 'dm:declined', reqId, targetName: state.name });
        }
        return;
      }

      if (t === 'dm:send') {
        const targetUid = safeStr(msg.targetUid, 16, '');
        const text = safeStr(msg.text, 200, '');
        const isFriend = Boolean(msg.isFriend);
        const myUid = typeof state.profile?.uid === 'string' ? state.profile.uid.trim() : '';
        if (!myUid) {
          sendJson(ws, { type: 'dm:error', error: '회원 로그인 후 1:1 대화를 보낼 수 있습니다.' });
          return;
        }
        if (!targetUid || !text) return;
        if (hasServerBadWord(text)) {
          sendJson(ws, { type: 'dm:error', error: '부적절한 표현은 전송할 수 없습니다.' });
          return;
        }
        const pairKey = dmPairKey(myUid, targetUid);
        if (!isFriend && !state.isAdmin && !approvedDmPairs.has(pairKey)) {
          sendJson(ws, { type: 'dm:error', error: '상대방의 1:1 대화 수락이 필요합니다. (친구는 수락 없이 바로 대화 가능)' });
          return;
        }
        const targets = findConnectedPlayersByUid(targetUid).filter((p) => p.id !== playerId);
        if (targets.length === 0) {
          sendJson(ws, { type: 'dm:offline', targetUid });
          return;
        }
        const fromProfile: Record<string, unknown> = state.profile || {
          uid: myUid,
          name: state.name,
          age: 25,
          gender: '남성',
          mbti: 'ENFP',
          ideal: '',
          interest: '',
          status: '접속 중',
          isAdmin: state.isAdmin,
        };
        const at = Date.now();
        for (const tp of targets) {
          sendJson(tp.ws, {
            type: 'dm:msg',
            fromId: playerId,
            fromUid: myUid,
            fromName: state.name,
            fromProfile,
            text,
            at,
            isFriend,
          });
        }
        return;
      }

      if (t === 'chat:send') {
        const text = safeStr(msg.text, 90, '');
        if (!text) return;
        const nowChat = Date.now();
        if (nowChat - lastChatSentAt < 650) {
          sendJson(ws, { type: 'chat:error', error: '채팅은 잠시 간격을 두고 입력해주세요.' });
          return;
        }
        if (hasServerBadWord(text)) {
          sendJson(ws, { type: 'chat:error', error: '부적절한 표현은 전체 채팅에 전송할 수 없습니다.' });
          return;
        }
        lastChatSentAt = nowChat;
        broadcastVillage(state.village, { type: 'chat:msg', senderId: playerId, name: state.name, text }, playerId);
      }
    });

    ws.on('close', () => {
      const leavingVillage = state.village;
      removeFromSlapArena(playerId);
      removeFromArmArena(playerId);
      releaseClubTablesForPlayer(playerId, leavingVillage);
      standPlayerFromAllBenches(playerId, leavingVillage);
      for (const [rk, rr] of Array.from(pendingRideRequests.entries())) {
        if (rr.requesterId === playerId || rr.ownerId === playerId) pendingRideRequests.delete(rk);
      }
      for (const [dk, dr] of Array.from(pendingDmRequests.entries())) {
        if (dr.fromPlayerId === playerId) pendingDmRequests.delete(dk);
      }
      connectedPlayers.delete(playerId);
      for (const [vid, v] of worldVehicles) {
        if (v.ownerId === playerId) {
          worldVehicles.delete(vid);
          broadcastVillage(v.village, { type: 'vehicle:despawn', vehicleId: vid });
        } else if (v.passengerId === playerId) {
          v.passengerId = null;
          broadcastVillage(v.village, { type: 'ride:left', vehicleId: vid, passengerId: playerId });
        }
      }
      const nextCounts = getAllVillageCounts();
      broadcastVillage(leavingVillage, {
        type: 'player:leave',
        id: playerId,
        currentPlayers: nextCounts[leavingVillage].current,
        maxPlayers: MAX_REAL_PLAYERS,
      });
      broadcastAll({ type: 'village:counts', villageCounts: nextCounts });
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LONDON VILLAGE server listening on http://0.0.0.0:${PORT} (max ${MAX_REAL_PLAYERS} real players)`);
  });
}

startServer();
