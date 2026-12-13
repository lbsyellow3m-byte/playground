import * as THREE from 'three';

export type WorldId = 'plaza' | 'club1' | 'club2' | 'shop' | 'garage' | 'slap' | 'arm';
export type VillageId = 'london' | 'seoul' | 'tokyo' | 'zermatt';
export type GenderId = 'male' | 'female';

export interface VillageConfig {
  id: VillageId;
  name: string;
  enTitle: string;
  badge: string;
  subtitle: string;
  timeZone: string;
  accent: string;
}

export const VILLAGE_LIST: VillageConfig[] = [
  {
    id: 'london',
    name: '런던 빌리지',
    enTitle: 'LONDON VILLAGE',
    badge: 'LONDON VILLAGE · PULSE & NOIR',
    subtitle: '포근한 영국 감성 타운 · 실시간 런던 하늘',
    timeZone: 'Europe/London',
    accent: '#00b86b',
  },
  {
    id: 'seoul',
    name: '서울 빌리지',
    enTitle: 'SEOUL VILLAGE',
    badge: 'SEOUL VILLAGE · PULSE & NOIR',
    subtitle: '한옥 기와 & 남산 N타워 · 실시간 서울 하늘',
    timeZone: 'Asia/Seoul',
    accent: '#ff5d8f',
  },
  {
    id: 'tokyo',
    name: '도쿄 빌리지',
    enTitle: 'TOKYO VILLAGE',
    badge: 'TOKYO VILLAGE · PULSE & NOIR',
    subtitle: '도쿄 타워 & 도리이 · 시부야 네온 감성 · 실시간 도쿄 하늘',
    timeZone: 'Asia/Tokyo',
    accent: '#dc2626',
  },
  {
    id: 'zermatt',
    name: '체르마트 빌리지',
    enTitle: 'ZERMATT VILLAGE',
    badge: 'ZERMATT VILLAGE · SWISS ALPS',
    subtitle: '알프스 마터호른 & 함박눈 샬레 마을 · 실시간 스위스 하늘',
    timeZone: 'Europe/Zurich',
    accent: '#0284c7',
  },
];

export function getVillageConfig(id: VillageId): VillageConfig {
  return VILLAGE_LIST.find((v) => v.id === id) || VILLAGE_LIST[0];
}

export interface OptionItem {
  id: string;
  label: string;
  price: number;
}

export interface PlayerStyle {
  gender: GenderId;
  skinTone: string;
  action: string;
  hair: string;
  hairColor: string;
  top: string;
  topColor: string;
  bottom: string;
  bottomColor: string;
  shoe: string;
  shoeColor: string;
  face: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  age: number;
  gender: '남성' | '여성';
  mbti: string;
  ideal: string;
  interest: string;
  status: string;
  address?: string;
  oneLiner?: string;
  phoneHash?: string;
  phoneMasked?: string;
  photos?: string[];
  isAdmin?: boolean;
}

export interface DmMessage {
  text: string;
  who: 'me' | 'partner' | 'system' | 'warn';
}

export interface DmRecord {
  profile: UserProfile;
  messages: DmMessage[];
  updatedAt: number;
  pinned: boolean;
}

export interface CheckoutItem {
  key: string;
  label: string;
  price: number; // in Coins (C)
}

export interface CoinPack {
  id: string;
  krw: number;
  coins: number;
  bonusText: string;
  popular?: boolean;
  freeItemGift?: boolean;
}

export interface CoinLogEntry {
  at: number;
  delta: number;
  label: string;
}

export interface CoinWalletState {
  balance: number;
  dailyEarned: number;
  dailyDate: string;
  welcomeClaimed: boolean;
  unlockedDmUids: string[];
  freeItemTickets?: number;
  slapTickets?: number;
  slapTicketDate?: string;
  slapRewardCount?: number;
  history: CoinLogEntry[];
}

export interface RankingEntry {
  uid: string;
  name: string;
  score: number;
  subText: string;
  isReal?: boolean;
}

export interface WeeklyRankingSnapshot {
  weekKey: string;
  weekEndAt: number;
  slap: RankingEntry[];
  activity: RankingEntry[];
  popularity: RankingEntry[];
  myStats?: {
    slapWins: number;
    slapBestHit: number;
    activitySec: number;
    likes: number;
  };
}

export interface VipPackage {
  id: string;
  name: string;
  short: string;
  durationText: string;
  durationMs: number;
  price: number;
  girls: number;
  bottles: number;
  shoutouts: number;
  bottleCol: number;
  sparkCol: number;
  intensity: number;
  tierClass: string;
}

export interface BenchInfo {
  id: string;
  name: string;
  x: number;
  z: number;
  seatPos: THREE.Vector3;
  seatPositions: THREE.Vector3[];
  lookTarget: THREE.Vector3;
}

export interface BenchOccupancy {
  benchId: string;
  seats: Array<{ playerId: string; name: string; seatIdx: number }>;
}

export interface ClubTableInfo {
  id: string;
  club: 'club1' | 'club2';
  name: string;
  x: number;
  y: number;
  z: number;
  seatPos: THREE.Vector3;
  seatPositions: THREE.Vector3[];
  lookTarget: THREE.Vector3;
  updateSign: (text: string, hi?: boolean) => void;
  bottlesGroup: THREE.Group;
}

export interface ClubTableOccupancy {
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

export type ColliderShape =
  | {
      kind: 'box';
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      yMin?: number;
      yMax?: number;
      tag?: string;
    }
  | {
      kind: 'circle';
      x: number;
      z: number;
      r: number;
      yMin?: number;
      yMax?: number;
      tag?: string;
    };

export interface VehicleInfo {
  id: string;
  type: string;
  name: string;
  ownerId: string;
  ownerName: string;
  passengerId?: string | null;
  isNpcDemo?: boolean;
  group: THREE.Group;
  wheels: THREE.Object3D[];
  speed: number;
  twoSeater: boolean;
  driverOff: THREE.Vector3;
  passOff?: THREE.Vector3;
  hoverGlow?: THREE.Mesh[];
}

export const MAX_REAL_PLAYERS = 100;

export const SIGNUP_BONUS_COINS = 5000;
export const DM_UNLOCK_COST = 500;
export const DAILY_EARN_CAP = 15000;
export const BG_PAUSE_MS = 3 * 60 * 1000; // 3분 백그라운드 방치 시 적립 일시정지
export const AFK_WARN_MS = 25 * 60 * 1000; // 25분 무응답 경고
export const AFK_KICK_MS = 30 * 60 * 1000; // 30분 무응답 자동 퇴장

export const fmtCoins = (n: number) => `${Math.max(0, Math.floor(n)).toLocaleString()} C`;

export const COIN_PACKS: CoinPack[] = [
  { id: 'pack_1100', krw: 1100, coins: 11000, bonusText: '기본' },
  { id: 'pack_3300', krw: 3300, coins: 35000, bonusText: '+6%' },
  { id: 'pack_5500', krw: 5500, coins: 60000, bonusText: '+9%' },
  { id: 'pack_11000', krw: 11000, coins: 125000, bonusText: '+14% ★인기', popular: true },
  { id: 'pack_33000', krw: 33000, coins: 390000, bonusText: '+18%', freeItemGift: true },
  { id: 'pack_55000', krw: 55000, coins: 660000, bonusText: '+20%', freeItemGift: true },
  { id: 'pack_110000', krw: 110000, coins: 1380000, bonusText: '+25%', freeItemGift: true },
  { id: 'pack_220000', krw: 220000, coins: 2900000, bonusText: '+32% VIP', freeItemGift: true },
];

export const ADJ = ['포근한', '칠한', '그루브한', '감각적인', '자유로운', '리듬타는', '런던의', '힙한'];
export const NOUN = ['고양이', '여우', '너구리', '팬더', '라운지', '바이브', '댄서', '산책러'];
export const genNick = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`;
export const genUid = () => `#${Math.floor(10000 + Math.random() * 90000)}`;

export const PLAZA_LIMIT = 152;
export const CLUB_HALF = 36;
export const WALL_HEIGHT = 19;
export const FLOOR2_Y = 5.6;

export const SKIN_COLS = ['#f7ddd4', '#f2c8b8', '#e5b094', '#c98e68', '#8d5d40'];

export const ACTION_OPT: OptionItem[] = [
  { id: 'idle', label: '1 기본', price: 0 },
  { id: 'dance', label: '2 댄스', price: 0 },
  { id: 'handsup', label: '3 핸즈업', price: 0 },
  { id: 'wave', label: '4 인사', price: 0 },
  { id: 'backflip', label: '5 덤블링', price: 19000 },
  { id: 'breakdance', label: '6 브레이크', price: 25000 },
  { id: 'levitate', label: '7 공중부양', price: 29000 },
];

export const HAIR_OPT: Record<GenderId, OptionItem[]> = {
  male: [
    { id: 'short', label: '폭신 쉼표컷', price: 0 },
    { id: 'fluffy_perm', label: '복슬 곰돌이 펌', price: 0 },
    { id: 'dandy', label: '투톤 볼캡 스냅백', price: 0 },
    { id: 'wolf', label: '귀요미 버킷햇 울프컷', price: 0 },
    { id: 'beanie', label: '고양이 비니 + 헤드폰', price: 0 },
    { id: 'crown_hair', label: '로열 골드 왕관컷', price: 29000 },
    { id: 'neon_cyber', label: '네온 헤일로 컷', price: 35000 },
  ],
  female: [
    { id: 'bob', label: '몽글 똑단발 + 리본핀', price: 0 },
    { id: 'twintail', label: '귀요미 리본 양갈래', price: 0 },
    { id: 'medium', label: '프렌치 베레모 웨이브', price: 0 },
    { id: 'long', label: '여신 롱웨이브 + 진주핀', price: 0 },
    { id: 'pony', label: '빅리본 하이 포니테일', price: 0 },
    { id: 'crown_hair', label: '프린세스 티아라 웨이브', price: 29000 },
    { id: 'neon_cyber', label: '네온 고양이귀 헤드셋', price: 35000 },
  ],
};

export const TOP_OPT: Record<GenderId, OptionItem[]> = {
  male: [
    { id: 'hoodie', label: '곰돌이 귀 오버핏 후디', price: 0 },
    { id: 'leather', label: '라이더 벨트 자켓', price: 0 },
    { id: 'techwear', label: '크로스백 스트릿 반팔', price: 0 },
    { id: 'shirt', label: '넥타이 프레피 셔츠', price: 0 },
    { id: 'leopard_fur', label: '폭신 호피 퍼 코트', price: 39000 },
    { id: 'galaxy_sparkle', label: '갤럭시 스타 망토 탑', price: 45000 },
    { id: 'flame_street', label: '네온 플레임 야구 점퍼', price: 35000 },
    { id: 'neon_camo', label: '네온 카모 포켓 베스트', price: 39000 },
    { id: 'cyber_grid', label: '사이버 윙 아머 탑', price: 42000 },
    { id: 'rainbow_wave', label: '구름 파스텔 레인보우 니트', price: 45000 },
    { id: 'gold_baroque', label: '로열 프린스 견장 자켓', price: 49000 },
  ],
  female: [
    { id: 'croptop', label: '진주 퍼프 크롭 니트', price: 0 },
    { id: 'y2k', label: '스타디움 바시티 점퍼', price: 0 },
    { id: 'hoodie', label: '토끼귀 파스텔 후디', price: 0 },
    { id: 'blazer', label: '리본 세일러 가디건', price: 0 },
    { id: 'leopard_fur', label: '폭신 호피 퍼 크롭 코트', price: 39000 },
    { id: 'galaxy_sparkle', label: '갤럭시 스타 망토 크롭', price: 45000 },
    { id: 'flame_street', label: '네온 플레임 바시티 자켓', price: 35000 },
    { id: 'neon_camo', label: '네온 카모 유틸리티 탑', price: 39000 },
    { id: 'cyber_grid', label: '사이버 윙 코어 크롭', price: 42000 },
    { id: 'rainbow_wave', label: '구름 파스텔 레인보우 니트', price: 45000 },
    { id: 'gold_baroque', label: '로열 프린세스 케이프 자켓', price: 49000 },
  ],
};

export const BOT_OPT: Record<GenderId, OptionItem[]> = {
  male: [
    { id: 'cargo', label: '포켓 와이드 카고 팬츠', price: 0 },
    { id: 'slim', label: '롤업 커프 데님 팬츠', price: 0 },
    { id: 'jogger', label: '사이드 라인 조거 팬츠', price: 0 },
    { id: 'shorts', label: '양말 코디 버뮤다 쇼츠', price: 0 },
    { id: 'zebra_pants', label: '지브라 와이드 카고 팬츠', price: 29000 },
    { id: 'holo_cyber', label: '홀로그램 체인 팬츠', price: 35000 },
    { id: 'neon_camo_b', label: '네온 카모 카고 팬츠', price: 32000 },
    { id: 'cyber_grid_b', label: '사이버 그리드 라인 팬츠', price: 35000 },
    { id: 'rainbow_wave_b', label: '레인보우 파스텔 팬츠', price: 38000 },
    { id: 'gold_baroque_b', label: '골드 바로크 벨트 팬츠', price: 42000 },
  ],
  female: [
    { id: 'skirt', label: '리본 플리츠 스커트 + 니삭스', price: 0 },
    { id: 'cargo', label: '포켓 와이드 카고 팬츠', price: 0 },
    { id: 'slim', label: '롤업 하이웨이스트 데님', price: 0 },
    { id: 'shorts', label: '리본 하프 쇼츠 + 양말', price: 0 },
    { id: 'zebra_pants', label: '지브라 와이드 팬츠', price: 29000 },
    { id: 'holo_cyber', label: '홀로그램 프릴 스커트', price: 35000 },
    { id: 'neon_camo_b', label: '네온 카모 포켓 팬츠', price: 32000 },
    { id: 'cyber_grid_b', label: '사이버 그리드 팬츠', price: 35000 },
    { id: 'rainbow_wave_b', label: '레인보우 프릴 스커트', price: 38000 },
    { id: 'gold_baroque_b', label: '골드 프린세스 프릴 스커트', price: 42000 },
  ],
};

export const SHOE_OPT: OptionItem[] = [
  { id: 'basic', label: '통통 캔버스 스니커즈', price: 0 },
  { id: 'led_neon', label: 'LED 네온 하이탑 슈즈', price: 25000 },
  { id: 'gold_wing', label: '골드 천사날개 슈즈', price: 32000 },
];

export const FACE_OPT: OptionItem[] = [
  { id: 'smile', label: '말랑 기본 미소', price: 0 },
  { id: 'wink', label: '상큼 윙크 미소', price: 0 },
  { id: 'laugh', label: '함박 웃음', price: 0 },
  { id: 'chic', label: '도도 시크 표정', price: 0 },
  { id: 'smirk', label: '동글 뿔테안경', price: 0 },
  { id: 'sunglasses', label: '미니 선글라스', price: 0 },
  { id: 'heart_eyes', label: '네온 하트 아이', price: 19000 },
  { id: 'star_shades', label: '골드 스타 선글라스', price: 25000 },
  { id: 'cyber_mask', label: 'LED 사이버 마스크', price: 29000 },
];

export const H_COLS = ['#26232a', '#6b4936', '#c99768', '#f5d76e', '#f28eb0', '#a98be8', '#6aa9e9', '#f2ede4'];
export const C_COLS = ['#2b303a', '#fffaf0', '#8ec5f0', '#ff9eb5', '#ffe17d', '#86d6b4', '#bba4f2', '#e8788a', '#7e9168', '#d4a373'];
export const S_COLS = ['#fffaf0', '#23262e', '#ff8fa3', '#7ec8e3', '#f5c74c', '#b79ced', '#88d4ab'];

export const DEF_STYLE: PlayerStyle = {
  gender: 'male',
  skinTone: '#f2c8b8',
  action: 'idle',
  hair: 'dandy',
  hairColor: '#23242b',
  top: 'hoodie',
  topColor: '#8ec5f0',
  bottom: 'cargo',
  bottomColor: '#2c3038',
  shoe: 'basic',
  shoeColor: '#f5f3ec',
  face: 'smile',
};

export const VEH_OPT: OptionItem[] = [
  { id: 'moto', label: '2인승 슈퍼바이크', price: 59000 },
  { id: 'supercar', label: '2인승 슈퍼카', price: 99000 },
  { id: 'convertible', label: '2인승 오픈카 로드스터', price: 119000 },
  { id: 'suv', label: '2인승 럭셔리 G-SUV', price: 129000 },
  { id: 'hoverbike', label: '2인승 네온 호버바이크', price: 149000 },
];

export const WRAP_OPT: OptionItem[] = [
  { id: 'none', label: '기본 단색 (무료)', price: 0 },
  { id: 'leopard', label: '럭셔리 호피 랩핑', price: 29000 },
  { id: 'galaxy', label: '갤럭시 랩핑', price: 35000 },
  { id: 'flame', label: '네온 플레임 랩핑', price: 32000 },
  { id: 'holo', label: '홀로그램 랩핑', price: 39000 },
  { id: 'neon_camo', label: '네온 카모 랩핑', price: 39000 },
  { id: 'cyber_grid', label: '사이버 그리드 랩핑', price: 42000 },
  { id: 'rainbow_wave', label: '레인보우 웨이브 랩핑', price: 45000 },
  { id: 'gold_baroque', label: '골드 바로크 랩핑', price: 49000 },
];

export const V_COLS = ['#e8685a', '#45b87b', '#f5f0e1', '#f5c74c', '#69b8f0', '#9f7be8', '#3c424d'];

// 대중형 클럽 VIP 테이블 스케일 (100,000 C ~ 2,000,000 C · 옵션별 전광판 횟수 차등 지급)
export const VIP_PACKAGES: VipPackage[] = [
  { id: 'A', name: '옵션 A) 아르망 디 브리냑 로제', short: 'ARMAND ROSÉ', durationText: '1개월 무기한', durationMs: 30 * 86400000, price: 2000000, girls: 7, bottles: 9, shoutouts: 12, bottleCol: 0xff7fb2, sparkCol: 0xff6b9d, intensity: 1.0, tierClass: 'tier-a' },
  { id: 'B', name: '옵션 B) 아르망 디 브리냑', short: 'ARMAND GOLD', durationText: '2주 무기한', durationMs: 14 * 86400000, price: 1350000, girls: 6, bottles: 8, shoutouts: 8, bottleCol: 0xffd166, sparkCol: 0xffd166, intensity: 0.88, tierClass: 'tier-b' },
  { id: 'C', name: '옵션 C) 엔젤 샴페인', short: 'ANGEL CHAMPAGNE', durationText: '1주 무기한', durationMs: 7 * 86400000, price: 850000, girls: 5, bottles: 7, shoutouts: 5, bottleCol: 0xe6f2ff, sparkCol: 0x60d8ff, intensity: 0.75, tierClass: '' },
  { id: 'D', name: '옵션 D) 돔 페리뇽', short: 'DOM PÉRIGNON', durationText: '24시간 무기한', durationMs: 24 * 3600000, price: 450000, girls: 4, bottles: 6, shoutouts: 3, bottleCol: 0xffe066, sparkCol: 0xffcc44, intensity: 0.62, tierClass: '' },
  { id: 'E', name: '옵션 E) 뵈브 클리코', short: 'VEUVE CLICQUOT', durationText: '4시간 무기한', durationMs: 4 * 3600000, price: 220000, girls: 3, bottles: 5, shoutouts: 2, bottleCol: 0xffa94d, sparkCol: 0xffa94d, intensity: 0.5, tierClass: '' },
  { id: 'F', name: '옵션 F) 모엣&샹동', short: 'MOËT & CHANDON', durationText: '1시간 무기한', durationMs: 3600000, price: 100000, girls: 2, bottles: 5, shoutouts: 1, bottleCol: 0xfff8eb, sparkCol: 0xffffff, intensity: 0.38, tierClass: '' },
];

export const MBTI_LIST = ['ENFP', 'ENFJ', 'ENTP', 'INFP', 'INFJ', 'ISFP', 'ESFP', 'ESTP', 'INTJ', 'ISTP'];
export const IDEAL_LIST = ['잘 웃고 대화 잘 통하는 분', '음악 취향이 비슷한 분', '유머 감각 있고 다정한 분', '같이 드라이브 즐기는 분', '센스 있고 배려심 깊은 분'];
export const INTEREST_LIST = ['EDM · 힙합 · 카페투어', '산책 · 스케이트보드 · 여행', '드라이브 · 맛집 · 사진', '페스티벌 · 칵테일 · 전시회', '러닝 · 음악감상 · 빈티지샵'];
export const STATUS_LIST = ['조용히 대화할 분', '신나게 같이 춤출 분', '빌리지 드라이브 갈 분', 'VIP 테이블 같이 놀 분'];
export const ADDRESS_LIST = ['서울시 강남구', '서울시 마포구', '서울시 성동구', '서울시 송파구', '경기도 성남시 분당구', '부산시 해운대구'];
export const ONELINER_LIST = [
  '밤산책과 좋은 음악을 좋아하는 감성파',
  '어디서든 분위기 메이커 담당',
  '처음엔 낯가리지만 친해지면 수다쟁이',
  '맛집 탐방과 야경 드라이브가 취미',
  '주말엔 클럽 라운지에서 힐링하는 편',
];

export const BAD_WORDS = [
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

const LEET_MAP: Record<string, string> = {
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

export function hasBadWord(text: string): boolean {
  const raw = String(text || '').toLowerCase().normalize('NFKC');
  // Strip whitespace, punctuation, symbols, zero-width chars, and invisible control chars
  const stripped = raw.replace(/[\s\-_.,~!@#$%^&*()+=[\]{}|\\;:'"<>/?`·•★☆♥♡※\u200b-\u200f\ufeff]/g, '');
  const collapsed = stripped.replace(/(.)\1{2,}/g, '$1$1');
  const singleCollapsed = stripped.replace(/(.)\1+/g, '$1');
  const alphaNumStripped = stripped.replace(/[0-9]/g, '');
  const leetDecoded = raw
    .replace(/[013457@$!]/g, (ch) => LEET_MAP[ch] || ch)
    .replace(/[^a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
  const leetSingle = leetDecoded.replace(/(.)\1+/g, '$1');

  return BAD_WORDS.some((w) => {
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

export function isReservedAdminNickname(name: string, isAdmin = false): boolean {
  if (isAdmin) return false;
  const cleaned = String(name || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\-_.,~!@#$%^&*()+=[\]{}|\\;:'"<>/?`·•0-9\u200b-\u200f\ufeff]/g, '');
  if (!cleaned) return false;
  if (cleaned === 'gm' || cleaned === 'master') return true;
  return RESERVED_ADMIN_PATTERNS.some((p) => cleaned.includes(p));
}

export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m] || m));
}

// ==========================================
// FISHING LAKE & FISH EXCHANGE CATALOG
// ==========================================
export type FishGrade = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface FishSpecies {
  id: string;
  name: string;
  grade: FishGrade;
  gradeLabel: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  difficultyText: string;
  price: number;
  weight: number; // Spawn probability weight
  minCm: number;
  maxCm: number;
  bodyColor: string;
  finColor: string;
  // Spacebar reeling parameters (higher difficulty = faster drain & smaller tap gain => faster & longer mashing)
  drainPerSec: number;
  tapGain: number;
  surgeChance: number; // Probability per second of a sudden tug-back burst
  surgePower: number;
  maxFightSec: number;
  desc: string;
}

export interface CaughtFishRecord {
  uid: string;
  speciesId: string;
  lengthCm: number;
  caughtAt: number;
}

export interface FishingSaveState {
  basket: CaughtFishRecord[];
  catchTimestamps: number[]; // Rolling 24h successful catch timestamps (max 10)
  bestLengths: Record<string, number>; // Species encyclopedia best cm
  totalCaught: number;
  totalEarnedCoins: number;
}

export const FISH_DAILY_CATCH_LIMIT = 10;
export const FISH_WINDOW_MS = 24 * 60 * 60 * 1000;

export const FISH_LAKE_POS = { x: -46, z: 78 };
export const FISH_PIER_RING_POS = { x: -46, z: 62.5 };
export const FISH_STAND_POS = { x: -46, y: 0.28, z: 68.4 };
export const FISH_EXCHANGE_POS = { x: -23, z: 68 };
export const FISH_EXCHANGE_RING_POS = { x: -23, z: 75.5 };

export const ARM_ARENA_POS = { x: 64, z: 38 };
export const ARM_ARENA_RING_POS = { x: 64, z: 29.5 };
export const ARM_ARENA_EXIT_SPAWN = { x: 64, z: 26.8 };

export type ArmNpcDifficulty = 'rookie' | 'pro' | 'champion';

export interface ArmNpcTierSpec {
  id: ArmNpcDifficulty;
  name: string;
  title: string;
  pushPerSec: number;
  burstPower: number;
  burstIntervalSec: number;
  rewardCoins: number;
}

export const ARM_NPC_TIERS: ArmNpcTierSpec[] = [
  {
    id: 'rookie',
    name: '루키 팔씨름맨 민수',
    title: '초급 AI',
    pushPerSec: 26,
    burstPower: 11,
    burstIntervalSec: 3.6,
    rewardCoins: 180,
  },
  {
    id: 'pro',
    name: '헬스장 관장 태훈',
    title: '중급 AI',
    pushPerSec: 35,
    burstPower: 16,
    burstIntervalSec: 2.9,
    rewardCoins: 280,
  },
  {
    id: 'champion',
    name: '빌리지 철완 챔피언 브루노',
    title: '챔피언 AI',
    pushPerSec: 44,
    burstPower: 21,
    burstIntervalSec: 2.3,
    rewardCoins: 420,
  },
];

export const FISH_SPECIES: FishSpecies[] = [
  // 1성 · 일반 (쉬움: 가볍고 짧은 연타)
  {
    id: 'bungeo',
    name: '붕어',
    grade: 'common',
    gradeLabel: '일반',
    difficulty: 1,
    difficultyText: '쉬움',
    price: 150,
    weight: 18,
    minCm: 18,
    maxCm: 32,
    bodyColor: '#cbd5e1',
    finColor: '#94a3b8',
    drainPerSec: 11,
    tapGain: 9.2,
    surgeChance: 0.08,
    surgePower: 5,
    maxFightSec: 11,
    desc: '호수에서 가장 친근하게 만나는 토실토실한 민물 붕어',
  },
  {
    id: 'mikkuraji',
    name: '미꾸라지',
    grade: 'common',
    gradeLabel: '일반',
    difficulty: 1,
    difficultyText: '쉬움',
    price: 180,
    weight: 16,
    minCm: 12,
    maxCm: 22,
    bodyColor: '#a8a29e',
    finColor: '#78716c',
    drainPerSec: 12,
    tapGain: 8.6,
    surgeChance: 0.12,
    surgePower: 6,
    maxFightSec: 11,
    desc: '미끌미끌 요리조리 빠져나가려는 활발한 미꾸라지',
  },
  {
    id: 'godeungeo',
    name: '고등어',
    grade: 'common',
    gradeLabel: '일반',
    difficulty: 1,
    difficultyText: '쉬움',
    price: 220,
    weight: 14,
    minCm: 28,
    maxCm: 42,
    bodyColor: '#3b82f6',
    finColor: '#1d4ed8',
    drainPerSec: 13.5,
    tapGain: 8.2,
    surgeChance: 0.13,
    surgePower: 6,
    maxFightSec: 11,
    desc: '등의 푸른 물결 무늬가 선명한 국민 생선 고등어',
  },
  {
    id: 'sung_eo',
    name: '숭어',
    grade: 'common',
    gradeLabel: '일반',
    difficulty: 1,
    difficultyText: '쉬움',
    price: 260,
    weight: 13,
    minCm: 35,
    maxCm: 56,
    bodyColor: '#94a3b8',
    finColor: '#475569',
    drainPerSec: 14,
    tapGain: 8.0,
    surgeChance: 0.14,
    surgePower: 7,
    maxFightSec: 11,
    desc: '수면 위로 힘차게 뛰어오르는 은빛 몸매의 숭어',
  },

  // 2성 · 고급 (보통: 리듬감 있는 중간 연타)
  {
    id: 'ureok',
    name: '우럭',
    grade: 'uncommon',
    gradeLabel: '고급',
    difficulty: 2,
    difficultyText: '보통',
    price: 420,
    weight: 12,
    minCm: 26,
    maxCm: 46,
    bodyColor: '#64748b',
    finColor: '#1e293b',
    drainPerSec: 17.5,
    tapGain: 6.4,
    surgeChance: 0.2,
    surgePower: 8,
    maxFightSec: 12.5,
    desc: '바위 틈에 숨어 있다가 미끼를 덥석 무는 쫄깃한 우럭',
  },
  {
    id: 'gwangeo',
    name: '광어',
    grade: 'uncommon',
    gradeLabel: '고급',
    difficulty: 2,
    difficultyText: '보통',
    price: 500,
    weight: 11,
    minCm: 38,
    maxCm: 66,
    bodyColor: '#b48a64',
    finColor: '#785538',
    drainPerSec: 18.8,
    tapGain: 6.0,
    surgeChance: 0.24,
    surgePower: 9,
    maxFightSec: 12.5,
    desc: '바닥에 납작하게 붙어 묵직하게 버티는 큼직한 광어',
  },
  {
    id: 'ingeo',
    name: '잉어',
    grade: 'uncommon',
    gradeLabel: '고급',
    difficulty: 2,
    difficultyText: '보통',
    price: 580,
    weight: 10,
    minCm: 40,
    maxCm: 68,
    bodyColor: '#fb923c',
    finColor: '#ea580c',
    drainPerSec: 20,
    tapGain: 5.7,
    surgeChance: 0.26,
    surgePower: 9,
    maxFightSec: 13,
    desc: '묵직한 손맛으로 낚싯대를 크게 휘게 만드는 잉어',
  },
  {
    id: 'megi',
    name: '메기',
    grade: 'uncommon',
    gradeLabel: '고급',
    difficulty: 2,
    difficultyText: '보통',
    price: 680,
    weight: 9,
    minCm: 45,
    maxCm: 78,
    bodyColor: '#57534e',
    finColor: '#292524',
    drainPerSec: 21.5,
    tapGain: 5.4,
    surgeChance: 0.28,
    surgePower: 10,
    maxFightSec: 13,
    desc: '긴 수염을 흔들며 깊은 물속으로 힘껏 끌어당기는 메기',
  },

  // 3성 · 희귀 (어려움: 빠르고 꾸준한 연타)
  {
    id: 'yeoneo',
    name: '연어',
    grade: 'rare',
    gradeLabel: '희귀',
    difficulty: 3,
    difficultyText: '어려움',
    price: 1100,
    weight: 7.5,
    minCm: 55,
    maxCm: 88,
    bodyColor: '#38bdf8',
    finColor: '#fb7185',
    drainPerSec: 25.5,
    tapGain: 4.4,
    surgeChance: 0.34,
    surgePower: 11,
    maxFightSec: 14,
    desc: '거센 물살을 거슬러 오르는 강력한 추진력의 은빛 연어',
  },
  {
    id: 'ssogari',
    name: '쏘가리',
    grade: 'rare',
    gradeLabel: '희귀',
    difficulty: 3,
    difficultyText: '어려움',
    price: 1280,
    weight: 6.5,
    minCm: 30,
    maxCm: 52,
    bodyColor: '#a3e635',
    finColor: '#4d7c0f',
    drainPerSec: 26.8,
    tapGain: 4.2,
    surgeChance: 0.36,
    surgePower: 11,
    maxFightSec: 14,
    desc: '호랑이 무늬가 돋보이는 민물 최고의 고급 어종 쏘가리',
  },
  {
    id: 'chamdom',
    name: '참돔',
    grade: 'rare',
    gradeLabel: '희귀',
    difficulty: 3,
    difficultyText: '어려움',
    price: 1450,
    weight: 6,
    minCm: 42,
    maxCm: 72,
    bodyColor: '#f87171',
    finColor: '#fb923c',
    drainPerSec: 28,
    tapGain: 4.0,
    surgeChance: 0.38,
    surgePower: 12,
    maxFightSec: 14.5,
    desc: '고운 붉은 빛깔과 묵직한 힘으로 사랑받는 바다의 여왕 참돔',
  },
  {
    id: 'jangeo',
    name: '민물장어',
    grade: 'rare',
    gradeLabel: '희귀',
    difficulty: 3,
    difficultyText: '어려움',
    price: 1650,
    weight: 5.5,
    minCm: 60,
    maxCm: 105,
    bodyColor: '#ca8a04',
    finColor: '#713f12',
    drainPerSec: 29.5,
    tapGain: 3.85,
    surgeChance: 0.42,
    surgePower: 12,
    maxFightSec: 15,
    desc: '바닥 바위 틈에서 엄청난 힘으로 버티는 귀한 민물장어',
  },

  // 4성 · 영웅 (매우 어려움: 매우 빠르고 긴 연타 + 강한 저항)
  {
    id: 'bangeo',
    name: '방어',
    grade: 'epic',
    gradeLabel: '영웅',
    difficulty: 4,
    difficultyText: '매우 어려움',
    price: 2600,
    weight: 3.6,
    minCm: 75,
    maxCm: 112,
    bodyColor: '#60a5fa',
    finColor: '#facc15',
    drainPerSec: 34,
    tapGain: 3.25,
    surgeChance: 0.48,
    surgePower: 13,
    maxFightSec: 16,
    desc: '옆줄의 노란 띠와 폭발적인 질주력을 지닌 대물 방어',
  },
  {
    id: 'nong_eo',
    name: '농어',
    grade: 'epic',
    gradeLabel: '영웅',
    difficulty: 4,
    difficultyText: '매우 어려움',
    price: 3200,
    weight: 2.8,
    minCm: 65,
    maxCm: 98,
    bodyColor: '#94a3b8',
    finColor: '#334155',
    drainPerSec: 36,
    tapGain: 3.1,
    surgeChance: 0.52,
    surgePower: 14,
    maxFightSec: 16.5,
    desc: '바늘털이로 낚시꾼을 긴장시키는 거칠고 민첩한 대물 농어',
  },
  {
    id: 'doldom',
    name: '돌돔',
    grade: 'epic',
    gradeLabel: '영웅',
    difficulty: 4,
    difficultyText: '매우 어려움',
    price: 3900,
    weight: 2.3,
    minCm: 40,
    maxCm: 65,
    bodyColor: '#475569',
    finColor: '#0f172a',
    drainPerSec: 38,
    tapGain: 2.95,
    surgeChance: 0.55,
    surgePower: 14,
    maxFightSec: 16.5,
    desc: '검은 줄무늬와 단단한 이빨을 지닌 낚시꾼들의 로망 돌돔',
  },

  // 5성 · 전설 (극악: 최고 속도 + 장시간 집중 연타!)
  {
    id: 'cheolgapsangeo',
    name: '철갑상어',
    grade: 'legendary',
    gradeLabel: '전설',
    difficulty: 5,
    difficultyText: '극악',
    price: 6500,
    weight: 1.5,
    minCm: 110,
    maxCm: 175,
    bodyColor: '#64748b',
    finColor: '#38bdf8',
    drainPerSec: 42.5,
    tapGain: 2.65,
    surgeChance: 0.62,
    surgePower: 15,
    maxFightSec: 18,
    desc: '고대의 단단한 비늘을 두른 압도적인 크기의 철갑상어',
  },
  {
    id: 'chamchi',
    name: '참치 (참다랑어)',
    grade: 'legendary',
    gradeLabel: '전설',
    difficulty: 5,
    difficultyText: '극악',
    price: 8800,
    weight: 1.0,
    minCm: 140,
    maxCm: 230,
    bodyColor: '#1d4ed8',
    finColor: '#facc15',
    drainPerSec: 45,
    tapGain: 2.5,
    surgeChance: 0.66,
    surgePower: 16,
    maxFightSec: 18.5,
    desc: '시속 70km로 질주하는 바다의 제왕 초대형 참다랑어',
  },
  {
    id: 'cheongsae_chi',
    name: '청새치',
    grade: 'legendary',
    gradeLabel: '전설',
    difficulty: 5,
    difficultyText: '극악',
    price: 12000,
    weight: 0.6,
    minCm: 220,
    maxCm: 340,
    bodyColor: '#0284c7',
    finColor: '#7dd3fc',
    drainPerSec: 47.5,
    tapGain: 2.38,
    surgeChance: 0.72,
    surgePower: 16,
    maxFightSec: 19,
    desc: '날카로운 긴 주둥이로 수면을 가르는 전설의 대어 청새치',
  },
];

const LEGACY_FISH_ID_MAP: Record<string, string> = {
  pirami: 'bungeo',
  songsari: 'godeungeo',
  rainbow_trout: 'yeoneo',
  koi: 'chamdom',
  gold_bungeo: 'bungeo',
  salmon: 'yeoneo',
  eel: 'jangeo',
  sturgeon: 'cheolgapsangeo',
  king_crab: 'bangeo',
  blue_tang: 'doldom',
  royal_koi: 'bangeo',
  arowana: 'chamchi',
  golden_dragonfish: 'cheongsae_chi',
};

export function getFishSpecies(id: string): FishSpecies | undefined {
  const mappedId = LEGACY_FISH_ID_MAP[id] || id;
  return FISH_SPECIES.find((f) => f.id === mappedId);
}

export function pickRandomFishSpecies(): FishSpecies {
  const totalWeight = FISH_SPECIES.reduce((sum, f) => sum + f.weight, 0);
  let r = Math.random() * totalWeight;
  for (const f of FISH_SPECIES) {
    r -= f.weight;
    if (r <= 0) return f;
  }
  return FISH_SPECIES[0];
}

