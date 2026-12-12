import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ClubAudio } from './audio';
import {
  bindFastTouchButton,
  createMobileController,
  formatPromptForDevice,
  isMobileViewport,
  type MobileControllerApi,
} from '../mobile/mobileController';
import {
  appendCloudCoinTransaction,
  clearPhoneAuthSession,
  formatPhoneAuthError,
  loadCloudAccount,
  maskKoreanPhone,
  saveCloudAccount,
  sendFirebasePhoneOtp,
  signInWithGoogle,
  signOutGoogle,
  submitUserReport,
  subscribeAuth,
  syncCloudFriends,
  verifyFirebasePhoneOtp,
  type CloudAccountSnapshot,
} from '../firebase/cloudSync';
import {
  animAvatar,
  buildAppearance,
  createAvatar,
  disposeAvatar,
  mkNpcProfile,
  rndNpcStyle,
  type AvatarInstance,
} from './avatar';
import {
  ACTION_OPT,
  AFK_KICK_MS,
  AFK_WARN_MS,
  ARM_ARENA_EXIT_SPAWN,
  ARM_ARENA_RING_POS,
  ARM_NPC_TIERS,
  BG_PAUSE_MS,
  BOT_OPT,
  C_COLS,
  CLUB_HALF,
  COIN_PACKS,
  DAILY_EARN_CAP,
  DEF_STYLE,
  DM_UNLOCK_COST,
  FACE_OPT,
  FISH_DAILY_CATCH_LIMIT,
  FISH_EXCHANGE_RING_POS,
  FISH_LAKE_POS,
  FISH_PIER_RING_POS,
  FISH_SPECIES,
  FISH_STAND_POS,
  FISH_WINDOW_MS,
  FLOOR2_Y,
  H_COLS,
  HAIR_OPT,
  MAX_REAL_PLAYERS,
  PLAZA_LIMIT,
  S_COLS,
  SHOE_OPT,
  SIGNUP_BONUS_COINS,
  SKIN_COLS,
  TOP_OPT,
  V_COLS,
  VEH_OPT,
  VILLAGE_LIST,
  VIP_PACKAGES,
  WALL_HEIGHT,
  WRAP_OPT,
  escapeHtml,
  fmtCoins,
  genNick,
  genUid,
  getFishSpecies,
  getVillageConfig,
  hasBadWord,
  pickRandomFishSpecies,
  type ArmNpcDifficulty,
  type ArmNpcTierSpec,
  type BenchInfo,
  type CaughtFishRecord,
  type CheckoutItem,
  type ClubTableInfo,
  type ClubTableOccupancy,
  type CoinWalletState,
  type ColliderShape,
  type DmRecord,
  type FishSpecies,
  type FishingSaveState,
  type GenderId,
  type OptionItem,
  type PlayerStyle,
  type RankingEntry,
  type UserProfile,
  type VehicleInfo,
  type VillageId,
  type VipPackage,
  type WeeklyRankingSnapshot,
  type WorldId,
} from './types';
import { COIN_RECHARGE_COMING_SOON, requestCoinPackPayment } from './payment';
import { buildPremiumVehicle } from './vehicles';
import { buildAllWorlds } from './world';

interface RemotePlayerEntity {
  id: string;
  name: string;
  world: WorldId;
  av: AvatarInstance;
  style: PlayerStyle;
  profile: UserProfile;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetRy: number;
  action: string;
  moving: boolean;
  sitting: boolean;
  ridingVehId: string | null;
}

interface IncomingRideRequest {
  vehicleId: string;
  requesterId: string;
  requesterName: string;
  expiresAt: number;
}

interface ChampagneGirl {
  av: AvatarInstance;
  path: THREE.Vector3[];
  wpIdx: number;
  arrived: boolean;
  bottle: THREE.Mesh;
  spark: THREE.Mesh;
  angleOff: number;
}

interface ChampagneShowState {
  active: boolean;
  endTime: number;
  table: ClubTableInfo;
  pkg: VipPackage;
  club: 'club1' | 'club2';
  girls: ChampagneGirl[];
  group: THREE.Group;
  spotLight: THREE.PointLight;
}

interface ActiveInteract {
  type: 'portal' | 'exit' | 'bench' | 'vehicle' | 'table' | 'ranking' | 'slap_stage' | 'arm_stage' | 'fishing' | 'fish_exchange';
  label: string;
  target?: WorldId;
  bench?: BenchInfo;
  veh?: VehicleInfo;
  table?: ClubTableInfo;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /SwiftShader|llvmpipe|Software|ANGLE \(.*SwiftShader/i.test(rendererStr);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

export function initVillageApp(rootEl: HTMLElement, canvasMount: HTMLElement): () => void {
  const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const el = rootEl.querySelector(`#${id}`) || document.getElementById(id);
    if (!el) throw new Error(`Missing required element #${id}`);
    return el as T;
  };

  let disposed = false;
  const cleanups: (() => void)[] = [];
  const intervals: number[] = [];
  const timeouts: number[] = [];

  const addEv = <K extends keyof WindowEventMap>(
    target: Window | Document | HTMLElement,
    type: K | string,
    handler: EventListenerOrEventListenerObject,
    opts?: boolean | AddEventListenerOptions
  ) => {
    target.addEventListener(type, handler, opts);
    cleanups.push(() => target.removeEventListener(type, handler, opts));
  };

  const setInt = (fn: () => void, ms: number) => {
    const id = window.setInterval(fn, ms);
    intervals.push(id);
    return id;
  };

  const setTmo = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeouts.push(id);
    return id;
  };

  // ==========================================
  // 1. PERSISTENCE & CORE STATE
  // ==========================================
  let myProfile: UserProfile | null = null;
  try {
    const p = localStorage.getItem('pulse_member_profile_v1');
    if (p) myProfile = JSON.parse(p);
  } catch {
    myProfile = null;
  }
  let isMember = !!myProfile;
  let myNick = myProfile ? myProfile.name : genNick();

  // Firebase Cloud Sync State (Quota-Safe Debounced Sync)
  let firebaseUserUid: string | null = null;
  let firebaseUserEmail = '';
  let cloudUserDocExists = false;
  let cloudPublicDocExists = false;
  let cloudKnownFriendDocIds = new Set<string>();
  let cloudSyncTimer: number | null = null;
  let cloudFriendsTimer: number | null = null;
  let cloudSyncInFlight = false;
  let cloudSyncQueued = false;
  let cloudHydrating = false;
  let cloudWalletPassiveSec = 0;
  let pendingEnterAfterGoogle = false;
  let phoneSignupPendingForm = false;

  async function flushCloudAccountSync(): Promise<void> {
    if (!firebaseUserUid || !isMember || !myProfile || cloudHydrating) return;
    if (cloudSyncTimer !== null) {
      window.clearTimeout(cloudSyncTimer);
      cloudSyncTimer = null;
    }
    if (cloudSyncInFlight) {
      cloudSyncQueued = true;
      return;
    }
    const wallet = getActiveWallet();
    if (!wallet) return;

    const uid = firebaseUserUid;
    cloudSyncInFlight = true;
    cloudWalletPassiveSec = 0;
    try {
      await saveCloudAccount(
        uid,
        {
          profile: myProfile,
          style: playerStyle,
          unlocked: [...unlocked],
          ownedPasses,
          blockedUsers,
          wallet,
          email: firebaseUserEmail,
        },
        {
          isNewUserDoc: !cloudUserDocExists,
          isNewPublicDoc: !cloudPublicDocExists,
        }
      );
      if (firebaseUserUid === uid) {
        cloudUserDocExists = true;
        cloudPublicDocExists = true;
      }
    } catch (err) {
      console.error('Cloud account sync failed:', err);
    } finally {
      cloudSyncInFlight = false;
      if (cloudSyncQueued && firebaseUserUid === uid && !disposed) {
        cloudSyncQueued = false;
        scheduleCloudSync(1500);
      }
    }
  }

  function scheduleCloudSync(delayMs = 2500) {
    if (!firebaseUserUid || !isMember || !myProfile || cloudHydrating || disposed) return;
    if (cloudSyncTimer !== null) window.clearTimeout(cloudSyncTimer);
    cloudSyncTimer = window.setTimeout(() => {
      cloudSyncTimer = null;
      void flushCloudAccountSync();
    }, Math.max(400, delayMs));
  }

  function scheduleCloudFriendsSync(delayMs = 1500) {
    if (!firebaseUserUid || !isMember || !myProfile || !cloudUserDocExists || cloudHydrating || disposed) return;
    if (cloudFriendsTimer !== null) window.clearTimeout(cloudFriendsTimer);
    const uid = firebaseUserUid;
    cloudFriendsTimer = window.setTimeout(() => {
      cloudFriendsTimer = null;
      if (firebaseUserUid !== uid || !cloudUserDocExists) return;
      void syncCloudFriends(uid, friendsList, cloudKnownFriendDocIds)
        .then((nextIds) => {
          if (firebaseUserUid === uid) cloudKnownFriendDocIds = nextIds;
        })
        .catch((err) => {
          console.error('Cloud friends sync failed:', err);
        });
    }, Math.max(400, delayMs));
  }

  let blockedUsers: string[] = [];
  try {
    blockedUsers = JSON.parse(localStorage.getItem('pulse_blocked_users_v1') || '[]');
  } catch {
    blockedUsers = [];
  }
  const saveBlocked = () => {
    try {
      localStorage.setItem('pulse_blocked_users_v1', JSON.stringify(blockedUsers));
    } catch {
      /* ignore */
    }
    scheduleCloudSync(2500);
  };

  let unlocked = new Set<string>(['idle', 'dance', 'handsup', 'wave', 'none']);
  try {
    const u = localStorage.getItem('pulse_unlocked_items_v2');
    if (u) unlocked = new Set([...unlocked, ...JSON.parse(u)]);
  } catch {
    /* ignore */
  }
  const saveUnlocked = () => {
    try {
      localStorage.setItem('pulse_unlocked_items_v2', JSON.stringify([...unlocked]));
    } catch {
      /* ignore */
    }
    scheduleCloudSync(2000);
  };
  const FREE_KEYS = new Set(['idle', 'dance', 'handsup', 'wave', 'none']);
  const hasUnlocked = (key: string): boolean => FREE_KEYS.has(key) || (isMember && unlocked.has(key));

  function sanitizeStyleForGuest(st: PlayerStyle): PlayerStyle {
    if (isMember) return { ...st };
    const firstFree = (list: OptionItem[], cur: string) => {
      const f = list.find((o) => o.id === cur);
      if (f && f.price === 0) return cur;
      return (list.find((o) => o.price === 0) || list[0]).id;
    };
    return {
      ...st,
      action: firstFree(ACTION_OPT, st.action),
      hair: firstFree(HAIR_OPT[st.gender], st.hair),
      top: firstFree(TOP_OPT[st.gender], st.top),
      bottom: firstFree(BOT_OPT[st.gender], st.bottom),
      shoe: firstFree(SHOE_OPT, st.shoe),
      face: firstFree(FACE_OPT, st.face),
    };
  }

  let playerStyle: PlayerStyle = { ...DEF_STYLE };
  try {
    const s = localStorage.getItem('pulse_player_style_v3');
    if (s) playerStyle = { ...DEF_STYLE, ...JSON.parse(s) };
  } catch {
    playerStyle = { ...DEF_STYLE };
  }
  const saveStyle = () => {
    try {
      localStorage.setItem('pulse_player_style_v3', JSON.stringify(playerStyle));
    } catch {
      /* ignore */
    }
    scheduleCloudSync(2500);
  };

  let ownedPasses: Record<string, number> = {};
  try {
    ownedPasses = JSON.parse(localStorage.getItem('pulse_owned_passes_v1') || '{}');
  } catch {
    ownedPasses = {};
  }
  const saveOwnedPasses = () => {
    try {
      localStorage.setItem('pulse_owned_passes_v1', JSON.stringify(ownedPasses));
    } catch {
      /* ignore */
    }
    scheduleCloudSync(2000);
  };

  // Coin Wallet Persistence (Account-Scoped, Members Only)
  const todayDateKey = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  let coinWalletsMap: Record<string, CoinWalletState> = {};
  try {
    coinWalletsMap = JSON.parse(localStorage.getItem('pulse_coin_wallets_v1') || '{}');
  } catch {
    coinWalletsMap = {};
  }
  const saveCoinWallets = () => {
    try {
      localStorage.setItem('pulse_coin_wallets_v1', JSON.stringify(coinWalletsMap));
    } catch {
      /* ignore */
    }
  };

  function getActiveWallet(): CoinWalletState | null {
    if (!isMember || !myProfile) return null;
    const key = myProfile.phoneHash || myProfile.uid;
    if (!key) return null;
    const today = todayDateKey();
    let w = coinWalletsMap[key];
    if (!w) {
      w = {
        balance: SIGNUP_BONUS_COINS,
        dailyEarned: 0,
        dailyDate: today,
        welcomeClaimed: true,
        unlockedDmUids: [],
        freeItemTickets: 0,
        history: [{ at: Date.now(), delta: SIGNUP_BONUS_COINS, label: '첫 회원가입 웰컴 보너스' }],
      };
      coinWalletsMap[key] = w;
      saveCoinWallets();
    } else {
      if (w.dailyDate !== today) {
        w.dailyDate = today;
        w.dailyEarned = 0;
        saveCoinWallets();
      }
      if (!Array.isArray(w.unlockedDmUids)) w.unlockedDmUids = [];
      if (!Array.isArray(w.history)) w.history = [];
      if (typeof w.freeItemTickets !== 'number') w.freeItemTickets = 0;
    }
    return w;
  }

  function pushCoinLog(w: CoinWalletState, delta: number, label: string) {
    w.history.unshift({ at: Date.now(), delta, label });
    if (w.history.length > 30) w.history.length = 30;
    if (firebaseUserUid && !cloudHydrating) {
      scheduleCloudSync(1500);
      if (cloudUserDocExists) {
        void appendCloudCoinTransaction(firebaseUserUid, delta, w.balance, label).catch((err) => {
          console.error('Cloud coin transaction append failed:', err);
        });
      }
    }
  }

  let inWorldActive = false;
  let lastActiveAt = Date.now();
  let hiddenSinceAt: number | null = document.hidden ? Date.now() : null;
  let bgEarnPaused = false;
  let coinDirtyTicks = 0;
  let dmUnlockPendingUid: string | null = null;

  let friendsList: UserProfile[] = [];
  try {
    friendsList = JSON.parse(localStorage.getItem('pulse_friends_v1') || '[]');
  } catch {
    friendsList = [];
  }
  const saveFriends = () => {
    try {
      localStorage.setItem('pulse_friends_v1', JSON.stringify(friendsList));
    } catch {
      /* ignore */
    }
    scheduleCloudFriendsSync(1500);
  };

  let dmHistoryMap: Record<string, DmRecord> = {};
  try {
    dmHistoryMap = JSON.parse(localStorage.getItem('pulse_dm_history_v1') || '{}');
  } catch {
    dmHistoryMap = {};
  }
  const saveDmHistory = () => {
    try {
      localStorage.setItem('pulse_dm_history_v1', JSON.stringify(dmHistoryMap));
    } catch {
      /* ignore */
    }
  };

  let currentWorld: WorldId = 'plaza';
  let currentZone = '런던 광장';
  let currentAction = 'idle';
  let isFirstPerson = false;
  let cameraMode: 'normal' | 'shop' | 'garage' = 'normal';
  let lastWorldBeforeShop: WorldId = 'plaza';
  let lastPosBeforeShop = new THREE.Vector3(0, 0, 23.5);
  let selectedTableForVip: ClubTableInfo | null = null;
  let champagneShow: ChampagneShowState | null = null;
  let sessionOccupiedTable: {
    club: 'club1' | 'club2';
    tableId: string;
    pkg: VipPackage;
    shoutoutsLeft: number;
    shoutoutsTotal: number;
  } | null = null;

  let curSeat: { pos: THREE.Vector3; look: THREE.Vector3; label: string; isVip?: boolean; tag?: string } | null = null;
  let ridingVeh: VehicleInfo | null = null;
  let passengerVeh: VehicleInfo | null = null;
  let activeInteract: ActiveInteract | null = null;
  let myVehicleEntity: VehicleInfo | null = null;
  let mySessionId = `local_${Math.random().toString(36).slice(2, 10)}`;
  let nearbyOtherVeh: VehicleInfo | null = null;
  let incomingRideReq: IncomingRideRequest | null = null;
  let pendingDemoRide = false;
  const approvedVehicleIds = new Set<string>();

  interface IncomingTableRequest {
    tableId: string;
    club: 'club1' | 'club2';
    requesterId: string;
    requesterName: string;
    expiresAt: number;
  }
  const remoteClubTables = new Map<string, ClubTableOccupancy>();
  let mySeatedTable: { club: 'club1' | 'club2'; tableId: string; seatIdx: number } | null = null;
  let nearbyOtherTable: ClubTableOccupancy | null = null;
  let incomingTableReq: IncomingTableRequest | null = null;

  let draftStyle: PlayerStyle = { ...playerStyle };
  let garageDraft = { type: 'supercar', color: '#e8685a', wrap: 'none' };
  let garagePreviewMesh: THREE.Group | null = null;

  const toastEl = byId('toast-msg');
  let toastTm: number | null = null;
  function showToast(msg: string) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    if (toastTm) window.clearTimeout(toastTm);
    toastTm = setTmo(() => toastEl.classList.add('hidden'), 3000);
  }

  // ==========================================
  // 2. AUDIO ENGINE
  // ==========================================
  const audio = new ClubAudio(() => ({
    world: currentWorld,
    zone: currentZone,
    fishing: isFishingMode ? (fishPhase === 'bite' || fishPhase === 'reeling' ? 'battle' : 'calm') : 'off',
    armActive: Boolean(armMatch && armMatch.phase === 'active'),
  }));

  // ==========================================
  // 3. THREE.JS SCENE, RENDERER & LIGHTING
  // ==========================================
  const isSoftwareGl = detectSoftwareGl();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x38b6ff);
  scene.fog = new THREE.FogExp2(0x6fd0ff, 0.00105);

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 1200);
  camera.position.set(0, 8.8, 30);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;

  canvasMount.innerHTML = '';
  canvasMount.appendChild(renderer.domElement);

  // Subtle PMREM RoomEnvironment enabled ONLY in VIP Garage for glossy car reflections (null elsewhere for max FPS)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = null;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  const maxAniso = isSoftwareGl ? 2 : Math.min(16, renderer.capabilities.getMaxAnisotropy());

  addEv(renderer.domElement, 'webglcontextlost', (e) => {
    e.preventDefault();
  });
  addEv(renderer.domElement, 'webglcontextrestored', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.rotateSpeed = 0.42;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minPolarAngle = 0.24;

  // Crisp vivid Animal Crossing daylight rig (soft contact shadows handle grounding at zero shadow-pass cost)
  const ambientLight = new THREE.HemisphereLight(0xbfeaff, 0x52c44d, 1.24);
  scene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xfff2cc, 1.56);
  dirLight.position.set(55, 88, 65);
  scene.add(dirLight);

  // 1st-Person Vinyl Hands
  const fpArmsGroup = new THREE.Group();
  const fpSleeveMat = new THREE.MeshLambertMaterial({ color: playerStyle.topColor });
  const fpSkinMat = new THREE.MeshLambertMaterial({ color: playerStyle.skinTone || '#f2c8b8' });
  const makeFpArm = (sx: number) => {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.28, 5, 8), fpSleeveMat);
    s.rotation.x = Math.PI / 2.2;
    g.add(s);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), fpSkinMat);
    h.position.set(0, 0.02, -0.2);
    g.add(h);
    g.position.set(sx * 0.28, -0.24, -0.45);
    return g;
  };
  const fpLeftArm = makeFpArm(-1);
  const fpRightArm = makeFpArm(1);
  fpArmsGroup.add(fpLeftArm, fpRightArm);
  fpArmsGroup.visible = false;
  camera.add(fpArmsGroup);
  scene.add(camera);

  // ==========================================
  // 4. BUILD ALL WORLDS
  // ==========================================
  const worlds = buildAllWorlds(scene, maxAniso);
  const {
    plazaGroup,
    club1Group,
    club2Group,
    shopGroup,
    garageGroup,
    slapGroup,
    armGroup,
    garagePreviewHolder,
    plazaWalkables,
    club1Walkables,
    club2Walkables,
    slapWalkables,
    armWalkables,
    plazaColliders,
    club1Colliders,
    club2Colliders,
    slapColliders,
    armColliders,
    plazaBenches,
    plazaVehicles,
    club1Tables,
    club2Tables,
    villageLampLights,
    villageLampBulbs,
    villageLampHalos,
    cloudsGroup,
    fountainWater,
    club1Floor2Mat,
    club1RailMat,
    club2Floor2Mat,
    limeFlashLight1,
    blueFlashLight1,
    djSpot1,
    strobeLight1,
    djLedBars1,
    speakers1,
    updateLed1,
    goldLight2,
    limeFlashLight2,
    strobeLight2,
    led2Cube,
    updateLed2,
    updateRankingBoard,
    slapSpotLeft,
    slapSpotRight,
    slapChalkPool,
    triggerSlapChalkBurst,
    updateAdBoards,
    applyVillageTheme,
    updateVillageWeather,
    fishingRig,
    armRig,
  } = worlds;

  // Slap Arena Referee NPC (black & white striped shirt feel behind center podium)
  const slapRefereeAv = createAvatar(
    '심판',
    {
      ...DEF_STYLE,
      gender: 'male',
      hair: 'short',
      hairColor: '#23242b',
      top: 'shirt',
      topColor: '#f5f5f5',
      bottom: 'slim',
      bottomColor: '#18181b',
      shoe: 'basic',
      shoeColor: '#18181b',
      face: 'chic',
    },
    false,
    null,
    undefined,
    maxAniso
  );
  slapRefereeAv.group.position.set(0, 0.6, -3.75);
  slapRefereeAv.group.rotation.y = 0;
  slapGroup.add(slapRefereeAv.group);

  // Arm Wrestling Arena Referee NPC behind center table
  const armRefereeAv = createAvatar(
    '팔씨름 심판',
    {
      ...DEF_STYLE,
      gender: 'male',
      hair: 'dandy',
      hairColor: '#23242b',
      top: 'shirt',
      topColor: '#fef3c7',
      bottom: 'slim',
      bottomColor: '#18181b',
      shoe: 'basic',
      shoeColor: '#18181b',
      face: 'chic',
    },
    false,
    null,
    undefined,
    maxAniso
  );
  armRefereeAv.group.position.set(0, 0.78, -3.95);
  armRefereeAv.group.rotation.y = 0;
  armGroup.add(armRefereeAv.group);

  // ==========================================
  // 5. VILLAGE THEME & REAL-TIME LOCAL SKY (London GMT/BST · Seoul KST · Tokyo JST · Zermatt CET/CEST)
  // ==========================================
  let currentVillage: VillageId = 'london';
  const villageCounts: Record<VillageId, { current: number; max: number }> = {
    london: { current: 1, max: MAX_REAL_PLAYERS },
    seoul: { current: 0, max: MAX_REAL_PLAYERS },
    tokyo: { current: 0, max: MAX_REAL_PLAYERS },
    zermatt: { current: 0, max: MAX_REAL_PLAYERS },
  };
  let hasShownInitialVillageToast = false;
  const villagesModal = byId('modal-villages');
  const villageListEl = byId('village-list');
  const villageSwitchBtn = byId('btn-village-switch');

  function parseVillageId(val: unknown): VillageId {
    if (val === 'seoul') return 'seoul';
    if (val === 'tokyo') return 'tokyo';
    if (val === 'zermatt') return 'zermatt';
    return 'london';
  }

  function currentVillageName(): string {
    return getVillageConfig(currentVillage).name;
  }

  function currentVillagePlazaLabel(): string {
    if (currentVillage === 'seoul') return '서울 광장';
    if (currentVillage === 'tokyo') return '도쿄 광장';
    if (currentVillage === 'zermatt') return '체르마트 광장';
    return '런던 광장';
  }

  const villageTimeFormatters: Record<VillageId, Intl.DateTimeFormat> = {
    london: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
    seoul: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
    tokyo: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
    zermatt: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Zurich',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
  };

  function updateVillageSky() {
    const formatter = villageTimeFormatters[currentVillage] || villageTimeFormatters.london;
    const parts = formatter.formatToParts(new Date());
    let h = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    if (h === 24) h = 0;
    const t = h + m / 60;
    const isSeoul = currentVillage === 'seoul';
    const isTokyo = currentVillage === 'tokyo';
    const isZermatt = currentVillage === 'zermatt';
    let skyHex = isZermatt ? 0x10213d : isTokyo ? 0x161433 : isSeoul ? 0x14213d : 0x162447;
    let fogHex = isZermatt ? 0x1c3557 : isTokyo ? 0x261a3f : isSeoul ? 0x1d2e52 : 0x1b2d56;
    let ambI = isZermatt ? 1.05 : 0.95;
    let dirI = isZermatt ? 0.88 : 0.78;
    let dirCol = isZermatt ? 0xdbeafe : isTokyo ? 0xffd1dc : isSeoul ? 0xcbd9ff : 0xb8d4ff;
    let lampOn = true;

    if (t >= 8 && t < 16.5) {
      skyHex = isZermatt ? 0x7dd3fc : isTokyo ? 0x54beff : isSeoul ? 0x4cc4ff : 0x38b6ff;
      fogHex = isZermatt ? 0xdbeafe : isTokyo ? 0x9cd8ff : isSeoul ? 0x86dbff : 0x6fd0ff;
      ambI = isZermatt ? 1.28 : 1.24;
      dirI = isZermatt ? 1.48 : 1.56;
      dirCol = isZermatt ? 0xf8fbff : isTokyo ? 0xfff0e6 : isSeoul ? 0xfff5dc : 0xfff2cc;
      lampOn = false;
    } else if (t >= 16.5 && t < 19) {
      // Swiss Alpenglow rosy winter dusk in Zermatt
      skyHex = isZermatt ? 0xf48fb1 : isTokyo ? 0xff6b81 : isSeoul ? 0xff7f6b : 0xff7b47;
      fogHex = isZermatt ? 0xfce7f3 : isTokyo ? 0xffa6b8 : isSeoul ? 0xffa899 : 0xff9d6e;
      ambI = 1.18;
      dirI = 1.38;
      dirCol = isZermatt ? 0xffd1dc : isTokyo ? 0xffb8a8 : isSeoul ? 0xffc694 : 0xffbd7a;
      lampOn = true;
    } else if (t >= 5.5 && t < 8) {
      skyHex = isZermatt ? 0x93c5fd : isTokyo ? 0x84c4ff : isSeoul ? 0x7bc2ff : 0x68b5ff;
      fogHex = isZermatt ? 0xe0f2fe : isTokyo ? 0xb4dcff : isSeoul ? 0xa3d4ff : 0x8cc9ff;
      ambI = 1.2;
      dirI = 1.28;
      dirCol = isZermatt ? 0xeef6ff : 0xffe0b2;
      lampOn = t < 6.8;
    }

    if (currentWorld === 'plaza') {
      (scene.background as THREE.Color).setHex(skyHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(fogHex);
        scene.fog.density = isZermatt ? 0.00125 : 0.00105;
      }
      ambientLight.intensity = ambI;
      dirLight.intensity = dirI;
      dirLight.color.setHex(dirCol);
      villageLampLights.forEach((l) => (l.intensity = lampOn ? 115 : 0));
      villageLampHalos.forEach((hObj) => (hObj.visible = lampOn));
      villageLampBulbs.forEach((b) =>
        (b.material as THREE.MeshBasicMaterial).color.setHex(lampOn ? 0xffe699 : 0xeef2e6)
      );
    }
  }
  setInt(updateVillageSky, 30000);

  // ==========================================
  // 6. AVATARS, NPCS, REMOTE PLAYERS & TARGET RING
  // ==========================================
  const targetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.72, 24),
    new THREE.MeshBasicMaterial({ color: 0x45b87b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.y = 0.08;
  targetRing.visible = false;
  scene.add(targetRing);

  const player = createAvatar(myNick, { ...playerStyle, action: currentAction }, true, myProfile, fpSleeveMat, maxAniso);
  player.action = currentAction;
  player.group.position.set(0, 0, 23.5);
  scene.add(player.group);

  const plazaNpcs: AvatarInstance[] = [];
  const club1Npcs: AvatarInstance[] = [];
  const club2Npcs: AvatarInstance[] = [];
  const remotePlayers = new Map<string, RemotePlayerEntity>();
  const remoteVehicles = new Map<string, VehicleInfo>();

  const pNames = ['도윤', '지아', '현우', '서연', '민재', '유나'];
  const pSpots: [number, number][] = [
    [-10.2, 11.2],
    [-24, -4],
    [-6, -6],
    [9.5, 11],
    [23, -4],
    [15, 15.5],
  ];
  const c1Names = ['하린', '태오', '수빈', '시우', '채원', '은우', '나연', '지훈', '다인', '준혁', '예진', '도현'];
  const c2Names = ['로라', '제이', '아린', '레오', '소율', '카인', '미아', '노아', '세아', '에단', '유리', '리암'];

  pNames.forEach((nm, i) => {
    const st = rndNpcStyle();
    const prof = mkNpcProfile(nm, st.gender);
    const av = createAvatar(nm, st, false, prof, undefined, maxAniso);
    const [nx, nz] = pSpots[i];
    av.group.position.set(nx, 0, nz);
    av.action = i % 3 === 0 ? 'wave' : 'idle';
    plazaGroup.add(av.group);
    plazaNpcs.push(av);
  });

  const dj1Av = createAvatar(
    'DJ ASTER',
    {
      gender: 'male',
      skinTone: '#f2c8b8',
      action: 'handsup',
      hair: 'beanie',
      hairColor: '#23242b',
      top: 'hoodie',
      topColor: '#45b87b',
      bottom: 'cargo',
      bottomColor: '#2c3038',
      shoe: 'led_neon',
      shoeColor: '#f5f3ec',
      face: 'sunglasses',
    },
    false,
    null,
    undefined,
    maxAniso
  );
  dj1Av.group.position.set(0, 1.4, -29.5);
  dj1Av.baseY = 1.4;
  club1Group.add(dj1Av.group);

  c1Names.forEach((nm, i) => {
    const st = rndNpcStyle();
    const prof = mkNpcProfile(nm, st.gender);
    const av = createAvatar(nm, st, false, prof, undefined, maxAniso);
    const up = i >= 8;
    av.group.position.set(up ? (i % 2 === 0 ? -25 : 25) : -14 + (i % 4) * 9, up ? FLOOR2_Y : 0, up ? -8 + (i - 8) * 7 : -14 + Math.floor(i / 4) * 11);
    av.baseY = up ? FLOOR2_Y : 0;
    av.action = i % 3 === 0 ? 'handsup' : 'dance';
    club1Group.add(av.group);
    club1Npcs.push(av);
  });

  const dj2Av = createAvatar(
    'DJ NOIR',
    {
      gender: 'female',
      skinTone: '#f7ddd4',
      action: 'handsup',
      hair: 'long',
      hairColor: '#5b4332',
      top: 'y2k',
      topColor: '#e8a848',
      bottom: 'skirt',
      bottomColor: '#2c3038',
      shoe: 'gold_wing',
      shoeColor: '#f5f3ec',
      face: 'sunglasses',
    },
    false,
    null,
    undefined,
    maxAniso
  );
  dj2Av.group.position.set(0, 1.2, 0);
  dj2Av.baseY = 1.2;
  club2Group.add(dj2Av.group);

  c2Names.forEach((nm, i) => {
    const st = rndNpcStyle();
    const prof = mkNpcProfile(nm, st.gender);
    const av = createAvatar(nm, st, false, prof, undefined, maxAniso);
    const a = (i / 12) * Math.PI * 2;
    const up = i >= 8;
    const r = up ? 24 : 11.5;
    av.group.position.set(Math.cos(a) * r, up ? FLOOR2_Y : 0, Math.sin(a) * r);
    av.baseY = up ? FLOOR2_Y : 0;
    av.group.lookAt(0, av.baseY, 0);
    av.action = i % 2 === 0 ? 'handsup' : 'dance';
    club2Group.add(av.group);
    club2Npcs.push(av);
  });

  // ==========================================
  // 6B. REAL-TIME 100-PLAYER WEBSOCKET CLIENT (NPCs EXCLUDED)
  // ==========================================
  const playerCountEl = byId('player-count-display');
  const entryCapBadge = byId('entry-capacity-badge');
  let ws: WebSocket | null = null;
  let wsConnected = false;
  let wsEverEntered = false;
  let roomCurrentPlayers = 1;
  let roomMaxPlayers = MAX_REAL_PLAYERS;
  let wsReconnectTmo: number | null = null;
  let wsRoomFullBlocked = false;
  let hasAssignedInitialVillage = false;

  function updateVillageCountsFromPayload(raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const rec = raw as Record<string, { current?: number; max?: number }>;
    for (const v of VILLAGE_LIST) {
      const item = rec[v.id];
      if (item && typeof item.current === 'number') {
        villageCounts[v.id] = {
          current: Math.max(0, item.current),
          max: typeof item.max === 'number' && item.max > 0 ? item.max : MAX_REAL_PLAYERS,
        };
      }
    }
    if (!villagesModal.classList.contains('hidden')) {
      renderVillageModal();
    }
  }

  function syncVillageUI(village: VillageId) {
    const vCfg = getVillageConfig(village);
    applyVillageTheme(village);
    updateVillageSky();
    villageSwitchBtn.classList.toggle('seoul-theme', village === 'seoul');
    villageSwitchBtn.classList.toggle('tokyo-theme', village === 'tokyo');
    villageSwitchBtn.classList.toggle('zermatt-theme', village === 'zermatt');
    if (currentWorld === 'plaza') {
      byId('brand-title').textContent = vCfg.name;
      currentZone = currentVillagePlazaLabel();
    }
    byId('entry-badge').textContent = `${vCfg.enTitle} · PULSE & NOIR`;
    byId('entry-title').textContent = vCfg.name;
    byId('chat-title').textContent = `${vCfg.name} 전체 채팅`;
    byId('shop-title').textContent = `${vCfg.name} 스타일 샵`;
    byId('coin-shop-title').textContent = `${vCfg.name} 코인 지갑`;
    byId('guide-title').textContent = `${vCfg.name} 이용 가이드`;
    byId('ranking-title').textContent = '전체 빌리지 주간 랭킹 보드';
    if (!villagesModal.classList.contains('hidden')) {
      renderVillageModal();
    }
  }

  function renderVillageModal() {
    villageListEl.innerHTML = '';
    for (const v of VILLAGE_LIST) {
      const info = villageCounts[v.id] || { current: 0, max: MAX_REAL_PLAYERS };
      const isCurrent = v.id === currentVillage;
      const isFull = !isCurrent && info.current >= info.max;
      const ratio = info.max > 0 ? info.current / info.max : 0;
      let statusLabel = '여유';
      let statusClass = '';
      if (isCurrent) {
        statusLabel = '현재 위치';
        statusClass = 'current';
      } else if (isFull) {
        statusLabel = '만원';
        statusClass = 'full';
      } else if (ratio >= 0.75) {
        statusLabel = '혼잡';
        statusClass = 'busy';
      } else if (ratio >= 0.4) {
        statusLabel = '보통';
        statusClass = '';
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      const themeCardCls =
        v.id === 'seoul'
          ? ' seoul-card'
          : v.id === 'tokyo'
            ? ' tokyo-card'
            : v.id === 'zermatt'
              ? ' zermatt-card'
              : '';
      btn.className = `village-card${themeCardCls}${isCurrent ? ' active' : ''}${isFull ? ' full' : ''}`;
      btn.disabled = isFull;
      btn.innerHTML = `
        <div class="village-card-left">
          <div class="village-card-top">
            <span class="village-card-name">${escapeHtml(v.name)}</span>
            <span class="village-card-badge">${escapeHtml(v.badge)}</span>
          </div>
          <div class="village-card-sub">${escapeHtml(v.subtitle)}</div>
        </div>
        <div class="village-card-right">
          <span class="village-count-text">${info.current} / ${info.max}명</span>
          <span class="village-status-pill ${statusClass}">${statusLabel}</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (isCurrent) {
          villagesModal.classList.add('hidden');
          return;
        }
        if (isFull) {
          showToast(`${v.name} 정원(${info.max}명)이 가득 찼습니다.`);
          return;
        }
        villagesModal.classList.add('hidden');
        requestVillageSwitch(v.id);
      });
      villageListEl.appendChild(btn);
    }
  }

  function clearOtherVillageEntities() {
    for (const rpId of Array.from(remotePlayers.keys())) {
      removeRemotePlayer(rpId);
    }
    for (const rvId of Array.from(remoteVehicles.keys())) {
      removeRemoteVehicle(rvId);
    }
    despawnMyVehicle(false);
    if (ridingVeh) ridingVeh = null;
    if (passengerVeh) passengerVeh = null;
    curSeat = null;
    mySeatedTable = null;
    incomingTableReq = null;
    nearbyOtherTable = null;
    remoteClubTables.clear();
    for (const tb of [...club1Tables, ...club2Tables]) {
      tb.bottlesGroup.clear();
      tb.updateSign(tb.name, false);
    }
    moveTarget = null;
    targetRing.visible = false;
  }

  function requestVillageSwitch(target: VillageId) {
    if (target === currentVillage) return;
    if (slapMatch?.isParticipant || armMatch?.isParticipant) {
      showToast('경기 중에는 다른 빌리지로 이동할 수 없습니다.');
      return;
    }
    if (isFishingMode) exitFishingMode(false);
    hasAssignedInitialVillage = true;
    if (wsConnected) {
      wsSend({ type: 'village:switch', village: target });
      return;
    }
    // Offline fallback
    clearOtherVillageEntities();
    villageCounts[currentVillage].current = Math.max(0, villageCounts[currentVillage].current - 1);
    currentVillage = target;
    villageCounts[currentVillage].current = Math.max(1, villageCounts[currentVillage].current + 1);
    syncVillageUI(currentVillage);
    updateRoomCapacityUI(villageCounts[currentVillage].current, villageCounts[currentVillage].max);
    switchWorld('plaza', false, false, true);
    addChat('', `${currentVillageName()} 광장으로 이동했습니다!`, true);
    showToast(`${currentVillageName()}로 이동했습니다!`);
  }

  addEv(villageSwitchBtn, 'click', () => {
    if (slapMatch?.isParticipant || armMatch?.isParticipant) {
      showToast('경기 중에는 다른 빌리지로 이동할 수 없습니다.');
      return;
    }
    closeHudMenu();
    renderVillageModal();
    villagesModal.classList.remove('hidden');
    void refreshRoomStatus();
  });

  addEv(byId('btn-villages-close'), 'click', () => {
    villagesModal.classList.add('hidden');
  });

  addEv(villagesModal, 'click', (ev) => {
    if (ev.target === villagesModal) villagesModal.classList.add('hidden');
  });

  function updateRoomCapacityUI(current: number, max: number) {
    roomCurrentPlayers = Math.max(0, current);
    roomMaxPlayers = max || MAX_REAL_PLAYERS;
    playerCountEl.textContent = `접속 ${Math.max(1, roomCurrentPlayers)}/${roomMaxPlayers}`;
    const totalCurrent = VILLAGE_LIST.reduce((acc, v) => acc + (villageCounts[v.id]?.current || 0), 0);
    const totalMax = VILLAGE_LIST.reduce((acc, v) => acc + (villageCounts[v.id]?.max || MAX_REAL_PLAYERS), 0);
    const isAllFull = totalCurrent >= totalMax;
    entryCapBadge.textContent = isAllFull
      ? `전체 빌리지 정원 마감: ${totalCurrent} / ${totalMax}명 (NPC 제외)`
      : `전체 빌리지 접속 인원: ${totalCurrent} / ${totalMax}명 · 자동 분산 입장`;
    entryCapBadge.classList.toggle('full', isAllFull);
  }

  async function refreshRoomStatus() {
    try {
      const resp = await fetch('/api/room/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok?: boolean;
        currentPlayers?: number;
        maxPlayers?: number;
        totalPlayers?: number;
        maxTotalPlayers?: number;
        villages?: Record<string, { current: number; max: number }>;
      };
      if (data.ok) {
        if (data.villages) {
          updateVillageCountsFromPayload(data.villages);
        }
        const curCount = data.villages?.[currentVillage]?.current ?? data.currentPlayers;
        const curMax = data.villages?.[currentVillage]?.max ?? data.maxPlayers ?? MAX_REAL_PLAYERS;
        if (typeof curCount === 'number') {
          updateRoomCapacityUI(curCount, curMax);
        }
      }
    } catch {
      /* ignore transient fetch errors */
    }
  }
  refreshRoomStatus();

  function wsSend(payload: Record<string, unknown>) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function getWorldGroup(w: WorldId): THREE.Group {
    if (w === 'club1') return club1Group;
    if (w === 'club2') return club2Group;
    if (w === 'slap') return slapGroup;
    if (w === 'arm') return armGroup;
    return plazaGroup;
  }

  function buildNetProfile(raw: Record<string, unknown> | null | undefined, fallbackName: string, id: string): UserProfile {
    if (raw && typeof raw === 'object') {
      return {
        uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : `#${id.slice(-5).toUpperCase()}`,
        name: typeof raw.name === 'string' && raw.name ? raw.name : fallbackName,
        age: typeof raw.age === 'number' ? raw.age : 25,
        gender: raw.gender === '여성' ? '여성' : '남성',
        mbti: typeof raw.mbti === 'string' && raw.mbti ? raw.mbti : 'ENFP',
        ideal: typeof raw.ideal === 'string' ? raw.ideal : '',
        interest: typeof raw.interest === 'string' ? raw.interest : '',
        status: typeof raw.status === 'string' ? raw.status : `${currentVillageName()} 산책 중`,
        address: typeof raw.address === 'string' ? raw.address.trim() : '',
        oneLiner: typeof raw.oneLiner === 'string' ? raw.oneLiner.trim() : '',
      };
    }
    return {
      uid: `#${id.slice(-5).toUpperCase()}`,
      name: fallbackName,
      age: 24,
      gender: '남성',
      mbti: 'ENFP',
      ideal: '즐거운 대화',
      interest: `${currentVillageName()} 탐험`,
      status: '비회원 방문 중',
    };
  }

  function upsertRemotePlayer(data: Record<string, unknown>) {
    const id = typeof data.id === 'string' ? data.id : '';
    if (!id || id === mySessionId) return;
    const name = typeof data.name === 'string' && data.name ? data.name : '여행자';
    const worldRaw = data.world;
    const world: WorldId =
      worldRaw === 'club1' ||
      worldRaw === 'club2' ||
      worldRaw === 'shop' ||
      worldRaw === 'garage' ||
      worldRaw === 'slap' ||
      worldRaw === 'arm'
        ? worldRaw
        : 'plaza';
    const rawStyle = data.style && typeof data.style === 'object' ? (data.style as Partial<PlayerStyle>) : {};
    const mergedStyle: PlayerStyle = { ...DEF_STYLE, ...rawStyle };
    const prof = buildNetProfile(data.profile as Record<string, unknown> | null | undefined, name, id);
    const px = typeof data.x === 'number' ? data.x : 0;
    const py = typeof data.y === 'number' ? data.y : 0;
    const pz = typeof data.z === 'number' ? data.z : 23.5;
    const ry = typeof data.ry === 'number' ? data.ry : 0;

    let entity = remotePlayers.get(id);
    if (!entity) {
      const av = createAvatar(name, mergedStyle, false, prof, undefined, maxAniso);
      av.group.position.set(px, py, pz);
      av.group.rotation.y = ry;
      const inVisibleWorld =
        world === 'plaza' || world === 'club1' || world === 'club2' || world === 'slap' || world === 'arm';
      av.group.visible = inVisibleWorld && !blockedUsers.includes(name);
      getWorldGroup(world).add(av.group);
      entity = {
        id,
        name,
        world,
        av,
        style: mergedStyle,
        profile: prof,
        targetX: px,
        targetY: py,
        targetZ: pz,
        targetRy: ry,
        action: typeof data.action === 'string' ? data.action : 'idle',
        moving: Boolean(data.moving),
        sitting: Boolean(data.sitting),
        ridingVehId: typeof data.ridingVehId === 'string' ? data.ridingVehId : null,
      };
      remotePlayers.set(id, entity);
      return;
    }

    const styleChanged = JSON.stringify(entity.style) !== JSON.stringify(mergedStyle);
    if (styleChanged) {
      entity.style = mergedStyle;
      buildAppearance(entity.av, mergedStyle, undefined, maxAniso);
    }
    if (entity.name !== name || entity.profile.gender !== prof.gender) {
      entity.name = name;
      entity.av.nickSprite.userData.updateNick(name, prof.gender);
    }
    entity.profile = prof;
    entity.av.profile = prof;

    if (entity.world !== world) {
      entity.av.group.parent?.remove(entity.av.group);
      entity.world = world;
      getWorldGroup(world).add(entity.av.group);
      entity.av.group.position.set(px, py, pz);
    }
    const inVisibleWorld =
      world === 'plaza' || world === 'club1' || world === 'club2' || world === 'slap' || world === 'arm';
    entity.av.group.visible = inVisibleWorld && !blockedUsers.includes(name);
    entity.targetX = px;
    entity.targetY = py;
    entity.targetZ = pz;
    entity.targetRy = ry;
    if (typeof data.action === 'string') entity.action = data.action;
    entity.moving = Boolean(data.moving);
    entity.sitting = Boolean(data.sitting);
    entity.ridingVehId = typeof data.ridingVehId === 'string' ? data.ridingVehId : null;
  }

  function removeRemotePlayer(id: string) {
    const entity = remotePlayers.get(id);
    if (!entity) return;
    entity.av.group.parent?.remove(entity.av.group);
    disposeAvatar(entity.av);
    remotePlayers.delete(id);
    if (incomingRideReq && incomingRideReq.requesterId === id) {
      incomingRideReq = null;
    }
    if (incomingTableReq && incomingTableReq.requesterId === id) {
      incomingTableReq = null;
    }
    for (const [vid, rv] of Array.from(remoteVehicles.entries())) {
      if (rv.ownerId === id) {
        removeRemoteVehicle(vid);
      }
    }
  }

  function disposeVehicleObject(group: THREE.Object3D) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && typeof (m as THREE.Material).dispose === 'function') {
            (m as THREE.Material).dispose();
          }
        }
      }
    });
  }

  function despawnMyVehicle(notifyServer = true) {
    const toRemove: VehicleInfo[] = [];
    if (myVehicleEntity) toRemove.push(myVehicleEntity);
    for (const v of plazaVehicles) {
      if (!v.isNpcDemo && !toRemove.includes(v)) {
        toRemove.push(v);
      }
    }
    for (const v of toRemove) {
      if (ridingVeh === v) ridingVeh = null;
      if (passengerVeh === v) passengerVeh = null;
      if (incomingRideReq && incomingRideReq.vehicleId === v.id) {
        incomingRideReq = null;
      }
      if (notifyServer) {
        if (v.passengerId) {
          wsSend({ type: 'ride:leave', vehicleId: v.id });
        }
        wsSend({ type: 'vehicle:despawn', id: v.id });
      }
      v.passengerId = null;
      v.group.parent?.remove(v.group);
      plazaGroup.remove(v.group);
      disposeVehicleObject(v.group);
      const idx = plazaVehicles.indexOf(v);
      if (idx >= 0) plazaVehicles.splice(idx, 1);
    }
    if (mySessionId) {
      for (const [vid, rv] of Array.from(remoteVehicles.entries())) {
        if (rv.ownerId === mySessionId) {
          removeRemoteVehicle(vid);
        }
      }
    }
    myVehicleEntity = null;
  }

  function upsertRemoteVehicle(v: Record<string, unknown>) {
    const vid = typeof v.id === 'string' ? v.id : '';
    const ownerId = typeof v.ownerId === 'string' ? v.ownerId : '';
    if (!vid || (mySessionId && ownerId === mySessionId)) return;
    const vType = typeof v.type === 'string' ? v.type : 'supercar';
    const vColor = typeof v.color === 'string' ? v.color : '#e8685a';
    const vWrap = typeof v.wrap === 'string' ? v.wrap : 'none';

    // Ensure at most 1 active remote vehicle per owner: remove any older vehicle owned by this player
    if (ownerId) {
      for (const [otherVid, otherVeh] of Array.from(remoteVehicles.entries())) {
        if (otherVid !== vid && otherVeh.ownerId === ownerId) {
          removeRemoteVehicle(otherVid);
        }
      }
    }

    const existing = remoteVehicles.get(vid);
    if (existing) {
      const sameSpec =
        existing.type === vType &&
        existing.group.userData.color === vColor &&
        existing.group.userData.wrap === vWrap;
      if (sameSpec) {
        if (typeof v.x === 'number' && typeof v.z === 'number') existing.group.position.set(v.x, 0, v.z);
        if (typeof v.ry === 'number') existing.group.rotation.y = v.ry;
        existing.passengerId = typeof v.passengerId === 'string' ? v.passengerId : null;
        return;
      }
      removeRemoteVehicle(vid);
    }

    const built = buildPremiumVehicle(vType, vColor, vWrap, maxAniso, {
      id: vid,
      ownerId,
      ownerName: typeof v.ownerName === 'string' ? v.ownerName : '유저',
    });
    built.group.userData.vType = vType;
    built.group.userData.color = vColor;
    built.group.userData.wrap = vWrap;
    built.group.position.set(typeof v.x === 'number' ? v.x : 0, 0, typeof v.z === 'number' ? v.z : 0);
    built.group.rotation.y = typeof v.ry === 'number' ? v.ry : 0;
    built.passengerId = typeof v.passengerId === 'string' ? v.passengerId : null;
    plazaGroup.add(built.group);
    remoteVehicles.set(vid, built);
  }

  function removeRemoteVehicle(vid: string) {
    const veh = remoteVehicles.get(vid);
    if (!veh) return;
    if (passengerVeh && passengerVeh.id === vid) {
      passengerVeh = null;
      showToast('차량 소유자가 차량을 변경하거나 접속을 종료하여 동승에서 하차했습니다.');
    }
    if (ridingVeh && ridingVeh.id === vid) {
      ridingVeh = null;
      showToast('차량 소유자가 차량을 변경하거나 접속을 종료하여 하차했습니다.');
    }
    approvedVehicleIds.delete(vid);
    veh.group.parent?.remove(veh.group);
    plazaGroup.remove(veh.group);
    disposeVehicleObject(veh.group);
    remoteVehicles.delete(vid);
  }

  function findVehicleById(vid: string): VehicleInfo | null {
    if (myVehicleEntity && myVehicleEntity.id === vid) return myVehicleEntity;
    const rv = remoteVehicles.get(vid);
    if (rv) return rv;
    return plazaVehicles.find((v) => v.id === vid) || null;
  }

  function sendPlayerMeta() {
    if (!wsConnected) return;
    wsSend({
      type: 'player:meta',
      name: myNick,
      world: currentWorld,
      style: playerStyle,
      profile: myProfile
        ? {
            uid: myProfile.uid,
            name: myProfile.name,
            age: myProfile.age,
            gender: myProfile.gender,
            mbti: myProfile.mbti,
            ideal: myProfile.ideal,
            interest: myProfile.interest,
            status: myProfile.status,
            address: myProfile.address || '',
            oneLiner: myProfile.oneLiner || '',
          }
        : null,
    });
  }

  function connectRoomSocket() {
    if (disposed || wsRoomFullBlocked) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = hasAssignedInitialVillage ? `?village=${encodeURIComponent(currentVillage)}` : '';
    const sock = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
    ws = sock;

    sock.addEventListener('open', () => {
      wsConnected = true;
    });

    sock.addEventListener('message', (ev) => {
      if (disposed) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      const t = typeof msg.type === 'string' ? msg.type : '';

      if (t === 'room:full') {
        wsRoomFullBlocked = true;
        if (msg.villages) updateVillageCountsFromPayload(msg.villages);
        updateRoomCapacityUI(
          typeof msg.currentPlayers === 'number' ? msg.currentPlayers : MAX_REAL_PLAYERS,
          typeof msg.maxPlayers === 'number' ? msg.maxPlayers : MAX_REAL_PLAYERS
        );
        byId('entry-overlay').classList.remove('hidden');
        showToast(
          typeof msg.error === 'string'
            ? msg.error
            : `모든 빌리지 최대 접속 인원이 가득 찼습니다.`
        );
        return;
      }

      if (t === 'village:counts') {
        updateVillageCountsFromPayload(msg.villageCounts ?? msg.villages);
        const myVillageInfo = villageCounts[currentVillage];
        if (myVillageInfo) {
          updateRoomCapacityUI(myVillageInfo.current, myVillageInfo.max);
        }
        return;
      }

      if (t === 'village:switch_err') {
        if (msg.villageCounts || msg.villages) {
          updateVillageCountsFromPayload(msg.villageCounts ?? msg.villages);
        }
        showToast(typeof msg.error === 'string' ? msg.error : '빌리지 이동에 실패했습니다.');
        return;
      }

      if (t === 'room:init') {
        const nextVillage = parseVillageId(msg.village);
        const didSwitch = Boolean(msg.switched);
        const didAutoAssign = Boolean(msg.autoAssigned);
        hasAssignedInitialVillage = true;
        if (msg.villageCounts) {
          updateVillageCountsFromPayload(msg.villageCounts);
        }

        if (didSwitch || nextVillage !== currentVillage) {
          clearOtherVillageEntities();
          currentVillage = nextVillage;
          syncVillageUI(currentVillage);
        }

        if (typeof msg.selfId === 'string' && msg.selfId) {
          mySessionId = msg.selfId;
          if (!didSwitch && myVehicleEntity) {
            myVehicleEntity.ownerId = mySessionId;
            myVehicleEntity.ownerName = myNick;
            wsSend({
              type: 'vehicle:spawn',
              id: myVehicleEntity.id,
              vType: typeof myVehicleEntity.group.userData.vType === 'string' ? myVehicleEntity.group.userData.vType : garageDraft.type,
              color: typeof myVehicleEntity.group.userData.color === 'string' ? myVehicleEntity.group.userData.color : garageDraft.color,
              wrap: typeof myVehicleEntity.group.userData.wrap === 'string' ? myVehicleEntity.group.userData.wrap : garageDraft.wrap,
              x: myVehicleEntity.group.position.x,
              z: myVehicleEntity.group.position.z,
              ry: myVehicleEntity.group.rotation.y,
              driving: ridingVeh === myVehicleEntity,
            });
          }
        }
        updateRoomCapacityUI(
          typeof msg.currentPlayers === 'number' ? msg.currentPlayers : 1,
          typeof msg.maxPlayers === 'number' ? msg.maxPlayers : MAX_REAL_PLAYERS
        );
        if (Array.isArray(msg.players)) {
          msg.players.forEach((p) => upsertRemotePlayer(p as Record<string, unknown>));
        }
        if (Array.isArray(msg.vehicles)) {
          const validIds = new Set<string>();
          msg.vehicles.forEach((raw) => {
            const rec = raw as Record<string, unknown>;
            if (typeof rec.id === 'string' && rec.ownerId !== mySessionId) {
              validIds.add(rec.id);
            }
          });
          for (const existingVid of Array.from(remoteVehicles.keys())) {
            if (!validIds.has(existingVid)) {
              removeRemoteVehicle(existingVid);
            }
          }
          msg.vehicles.forEach((v) => upsertRemoteVehicle(v as Record<string, unknown>));
        }
        if (Array.isArray(msg.clubTables)) {
          syncClubTablesVisuals(msg.clubTables as ClubTableOccupancy[]);
        }
        if (didSwitch) {
          switchWorld('plaza', false, false, true);
          addChat('', `${currentVillageName()} 광장으로 이동했습니다!`, true);
          showToast(`${currentVillageName()}로 이동했습니다!`);
        } else {
          sendPlayerMeta();
          if (didAutoAssign && !hasShownInitialVillageToast) {
            hasShownInitialVillageToast = true;
            const assignedName = currentVillageName();
            addChat('', `${assignedName}에 자동 배정되었습니다! 좌측 상단 [${assignedName}] 버튼으로 다른 도시로 이동할 수 있어요.`, true);
            setTmo(() => {
              if (inWorldActive) {
                showToast(`${assignedName}에 자동 배정되었습니다! 상단 버튼으로 이동할 수 있어요.`);
              }
            }, 1400);
          }
        }
        return;
      }

      if (t === 'room:count') {
        updateRoomCapacityUI(
          typeof msg.currentPlayers === 'number' ? msg.currentPlayers : roomCurrentPlayers,
          typeof msg.maxPlayers === 'number' ? msg.maxPlayers : MAX_REAL_PLAYERS
        );
        return;
      }

      if (t === 'player:upsert' && msg.player && typeof msg.player === 'object') {
        upsertRemotePlayer(msg.player as Record<string, unknown>);
        return;
      }

      if (t === 'player:leave') {
        if (typeof msg.id === 'string') removeRemotePlayer(msg.id);
        if (typeof msg.currentPlayers === 'number') {
          updateRoomCapacityUI(msg.currentPlayers, typeof msg.maxPlayers === 'number' ? msg.maxPlayers : MAX_REAL_PLAYERS);
        }
        return;
      }

      if (t === 'world:tick') {
        if (Array.isArray(msg.players)) {
          for (const raw of msg.players) {
            const p = raw as {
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
            if (!p || p.id === mySessionId) continue;
            const rp = remotePlayers.get(p.id);
            if (!rp) continue;
            rp.targetX = p.x;
            rp.targetY = p.y;
            rp.targetZ = p.z;
            rp.targetRy = p.ry;
            rp.action = p.a || 'idle';
            rp.moving = Boolean(p.m);
            rp.sitting = Boolean(p.s);
            rp.ridingVehId = p.v || null;
          }
        }
        if (Array.isArray(msg.vehicles)) {
          for (const raw of msg.vehicles) {
            const v = raw as { id: string; x: number; z: number; ry: number; d: boolean; p: string | null };
            const rv = remoteVehicles.get(v.id);
            if (!rv) continue;
            if (ridingVeh && ridingVeh.id === v.id) {
              rv.passengerId = v.p || null;
              continue;
            }
            rv.group.userData.targetX = v.x;
            rv.group.userData.targetZ = v.z;
            rv.group.userData.targetRy = v.ry;
            rv.group.userData.driving = v.d;
            rv.passengerId = v.p || null;
          }
        }
        return;
      }

      if (t === 'vehicle:spawn' && msg.vehicle && typeof msg.vehicle === 'object') {
        upsertRemoteVehicle(msg.vehicle as Record<string, unknown>);
        return;
      }

      if (t === 'vehicle:despawn' && typeof msg.vehicleId === 'string') {
        removeRemoteVehicle(msg.vehicleId);
        return;
      }

      if (t === 'ride:request') {
        const vid = typeof msg.vehicleId === 'string' ? msg.vehicleId : '';
        const reqId = typeof msg.requesterId === 'string' ? msg.requesterId : '';
        const reqName = typeof msg.requesterName === 'string' ? msg.requesterName : '유저';
        if (myVehicleEntity && myVehicleEntity.id === vid && reqId) {
          incomingRideReq = {
            vehicleId: vid,
            requesterId: reqId,
            requesterName: reqName,
            expiresAt: Date.now() + 15000,
          };
          showToast(`${reqName}님이 차량 동승을 요청했습니다! G 키로 승낙할 수 있습니다.`);
          audio.playSfx(540, 820, 0.14);
        }
        return;
      }

      if (t === 'ride:accepted') {
        const vid = typeof msg.vehicleId === 'string' ? msg.vehicleId : '';
        const passId = typeof msg.passengerId === 'string' ? msg.passengerId : '';
        const ownerName = typeof msg.ownerName === 'string' ? msg.ownerName : '소유자';
        const passName = typeof msg.passengerName === 'string' ? msg.passengerName : '동승자';
        const ownerDriving = Boolean(msg.ownerDriving);
        const targetVeh = findVehicleById(vid);
        if (targetVeh) {
          targetVeh.passengerId = passId;
        }
        if (passId === mySessionId && targetVeh) {
          approvedVehicleIds.add(vid);
          curSeat = null;
          moveTarget = null;
          targetRing.visible = false;
          if (ownerDriving || targetVeh.group.userData.driving) {
            ridingVeh = null;
            passengerVeh = targetVeh;
            showToast(`${ownerName}님이 차량 동승을 승낙했습니다! 조수석에 탑승했습니다 (E 키로 하차)`);
          } else {
            passengerVeh = null;
            ridingVeh = targetVeh;
            wsSend({
              type: 'vehicle:update',
              id: targetVeh.id,
              x: targetVeh.group.position.x,
              z: targetVeh.group.position.z,
              ry: targetVeh.group.rotation.y,
              driving: false,
            });
            showToast(`${ownerName}님이 차량 탑승을 허락했습니다! 직접 운전할 수 있습니다 (E 키로 하차)`);
          }
          audio.playSfx(620, 960, 0.14);
        } else if (myVehicleEntity && myVehicleEntity.id === vid) {
          showToast(`${passName}님이 차량에 탑승했습니다!`);
        }
        return;
      }

      if (t === 'ride:left') {
        const vid = typeof msg.vehicleId === 'string' ? msg.vehicleId : '';
        const passId = typeof msg.passengerId === 'string' ? msg.passengerId : '';
        const targetVeh = findVehicleById(vid);
        if (targetVeh) targetVeh.passengerId = null;
        if (passengerVeh && passengerVeh.id === vid && passId === mySessionId) {
          passengerVeh = null;
          showToast('차량 동승에서 하차했습니다.');
        } else if (myVehicleEntity && myVehicleEntity.id === vid) {
          showToast('동승자가 하차했습니다.');
        }
        return;
      }

      if (t === 'table:sync' && Array.isArray(msg.tables)) {
        syncClubTablesVisuals(msg.tables as ClubTableOccupancy[]);
        return;
      }

      if (t === 'table:seated') {
        const tid = typeof msg.tableId === 'string' ? msg.tableId : '';
        const seatIdx = typeof msg.seatIdx === 'number' ? msg.seatIdx : 0;
        const tb = findClubTableById(tid);
        if (tb) {
          const occ = remoteClubTables.get(tid);
          const lbl = occ ? `${tb.name} (${occ.ownerName} VIP)` : tb.name;
          sitPlayerAtTableSeat(tb, seatIdx, lbl);
          showToast(`${tb.name} VIP 테이블 ${seatIdx + 1}번 좌석에 착석했습니다! (최대 4인)`);
          audio.playSfx(540, 820, 0.1);
        }
        return;
      }

      if (t === 'table:request') {
        const tid = typeof msg.tableId === 'string' ? msg.tableId : '';
        const club = msg.club === 'club2' ? 'club2' : 'club1';
        const reqId = typeof msg.requesterId === 'string' ? msg.requesterId : '';
        const reqName = typeof msg.requesterName === 'string' ? msg.requesterName : '유저';
        if (tid && reqId) {
          incomingTableReq = {
            tableId: tid,
            club,
            requesterId: reqId,
            requesterName: reqName,
            expiresAt: Date.now() + 15000,
          };
          showToast(`${reqName}님이 VIP 테이블 합석을 요청했습니다! G 키로 허락할 수 있습니다.`);
          audio.playSfx(540, 820, 0.14);
        }
        return;
      }

      if (t === 'table:approved') {
        const ownerName = typeof msg.ownerName === 'string' ? msg.ownerName : '주인';
        showToast(`${ownerName}님이 VIP 테이블 합석을 허락했습니다! E 키로 앉아보세요.`);
        audio.playSfx(620, 960, 0.14);
        return;
      }

      if (t === 'table:error') {
        const errText = typeof msg.error === 'string' ? msg.error : '테이블 이용에 실패했습니다.';
        showToast(errText);
        return;
      }

      if (t === 'club:shoutout') {
        const club = msg.club === 'club2' ? 'club2' : 'club1';
        const author = typeof msg.author === 'string' ? msg.author : 'VIP';
        const text = typeof msg.text === 'string' ? msg.text : '';
        if (text) {
          if (club === 'club1') updateLed1(text, `${author} VIP`, '#ffd166');
          else updateLed2(text, `${author} VIP`, '#ffd166');
          if (currentWorld === club) {
            showToast(`[전광판] ${author} VIP: ${text}`);
            audio.playSfx(620, 920, 0.14);
          }
        }
        return;
      }

      if (t === 'chat:msg') {
        const name = typeof msg.name === 'string' ? msg.name : '여행자';
        const text = typeof msg.text === 'string' ? msg.text : '';
        if (text && !blockedUsers.includes(name)) {
          addChat(name, text);
        }
        return;
      }

      if (t === 'chat:error') {
        const errTxt = typeof msg.error === 'string' ? msg.error : '채팅을 전송할 수 없습니다.';
        showToast(errTxt);
        return;
      }

      if (t === 'ranking:update' && msg.snapshot && typeof msg.snapshot === 'object') {
        applyRankingSnapshot(msg.snapshot as WeeklyRankingSnapshot);
        return;
      }

      if (t === 'slap:state') {
        handleServerSlapState(msg);
        return;
      }

      if (t === 'slap:strike') {
        handleServerSlapStrike(msg);
        return;
      }

      if (t === 'slap:finish') {
        handleServerSlapFinish(msg);
        return;
      }

      if (t === 'slap:invite_sent') {
        handleSlapInviteSent(msg);
        return;
      }

      if (t === 'slap:invite_received') {
        handleSlapInviteReceived(msg);
        return;
      }

      if (t === 'slap:invite_accepted') {
        handleSlapInviteAccepted(msg);
        return;
      }

      if (t === 'slap:invite_declined') {
        handleSlapInviteDeclined(msg);
        return;
      }

      if (t === 'slap:invite_cancelled') {
        handleSlapInviteCancelled(msg);
        return;
      }

      if (t === 'slap:invite_error') {
        showToast(typeof msg.error === 'string' ? msg.error : '초대를 처리할 수 없습니다.');
        return;
      }

      if (t === 'slap:friend_limit') {
        handleServerSlapFriendLimit(msg);
        return;
      }

      if (t === 'arm:state') {
        handleServerArmState(msg);
        return;
      }

      if (t === 'arm:tick') {
        handleServerArmTick(msg);
        return;
      }

      if (t === 'arm:burst') {
        handleServerArmBurst(msg);
        return;
      }

      if (t === 'arm:finish') {
        handleServerArmFinish(msg);
        return;
      }

      if (t === 'arm:invite_sent') {
        handleArmInviteSent(msg);
        return;
      }

      if (t === 'arm:invite_received') {
        handleArmInviteReceived(msg);
        return;
      }

      if (t === 'arm:invite_accepted') {
        handleArmInviteAccepted(msg);
        return;
      }

      if (t === 'arm:invite_declined') {
        handleArmInviteDeclined(msg);
        return;
      }

      if (t === 'arm:invite_cancelled') {
        handleArmInviteCancelled(msg);
        return;
      }

      if (t === 'arm:invite_error') {
        showToast(typeof msg.error === 'string' ? msg.error : '팔씨름 초대를 처리할 수 없습니다.');
        return;
      }

      if (t === 'arm:friend_limit') {
        handleServerArmFriendLimit(msg);
        return;
      }

      if (t === 'friend:sync') {
        handleFriendRequestsSync(msg);
        return;
      }

      if (t === 'friend:request_sent') {
        handleFriendRequestSent(msg);
        return;
      }

      if (t === 'friend:request_received') {
        handleFriendRequestReceived(msg);
        return;
      }

      if (t === 'friend:accepted') {
        handleFriendRequestAccepted(msg);
        return;
      }

      if (t === 'friend:declined') {
        handleFriendRequestDeclined(msg);
        return;
      }

      if (t === 'friend:cancelled') {
        handleFriendRequestCancelled(msg);
        return;
      }

      if (t === 'friend:error') {
        const errMsg = typeof msg.error === 'string' ? msg.error : '친구 요청을 처리할 수 없습니다.';
        handleFriendRequestError(errMsg);
        return;
      }
    });

    sock.addEventListener('close', (ev) => {
      wsConnected = false;
      ws = null;
      if (ev.code === 4000) {
        wsRoomFullBlocked = true;
        return;
      }
      if (!disposed && wsEverEntered) {
        if (wsReconnectTmo) window.clearTimeout(wsReconnectTmo);
        wsReconnectTmo = setTmo(() => connectRoomSocket(), 2800);
      }
    });
  }

  // ==========================================
  // 7. VIP TABLE & CHAMPAGNE GIRL SHOW
  // ==========================================
  function setupTableBottles(table: ClubTableInfo, pkg: VipPackage) {
    table.bottlesGroup.clear();
    const bMat = new THREE.MeshStandardMaterial({ color: pkg.bottleCol, metalness: 0.72, roughness: 0.22 });
    const gMat = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.85, roughness: 0.2 });
    const spMat = new THREE.MeshBasicMaterial({ color: pkg.sparkCol });
    const cnt = pkg.bottles;
    for (let i = 0; i < cnt; i++) {
      const ang = (i / cnt) * Math.PI * 2;
      const rad = i === 0 ? 0 : 0.72;
      const bg = new THREE.Group();
      bg.position.set(Math.cos(ang) * rad, 0.94, Math.sin(ang) * rad);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.52, 12), bMat);
      body.position.y = 0.26;
      bg.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 0.28, 10), gMat);
      neck.position.y = 0.64;
      bg.add(neck);
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), spMat);
      spark.position.y = 0.96;
      bg.add(spark);
      table.bottlesGroup.add(bg);
    }
  }

  function calcClubFloorY(club: 'club1' | 'club2', x: number, z: number): number {
    if (club === 'club1') {
      if (Math.abs(Math.abs(x) - 18.5) <= 2.6 && z >= 7.5 && z <= 22.5) {
        return Math.max(0, Math.min(FLOOR2_Y, ((z - 8) / 14) * FLOOR2_Y));
      }
      if (z >= 21.8 || (Math.abs(x) >= 20.8 && z >= -20 && z <= 22.5)) return FLOOR2_Y;
      return 0;
    }
    if (Math.abs(z) <= 3.0 && Math.abs(x) >= 10.5 && Math.abs(x) <= 22.5) {
      return Math.max(0, Math.min(FLOOR2_Y, ((Math.abs(x) - 11) / 11) * FLOOR2_Y));
    }
    if (Math.abs(x) >= 21.8 || Math.abs(z) >= 21.8) return FLOOR2_Y;
    return 0;
  }

  function buildGirlWaypoints(club: 'club1' | 'club2', table: ClubTableInfo): THREE.Vector3[] {
    const start = club === 'club1' ? new THREE.Vector3(0, 0, -22) : new THREE.Vector3(0, 0, 8);
    const dest = new THREE.Vector3(table.x, table.y, table.z);
    if (table.y < 1.0) return [start, new THREE.Vector3(table.x * 0.55, 0, table.z * 0.55), dest];
    if (club === 'club1') {
      const sx = table.x < 0 ? -18.5 : 18.5;
      return [
        start,
        new THREE.Vector3(sx, 0, 7.5),
        new THREE.Vector3(sx, FLOOR2_Y, 22.5),
        new THREE.Vector3(table.x, FLOOR2_Y, 25.0),
        dest,
      ];
    }
    const dir = table.x < 0 ? -1 : 1;
    return [
      start,
      new THREE.Vector3(dir * 10.5, 0, 0),
      new THREE.Vector3(dir * 23.0, FLOOR2_Y, 0),
      new THREE.Vector3(dir * 25.0, FLOOR2_Y, table.z),
      dest,
    ];
  }

  function stopChampagneShow() {
    if (!champagneShow) return;
    champagneShow.group.parent?.remove(champagneShow.group);
    champagneShow.spotLight.parent?.remove(champagneShow.spotLight);
    byId('club-flash-overlay').style.opacity = '0';
    champagneShow = null;
  }

  function startChampagneShow(table: ClubTableInfo, pkg: VipPackage) {
    stopChampagneShow();
    const club = table.club;
    const parentGrp = club === 'club1' ? club1Group : club2Group;
    const showGroup = new THREE.Group();
    parentGrp.add(showGroup);

    const spotLight = new THREE.PointLight(pkg.sparkCol, 280 * pkg.intensity, 48);
    spotLight.position.set(table.x, table.y + 5.8, table.z);
    parentGrp.add(spotLight);

    const girls: ChampagneGirl[] = [];
    const basePath = buildGirlWaypoints(club, table);
    const girlHairCols = ['#23242b', '#f0cf5d', '#d46a84', '#5b4332', '#ece8df'];
    for (let i = 0; i < pkg.girls; i++) {
      const gSt: PlayerStyle = {
        gender: 'female',
        skinTone: SKIN_COLS[i % 3],
        action: 'handsup',
        hair: i % 2 === 0 ? 'long' : 'pony',
        hairColor: girlHairCols[i % girlHairCols.length],
        top: i === 0 ? 'gold_baroque' : 'galaxy_sparkle',
        topColor: '#ffd166',
        bottom: 'skirt',
        bottomColor: '#2c3038',
        shoe: 'gold_wing',
        shoeColor: '#ffd166',
        face: 'laugh',
      };
      const av = createAvatar(`VIP GIRL ${i + 1}`, gSt, false, null, undefined, maxAniso);
      const path = basePath.map((p) => p.clone());
      path[0].x += (i - (pkg.girls - 1) / 2) * 1.4;
      path[0].z -= i * 1.1;
      const angle = (i / pkg.girls) * Math.PI * 2;
      path[path.length - 1] = new THREE.Vector3(table.x + Math.cos(angle) * 2.55, table.y, table.z + Math.sin(angle) * 2.55);
      av.group.position.copy(path[0]);
      av.baseY = path[0].y;

      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.54, 10),
        new THREE.MeshStandardMaterial({ color: pkg.bottleCol, metalness: 0.72, roughness: 0.2 })
      );
      bottle.position.set(0, -0.45, 0.16);
      av.rightArm.add(bottle);

      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18),
        new THREE.MeshBasicMaterial({ color: pkg.sparkCol })
      );
      spark.position.set(0, -0.78, 0.16);
      av.rightArm.add(spark);

      showGroup.add(av.group);
      girls.push({ av, path, wpIdx: 1, arrived: false, bottle, spark, angleOff: angle });
    }

    champagneShow = {
      active: true,
      endTime: Date.now() + 60000,
      table,
      pkg,
      club,
      girls,
      group: showGroup,
      spotLight,
    };

    const shoutMsg = `${myNick}님 [${table.name}] ${pkg.short} VIP SHOW!!`;
    if (club === 'club1') updateLed1(shoutMsg, 'VIP CHAMPAGNE SHOW', '#ffd166');
    else updateLed2(shoutMsg, 'VIP CHAMPAGNE SHOW', '#ffd166');

    addChat('VIP SHOW', `${myNick}님이 [${table.name}]에서 [${pkg.name}] VIP 샴페인 쇼를 시작했습니다!!`, true);
    showToast(`${pkg.short} 샴페인걸 ${pkg.girls}명 입장! (60초 쇼)`);
    audio.playSfx(520, 1280, 0.4);
  }

  function findClubTableById(tableId: string): ClubTableInfo | undefined {
    return club1Tables.find((t) => t.id === tableId) || club2Tables.find((t) => t.id === tableId);
  }

  function isOwnerMyFriend(occ: ClubTableOccupancy): boolean {
    if (!friendsList.length) return false;
    return friendsList.some(
      (f) => (occ.ownerUid && f.uid && f.uid === occ.ownerUid) || (occ.ownerName && f.name === occ.ownerName)
    );
  }

  function sitPlayerAtTableSeat(table: ClubTableInfo, seatIdx: number, label: string) {
    const seats = table.seatPositions && table.seatPositions.length > 0 ? table.seatPositions : [table.seatPos];
    const safeIdx = ((seatIdx % seats.length) + seats.length) % seats.length;
    const pos = seats[safeIdx];
    const look = new THREE.Vector3(table.x, table.y + 1.1, table.z);
    curSeat = {
      pos,
      look,
      label,
      isVip: true,
      tag: `table:${table.id}`,
    };
    mySeatedTable = { club: table.club, tableId: table.id, seatIdx: safeIdx };
    moveTarget = null;
    targetRing.visible = false;
  }

  function standUpFromVipTable(notifyServer = true) {
    if (!mySeatedTable) return;
    mySeatedTable = null;
    if (notifyServer) {
      wsSend({ type: 'table:stand' });
    }
  }

  function syncClubTablesVisuals(tables: ClubTableOccupancy[]) {
    remoteClubTables.clear();
    for (const occ of tables) {
      if (occ && occ.tableId) {
        remoteClubTables.set(occ.tableId, occ);
      }
    }
    const allTables = [...club1Tables, ...club2Tables];
    for (const tb of allTables) {
      const occ = remoteClubTables.get(tb.id);
      if (occ) {
        const seatCnt = Array.isArray(occ.seats) ? occ.seats.length : 0;
        tb.updateSign(`${occ.ownerName} VIP (${seatCnt}/4)`, true);
        if (tb.bottlesGroup.children.length === 0) {
          const pkg = VIP_PACKAGES.find((p) => p.id === occ.pkgId) || VIP_PACKAGES[VIP_PACKAGES.length - 1];
          setupTableBottles(tb, pkg);
        }
      } else if (sessionOccupiedTable && sessionOccupiedTable.tableId === tb.id && !wsConnected) {
        tb.updateSign(`${myNick} VIP (1/4)`, true);
      } else {
        tb.bottlesGroup.clear();
        tb.updateSign(tb.name, false);
      }
    }
    if (mySeatedTable && wsConnected) {
      const occ = remoteClubTables.get(mySeatedTable.tableId);
      const stillSeated = Boolean(occ && occ.seats.some((s) => s.playerId === mySessionId));
      if (!stillSeated && curSeat?.isVip && curSeat.tag === `table:${mySeatedTable.tableId}`) {
        const tb = findClubTableById(mySeatedTable.tableId);
        curSeat = null;
        mySeatedTable = null;
        if (tb) {
          const safe = resolveHorizontalCollisions(tb.x, tb.z + 2.8, tb.y, 0.62);
          player.group.position.set(safe.x, tb.y, safe.z);
        }
      }
    }
  }

  function syncVipShoutoutUI() {
    const btn = byId<HTMLButtonElement>('btn-vip-shoutout');
    const txt = byId('vip-shoutout-btn-text');
    const quotaBadge = byId('shoutout-quota-badge');
    const sendBtn = byId<HTMLButtonElement>('btn-shoutout-send');
    const inputEl = byId<HTMLInputElement>('shoutout-input');
    const canShow = Boolean(
      sessionOccupiedTable &&
        sessionOccupiedTable.club === currentWorld &&
        (currentWorld === 'club1' || currentWorld === 'club2')
    );
    if (!canShow || !sessionOccupiedTable) {
      btn.classList.add('hidden');
      btn.classList.remove('depleted');
      return;
    }
    const left = Math.max(0, sessionOccupiedTable.shoutoutsLeft);
    const total = Math.max(1, sessionOccupiedTable.shoutoutsTotal);
    btn.classList.remove('hidden');
    btn.classList.toggle('depleted', left <= 0);
    txt.textContent = formatPromptForDevice(
      left > 0
        ? `VIP 전광판 글쓰기 (남은 ${left}/${total}회 · B키)`
        : `VIP 전광판 횟수 소진 (Q키 추가주문)`
    );
    quotaBadge.textContent =
      left > 0
        ? `남은 송출 횟수: ${left} / ${total}회 · VIP 구매자 전용`
        : `전광판 횟수를 모두 사용했습니다 (0 / ${total}회) · Q키로 추가 주문 가능`;
    quotaBadge.classList.toggle('empty', left <= 0);
    sendBtn.disabled = left <= 0;
    inputEl.disabled = left <= 0;
  }

  function applyTableOccupancy(table: ClubTableInfo, pkg: VipPackage) {
    const isSameTableUpgrade = Boolean(sessionOccupiedTable && sessionOccupiedTable.tableId === table.id);
    if (sessionOccupiedTable && sessionOccupiedTable.tableId !== table.id) {
      const prevList = sessionOccupiedTable.club === 'club1' ? club1Tables : club2Tables;
      const prevT = prevList.find((t) => t.id === sessionOccupiedTable!.tableId);
      if (prevT) {
        prevT.bottlesGroup.clear();
        prevT.updateSign(prevT.name, false);
      }
    }
    const nextLeft = isSameTableUpgrade && sessionOccupiedTable
      ? sessionOccupiedTable.shoutoutsLeft + pkg.shoutouts
      : pkg.shoutouts;
    const nextTotal = isSameTableUpgrade && sessionOccupiedTable
      ? sessionOccupiedTable.shoutoutsTotal + pkg.shoutouts
      : pkg.shoutouts;
    sessionOccupiedTable = {
      club: table.club,
      tableId: table.id,
      pkg,
      shoutoutsLeft: nextLeft,
      shoutoutsTotal: nextTotal,
    };
    table.updateSign(`${myNick} VIP (1/4)`, true);
    setupTableBottles(table, pkg);
    sitPlayerAtTableSeat(table, 0, `${table.name} (${pkg.short})`);
    wsSend({
      type: 'table:claim',
      club: table.club,
      tableId: table.id,
      pkgId: pkg.id,
      pkgShort: pkg.short,
    });
    syncVipShoutoutUI();
    startChampagneShow(table, pkg);
    showToast(`VIP 전광판 글쓰기 ${pkg.shoutouts}회 지급! 하단 황금 버튼 또는 B키로 전광판에 글을 띄워보세요!`);
  }

  function clearSessionTableOccupancy() {
    if (!sessionOccupiedTable) return;
    const prevList = sessionOccupiedTable.club === 'club1' ? club1Tables : club2Tables;
    const prevT = prevList.find((t) => t.id === sessionOccupiedTable!.tableId);
    if (prevT) {
      prevT.bottlesGroup.clear();
      prevT.updateSign(prevT.name, false);
    }
    sessionOccupiedTable = null;
    mySeatedTable = null;
    wsSend({ type: 'table:release' });
    stopChampagneShow();
    syncVipShoutoutUI();
  }

  function fmtRemTime(ms: number): string {
    if (ms <= 0) return '만료';
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    if (d > 0) return `${d}일 ${h}시간 남음`;
    if (h > 0) return `${h}시간 ${m}분 남음`;
    return `${Math.max(1, m)}분 남음`;
  }

  const tableVipModal = byId('modal-table-vip');
  function renderVipTableOptions() {
    const listEl = byId('vip-option-list');
    listEl.innerHTML = '';
    const now = Date.now();
    VIP_PACKAGES.forEach((pkg) => {
      const exp = isMember ? ownedPasses[pkg.id] || 0 : 0;
      const isOwned = isMember && exp > now;
      const row = document.createElement('div');
      row.className = `vip-opt-card ${pkg.tierClass} ${isOwned ? 'owned' : ''}`;
      row.innerHTML = `
        <div class="vip-opt-info">
          <div class="vip-opt-title">${pkg.name} ${isOwned ? `<span class="vip-owned-tag">보유중 · ${fmtRemTime(exp - now)}</span>` : ''}</div>
          <div class="vip-opt-sub">이용 기간: ${pkg.durationText} · 샴페인걸 ${pkg.girls}명 & ${pkg.bottles}병 연출 · 전광판 ${pkg.shoutouts}회</div>
        </div>
        <div class="vip-opt-right">
          <span class="vip-opt-price">${isOwned ? '무료 주문' : fmtCoins(pkg.price)}</span>
          <button class="vip-opt-btn ${isOwned ? 'use-free' : ''}" type="button">${isOwned ? '바로 주문' : '코인 결제'}</button>
        </div>
      `;
      row.querySelector('button')!.addEventListener('click', () => {
        if (!selectedTableForVip) return;
        if (!isMember) {
          tableVipModal.classList.add('hidden');
          showToast('비회원은 VIP 테이블을 주문·이용할 수 없습니다. 회원 로그인 후 이용해주세요!');
          openLoginModal();
          return;
        }
        const targetTable = selectedTableForVip;
        if (isOwned) {
          tableVipModal.classList.add('hidden');
          applyTableOccupancy(targetTable, pkg);
        } else {
          tableVipModal.classList.add('hidden');
          openCheckout([{ key: `vip_pass_${pkg.id}`, label: `${pkg.name} (${pkg.durationText})`, price: pkg.price }], () => {
            ownedPasses[pkg.id] = Date.now() + pkg.durationMs;
            saveOwnedPasses();
            applyTableOccupancy(targetTable, pkg);
          });
        }
      });
      listEl.appendChild(row);
    });
  }

  function openTableVipModal(table: ClubTableInfo) {
    if (!isMember) {
      showToast('비회원은 VIP 테이블을 주문·이용할 수 없습니다. 회원 로그인 후 이용해주세요!');
      openLoginModal();
      return;
    }
    selectedTableForVip = table;
    byId('vip-table-title').textContent = `${table.name} VIP 테이블 주문`;
    renderVipTableOptions();
    tableVipModal.classList.remove('hidden');
  }

  // ==========================================
  // 8. AUTH, PHONE OTP, AI PHOTO MODERATION, FRIENDS, CHAT & DM SYSTEM
  // ==========================================
  let isEditMode = false;
  let pendingEnterAfterSignup = false;
  const loginBtn = byId('btn-login');
  const loginModal = byId('modal-login');
  const authBtn = byId('btn-auth');
  const authLabel = byId('auth-label');
  const myUidBadge = byId('my-uid-badge');
  const myUidText = byId('my-uid-text');
  const signupModal = byId('modal-signup');
  const photoLightboxModal = byId('modal-photo-lightbox');
  const lightboxImg = byId<HTMLImageElement>('lightbox-img');

  const PHONE_ACCOUNTS_KEY = 'pulse_registered_phones_v1';
  let registeredPhoneAccounts: Record<string, UserProfile> = {};
  try {
    const rawAcc = localStorage.getItem(PHONE_ACCOUNTS_KEY);
    if (rawAcc) registeredPhoneAccounts = JSON.parse(rawAcc);
  } catch {
    registeredPhoneAccounts = {};
  }
  const savePhoneAccounts = () => {
    try {
      localStorage.setItem(PHONE_ACCOUNTS_KEY, JSON.stringify(registeredPhoneAccounts));
    } catch {
      // Ignore quota overflow silently; active session still saved
    }
  };

  function normalizePhoneDigits(raw: string): string {
    return raw.replace(/\D/g, '').slice(0, 11);
  }

  function formatPhoneDisplay(raw: string): string {
    const d = normalizePhoneDigits(raw);
    if (d.length <= 3) return d;
    if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  }

  function maskPhoneDigits(digits: string): string {
    if (digits.length < 10) return '인증 완료';
    return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
  }

  async function sha256Hex(val: string): Promise<string> {
    if (window.crypto?.subtle) {
      const data = new TextEncoder().encode(val);
      const buf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return `fallback_${val}`;
  }

  function isSafeImageDataUrl(src: string): boolean {
    return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src);
  }

  function openPhotoLightbox(src: string) {
    if (!isSafeImageDataUrl(src)) return;
    lightboxImg.src = src;
    photoLightboxModal.classList.remove('hidden');
  }
  addEv(byId('btn-lightbox-close'), 'click', () => photoLightboxModal.classList.add('hidden'));
  addEv(photoLightboxModal, 'click', (e) => {
    if (e.target === photoLightboxModal) photoLightboxModal.classList.add('hidden');
  });

  function setStatusBox(id: string, msg: string, kind: 'ok' | 'err' | 'info' | '') {
    const el = byId(id);
    if (!msg) {
      el.textContent = '';
      el.className = 'verify-status-msg hidden';
      return;
    }
    el.textContent = msg;
    el.className = `verify-status-msg ${kind}`;
  }

  function compressImageToJpegDataUrl(file: File, maxDim = 560): Promise<string> {
    return new Promise((resolve, reject) => {
      const isImgMime = file.type.startsWith('image/');
      const isImgExt = /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');
      if (!isImgMime && !isImgExt) {
        reject(new Error('이미지 파일(JPG, PNG, WEBP 등)만 업로드할 수 있습니다.'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('15MB 이하의 이미지를 선택해주세요.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('브라우저에서 열 수 없는 이미지 형식입니다. JPG 또는 PNG로 시도해주세요.'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const cv = document.createElement('canvas');
          cv.width = w;
          cv.height = h;
          const ctx = cv.getContext('2d');
          if (!ctx) {
            reject(new Error('이미지 처리에 실패했습니다.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(cv.toDataURL('image/jpeg', 0.78));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  // Phone verification & optional 3-photo draft state for signup/profile modal
  let signupPhoneToken = '';
  let signupPhoneHash = '';
  let signupPhoneMasked = '';
  let signupPhoneVerified = false;
  let draftPhotos: string[] = [];
  let moderatingSlot: number | null = null;
  let pendingPhotoSlot = 0;

  const regPhoneInput = byId<HTMLInputElement>('reg-phone');
  const regOtpInput = byId<HTMLInputElement>('reg-otp');
  const regSendOtpBtn = byId<HTMLButtonElement>('btn-reg-send-otp');
  const regVerifyOtpBtn = byId<HTMLButtonElement>('btn-reg-verify-otp');
  const regOtpRow = byId('reg-otp-row');
  const regOtpPreview = byId('reg-otp-preview');
  const regPhoneBadge = byId('reg-phone-badge');
  const regPhoneControls = byId('reg-phone-controls');
  const regPhotoFile = byId<HTMLInputElement>('reg-photo-file');
  const regPhotoGrid = byId('reg-photo-grid');

  addEv(regPhoneInput, 'input', () => {
    regPhoneInput.value = formatPhoneDisplay(regPhoneInput.value);
  });

  function renderSignupPhotoSlots() {
    regPhotoGrid.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const slot = document.createElement('div');
      const hasImg = i < draftPhotos.length;
      const isLoading = moderatingSlot === i;
      slot.className = `photo-slot${hasImg ? ' filled' : ''}${isLoading ? ' loading' : ''}`;

      if (isLoading) {
        slot.textContent = 'AI 검수중...';
      } else if (hasImg && isSafeImageDataUrl(draftPhotos[i])) {
        const img = document.createElement('img');
        img.src = draftPhotos[i];
        img.alt = `대표 사진 ${i + 1}`;
        img.addEventListener('click', () => openPhotoLightbox(draftPhotos[i]));
        slot.appendChild(img);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'photo-slot-remove';
        delBtn.textContent = '✕';
        delBtn.title = '사진 삭제';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          draftPhotos.splice(i, 1);
          renderSignupPhotoSlots();
          setStatusBox('reg-photo-status', '', '');
        });
        slot.appendChild(delBtn);
      } else {
        const plus = document.createElement('div');
        plus.style.fontSize = '22px';
        plus.textContent = '＋';
        const label = document.createElement('div');
        label.textContent = `사진 ${i + 1}`;
        slot.appendChild(plus);
        slot.appendChild(label);
        slot.addEventListener('click', () => {
          if (moderatingSlot !== null) {
            showToast('다른 사진의 AI 검수가 진행 중입니다.');
            return;
          }
          pendingPhotoSlot = draftPhotos.length;
          regPhotoFile.value = '';
          regPhotoFile.click();
        });
      }
      regPhotoGrid.appendChild(slot);
    }
  }

  addEv(regPhotoFile, 'change', async () => {
    const file = regPhotoFile.files?.[0];
    if (!file) return;
    if (draftPhotos.length >= 3) {
      showToast('대표 사진은 최대 3장까지 등록할 수 있습니다.');
      return;
    }
    const targetSlot = Math.min(2, pendingPhotoSlot);
    moderatingSlot = targetSlot;
    renderSignupPhotoSlots();
    setStatusBox('reg-photo-status', 'AI가 대표 사진 안전성(과도한 노출 여부)을 검수 중입니다...', 'info');

    try {
      const dataUrl = await compressImageToJpegDataUrl(file, 560);
      const resp = await fetch('/api/moderate-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        approved?: boolean;
        reason?: string;
      };
      if (!resp.ok || !data.approved) {
        const reason = data.reason || '선정적이거나 과도한 노출이 감지되어 등록할 수 없습니다.';
        setStatusBox('reg-photo-status', `등록 거부: ${reason}`, 'err');
        showToast(`${reason}`);
        return;
      }
      draftPhotos.push(dataUrl);
      const okMsg = data.reason || '안전 검수를 통과해 대표 사진으로 등록되었습니다.';
      setStatusBox('reg-photo-status', `${okMsg}`, 'ok');
      showToast('대표 사진 AI 검수 통과!');
      audio.playSfx(620, 880, 0.08);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '사진 검수 요청에 실패했습니다.';
      setStatusBox('reg-photo-status', `${msg}`, 'err');
      showToast(`${msg}`);
    } finally {
      moderatingSlot = null;
      renderSignupPhotoSlots();
    }
  });

  addEv(regSendOtpBtn, 'click', async () => {
    const digits = normalizePhoneDigits(regPhoneInput.value);
    if (!/^01[016789]\d{7,8}$/.test(digits)) {
      setStatusBox('reg-phone-status', '올바른 휴대폰 번호(예: 010-1234-5678)를 입력해주세요.', 'err');
      return;
    }

    regSendOtpBtn.disabled = true;
    regOtpPreview.classList.add('hidden');
    setStatusBox('reg-phone-status', 'SMS 인증번호를 발송하는 중입니다...', 'info');
    try {
      await sendFirebasePhoneOtp(digits);
      regOtpRow.classList.remove('hidden');
      setStatusBox('reg-phone-status', '휴대폰 문자로 발송된 6자리 인증번호를 입력해주세요.', 'info');
      regOtpInput.value = '';
      regOtpInput.focus();
    } catch (err) {
      setStatusBox('reg-phone-status', formatPhoneAuthError(err), 'err');
    } finally {
      regSendOtpBtn.disabled = false;
    }
  });

  addEv(regVerifyOtpBtn, 'click', async () => {
    const digits = normalizePhoneDigits(regPhoneInput.value);
    const code = regOtpInput.value.trim();
    if (!/^\d{6}$/.test(code)) {
      setStatusBox('reg-phone-status', '6자리 숫자 인증번호를 입력해주세요.', 'err');
      return;
    }
    regVerifyOtpBtn.disabled = true;
    phoneSignupPendingForm = true;
    try {
      const fbUser = await verifyFirebasePhoneOtp(code);
      firebaseUserUid = fbUser.uid;
      firebaseUserEmail = fbUser.email || '';

      const loaded = await loadCloudAccount(fbUser.uid);
      if (loaded.exists && loaded.snapshot) {
        phoneSignupPendingForm = false;
        applyHydratedCloudAccount(
          loaded.snapshot,
          loaded.publicProfileExists,
          loaded.friendDocIds,
          maskKoreanPhone(fbUser.phoneNumber || digits)
        );
        signupModal.classList.add('hidden');
        if (pendingEnterAfterSignup) {
          pendingEnterAfterSignup = false;
          enterWorldFromOverlay();
        }
        showToast('이미 가입된 번호입니다 (1인 1계정). 기존 클라우드 계정으로 자동 로그인되었습니다!');
        audio.playSfx(620, 980, 0.16);
        return;
      }

      signupPhoneVerified = true;
      signupPhoneToken = 'firebase_phone_verified';
      signupPhoneHash = fbUser.uid;
      signupPhoneMasked = maskKoreanPhone(fbUser.phoneNumber || digits);
      regPhoneBadge.textContent = '인증완료';
      regPhoneBadge.className = 'phone-badge verified';
      regPhoneControls.classList.add('hidden');
      setStatusBox('reg-phone-status', `휴대폰 SMS 본인인증 완료 (${signupPhoneMasked})`, 'ok');
      showToast('휴대폰 SMS 본인인증이 완료되었습니다! 나머지 프로필을 입력해주세요.');
      audio.playSfx(620, 920, 0.12);
    } catch (err) {
      phoneSignupPendingForm = false;
      setStatusBox('reg-phone-status', formatPhoneAuthError(err), 'err');
    } finally {
      regVerifyOtpBtn.disabled = false;
    }
  });

  function syncEntryUI() {
    const resumeBox = byId('entry-member-resume');
    const choiceGrid = byId('entry-choice-grid');
    const cloudBadge = rootEl.querySelector<HTMLElement>('#entry-cloud-badge');
    if (isMember && myProfile) {
      resumeBox.classList.remove('hidden');
      choiceGrid.classList.add('hidden');
      byId('entry-resume-name').textContent = myProfile.name;
      byId('entry-resume-uid').textContent = myProfile.uid;
      if (cloudBadge) {
        cloudBadge.classList.toggle('hidden', !firebaseUserUid);
      }
    } else {
      resumeBox.classList.add('hidden');
      choiceGrid.classList.remove('hidden');
      if (cloudBadge) cloudBadge.classList.add('hidden');
    }
  }

  const coinWalletBtn = byId('btn-coin-wallet');
  const coinBalDisplay = byId('coin-balance-display');
  const coinVoucherBadge = byId('coin-voucher-badge');
  const coinPlusBadge = byId('coin-plus-badge');
  const coinShopModal = byId('modal-coin-shop');
  const afkWarningBanner = byId('afk-warning-banner');
  const afkWarningText = byId('afk-warning-text');

  function syncCoinUI() {
    const w = getActiveWallet();
    if (isMember && w) {
      const tickets = w.freeItemTickets || 0;
      coinBalDisplay.textContent = fmtCoins(w.balance);
      coinPlusBadge.classList.remove('hidden');
      if (tickets > 0) {
        coinVoucherBadge.textContent = `교환권 ${tickets}`;
        coinVoucherBadge.classList.remove('hidden');
      } else {
        coinVoucherBadge.classList.add('hidden');
      }
      coinWalletBtn.title = `보유 코인 ${fmtCoins(w.balance)}${tickets > 0 ? ` · 유료 상품 무료 교환권 ${tickets}장` : ''} · 클릭하여 코인 지갑/충전소 열기`;
      if (!coinShopModal.classList.contains('hidden')) {
        updateCoinShopLiveStats();
      }
    } else {
      coinBalDisplay.textContent = '가입시 5,000 C';
      coinVoucherBadge.classList.add('hidden');
      coinPlusBadge.classList.add('hidden');
      coinWalletBtn.title = '회원가입 시 5,000 C 지급 & 실시간 접속 적립 가능';
    }
  }

  function updateCoinShopLiveStats() {
    const w = getActiveWallet();
    if (!w) return;
    byId('coin-shop-balance').textContent = fmtCoins(w.balance);
    const tickets = w.freeItemTickets || 0;
    const vPill = byId('coin-shop-vouchers');
    if (tickets > 0) {
      vPill.textContent = `유료 상품 무료 교환권 ${tickets}장`;
      vPill.classList.remove('hidden');
    } else {
      vPill.classList.add('hidden');
    }
    const pct = Math.min(100, Math.round((w.dailyEarned / DAILY_EARN_CAP) * 100));
    byId('coin-daily-fill').style.width = `${pct}%`;
    byId('coin-daily-text').textContent = `오늘 적립: ${fmtCoins(w.dailyEarned)} / ${fmtCoins(DAILY_EARN_CAP)} (${pct}%)`;
    const statusEl = byId('coin-earn-status');
    if (w.dailyEarned >= DAILY_EARN_CAP) {
      statusEl.textContent = '오늘 상한 도달';
      statusEl.className = 'coin-earn-badge capped';
    } else if (bgEarnPaused) {
      statusEl.textContent = '백그라운드 정지';
      statusEl.className = 'coin-earn-badge paused';
    } else if (!inWorldActive) {
      statusEl.textContent = '입장 대기중';
      statusEl.className = 'coin-earn-badge paused';
    } else {
      statusEl.textContent = '실시간 적립 중 (+1 C/초)';
      statusEl.className = 'coin-earn-badge active';
    }
  }

  function renderCoinHistory() {
    const w = getActiveWallet();
    const listEl = byId('coin-history-list');
    listEl.innerHTML = '';
    if (!w) {
      listEl.innerHTML = '<div class="empty-tip">로그인 후 코인 적립·사용 내역을 확인할 수 있습니다.</div>';
      return;
    }
    if (w.dailyEarned > 0) {
      const liveRow = document.createElement('div');
      liveRow.className = 'coin-hist-row';
      liveRow.innerHTML = `
        <span>오늘 실시간 접속 적립 <small style="opacity:0.65;">누적</small></span>
        <span class="coin-hist-delta plus">+${fmtCoins(w.dailyEarned)}</span>
      `;
      listEl.appendChild(liveRow);
    }
    if (!w.history.length && w.dailyEarned <= 0) {
      listEl.innerHTML = '<div class="empty-tip">아직 코인 적립·사용 내역이 없습니다.</div>';
      return;
    }
    w.history.slice(0, 20).forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'coin-hist-row';
      const dt = new Date(entry.at);
      const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      const isPlus = entry.delta >= 0;
      const deltaTxt = entry.delta === 0 ? '무료권' : `${isPlus ? '+' : '-'}${fmtCoins(Math.abs(entry.delta))}`;
      row.innerHTML = `
        <span>${escapeHtml(entry.label)} <small style="opacity:0.65;">${timeStr}</small></span>
        <span class="coin-hist-delta ${isPlus ? 'plus' : 'minus'}">${deltaTxt}</span>
      `;
      listEl.appendChild(row);
    });
  }

  let coinPurchaseBusy = false;

  function renderCoinShopModal() {
    const w = getActiveWallet();
    if (!w) return;
    updateCoinShopLiveStats();
    const grid = byId('coin-pack-grid');
    grid.innerHTML = '';
    COIN_PACKS.forEach((pack) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (COIN_RECHARGE_COMING_SOON) {
        btn.className = `coin-pack-card coming-soon${pack.freeItemGift ? ' has-gift' : ''}`;
        btn.innerHTML = `
          <div class="coin-pack-top">
            <span class="coin-pack-coins">${fmtCoins(pack.coins)}</span>
            <span class="coin-pack-bonus">오픈 예정</span>
          </div>
          ${pack.freeItemGift ? '<div class="coin-pack-gift">추후 무료 교환권 혜택 예정</div>' : ''}
          <div class="coin-pack-price">추후 오픈 예정</div>
        `;
        btn.addEventListener('click', () => {
          showToast('유료 코인 충전은 추후 오픈 예정입니다. 접속 적립과 미니게임 보상으로 코인을 모아보세요!');
        });
      } else {
        btn.className = `coin-pack-card${pack.popular ? ' popular' : ''}${pack.freeItemGift ? ' has-gift' : ''}`;
        btn.innerHTML = `
          <div class="coin-pack-top">
            <span class="coin-pack-coins">${fmtCoins(pack.coins)}</span>
            <span class="coin-pack-bonus">${escapeHtml(pack.bonusText)}</span>
          </div>
          ${pack.freeItemGift ? '<div class="coin-pack-gift">유료 상품 1개 무료 교환권 증정</div>' : ''}
          <div class="coin-pack-price">₩${pack.krw.toLocaleString()} 충전</div>
        `;
        btn.addEventListener('click', async () => {
          if (coinPurchaseBusy) return;
          if (!isMember || !myProfile) {
            coinShopModal.classList.add('hidden');
            showToast('비회원은 코인 충전을 이용할 수 없습니다. 로그인 후 이용해주세요!');
            openLoginModal();
            return;
          }
          coinPurchaseBusy = true;
          btn.disabled = true;
          try {
            const payRes = await requestCoinPackPayment(pack, myProfile);
            if (!payRes.ok) {
              showToast(`${payRes.error || '결제 처리에 실패했습니다.'}`);
              return;
            }
          } finally {
            coinPurchaseBusy = false;
            btn.disabled = false;
          }
        });
      }
      grid.appendChild(btn);
    });
    renderCoinHistory();
  }

  function openCoinShopModal() {
    if (!isMember) {
      showToast('코인 지갑·충전 및 유료 결제는 회원 전용입니다. 로그인 또는 회원가입해주세요!');
      openLoginModal();
      return;
    }
    renderCoinShopModal();
    coinShopModal.classList.remove('hidden');
  }

  function spendCoins(amount: number, label: string): boolean {
    if (!isMember) return false;
    const w = getActiveWallet();
    if (!w || w.balance < amount) return false;
    w.balance -= amount;
    pushCoinLog(w, -amount, label);
    saveCoinWallets();
    syncCoinUI();
    return true;
  }

  addEv(coinWalletBtn, 'click', openCoinShopModal);
  addEv(byId('btn-coin-shop-close'), 'click', () => {
    coinShopModal.classList.add('hidden');
    if (pendingCheckoutItems.length > 0 && pendingCheckoutCb) {
      const itemsCopy = [...pendingCheckoutItems];
      const cbCopy = pendingCheckoutCb;
      openCheckout(itemsCopy, cbCopy);
    }
  });

  function enforceGuestRestrictions() {
    clearSessionTableOccupancy();
    if (curSeat?.isVip) {
      curSeat = null;
    }
    tableVipModal.classList.add('hidden');
    byId('modal-checkout').classList.add('hidden');
    coinShopModal.classList.add('hidden');
    const actOpt = ACTION_OPT.find((o) => o.id === currentAction);
    if (actOpt && actOpt.price > 0) {
      currentAction = 'idle';
      player.action = 'idle';
    }
    despawnMyVehicle(true);
  }

  let friendsUiReady = false;

  function syncAuthUI() {
    if (isMember && myProfile) {
      if (!myProfile.uid) {
        myProfile.uid = genUid();
        localStorage.setItem('pulse_member_profile_v1', JSON.stringify(myProfile));
      }
      myNick = myProfile.name;
      loginBtn.classList.add('hidden');
      authLabel.textContent = `${myProfile.name} (프로필)`;
      authBtn.classList.add('logged-in');
      myUidText.textContent = myProfile.uid;
      myUidBadge.classList.remove('hidden');
      player.profile = myProfile;
      player.nickSprite.userData.updateNick(myNick, myProfile.gender);
      buildAppearance(player, playerStyle, fpSleeveMat, maxAniso);
      fpSkinMat.color.set(playerStyle.skinTone || '#f2c8b8');
    } else {
      enforceGuestRestrictions();
      loginBtn.classList.remove('hidden');
      authLabel.textContent = '회원가입';
      authBtn.classList.remove('logged-in');
      myUidBadge.classList.add('hidden');
      player.profile = null;
      player.nickSprite.userData.updateNick(myNick, null);
      const guestSt = sanitizeStyleForGuest(playerStyle);
      buildAppearance(player, guestSt, fpSleeveMat, maxAniso);
      fpSkinMat.color.set(guestSt.skinTone || '#f2c8b8');
    }
    syncCoinUI();
    syncDockLocks();
    syncDockActive();
    syncEntryUI();
    if (friendsUiReady) reloadPersistedOutgoingReqs();
    sendPlayerMeta();
  }
  syncAuthUI();

  const modalLoginPhoneInput = byId<HTMLInputElement>('modal-login-phone');
  const modalLoginOtpArea = byId('modal-login-otp-area');
  const modalLoginOtpPreview = byId('modal-login-otp-preview');
  const modalLoginOtpInput = byId<HTMLInputElement>('modal-login-otp');
  const modalLoginSendBtn = byId<HTMLButtonElement>('btn-modal-login-send');
  const modalLoginVerifyBtn = byId<HTMLButtonElement>('btn-modal-login-verify');

  function openLoginModal() {
    modalLoginPhoneInput.value = '';
    modalLoginOtpInput.value = '';
    modalLoginOtpArea.classList.add('hidden');
    modalLoginOtpPreview.classList.add('hidden');
    setStatusBox('modal-login-status', '', '');
    loginModal.classList.remove('hidden');
    modalLoginPhoneInput.focus();
  }

  addEv(loginBtn, 'click', openLoginModal);
  addEv(byId('btn-modal-login-close'), 'click', () => loginModal.classList.add('hidden'));
  addEv(byId('btn-modal-login-to-signup'), 'click', () => {
    loginModal.classList.add('hidden');
    pendingEnterAfterSignup = false;
    openSignupModal(false);
  });
  addEv(modalLoginPhoneInput, 'input', () => {
    modalLoginPhoneInput.value = formatPhoneDisplay(modalLoginPhoneInput.value);
  });
  addEv(modalLoginSendBtn, 'click', async () => {
    const digits = normalizePhoneDigits(modalLoginPhoneInput.value);
    if (!/^01[016789]\d{7,8}$/.test(digits)) {
      setStatusBox('modal-login-status', '올바른 휴대폰 번호(예: 010-1234-5678)를 입력해주세요.', 'err');
      return;
    }
    modalLoginSendBtn.disabled = true;
    modalLoginOtpPreview.classList.add('hidden');
    setStatusBox('modal-login-status', 'SMS 인증번호를 발송하는 중입니다...', 'info');
    try {
      await sendFirebasePhoneOtp(digits);
      modalLoginOtpArea.classList.remove('hidden');
      setStatusBox('modal-login-status', '휴대폰 문자로 받은 6자리 인증번호를 입력하고 로그인을 눌러주세요.', 'info');
      modalLoginOtpInput.value = '';
      modalLoginOtpInput.focus();
    } catch (err) {
      setStatusBox('modal-login-status', formatPhoneAuthError(err), 'err');
    } finally {
      modalLoginSendBtn.disabled = false;
    }
  });
  addEv(modalLoginVerifyBtn, 'click', async () => {
    const digits = normalizePhoneDigits(modalLoginPhoneInput.value);
    const code = modalLoginOtpInput.value.trim();
    if (!/^\d{6}$/.test(code)) {
      setStatusBox('modal-login-status', '6자리 숫자 인증번호를 입력해주세요.', 'err');
      return;
    }
    modalLoginVerifyBtn.disabled = true;
    phoneSignupPendingForm = true;
    try {
      const fbUser = await verifyFirebasePhoneOtp(code);
      firebaseUserUid = fbUser.uid;
      firebaseUserEmail = fbUser.email || '';

      const loaded = await loadCloudAccount(fbUser.uid);
      if (loaded.exists && loaded.snapshot) {
        phoneSignupPendingForm = false;
        applyHydratedCloudAccount(
          loaded.snapshot,
          loaded.publicProfileExists,
          loaded.friendDocIds,
          maskKoreanPhone(fbUser.phoneNumber || digits)
        );
        loginModal.classList.add('hidden');
        if (myProfile) showToast(`${myProfile.name} (${myProfile.uid})님 클라우드 로그인 완료!`);
        audio.playSfx(620, 980, 0.16);
      } else {
        loginModal.classList.add('hidden');
        pendingEnterAfterSignup = false;
        openSignupModal(false, {
          uid: fbUser.uid,
          masked: maskKoreanPhone(fbUser.phoneNumber || digits),
        });
        showToast('처음 가입하는 번호입니다! 닉네임과 프로필을 입력해 가입을 완료해주세요.');
      }
    } catch (err) {
      phoneSignupPendingForm = false;
      setStatusBox('modal-login-status', formatPhoneAuthError(err), 'err');
    } finally {
      modalLoginVerifyBtn.disabled = false;
    }
  });

  const regNickInput = byId<HTMLInputElement>('reg-nick');
  let nickCheckTimer: number | null = null;
  let nickCheckSeq = 0;

  function normalizeNickKey(raw: string): string {
    return raw.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function isLocalNickDuplicate(rawNick: string): boolean {
    const key = normalizeNickKey(rawNick);
    if (!key) return false;
    const selfPhoneHash = myProfile?.phoneHash || signupPhoneHash;
    const selfUid = myProfile?.uid;
    return Object.values(registeredPhoneAccounts).some((acc) => {
      if (!acc?.name) return false;
      if (normalizeNickKey(acc.name) !== key) return false;
      if (selfPhoneHash && acc.phoneHash && acc.phoneHash === selfPhoneHash) return false;
      if (selfUid && acc.uid && acc.uid === selfUid) return false;
      return true;
    });
  }

  async function validateNicknameAvailability(rawNick: string, showOkMsg = true): Promise<boolean> {
    const nick = rawNick.trim();
    if (!nick) {
      setStatusBox('reg-nick-status', '', '');
      return false;
    }
    if (hasBadWord(nick)) {
      setStatusBox('reg-nick-status', '욕설 또는 선정적인 표현이 포함된 닉네임은 사용할 수 없습니다.', 'err');
      return false;
    }
    if (isLocalNickDuplicate(nick)) {
      setStatusBox('reg-nick-status', '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.', 'err');
      return false;
    }
    const seq = ++nickCheckSeq;
    try {
      const resp = await fetch('/api/auth/nickname/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: nick,
          currentPhoneHash: isEditMode ? myProfile?.phoneHash : signupPhoneHash || undefined,
          currentUid: isEditMode ? myProfile?.uid : undefined,
        }),
      });
      if (seq !== nickCheckSeq) return true;
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; available?: boolean; error?: string };
      if (!resp.ok || data.available === false) {
        setStatusBox('reg-nick-status', `${data.error || '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.'}`, 'err');
        return false;
      }
      if (showOkMsg) {
        setStatusBox('reg-nick-status', '사용 가능한 닉네임입니다.', 'ok');
      }
      return true;
    } catch {
      return true;
    }
  }

  addEv(regNickInput, 'input', () => {
    if (nickCheckTimer !== null) window.clearTimeout(nickCheckTimer);
    const val = regNickInput.value.trim();
    if (!val) {
      setStatusBox('reg-nick-status', '', '');
      return;
    }
    if (isEditMode && myProfile && normalizeNickKey(val) === normalizeNickKey(myProfile.name)) {
      setStatusBox('reg-nick-status', '', '');
      return;
    }
    nickCheckTimer = window.setTimeout(() => {
      void validateNicknameAvailability(val, true);
    }, 260);
  });

  addEv(regNickInput, 'blur', () => {
    const val = regNickInput.value.trim();
    if (!val) return;
    if (isEditMode && myProfile && normalizeNickKey(val) === normalizeNickKey(myProfile.name)) {
      setStatusBox('reg-nick-status', '', '');
      return;
    }
    void validateNicknameAvailability(val, true);
  });

  function openSignupModal(edit = false, preVerifiedPhone?: { uid: string; masked: string }) {
    isEditMode = edit;
    byId('signup-title').textContent = edit ? '내 프로필 수정' : `${currentVillageName()} 회원가입`;
    byId('btn-signup-submit').textContent = edit ? '프로필 저장하기' : '회원가입 완료하기';
    byId('btn-logout').classList.toggle('hidden', !edit);

    moderatingSlot = null;
    setStatusBox('reg-photo-status', '', '');
    setStatusBox('reg-nick-status', '', '');

    if (edit && myProfile) {
      regNickInput.value = myProfile.name;
      (byId<HTMLInputElement>('reg-age')).value = String(myProfile.age);
      (byId<HTMLSelectElement>('reg-gender')).value = myProfile.gender;
      (byId<HTMLSelectElement>('reg-mbti')).value = myProfile.mbti;
      (byId<HTMLInputElement>('reg-ideal')).value = myProfile.ideal;
      (byId<HTMLInputElement>('reg-interest')).value = myProfile.interest;
      (byId<HTMLInputElement>('reg-address')).value = myProfile.address || '';
      (byId<HTMLInputElement>('reg-oneliner')).value = myProfile.oneLiner || '';

      signupPhoneVerified = true;
      signupPhoneToken = '';
      signupPhoneHash = myProfile.phoneHash || '';
      signupPhoneMasked = myProfile.phoneMasked || '본인인증 완료';
      regPhoneBadge.textContent = '인증완료';
      regPhoneBadge.className = 'phone-badge verified';
      regPhoneControls.classList.add('hidden');
      setStatusBox('reg-phone-status', `계정 본인인증 완료 (${signupPhoneMasked})`, 'ok');

      draftPhotos = Array.isArray(myProfile.photos) ? myProfile.photos.filter(isSafeImageDataUrl).slice(0, 3) : [];
    } else {
      (byId<HTMLInputElement>('reg-nick')).value = '';
      (byId<HTMLInputElement>('reg-age')).value = '25';
      (byId<HTMLInputElement>('reg-ideal')).value = '';
      (byId<HTMLInputElement>('reg-interest')).value = '';
      (byId<HTMLInputElement>('reg-address')).value = '';
      (byId<HTMLInputElement>('reg-oneliner')).value = '';

      if (preVerifiedPhone) {
        signupPhoneVerified = true;
        signupPhoneToken = 'firebase_phone_verified';
        signupPhoneHash = preVerifiedPhone.uid;
        signupPhoneMasked = preVerifiedPhone.masked;
        regPhoneBadge.textContent = '인증완료';
        regPhoneBadge.className = 'phone-badge verified';
        regPhoneControls.classList.add('hidden');
        setStatusBox('reg-phone-status', `휴대폰 SMS 본인인증 완료 (${signupPhoneMasked})`, 'ok');
      } else {
        signupPhoneVerified = false;
        signupPhoneToken = '';
        signupPhoneHash = '';
        signupPhoneMasked = '';
        regPhoneInput.value = '';
        regOtpInput.value = '';
        regPhoneBadge.textContent = '미인증';
        regPhoneBadge.className = 'phone-badge pending';
        regPhoneControls.classList.remove('hidden');
        regOtpRow.classList.add('hidden');
        regOtpPreview.classList.add('hidden');
        setStatusBox('reg-phone-status', '', '');
      }

      draftPhotos = [];
    }
    renderSignupPhotoSlots();
    signupModal.classList.remove('hidden');
  }

  addEv(authBtn, 'click', () => {
    pendingEnterAfterSignup = false;
    openSignupModal(isMember);
  });
  addEv(byId('btn-signup-close'), 'click', () => {
    pendingEnterAfterSignup = false;
    phoneSignupPendingForm = false;
    signupModal.classList.add('hidden');
  });
  addEv(myUidBadge, 'click', () => {
    if (!myProfile?.uid) return;
    navigator.clipboard?.writeText(myProfile.uid).catch(() => {});
    showToast(`내 코드 ${myProfile.uid} 복사됨! 친구에게 알려주세요.`);
  });
  addEv(byId('btn-logout'), 'click', async () => {
    if (firebaseUserUid) {
      await flushCloudAccountSync();
      try {
        await signOutGoogle();
      } catch (err) {
        console.error('Google sign out failed:', err);
      }
    }
    localStorage.removeItem('pulse_member_profile_v1');
    myProfile = null;
    isMember = false;
    myNick = genNick();
    syncAuthUI();
    signupModal.classList.add('hidden');
    closeDmPanel();
    showToast('로그아웃되어 비회원 상태로 전환되었습니다.');
  });

  addEv(byId('signup-form'), 'submit', async (e) => {
    e.preventDefault();
    if (moderatingSlot !== null) {
      showToast('대표 사진 AI 검수가 완료될 때까지 잠시만 기다려주세요.');
      return;
    }
    const nick = regNickInput.value.trim();
    if (!nick) return;
    if (hasBadWord(nick)) {
      setStatusBox('reg-nick-status', '닉네임에 부적절한 표현은 사용할 수 없습니다.', 'err');
      showToast('닉네임에 부적절한 표현은 사용할 수 없습니다.');
      regNickInput.focus();
      return;
    }
    if (isLocalNickDuplicate(nick)) {
      setStatusBox('reg-nick-status', '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.', 'err');
      showToast('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.');
      regNickInput.focus();
      return;
    }

    const nextUid = myProfile?.uid || genUid();

    if (!isEditMode) {
      if (!signupPhoneVerified || !signupPhoneToken) {
        setStatusBox('reg-phone-status', '1인 다중 아이디 방지를 위해 휴대폰 SMS 본인인증을 먼저 완료해주세요.', 'err');
        showToast('휴대폰 SMS 본인인증을 먼저 완료해주세요!');
        return;
      }
      if (signupPhoneToken === 'firebase_phone_verified') {
        try {
          const updResp = await fetch('/api/auth/nickname/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phoneHash: signupPhoneHash,
              uid: nextUid,
              oldNickname: '',
              newNickname: nick,
            }),
          });
          const updData = (await updResp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
          if (!updResp.ok || !updData.ok) {
            setStatusBox('reg-nick-status', `${updData.error || '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.'}`, 'err');
            showToast(`${updData.error || '이미 사용 중인 닉네임입니다.'}`);
            regNickInput.focus();
            return;
          }
        } catch {
          showToast('서버 연결에 실패했습니다. 잠시 후 다시 시도해주세요.');
          return;
        }
      } else {
        try {
          const regResp = await fetch('/api/auth/phone/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phoneToken: signupPhoneToken, nickname: nick, uid: nextUid }),
          });
          const regData = (await regResp.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            phoneHash?: string;
            duplicateNickname?: boolean;
          };
          if (!regResp.ok || !regData.ok) {
            if (regData.duplicateNickname) {
              setStatusBox('reg-nick-status', `${regData.error || '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.'}`, 'err');
              showToast(`${regData.error || '이미 사용 중인 닉네임입니다.'}`);
              regNickInput.focus();
              return;
            }
            setStatusBox('reg-phone-status', `${regData.error || '휴대폰 번호 등록에 실패했습니다.'}`, 'err');
            showToast(`${regData.error || '휴대폰 인증을 다시 진행해주세요.'}`);
            return;
          }
          if (regData.phoneHash) signupPhoneHash = regData.phoneHash;
        } catch {
          showToast('서버 연결에 실패했습니다. 잠시 후 다시 시도해주세요.');
          return;
        }
      }
    } else if (myProfile && normalizeNickKey(nick) !== normalizeNickKey(myProfile.name)) {
      try {
        const updResp = await fetch('/api/auth/nickname/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phoneHash: myProfile.phoneHash,
            uid: myProfile.uid,
            oldNickname: myProfile.name,
            newNickname: nick,
          }),
        });
        const updData = (await updResp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!updResp.ok || !updData.ok) {
          setStatusBox('reg-nick-status', `${updData.error || '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해주세요.'}`, 'err');
          showToast(`${updData.error || '이미 사용 중인 닉네임입니다.'}`);
          regNickInput.focus();
          return;
        }
      } catch {
        showToast('서버 연결에 실패했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }
    }

    const rawAddress = byId<HTMLInputElement>('reg-address').value.trim().slice(0, 30);
    const rawOneLiner = byId<HTMLInputElement>('reg-oneliner').value.trim().slice(0, 50);
    if (rawAddress && hasBadWord(rawAddress)) {
      showToast('거주 지역 입력에 부적절한 표현은 사용할 수 없습니다.');
      byId<HTMLInputElement>('reg-address').focus();
      return;
    }
    if (rawOneLiner && hasBadWord(rawOneLiner)) {
      showToast('한마디 소개에 부적절한 표현은 사용할 수 없습니다.');
      byId<HTMLInputElement>('reg-oneliner').focus();
      return;
    }

    myProfile = {
      uid: nextUid,
      name: nick,
      age: parseInt(byId<HTMLInputElement>('reg-age').value, 10) || 25,
      gender: (byId<HTMLSelectElement>('reg-gender').value as '남성' | '여성') || '남성',
      mbti: byId<HTMLSelectElement>('reg-mbti').value,
      ideal: byId<HTMLInputElement>('reg-ideal').value.trim() || '대화 잘 통하는 분',
      interest: byId<HTMLInputElement>('reg-interest').value.trim() || '음악 · 라운지',
      status: myProfile?.status || '',
      address: rawAddress,
      oneLiner: rawOneLiner,
      phoneHash: signupPhoneHash || myProfile?.phoneHash,
      phoneMasked: signupPhoneMasked || myProfile?.phoneMasked,
      photos: [...draftPhotos],
    };
    isMember = true;
    const isBrandNewPhoneCloud = !isEditMode && signupPhoneToken === 'firebase_phone_verified' && Boolean(firebaseUserUid);
    phoneSignupPendingForm = false;
    try {
      localStorage.setItem('pulse_member_profile_v1', JSON.stringify(myProfile));
    } catch {
      showToast('저장 공간이 부족해 일부 사진이 저장되지 않을 수 있습니다.');
    }
    if (myProfile.phoneHash) {
      registeredPhoneAccounts[myProfile.phoneHash] = myProfile;
      savePhoneAccounts();
    }
    const activeW = getActiveWallet();
    if (isBrandNewPhoneCloud && firebaseUserUid) {
      cloudUserDocExists = false;
      await flushCloudAccountSync();
      if (cloudUserDocExists && activeW) {
        void appendCloudCoinTransaction(
          firebaseUserUid,
          SIGNUP_BONUS_COINS,
          activeW.balance,
          '휴대폰 클라우드 회원가입 웰컴 보너스',
          'bonus'
        ).catch(() => {});
      }
    } else {
      scheduleCloudSync(400);
    }
    syncAuthUI();
    signupModal.classList.add('hidden');
    if (pendingEnterAfterSignup) {
      pendingEnterAfterSignup = false;
      enterWorldFromOverlay();
    }
    showToast(
      isEditMode
        ? '프로필이 수정되었습니다!'
        : `${myProfile.name}님 환영합니다! 코드 ${myProfile.uid} 발급 + 가입 보너스 ${fmtCoins(SIGNUP_BONUS_COINS)} 지급!`
    );
    audio.playSfx(620, 980, 0.16);
  });

  // Friends & Real-Time Friend Request Inbox + Notification Alarm System
  interface ClientFriendReq {
    reqId: string;
    fromUid: string;
    fromName: string;
    fromProfile: UserProfile;
    toUid: string;
    toName: string;
    createdAt: number;
    isNpc?: boolean;
  }

  const friendsModal = byId('modal-friends');
  const friendsTabListBtn = byId('tab-friends-list');
  const friendsTabReqBtn = byId('tab-friends-requests');
  const friendsPaneList = byId('friends-pane-list');
  const friendsPaneReq = byId('friends-pane-requests');
  const menuNotifBadge = byId('menu-notif-badge');
  const mobileMenuNotifBadge = byId('mobile-menu-notif-badge');
  const btnFriendsBadge = byId('btn-friends-badge');
  const friendsReqTabBadge = byId('friends-req-tab-badge');
  const friendsReqOutBadge = byId('friends-req-out-badge');
  const friendReqInCount = byId('friend-req-in-count');
  const friendReqOutCount = byId('friend-req-out-count');
  const friendReqBanner = byId('friend-req-banner');
  const friendReqBannerText = byId('friend-req-banner-text');

  const OUTGOING_REQ_STORAGE_PREFIX = 'lv_outgoing_friend_reqs_v1_';
  let incomingFriendReqs: ClientFriendReq[] = [];
  let outgoingFriendReqs: ClientFriendReq[] = [];
  let lastOptimisticReqId: string | null = null;
  let activeFriendBannerReq: ClientFriendReq | null = null;
  let friendsActiveTab: 'list' | 'requests' = 'list';

  function getOutgoingReqStorageKey(): string | null {
    const uid = myProfile?.uid?.trim();
    return uid ? `${OUTGOING_REQ_STORAGE_PREFIX}${uid}` : null;
  }

  function saveOutgoingFriendReqs() {
    const key = getOutgoingReqStorageKey();
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(outgoingFriendReqs));
    } catch {
      /* ignore quota errors */
    }
  }

  function isSameFriendTarget(aUid: string, aName: string, bUid: string, bName: string): boolean {
    const au = (aUid || '').trim().toLowerCase();
    const bu = (bUid || '').trim().toLowerCase();
    const an = (aName || '').trim().toLowerCase();
    const bn = (bName || '').trim().toLowerCase();
    if (au && bu && au === bu) return true;
    if (an && bn && an === bn) return true;
    return false;
  }

  function reloadPersistedOutgoingReqs() {
    const key = getOutgoingReqStorageKey();
    if (!key) {
      outgoingFriendReqs = [];
      syncFriendAlarmBadges();
      renderFriendRequestsInbox();
      return;
    }
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(parsed)) {
        const cleaned: ClientFriendReq[] = [];
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const r = item as Partial<ClientFriendReq>;
          if (!r.toName && !r.toUid) continue;
          const alreadyFriend = friendsList.some((f) =>
            isSameFriendTarget(f.uid, f.name, String(r.toUid || ''), String(r.toName || ''))
          );
          if (alreadyFriend) continue;
          if (cleaned.some((c) => isSameFriendTarget(c.toUid, c.toName, String(r.toUid || ''), String(r.toName || '')))) {
            continue;
          }
          cleaned.push({
            reqId: String(r.reqId || `freq_local_${Date.now()}`),
            fromUid: String(r.fromUid || myProfile?.uid || '#00000'),
            fromName: String(r.fromName || myProfile?.name || myNick),
            fromProfile: (r.fromProfile || myProfile) as UserProfile,
            toUid: String(r.toUid || ''),
            toName: String(r.toName || r.toUid || '유저'),
            createdAt: Number(r.createdAt) || Date.now(),
            isNpc: Boolean(r.isNpc),
          });
        }
        outgoingFriendReqs = cleaned;
      }
    } catch {
      /* ignore corrupt storage */
    }
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
  }

  function parseServerFriendReq(raw: Record<string, unknown>): ClientFriendReq {
    const fp = (raw.fromProfile && typeof raw.fromProfile === 'object'
      ? raw.fromProfile
      : {}) as Record<string, unknown>;
    const fromName = String(raw.fromName || fp.name || '회원');
    const fromUid = String(raw.fromUid || fp.uid || '#00000');
    const prof: UserProfile = {
      uid: fromUid,
      name: fromName,
      age: Number(fp.age) || 25,
      gender: fp.gender === '여성' ? '여성' : '남성',
      mbti: String(fp.mbti || 'ENFP'),
      ideal: String(fp.ideal || '대화 잘 통하는 분'),
      interest: String(fp.interest || '런던 빌리지'),
      status: String(fp.status || '접속 중'),
      address: typeof fp.address === 'string' ? fp.address.trim() : '',
      oneLiner: typeof fp.oneLiner === 'string' ? fp.oneLiner.trim() : '',
    };
    return {
      reqId: String(raw.reqId || `freq_${Date.now()}`),
      fromUid,
      fromName,
      fromProfile: prof,
      toUid: String(raw.toUid || ''),
      toName: String(raw.toName || ''),
      createdAt: Number(raw.createdAt) || Date.now(),
    };
  }

  function setFriendsModalTab(tab: 'list' | 'requests') {
    friendsActiveTab = tab;
    friendsTabListBtn.classList.toggle('active', tab === 'list');
    friendsTabReqBtn.classList.toggle('active', tab === 'requests');
    friendsPaneList.classList.toggle('hidden', tab !== 'list');
    friendsPaneReq.classList.toggle('hidden', tab !== 'requests');
    if (tab === 'list') renderFriendsList();
    else renderFriendRequestsInbox();
  }

  function syncFriendAlarmBadges() {
    const inCount = incomingFriendReqs.length;
    const outCount = outgoingFriendReqs.length;
    const inLabel = inCount > 99 ? '99+' : String(inCount);
    [menuNotifBadge, mobileMenuNotifBadge, btnFriendsBadge, friendsReqTabBadge].forEach((el) => {
      el.textContent = inLabel;
      el.classList.toggle('hidden', inCount === 0);
    });
    friendsReqOutBadge.textContent = `보낸 ${outCount}`;
    friendsReqOutBadge.classList.toggle('hidden', outCount === 0);
    friendReqInCount.textContent = `(${inCount})`;
    friendReqOutCount.textContent = `(${outCount})`;
  }

  function playFriendAlarmSound() {
    audio.playSfx(660, 880, 0.11);
    setTmo(() => audio.playSfx(880, 1180, 0.14), 120);
  }

  function showFriendAlarmBanner(req: ClientFriendReq) {
    activeFriendBannerReq = req;
    friendReqBannerText.textContent = `${req.fromName} (${req.fromUid})님이 친구 요청을 보냈습니다.`;
    friendReqBanner.classList.remove('hidden');
    playFriendAlarmSound();
  }

  function hideFriendAlarmBannerIfMatches(reqId?: string) {
    if (!reqId || activeFriendBannerReq?.reqId === reqId) {
      activeFriendBannerReq = null;
      friendReqBanner.classList.add('hidden');
    }
  }

  function findNpcOrOnlineByUidOrName(query: string): { profile: UserProfile; isOnlineReal: boolean } | null {
    const q = query.trim().toLowerCase();
    const qWithHash = /^\d{4,6}$/.test(q) ? `#${q}` : q;
    for (const rp of remotePlayers.values()) {
      const rUid = rp.profile.uid.toLowerCase();
      if (rUid === q || rUid === qWithHash || rp.name.toLowerCase() === q) {
        return { profile: rp.profile, isOnlineReal: true };
      }
    }
    const all = [...plazaNpcs, ...club1Npcs, ...club2Npcs];
    const f = all.find(
      (a) =>
        a.profile &&
        (a.profile.uid.toLowerCase() === q ||
          a.profile.uid.toLowerCase() === qWithHash ||
          a.profile.name.toLowerCase() === q)
    );
    return f && f.profile ? { profile: f.profile, isOnlineReal: false } : null;
  }

  function commitAcceptedFriend(prof: UserProfile) {
    if (!friendsList.some((f) => isSameFriendTarget(f.uid, f.name, prof.uid, prof.name))) {
      friendsList.push(prof);
      saveFriends();
    }
    outgoingFriendReqs = outgoingFriendReqs.filter((r) => !isSameFriendTarget(r.toUid, r.toName, prof.uid, prof.name));
    saveOutgoingFriendReqs();
    syncFriendAlarmBadges();
    renderFriendsList();
    renderFriendRequestsInbox();
  }

  function handleFriendRequestError(errMsg: string) {
    if (lastOptimisticReqId && !errMsg.includes('이미')) {
      outgoingFriendReqs = outgoingFriendReqs.filter((r) => r.reqId !== lastOptimisticReqId);
      saveOutgoingFriendReqs();
      syncFriendAlarmBadges();
      renderFriendRequestsInbox();
    }
    lastOptimisticReqId = null;
    showToast(errMsg);
  }

  function addFriendProfile(prof: UserProfile) {
    if (!prof) return;
    if (!isMember || !myProfile) {
      showToast('친구 요청은 회원가입 후 이용할 수 있습니다.');
      openSignupModal(false);
      return;
    }
    if (isSameFriendTarget(prof.uid, prof.name, myProfile.uid, myProfile.name)) {
      showToast('자기 자신에게는 친구 요청을 보낼 수 없습니다.');
      return;
    }
    if (friendsList.some((f) => isSameFriendTarget(f.uid, f.name, prof.uid, prof.name))) {
      showToast(`이미 친구 목록에 있는 ${prof.name}님입니다.`);
      return;
    }
    if (outgoingFriendReqs.some((r) => isSameFriendTarget(r.toUid, r.toName, prof.uid, prof.name))) {
      showToast(`${prof.name}님에게 이미 친구 요청을 보냈습니다. 친구 요청함에서 확인하세요.`);
      return;
    }
    // If they already sent us a request, accept it immediately!
    const existingIncoming = incomingFriendReqs.find((r) =>
      isSameFriendTarget(r.fromUid, r.fromName, prof.uid, prof.name)
    );
    if (existingIncoming) {
      wsSend({ type: 'friend:accept', reqId: existingIncoming.reqId });
      return;
    }

    const isNpcProfile = [...plazaNpcs, ...club1Npcs, ...club2Npcs].some(
      (a) => a.profile && isSameFriendTarget(a.profile.uid, a.profile.name, prof.uid, prof.name)
    );

    const localReqId = `freq_local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const outReq: ClientFriendReq = {
      reqId: localReqId,
      fromUid: myProfile.uid,
      fromName: myProfile.name,
      fromProfile: myProfile,
      toUid: prof.uid,
      toName: prof.name,
      createdAt: Date.now(),
      isNpc: isNpcProfile,
    };

    // Optimistically record in outgoing 친구 요청함 immediately & persist so it NEVER vanishes
    outgoingFriendReqs.push(outReq);
    saveOutgoingFriendReqs();
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
    showToast(`${prof.name} (${prof.uid})님에게 친구 요청을 보냈습니다. 친구 요청함에서 확인할 수 있습니다.`);
    audio.playSfx(520, 760, 0.1);

    if (wsConnected && !isNpcProfile) {
      lastOptimisticReqId = localReqId;
      wsSend({
        type: 'friend:request',
        targetUid: prof.uid,
        targetName: prof.name,
        fromUid: myProfile.uid,
        fromName: myProfile.name,
        fromProfile: {
          uid: myProfile.uid,
          name: myProfile.name,
          age: myProfile.age,
          gender: myProfile.gender,
          mbti: myProfile.mbti,
          ideal: myProfile.ideal,
          interest: myProfile.interest,
          status: myProfile.status,
          address: myProfile.address || '',
          oneLiner: myProfile.oneLiner || '',
        },
      });
      return;
    }

    if (isNpcProfile) {
      // Give player plenty of time (12s) to inspect or cancel in 보낸 친구 요청함 before NPC accepts
      setTmo(() => {
        const idx = outgoingFriendReqs.findIndex((r) => r.reqId === localReqId);
        if (idx < 0) return;
        outgoingFriendReqs.splice(idx, 1);
        saveOutgoingFriendReqs();
        commitAcceptedFriend(prof);
        showToast(`[친구 알림] ${prof.name}님이 친구 요청을 수락했습니다!`);
        playFriendAlarmSound();
      }, 12000);
    }
  }

  function handleFriendRequestsSync(msg: Record<string, unknown>) {
    const rawIn = Array.isArray(msg.incoming) ? (msg.incoming as Record<string, unknown>[]) : [];
    const rawOut = Array.isArray(msg.outgoing) ? (msg.outgoing as Record<string, unknown>[]) : [];
    const prevInCount = incomingFriendReqs.length;
    incomingFriendReqs = rawIn.map(parseServerFriendReq);
    const serverOut = rawOut.map(parseServerFriendReq);

    // Merge server outgoing requests with locally persisted pending requests (excluding already-accepted friends)
    const mergedOut: ClientFriendReq[] = [...serverOut];
    for (const loc of outgoingFriendReqs) {
      if (friendsList.some((f) => isSameFriendTarget(f.uid, f.name, loc.toUid, loc.toName))) continue;
      if (!mergedOut.some((s) => isSameFriendTarget(s.toUid, s.toName, loc.toUid, loc.toName))) {
        mergedOut.push(loc);
      }
    }
    outgoingFriendReqs = mergedOut;
    saveOutgoingFriendReqs();
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
    if (incomingFriendReqs.length > prevInCount && incomingFriendReqs.length > 0) {
      showFriendAlarmBanner(incomingFriendReqs[incomingFriendReqs.length - 1]);
    }
  }

  function handleFriendRequestSent(msg: Record<string, unknown>) {
    if (!msg.request || typeof msg.request !== 'object') return;
    const req = parseServerFriendReq(msg.request as Record<string, unknown>);
    lastOptimisticReqId = null;
    const existingIdx = outgoingFriendReqs.findIndex(
      (r) => r.reqId === req.reqId || isSameFriendTarget(r.toUid, r.toName, req.toUid, req.toName)
    );
    if (existingIdx >= 0) {
      outgoingFriendReqs[existingIdx] = req;
    } else {
      outgoingFriendReqs.push(req);
    }
    saveOutgoingFriendReqs();
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
  }

  function handleFriendRequestReceived(msg: Record<string, unknown>) {
    if (!msg.request || typeof msg.request !== 'object') return;
    const req = parseServerFriendReq(msg.request as Record<string, unknown>);
    if (!incomingFriendReqs.some((r) => r.reqId === req.reqId)) {
      incomingFriendReqs.push(req);
    }
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
    showFriendAlarmBanner(req);
    showToast(`[친구 요청 알림] ${req.fromName}님이 친구 요청을 보냈습니다! 친구 요청함에서 확인하세요.`);
  }

  function handleFriendRequestAccepted(msg: Record<string, unknown>) {
    const reqId = String(msg.reqId || '');
    const byMe = Boolean(msg.byMe);
    incomingFriendReqs = incomingFriendReqs.filter((r) => r.reqId !== reqId);
    outgoingFriendReqs = outgoingFriendReqs.filter((r) => r.reqId !== reqId);
    saveOutgoingFriendReqs();
    hideFriendAlarmBannerIfMatches(reqId);
    syncFriendAlarmBadges();
    if (msg.friendProfile && typeof msg.friendProfile === 'object') {
      const fp = msg.friendProfile as Record<string, unknown>;
      const prof: UserProfile = {
        uid: String(fp.uid || '#00000'),
        name: String(fp.name || '회원'),
        age: Number(fp.age) || 25,
        gender: fp.gender === '여성' ? '여성' : '남성',
        mbti: String(fp.mbti || 'ENFP'),
        ideal: String(fp.ideal || '대화 잘 통하는 분'),
        interest: String(fp.interest || '런던 빌리지'),
        status: String(fp.status || '접속 중'),
        address: typeof fp.address === 'string' ? fp.address.trim() : '',
        oneLiner: typeof fp.oneLiner === 'string' ? fp.oneLiner.trim() : '',
      };
      commitAcceptedFriend(prof);
      if (byMe) {
        showToast(`${prof.name}님의 친구 요청을 수락했습니다!`);
        audio.playSfx(580, 920, 0.14);
      } else {
        showToast(`[친구 알림] ${prof.name}님이 내 친구 요청을 수락했습니다!`);
        playFriendAlarmSound();
      }
    }
  }

  function handleFriendRequestDeclined(msg: Record<string, unknown>) {
    const reqId = String(msg.reqId || '');
    const byMe = Boolean(msg.byMe);
    const name = String(msg.targetName || '상대');
    incomingFriendReqs = incomingFriendReqs.filter((r) => r.reqId !== reqId);
    outgoingFriendReqs = outgoingFriendReqs.filter((r) => r.reqId !== reqId && r.toName !== name);
    saveOutgoingFriendReqs();
    hideFriendAlarmBannerIfMatches(reqId);
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
    showToast(byMe ? `${name}님의 친구 요청을 거절했습니다.` : `${name}님이 친구 요청을 거절했습니다.`);
  }

  function handleFriendRequestCancelled(msg: Record<string, unknown>) {
    const reqId = String(msg.reqId || '');
    incomingFriendReqs = incomingFriendReqs.filter((r) => r.reqId !== reqId);
    outgoingFriendReqs = outgoingFriendReqs.filter((r) => r.reqId !== reqId);
    saveOutgoingFriendReqs();
    hideFriendAlarmBannerIfMatches(reqId);
    syncFriendAlarmBadges();
    renderFriendRequestsInbox();
    if (typeof msg.targetName === 'string' && msg.targetName) {
      showToast(`${msg.targetName}님에게 보낸 친구 요청을 취소했습니다.`);
    }
  }

  function renderFriendRequestsInbox() {
    const inEl = byId('friend-req-in-list');
    const outEl = byId('friend-req-out-list');
    inEl.innerHTML = '';
    outEl.innerHTML = '';

    if (!incomingFriendReqs.length) {
      inEl.innerHTML = '<div class="empty-tip">받은 친구 요청이 없습니다.</div>';
    } else {
      incomingFriendReqs.forEach((req) => {
        const row = document.createElement('div');
        row.className = 'list-row';
        row.innerHTML = `
          <div class="list-row-info">
            <div class="list-row-title">${escapeHtml(req.fromName)} <span style="color:#45b87b;font-size:12px;">${escapeHtml(req.fromUid)}</span></div>
            <div class="list-row-sub">${req.fromProfile.age}세 · ${escapeHtml(req.fromProfile.gender)} · ${escapeHtml(req.fromProfile.mbti)}</div>
          </div>
          <div class="list-row-actions">
            <button class="list-btn dm req-accept" type="button">수락</button>
            <button class="list-btn del req-decline" type="button">거절</button>
          </div>
        `;
        row.querySelector('.req-accept')!.addEventListener('click', () => {
          wsSend({ type: 'friend:accept', reqId: req.reqId });
        });
        row.querySelector('.req-decline')!.addEventListener('click', () => {
          wsSend({ type: 'friend:decline', reqId: req.reqId });
        });
        inEl.appendChild(row);
      });
    }

    if (!outgoingFriendReqs.length) {
      outEl.innerHTML = '<div class="empty-tip">보낸 친구 요청이 없습니다.</div>';
    } else {
      outgoingFriendReqs.forEach((req) => {
        const row = document.createElement('div');
        row.className = 'list-row';
        row.innerHTML = `
          <div class="list-row-info">
            <div class="list-row-title">${escapeHtml(req.toName)} <span style="color:#45b87b;font-size:12px;">${escapeHtml(req.toUid)}</span></div>
            <div class="list-row-sub">상대방의 수락을 기다리는 중</div>
          </div>
          <div class="list-row-actions">
            <button class="list-btn del req-cancel" type="button">요청 취소</button>
          </div>
        `;
        row.querySelector('.req-cancel')!.addEventListener('click', () => {
          if (req.isNpc || !wsConnected || req.reqId.startsWith('freq_local_')) {
            outgoingFriendReqs = outgoingFriendReqs.filter((r) => r.reqId !== req.reqId);
            saveOutgoingFriendReqs();
            syncFriendAlarmBadges();
            renderFriendRequestsInbox();
            showToast(`${req.toName}님에게 보낸 친구 요청을 취소했습니다.`);
            if (wsConnected && !req.isNpc) {
              wsSend({ type: 'friend:cancel', reqId: req.reqId });
            }
          } else {
            wsSend({ type: 'friend:cancel', reqId: req.reqId });
          }
        });
        outEl.appendChild(row);
      });
    }
    syncFriendAlarmBadges();
  }

  function renderFriendsList() {
    const el = byId('friends-list-items');
    el.innerHTML = '';
    if (!friendsList.length) {
      el.innerHTML = '<div class="empty-tip">아직 등록된 친구가 없습니다. 고유코드(#12345)나 닉네임으로 친구 요청을 보내보세요.</div>';
      return;
    }
    friendsList.forEach((fr, idx) => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <div class="list-row-info">
          <div class="list-row-title">${escapeHtml(fr.name)} <span style="color:#45b87b;font-size:12px;">${escapeHtml(fr.uid)}</span></div>
          <div class="list-row-sub">${fr.age}세 · ${escapeHtml(fr.gender)} · ${escapeHtml(fr.mbti)}</div>
        </div>
        <div class="list-row-actions">
          <button class="list-btn dm" type="button">1:1 대화</button>
          <button class="list-btn del" type="button">삭제</button>
        </div>
      `;
      row.querySelector('.dm')!.addEventListener('click', () => {
        friendsModal.classList.add('hidden');
        openDmSession(fr);
      });
      row.querySelector('.del')!.addEventListener('click', () => {
        friendsList.splice(idx, 1);
        saveFriends();
        renderFriendsList();
        showToast(`${fr.name}님을 친구에서 삭제했습니다.`);
      });
      el.appendChild(row);
    });
  }

  function openFriendsModal(defaultTab?: 'list' | 'requests') {
    if (!isMember) {
      showToast('친구 기능은 회원가입 후 이용 가능합니다!');
      openSignupModal(false);
      return;
    }
    if (wsConnected && myProfile) {
      wsSend({ type: 'friend:sync_req', fromUid: myProfile.uid, fromName: myProfile.name });
    }
    const targetTab = defaultTab || (incomingFriendReqs.length > 0 ? 'requests' : friendsActiveTab);
    setFriendsModalTab(targetTab);
    friendsModal.classList.remove('hidden');
  }

  friendsUiReady = true;
  reloadPersistedOutgoingReqs();

  addEv(friendsTabListBtn, 'click', () => setFriendsModalTab('list'));
  addEv(friendsTabReqBtn, 'click', () => setFriendsModalTab('requests'));
  addEv(byId('btn-friends'), 'click', () => openFriendsModal());
  addEv(byId('btn-friends-close'), 'click', () => friendsModal.classList.add('hidden'));
  addEv(byId('btn-friend-banner-accept'), 'click', () => {
    if (!activeFriendBannerReq) return;
    wsSend({ type: 'friend:accept', reqId: activeFriendBannerReq.reqId });
    hideFriendAlarmBannerIfMatches();
  });
  addEv(byId('btn-friend-banner-decline'), 'click', () => {
    if (!activeFriendBannerReq) return;
    wsSend({ type: 'friend:decline', reqId: activeFriendBannerReq.reqId });
    hideFriendAlarmBannerIfMatches();
  });
  addEv(byId('btn-friend-banner-inbox'), 'click', () => {
    hideFriendAlarmBannerIfMatches();
    openFriendsModal('requests');
  });
  addEv(byId('btn-friend-add-code'), 'click', () => {
    const rawQ = byId<HTMLInputElement>('friend-code-input').value.trim();
    if (!rawQ) return;
    const normalizedQ = /^\d{4,6}$/.test(rawQ) ? `#${rawQ}` : rawQ;
    const matched = findNpcOrOnlineByUidOrName(normalizedQ);
    let found = matched ? matched.profile : null;
    if (!found) {
      if (normalizedQ.startsWith('#') && normalizedQ.length >= 4) {
        found = mkNpcProfile(`유저_${normalizedQ.slice(1)}`, Math.random() > 0.5 ? 'female' : 'male');
        found.uid = normalizedQ;
      } else if (normalizedQ.length >= 2) {
        // Allow sending a real friend request to an offline/other-village member by nickname
        found = mkNpcProfile(normalizedQ, 'male');
        found.uid = '';
      } else {
        showToast('해당 코드(#12345) 또는 닉네임을 찾을 수 없습니다.');
        return;
      }
    }
    addFriendProfile(found);
    byId<HTMLInputElement>('friend-code-input').value = '';
  });

  // Global Chat (no guest cooldown)
  const globalChatEl = byId('global-chat');
  const chatMsgsEl = byId('chat-messages');
  const chatInputEl = byId<HTMLInputElement>('chat-input');
  const chatSendBtn = byId<HTMLButtonElement>('chat-send-btn');
  const chatToggleBtn = byId('btn-chat-toggle');

  function isCompactMobileViewport(): boolean {
    return window.innerWidth <= 960 || window.innerHeight <= 540;
  }

  function closeMobileChat() {
    globalChatEl.classList.remove('mobile-chat-open');
    globalChatEl.classList.remove('chat-active');
    chatInputEl.blur();
  }

  function toggleMobileChat(forceOpen?: boolean) {
    const shouldOpen = forceOpen !== undefined ? forceOpen : !globalChatEl.classList.contains('mobile-chat-open');
    if (shouldOpen) {
      globalChatEl.classList.remove('collapsed');
      globalChatEl.classList.add('mobile-chat-open', 'chat-active');
      chatToggleBtn.textContent = '닫기';
    } else {
      closeMobileChat();
      chatToggleBtn.textContent = '접기';
    }
  }

  addEv(chatToggleBtn, 'click', (e) => {
    e.stopPropagation();
    if (isCompactMobileViewport()) {
      closeMobileChat();
      return;
    }
    const col = globalChatEl.classList.toggle('collapsed');
    chatToggleBtn.textContent = col ? '펼치기' : '접기';
    if (col) {
      globalChatEl.classList.remove('chat-active');
      chatInputEl.blur();
    } else {
      globalChatEl.classList.add('chat-active');
    }
  });

  addEv(globalChatEl, 'click', () => {
    if (isCompactMobileViewport()) {
      globalChatEl.classList.add('chat-active');
      return;
    }
    if (globalChatEl.classList.contains('collapsed')) {
      globalChatEl.classList.remove('collapsed');
      chatToggleBtn.textContent = '접기';
      globalChatEl.classList.add('chat-active');
      chatInputEl.focus();
      return;
    }
    globalChatEl.classList.add('chat-active');
  });

  addEv(chatInputEl, 'focus', () => {
    globalChatEl.classList.add('chat-active');
  });

  addEv(window, 'pointerdown', (e) => {
    const target = e.target as Node | null;
    if (target && !globalChatEl.contains(target)) {
      globalChatEl.classList.remove('chat-active');
      if (document.activeElement === chatInputEl) {
        chatInputEl.blur();
      }
    }
  });

  addEv(window, 'keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape' && globalChatEl.classList.contains('chat-active')) {
      globalChatEl.classList.remove('chat-active');
      if (document.activeElement === chatInputEl) {
        chatInputEl.blur();
      }
    }
  });

  let badWordCount = 0;
  let chatMuteUntil = 0;
  let recentMsgs: { t: number; txt: string }[] = [];

  function addChat(name: string, text: string, isSys = false, isWarn = false) {
    const div = document.createElement('div');
    div.className = `chat-line${isSys ? ' sys' : ''}${isWarn ? ' warn' : ''}`;
    div.innerHTML = isSys || isWarn ? escapeHtml(text) : `<b>${escapeHtml(name)}</b>: ${escapeHtml(text)}`;
    chatMsgsEl.appendChild(div);
    chatMsgsEl.scrollTop = chatMsgsEl.scrollHeight;
    if (chatMsgsEl.children.length > 48) chatMsgsEl.removeChild(chatMsgsEl.firstChild!);
  }

  addChat('', '빌리지 광장에 오신 것을 환영해요! E키로 시설 입장, R키로 프로필 보기, G키로 타인 차량 동승 요청!', true);

  setInt(() => {
    const now = Date.now();
    if (now < chatMuteUntil) {
      const rem = Math.ceil((chatMuteUntil - now) / 1000);
      chatInputEl.placeholder = `채팅 제한 중 (${rem}초 남음)`;
      chatInputEl.disabled = true;
      chatSendBtn.disabled = true;
      return;
    }
    if (chatInputEl.disabled) {
      chatInputEl.disabled = false;
      chatSendBtn.disabled = false;
    }
    chatInputEl.placeholder = '메시지 입력...';
  }, 1000);

  addEv(byId('chat-form'), 'submit', (e) => {
    e.preventDefault();
    const txt = chatInputEl.value.trim();
    if (!txt) return;
    const now = Date.now();
    if (now < chatMuteUntil) {
      showToast('현재 채팅 제한 상태입니다.');
      return;
    }
    if (hasBadWord(txt)) {
      badWordCount++;
      chatInputEl.value = '';
      if (badWordCount >= 3) {
        chatMuteUntil = now + 180000;
        badWordCount = 0;
        addChat('', '부적절한 표현 3회 누적으로 3분간 채팅이 제한됩니다.', false, true);
        showToast('채팅이 3분간 제한되었습니다.');
      } else {
        addChat('', `부적절한 표현은 사용할 수 없습니다 (경고 ${badWordCount}/3회)`, false, true);
      }
      return;
    }
    recentMsgs = recentMsgs.filter((m) => now - m.t < 12000);
    const sameCnt = recentMsgs.filter((m) => m.txt === txt).length;
    if (recentMsgs.length >= 4 || sameCnt >= 2) {
      chatMuteUntil = now + 120000;
      recentMsgs = [];
      chatInputEl.value = '';
      addChat('', '도배 감지로 2분간 채팅이 제한됩니다.', false, true);
      showToast('도배 방지로 2분간 제한되었습니다.');
      return;
    }
    recentMsgs.push({ t: now, txt });
    addChat(myNick, txt);
    wsSend({ type: 'chat:send', text: txt });
    chatInputEl.value = '';
    markUserActive();
    audio.playSfx(520, 680, 0.06);
  });

  const ambientChats = [
    ['도윤', '여기 빌리지 광장 너무 아기자기하고 좋다'],
    ['지아', '누구 2인승 오픈카 같이 타실 분? G키로 동승 요청해봐요'],
    ['현우', '스타일 샵에서 모자랑 피부톤 바꿨는데 완전 맘에 들어요!'],
    ['하린', 'CLUB PULSE VIP 테이블 샴페인걸 쇼 대박'],
    ['로라', 'CLUB NOIR 360° 무대 별빛 분위기 최고'],
  ];
  setInt(() => {
    if (Math.random() > 0.55) {
      const [n, m] = ambientChats[Math.floor(Math.random() * ambientChats.length)];
      if (!blockedUsers.includes(n)) addChat(n, m);
    }
  }, 14000);

  // 1:1 DM System
  let activeDmPartner: UserProfile | null = null;
  let dmReqPartner: UserProfile | null = null;
  const dmPanel = byId('dm-panel');
  const dmMessages = byId('dm-messages');
  const dmReqCard = byId('dm-request-card');
  const dmListModal = byId('modal-dm-list');

  function openDmSession(partner: UserProfile) {
    if (!isMember) {
      showToast('1:1 대화는 회원가입 후 이용 가능합니다!');
      openSignupModal(false);
      return;
    }
    if (blockedUsers.includes(partner.name)) {
      showToast('차단한 사용자와는 대화할 수 없습니다.');
      return;
    }
    activeDmPartner = partner;
    byId('dm-partner-name').textContent = partner.name;
    byId('dm-partner-meta').textContent = `${partner.uid} · ${partner.age}세 · ${partner.gender} · ${partner.mbti}`;
    if (!dmHistoryMap[partner.uid]) {
      dmHistoryMap[partner.uid] = {
        profile: partner,
        messages: [{ text: `${partner.name}님과 1:1 대화가 시작되었습니다.`, who: 'system' }],
        updatedAt: Date.now(),
        pinned: false,
      };
      saveDmHistory();
    }
    dmMessages.innerHTML = '';
    dmHistoryMap[partner.uid].messages.forEach((m) => renderDmBubble(m.text, m.who));
    syncDmLikeButton(partner.uid);
    dmPanel.classList.remove('hidden');
    audio.playSfx(580, 860, 0.14);
  }

  function closeDmPanel() {
    dmPanel.classList.add('hidden');
    activeDmPartner = null;
  }

  function renderDmBubble(text: string, who: 'me' | 'partner' | 'system' | 'warn') {
    const d = document.createElement('div');
    d.className = `dm-bubble ${who}`;
    d.textContent = text;
    dmMessages.appendChild(d);
    dmMessages.scrollTop = dmMessages.scrollHeight;
  }

  function appendDmMsg(text: string, who: 'me' | 'partner' | 'system' | 'warn') {
    renderDmBubble(text, who);
    if (activeDmPartner && dmHistoryMap[activeDmPartner.uid]) {
      dmHistoryMap[activeDmPartner.uid].messages.push({ text, who });
      dmHistoryMap[activeDmPartner.uid].updatedAt = Date.now();
      saveDmHistory();
    }
  }

  let dmSearchQuery = '';
  let dmPage = 1;
  const DM_PAGE_SIZE = 10;
  const dmSearchInput = byId<HTMLInputElement>('dm-search-input');
  const dmSearchClearBtn = byId('btn-dm-search-clear');
  const dmPaginationEl = byId('dm-pagination');
  const dmPageInfoEl = byId('dm-page-info');
  const dmPrevBtn = byId<HTMLButtonElement>('btn-dm-prev');
  const dmNextBtn = byId<HTMLButtonElement>('btn-dm-next');

  function renderDmListModal() {
    const el = byId('dm-list-items');
    el.innerHTML = '';
    const allSorted = Object.values(dmHistoryMap).sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAt || 0) - (a.updatedAt || 0)
    );

    const q = dmSearchQuery.trim().toLowerCase();
    const qNoHash = q.replace(/^#/, '');
    dmSearchClearBtn.classList.toggle('hidden', q.length === 0);

    const filtered = q
      ? allSorted.filter((item) => {
          const uidLower = item.profile.uid.toLowerCase();
          const uidDigits = uidLower.replace(/^#/, '');
          const nameLower = item.profile.name.toLowerCase();
          return uidLower.includes(q) || (qNoHash.length > 0 && uidDigits.includes(qNoHash)) || nameLower.includes(q);
        })
      : allSorted;

    if (!allSorted.length) {
      dmPaginationEl.classList.add('hidden');
      el.innerHTML = '<div class="empty-tip">아직 주고받은 1:1 대화 내역이 없습니다.</div>';
      return;
    }

    if (!filtered.length) {
      dmPaginationEl.classList.add('hidden');
      el.innerHTML = `<div class="empty-tip">"${escapeHtml(dmSearchQuery)}" 코드 또는 닉네임과 일치하는 대화가 없습니다.</div>`;
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / DM_PAGE_SIZE));
    if (dmPage > totalPages) dmPage = totalPages;
    if (dmPage < 1) dmPage = 1;

    const startIdx = (dmPage - 1) * DM_PAGE_SIZE;
    const pageItems = filtered.slice(startIdx, startIdx + DM_PAGE_SIZE);

    dmPaginationEl.classList.remove('hidden');
    dmPageInfoEl.textContent = `${dmPage} / ${totalPages} 페이지 (총 ${filtered.length}건)`;
    dmPrevBtn.disabled = dmPage <= 1;
    dmNextBtn.disabled = dmPage >= totalPages;

    pageItems.forEach((item) => {
      const last = item.messages[item.messages.length - 1]?.text || '대화 시작';
      const row = document.createElement('div');
      row.className = `list-row ${item.pinned ? 'pinned' : ''}`;
      row.innerHTML = `
        <div class="list-row-info" style="cursor:pointer;">
          <div class="list-row-title">${item.pinned ? '[고정] ' : ''}${escapeHtml(item.profile.name)} <span style="color:#009952;font-size:12px;">${escapeHtml(item.profile.uid)}</span></div>
          <div class="list-row-sub">${escapeHtml(last.slice(0, 38))}</div>
        </div>
        <div class="list-row-actions">
          <button class="list-btn dm" type="button">열기</button>
          <button class="list-btn pin" type="button">${item.pinned ? '해제' : '고정'}</button>
          <button class="list-btn del" type="button">삭제</button>
        </div>
      `;
      const openFn = () => {
        dmListModal.classList.add('hidden');
        openDmSession(item.profile);
      };
      row.querySelector('.list-row-info')!.addEventListener('click', openFn);
      row.querySelector('.dm')!.addEventListener('click', openFn);
      row.querySelector('.pin')!.addEventListener('click', () => {
        item.pinned = !item.pinned;
        saveDmHistory();
        renderDmListModal();
      });
      row.querySelector('.del')!.addEventListener('click', () => {
        delete dmHistoryMap[item.profile.uid];
        saveDmHistory();
        renderDmListModal();
        showToast('대화 내역이 삭제되었습니다.');
      });
      el.appendChild(row);
    });
  }

  addEv(dmSearchInput, 'input', () => {
    dmSearchQuery = dmSearchInput.value;
    dmPage = 1;
    renderDmListModal();
  });
  addEv(dmSearchClearBtn, 'click', () => {
    dmSearchInput.value = '';
    dmSearchQuery = '';
    dmPage = 1;
    renderDmListModal();
    dmSearchInput.focus();
  });
  addEv(dmPrevBtn, 'click', () => {
    if (dmPage > 1) {
      dmPage -= 1;
      renderDmListModal();
    }
  });
  addEv(dmNextBtn, 'click', () => {
    dmPage += 1;
    renderDmListModal();
  });

  addEv(byId('btn-dm-list'), 'click', () => {
    if (!isMember) {
      showToast('대화목록은 회원가입 후 이용 가능합니다!');
      openSignupModal(false);
      return;
    }
    dmPage = 1;
    renderDmListModal();
    dmListModal.classList.remove('hidden');
  });
  addEv(byId('btn-dm-list-close'), 'click', () => dmListModal.classList.add('hidden'));
  addEv(byId('btn-dm-close'), 'click', closeDmPanel);
  // DM Like / Recommend System (feeds Weekly Popularity Ranking)
  const dmLikeBtn = byId<HTMLButtonElement>('btn-dm-like');
  let dailyLikedMap: Record<string, string> = {};
  try {
    dailyLikedMap = JSON.parse(localStorage.getItem('pulse_dm_likes_v1') || '{}');
  } catch {
    dailyLikedMap = {};
  }
  const saveDailyLikes = () => {
    try {
      localStorage.setItem('pulse_dm_likes_v1', JSON.stringify(dailyLikedMap));
    } catch {
      /* ignore */
    }
  };
  function getDmLikeKey(targetUid: string): string {
    const me = myProfile?.uid || 'guest';
    return `${me}:${targetUid}:${todayDateKey()}`;
  }
  function syncDmLikeButton(targetUid: string) {
    const liked = Boolean(dailyLikedMap[getDmLikeKey(targetUid)]);
    dmLikeBtn.classList.toggle('liked', liked);
    dmLikeBtn.textContent = liked ? '추천됨' : '추천';
  }
  addEv(dmLikeBtn, 'click', async () => {
    if (!activeDmPartner) return;
    if (!isMember || !myProfile?.uid) {
      showToast('회원 로그인 후 추천을 보낼 수 있습니다.');
      return;
    }
    const partner = activeDmPartner;
    const key = getDmLikeKey(partner.uid);
    if (dailyLikedMap[key]) {
      showToast('오늘은 이미 이 사용자에게 추천을 보냈습니다.');
      return;
    }
    dmLikeBtn.disabled = true;
    try {
      const resp = await fetch('/api/rankings/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromUid: myProfile.uid,
          targetUid: partner.uid,
          targetName: partner.name,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        alreadyLiked?: boolean;
        snapshot?: WeeklyRankingSnapshot;
      };
      if (!resp.ok || !data.ok) {
        if (data.alreadyLiked) {
          dailyLikedMap[key] = '1';
          saveDailyLikes();
          syncDmLikeButton(partner.uid);
        }
        showToast(data.error || '추천 처리에 실패했습니다.');
        return;
      }
      dailyLikedMap[key] = '1';
      saveDailyLikes();
      syncDmLikeButton(partner.uid);
      if (data.snapshot) applyRankingSnapshot(data.snapshot);
      appendDmMsg(`${partner.name}님에게 추천을 보냈습니다. (주간 인기스타 반영)`, 'system');
      showToast(`${partner.name}님을 주간 인기스타로 추천했습니다.`);
      audio.playSfx(620, 960, 0.12);
    } catch {
      showToast('서버 연결에 실패했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      dmLikeBtn.disabled = false;
    }
  });

  addEv(byId('btn-dm-add-friend'), 'click', () => {
    if (activeDmPartner) addFriendProfile(activeDmPartner);
  });

  const dmReplies = [
    '안녕하세요! 반가워요! 여기 빌리지 분위기 너무 좋지 않아요?',
    '오 저도 같은 취향이에요! 같이 분수대 앞이나 클럽 구경할까요?',
    '캐릭터 스타일 너무 귀여우세요! 부티크에서 꾸미신 건가요?',
    '2인승 오픈카나 바구니 자전거 드라이브 같이 가요!',
  ];
  addEv(byId('dm-form'), 'submit', (e) => {
    e.preventDefault();
    const inp = byId<HTMLInputElement>('dm-input');
    const txt = inp.value.trim();
    if (!txt || !activeDmPartner) return;
    if (hasBadWord(txt)) {
      inp.value = '';
      appendDmMsg('부적절한 표현은 전송할 수 없습니다.', 'warn');
      return;
    }
    appendDmMsg(txt, 'me');
    inp.value = '';
    markUserActive();
    const who = activeDmPartner;
    setTmo(() => {
      if (activeDmPartner && activeDmPartner.uid === who.uid) {
        appendDmMsg(dmReplies[Math.floor(Math.random() * dmReplies.length)], 'partner');
        audio.playSfx(660, 880, 0.08);
      }
    }, 1000 + Math.random() * 800);
  });

  // Incoming DM invitation
  setInt(() => {
    if (!inWorldActive || !isMember || activeDmPartner || !dmReqCard.classList.contains('hidden')) return;
    if (Math.random() > 0.72) {
      const pool = (
        currentWorld === 'plaza'
          ? plazaNpcs
          : currentWorld === 'club1'
            ? club1Npcs
            : currentWorld === 'club2'
              ? club2Npcs
              : []
      ).filter((n) => n.profile && !blockedUsers.includes(n.profile.name));
      if (!pool.length) return;
      dmReqPartner = pool[Math.floor(Math.random() * pool.length)].profile;
      if (!dmReqPartner) return;
      byId('dm-req-name').textContent = dmReqPartner.name;
      byId('dm-req-meta').textContent = `${dmReqPartner.age}세 · ${dmReqPartner.gender} · ${dmReqPartner.mbti} · ${dmReqPartner.status}`;
      dmReqCard.classList.remove('hidden');
      audio.playSfx(740, 980, 0.14);
    }
  }, 30000);

  function isDmPartnerUnlocked(uid: string): boolean {
    if (dmHistoryMap[uid]) return true;
    const w = getActiveWallet();
    return Boolean(w && w.unlockedDmUids.includes(uid));
  }

  function markDmPartnerUnlocked(uid: string) {
    const w = getActiveWallet();
    if (!w) return;
    if (!w.unlockedDmUids.includes(uid)) {
      w.unlockedDmUids.push(uid);
      saveCoinWallets();
      scheduleCloudSync(2000);
    }
  }

  addEv(byId('btn-dm-req-profile'), 'click', () => {
    if (dmReqPartner) openUserProfile(dmReqPartner);
  });
  addEv(byId('btn-dm-accept'), 'click', () => {
    dmReqCard.classList.add('hidden');
    if (dmReqPartner) {
      markDmPartnerUnlocked(dmReqPartner.uid);
      openDmSession(dmReqPartner);
    }
    dmReqPartner = null;
  });
  addEv(byId('btn-dm-decline'), 'click', () => {
    dmReqCard.classList.add('hidden');
    showToast('1:1 대화 신청을 거절했습니다.');
    dmReqPartner = null;
  });

  // Report & Block
  let reportTargetName = '';
  const reportModal = byId('modal-report');
  const blockModal = byId('modal-blocklist');

  function blockUser(name: string) {
    if (!name || blockedUsers.includes(name)) return;
    blockedUsers.push(name);
    saveBlocked();
    [...plazaNpcs, ...club1Npcs, ...club2Npcs].forEach((n) => {
      if (n.name === name) n.group.visible = false;
    });
    if (activeDmPartner && activeDmPartner.name === name) closeDmPanel();
    if (dmReqPartner && dmReqPartner.name === name) {
      dmReqCard.classList.add('hidden');
      dmReqPartner = null;
    }
    showToast(`${name}님을 차단했습니다.`);
  }

  function openReport(name: string) {
    reportTargetName = name;
    byId('report-target-name').textContent = `${name}님 신고`;
    byId<HTMLTextAreaElement>('report-detail').value = '';
    reportModal.classList.remove('hidden');
  }

  addEv(byId('btn-dm-report'), 'click', () => {
    if (activeDmPartner) openReport(activeDmPartner.name);
  });
  addEv(byId('btn-dm-block'), 'click', () => {
    if (activeDmPartner) blockUser(activeDmPartner.name);
  });
  addEv(byId('btn-report-close'), 'click', () => reportModal.classList.add('hidden'));
  addEv(byId('btn-report-submit'), 'click', () => {
    const reason = byId<HTMLSelectElement>('report-reason').value || '기타 불쾌한 행위';
    const detail = byId<HTMLTextAreaElement>('report-detail').value.trim().slice(0, 400);
    const target = reportTargetName;
    reportModal.classList.add('hidden');
    if (target) {
      blockUser(target);
      if (firebaseUserUid) {
        void submitUserReport(
          firebaseUserUid,
          myProfile?.uid || '',
          target,
          reason,
          detail
        ).catch((err) => {
          console.error('Report cloud submission failed:', err);
        });
      }
    }
    showToast('신고가 접수되었으며 해당 사용자가 자동 차단되었습니다.');
  });

  function renderBlocklist() {
    const el = byId('blocklist-items');
    el.innerHTML = '';
    if (!blockedUsers.length) {
      el.innerHTML = '<div class="empty-tip">차단된 사용자가 없습니다.</div>';
      return;
    }
    blockedUsers.forEach((name) => {
      const row = document.createElement('div');
      row.className = 'block-item';
      row.innerHTML = `<span>${escapeHtml(name)}</span><button class="unblock-btn" type="button">차단 해제</button>`;
      row.querySelector('button')!.addEventListener('click', () => {
        blockedUsers = blockedUsers.filter((u) => u !== name);
        saveBlocked();
        [...plazaNpcs, ...club1Npcs, ...club2Npcs].forEach((n) => {
          if (n.name === name) n.group.visible = true;
        });
        renderBlocklist();
        showToast(`${name}님의 차단을 해제했습니다.`);
      });
      el.appendChild(row);
    });
  }

  addEv(byId('btn-blocklist'), 'click', () => {
    renderBlocklist();
    blockModal.classList.remove('hidden');
  });
  addEv(byId('btn-blocklist-close'), 'click', () => blockModal.classList.add('hidden'));

  // Profile modal
  let viewingProfile: UserProfile | null = null;
  const profileModal = byId('modal-profile');
  function openUserProfile(prof: UserProfile | null) {
    if (!prof) return;
    if (!isMember) {
      showToast('다른 유저의 상세 프로필은 회원가입 후 열람할 수 있습니다!');
      openSignupModal(false);
      return;
    }
    if (blockedUsers.includes(prof.name)) {
      showToast('차단한 사용자입니다.');
      return;
    }
    viewingProfile = prof;
    byId('prof-name').textContent = prof.name;
    byId('prof-uid').textContent = prof.uid;
    byId('prof-meta').textContent = `${prof.age}세 · ${prof.gender} · ${prof.mbti}`;
    const oneLinerText = (prof.oneLiner || '').trim();
    const oneLinerBox = byId('prof-oneliner-box');
    if (oneLinerText) {
      byId('prof-oneliner').textContent = oneLinerText;
      oneLinerBox.classList.remove('hidden');
    } else {
      byId('prof-oneliner').textContent = '';
      oneLinerBox.classList.add('hidden');
    }
    const addrText = (prof.address || '').trim();
    const addrRow = byId('prof-address-row');
    if (addrText) {
      byId('prof-address').textContent = addrText;
      addrRow.classList.remove('hidden');
    } else {
      byId('prof-address').textContent = '-';
      addrRow.classList.add('hidden');
    }
    byId('prof-ideal').textContent = prof.ideal;
    byId('prof-interest').textContent = prof.interest;

    const photosEl = byId('prof-photos');
    photosEl.innerHTML = '';
    const safePhotos = Array.isArray(prof.photos) ? prof.photos.filter(isSafeImageDataUrl).slice(0, 3) : [];
    if (safePhotos.length > 0) {
      safePhotos.forEach((src, idx) => {
        const img = document.createElement('img');
        img.src = src;
        img.alt = `${prof.name} 대표 사진 ${idx + 1}`;
        img.className = 'prof-photo-thumb';
        img.addEventListener('click', () => openPhotoLightbox(src));
        photosEl.appendChild(img);
      });
      photosEl.classList.remove('hidden');
    } else {
      photosEl.classList.add('hidden');
    }

    const isFreeDm = isDmPartnerUnlocked(prof.uid) || Boolean(dmReqPartner && dmReqPartner.uid === prof.uid);
    byId('btn-profile-dm').textContent = isFreeDm
      ? '1:1 대화 (무료)'
      : `1:1 대화 신청 (최초 ${fmtCoins(DM_UNLOCK_COST)})`;

    profileModal.classList.remove('hidden');
  }

  addEv(byId('btn-profile-close'), 'click', () => profileModal.classList.add('hidden'));
  addEv(byId('btn-profile-dm'), 'click', () => {
    profileModal.classList.add('hidden');
    if (!viewingProfile) return;
    if (!isMember) {
      showToast('1:1 대화는 회원 로그인 후 이용 가능합니다!');
      openLoginModal();
      return;
    }
    const target = viewingProfile;
    const isIncomingFromTarget = Boolean(dmReqPartner && dmReqPartner.uid === target.uid);
    if (isIncomingFromTarget) {
      dmReqCard.classList.add('hidden');
      dmReqPartner = null;
      markDmPartnerUnlocked(target.uid);
      openDmSession(target);
      return;
    }
    if (isDmPartnerUnlocked(target.uid)) {
      openDmSession(target);
      return;
    }
    if (dmUnlockPendingUid === target.uid) {
      showToast(`${target.name}님의 1:1 대화 수락을 기다리는 중입니다...`);
      return;
    }
    const w = getActiveWallet();
    if (!w || w.balance < DM_UNLOCK_COST) {
      showToast(`첫 1:1 대화 성사 시 ${fmtCoins(DM_UNLOCK_COST)}가 필요합니다! (보유: ${fmtCoins(w?.balance || 0)})`);
      openCoinShopModal();
      return;
    }
    dmUnlockPendingUid = target.uid;
    showToast(`${target.name}님에게 1:1 대화를 신청했습니다... (수락 시 최초 1회 ${fmtCoins(DM_UNLOCK_COST)} 차감)`);
    setTmo(() => {
      dmUnlockPendingUid = null;
      if (disposed || !isMember || !inWorldActive) return;
      if (!spendCoins(DM_UNLOCK_COST, `${target.name}님 1:1 대화 최초 해금`)) {
        showToast(`보유 코인이 부족하여 1:1 대화를 시작할 수 없습니다. (${fmtCoins(DM_UNLOCK_COST)} 필요)`);
        openCoinShopModal();
        return;
      }
      markDmPartnerUnlocked(target.uid);
      showToast(`${target.name}님이 수락했습니다! ${fmtCoins(DM_UNLOCK_COST)} 차감 · 이후 무료 대화`);
      openDmSession(target);
    }, 650);
  });
  addEv(byId('btn-profile-friend'), 'click', () => {
    if (viewingProfile) addFriendProfile(viewingProfile);
  });
  addEv(byId('btn-profile-report'), 'click', () => {
    profileModal.classList.add('hidden');
    if (viewingProfile) openReport(viewingProfile.name);
  });
  addEv(byId('btn-profile-block'), 'click', () => {
    profileModal.classList.add('hidden');
    if (viewingProfile) blockUser(viewingProfile.name);
  });

  // ==========================================
  // 9. UNIFIED COIN CHECKOUT (+ FREE ITEM VOUCHER)
  // ==========================================
  const checkoutModal = byId('modal-checkout');
  let pendingCheckoutItems: CheckoutItem[] = [];
  let pendingCheckoutCb: (() => void) | null = null;
  let useCheckoutVoucher = false;

  function getCheckoutCalc() {
    const rawTot = pendingCheckoutItems.reduce((s, it) => s + it.price, 0);
    const w = getActiveWallet();
    const tickets = w ? w.freeItemTickets || 0 : 0;
    const canUseVoucher = tickets > 0 && pendingCheckoutItems.length > 0;
    const applied = canUseVoucher && useCheckoutVoucher;
    let freeIdx = -1;
    let discount = 0;
    if (applied) {
      pendingCheckoutItems.forEach((it, idx) => {
        if (it.price > discount) {
          discount = it.price;
          freeIdx = idx;
        }
      });
    }
    const finalCost = Math.max(0, rawTot - discount);
    return {
      bal: w ? w.balance : 0,
      tickets,
      canUseVoucher,
      applied,
      freeIdx,
      discount,
      finalCost,
    };
  }

  function renderCheckoutModalState() {
    const { bal, tickets, canUseVoucher, applied, freeIdx, finalCost } = getCheckoutCalc();
    const listEl = byId('checkout-items');
    listEl.innerHTML = '';
    pendingCheckoutItems.forEach((it, idx) => {
      const r = document.createElement('div');
      r.className = 'checkout-row';
      if (applied && idx === freeIdx) {
        r.innerHTML = `<span>${escapeHtml(it.label)}</span><b><span class="checkout-free-strike">${fmtCoins(it.price)}</span><span class="checkout-free-tag">무료 (0 C)</span></b>`;
      } else {
        r.innerHTML = `<span>${escapeHtml(it.label)}</span><b>${fmtCoins(it.price)}</b>`;
      }
      listEl.appendChild(r);
    });

    const vBox = byId('checkout-voucher-box');
    const vTitle = byId('checkout-voucher-title');
    const vDesc = byId('checkout-voucher-desc');
    const vBtn = byId('btn-checkout-voucher-toggle');
    if (canUseVoucher) {
      vBox.classList.remove('hidden');
      vBox.classList.toggle('applied', applied);
      const giftItem = freeIdx >= 0 ? pendingCheckoutItems[freeIdx] : null;
      vTitle.textContent = applied
        ? `무료 교환권 적용 중 (보유 ${tickets}장 → ${tickets - 1}장)`
        : `유료 상품 무료 교환권 ${tickets}장 보유`;
      vDesc.textContent =
        applied && giftItem
          ? `[${giftItem.label}] 상품이 0 C 무료로 적용되었습니다!`
          : '1장 사용 시 가장 비싼 유료 상품 1개를 0 C 무료로 받을 수 있어요!';
      vBtn.textContent = applied ? '적용 해제' : '무료 교환권 적용';
    } else {
      vBox.classList.add('hidden');
      vBox.classList.remove('applied');
    }

    const after = bal - finalCost;
    byId('checkout-total').textContent = fmtCoins(finalCost);
    byId('checkout-balance').textContent = fmtCoins(bal);
    const afterEl = byId('checkout-after');
    afterEl.textContent = after >= 0 ? fmtCoins(after) : `-${fmtCoins(-after)} (부족)`;
    afterEl.classList.toggle('insufficient', after < 0);

    const shortEl = byId('checkout-shortfall');
    const payBtn = byId('btn-checkout-pay');
    const rechargeBtn = byId('btn-checkout-recharge');
    if (after < 0) {
      shortEl.textContent = `코인이 ${fmtCoins(-after)} 부족합니다. 접속 적립(1초 +1 C)과 낚시·미니게임 보상으로 모아보세요! (유료 충전 추후 오픈 예정)`;
      shortEl.classList.remove('hidden');
      payBtn.classList.add('hidden');
      rechargeBtn.classList.remove('hidden');
    } else {
      shortEl.classList.add('hidden');
      payBtn.classList.remove('hidden');
      rechargeBtn.classList.add('hidden');
      if (applied && finalCost === 0) {
        payBtn.textContent = '무료 교환권으로 0 C 받기';
      } else if (applied) {
        payBtn.textContent = `${fmtCoins(finalCost)} + 교환권 1장 결제`;
      } else {
        payBtn.textContent = '코인으로 결제하기';
      }
    }
  }

  function openCheckout(items: CheckoutItem[], onSuccess: () => void) {
    if (!isMember) {
      showToast('비회원은 유료 결제를 진행할 수 없습니다. 회원 로그인 또는 회원가입 후 이용해주세요!');
      openLoginModal();
      return;
    }
    pendingCheckoutItems = items;
    pendingCheckoutCb = onSuccess;
    const w = getActiveWallet();
    const tickets = w ? w.freeItemTickets || 0 : 0;
    const rawTot = items.reduce((s, it) => s + it.price, 0);
    // 보유 코인이 부족하지만 무료 교환권이 있으면 자동으로 적용 미리보기
    useCheckoutVoucher = tickets > 0 && (w ? w.balance < rawTot : false);
    renderCheckoutModalState();
    checkoutModal.classList.remove('hidden');
  }

  addEv(byId('btn-checkout-voucher-toggle'), 'click', () => {
    const w = getActiveWallet();
    if (!w || (w.freeItemTickets || 0) <= 0) return;
    useCheckoutVoucher = !useCheckoutVoucher;
    renderCheckoutModalState();
    audio.playSfx(520, 760, 0.08);
  });

  addEv(byId('btn-checkout-cancel'), 'click', () => {
    pendingCheckoutItems = [];
    pendingCheckoutCb = null;
    useCheckoutVoucher = false;
    checkoutModal.classList.add('hidden');
  });
  addEv(byId('btn-checkout-recharge'), 'click', () => {
    checkoutModal.classList.add('hidden');
    openCoinShopModal();
  });
  addEv(byId('btn-checkout-pay'), 'click', () => {
    if (!isMember) {
      checkoutModal.classList.add('hidden');
      pendingCheckoutItems = [];
      pendingCheckoutCb = null;
      useCheckoutVoucher = false;
      showToast('비회원은 유료 결제를 진행할 수 없습니다. 로그인 또는 회원가입해주세요!');
      openLoginModal();
      return;
    }
    const w = getActiveWallet();
    if (!w) return;
    const { applied, freeIdx, finalCost, tickets } = getCheckoutCalc();
    if (applied && tickets < 1) {
      useCheckoutVoucher = false;
      renderCheckoutModalState();
      showToast('무료 교환권이 부족합니다.');
      return;
    }
    if (w.balance < finalCost) {
      renderCheckoutModalState();
      showToast('보유 코인이 부족합니다. 코인을 충전해주세요!');
      return;
    }
    const giftItem = applied && freeIdx >= 0 ? pendingCheckoutItems[freeIdx] : null;
    if (applied && giftItem) {
      w.freeItemTickets = Math.max(0, (w.freeItemTickets || 0) - 1);
      pushCoinLog(w, 0, `무료 교환권 사용 (${giftItem.label})`);
    }
    if (finalCost > 0) {
      const paidItems = pendingCheckoutItems.filter((_, idx) => !(applied && idx === freeIdx));
      const summaryLabel =
        paidItems.length === 1
          ? `${paidItems[0].label}`
          : `${paidItems[0]?.label || '아이템'} 외 ${paidItems.length - 1}건`;
      w.balance -= finalCost;
      pushCoinLog(w, -finalCost, summaryLabel);
    }
    saveCoinWallets();
    syncCoinUI();

    const itemsToUnlock = [...pendingCheckoutItems];
    const cb = pendingCheckoutCb;
    pendingCheckoutItems = [];
    pendingCheckoutCb = null;
    useCheckoutVoucher = false;
    itemsToUnlock.forEach((it) => {
      if (!it.key.startsWith('vip_pass_')) unlocked.add(it.key);
    });
    saveUnlocked();
    syncDockLocks();
    checkoutModal.classList.add('hidden');
    if (cb) cb();
    if (applied && giftItem && finalCost === 0) {
      showToast(`무료 교환권으로 [${giftItem.label}] 상품을 0 C에 획득했습니다!`);
    } else if (applied && giftItem) {
      showToast(`무료 교환권 + ${fmtCoins(finalCost)} 결제가 완료되었습니다!`);
    } else {
      showToast(`${fmtCoins(finalCost)} 코인 결제가 완료되었습니다!`);
    }
    audio.playSfx(620, 1080, 0.22);
  });

  // ==========================================
  // 10. STYLE BOUTIQUE & VIP GARAGE (50% SPLIT 360°)
  // ==========================================
  const customizerPanel = byId('customizer-panel');
  const garagePanel = byId('garage-panel');

  function getUnpaidStyleItems(st: PlayerStyle): CheckoutItem[] {
    const u: CheckoutItem[] = [];
    const chk = (list: OptionItem[], id: string, pfx: string) => {
      const f = list.find((o) => o.id === id);
      if (f && f.price > 0 && !hasUnlocked(pfx + id)) {
        u.push({ key: pfx + id, label: f.label, price: f.price });
      }
    };
    chk(ACTION_OPT, st.action, '');
    chk(HAIR_OPT[st.gender], st.hair, 'hair_');
    chk(TOP_OPT[st.gender], st.top, 'top_');
    chk(BOT_OPT[st.gender], st.bottom, 'bot_');
    chk(SHOE_OPT, st.shoe, 'shoe_');
    chk(FACE_OPT, st.face, 'face_');
    return u;
  }

  function renderStyleUI() {
    const mkBtns = (id: string, opts: OptionItem[], cur: string, pfx: string, cb: (val: string) => void) => {
      const el = byId(id);
      el.innerHTML = '';
      opts.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        const isPaid = o.price > 0;
        const own = hasUnlocked(pfx + o.id);
        b.className = `opt-btn${cur === o.id ? ' active' : ''}${isPaid ? ' paid' : ''}`;
        b.innerHTML = `${o.label}${isPaid ? `<span class="price-tag">${own ? '보유' : fmtCoins(o.price)}</span>` : ''}`;
        b.onclick = () => {
          cb(o.id);
          renderStyleUI();
          buildAppearance(player, draftStyle, fpSleeveMat, maxAniso);
          fpSkinMat.color.set(draftStyle.skinTone || '#f2c8b8');
          player.action = draftStyle.action;
        };
        el.appendChild(b);
      });
    };

    const mkCols = (id: string, cols: string[], cur: string, cb: (c: string) => void) => {
      const el = byId(id);
      el.innerHTML = '';
      cols.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `swatch-btn${cur === c ? ' active' : ''}`;
        b.style.backgroundColor = c;
        b.onclick = () => {
          cb(c);
          renderStyleUI();
          buildAppearance(player, draftStyle, fpSleeveMat, maxAniso);
          fpSkinMat.color.set(draftStyle.skinTone || '#f2c8b8');
        };
        el.appendChild(b);
      });
    };

    mkBtns(
      'cust-gender',
      [
        { id: 'male', label: '남성 (Cityboy)', price: 0 },
        { id: 'female', label: '여성 (Citygirl)', price: 0 },
      ],
      draftStyle.gender,
      '',
      (g) => {
        draftStyle.gender = g as GenderId;
        draftStyle.hair = HAIR_OPT[draftStyle.gender][0].id;
        draftStyle.top = TOP_OPT[draftStyle.gender][0].id;
        draftStyle.bottom = BOT_OPT[draftStyle.gender][0].id;
      }
    );
    mkCols('cust-skin-color', SKIN_COLS, draftStyle.skinTone || '#f2c8b8', (c) => (draftStyle.skinTone = c));
    mkBtns('cust-action', ACTION_OPT, draftStyle.action, '', (a) => (draftStyle.action = a));
    mkBtns('cust-hair', HAIR_OPT[draftStyle.gender], draftStyle.hair, 'hair_', (h) => (draftStyle.hair = h));
    mkCols('cust-hair-color', H_COLS, draftStyle.hairColor, (c) => (draftStyle.hairColor = c));
    mkBtns('cust-top', TOP_OPT[draftStyle.gender], draftStyle.top, 'top_', (t) => (draftStyle.top = t));
    mkCols('cust-top-color', C_COLS, draftStyle.topColor, (c) => (draftStyle.topColor = c));
    mkBtns('cust-bottom', BOT_OPT[draftStyle.gender], draftStyle.bottom, 'bot_', (b) => (draftStyle.bottom = b));
    mkCols('cust-bottom-color', C_COLS, draftStyle.bottomColor, (c) => (draftStyle.bottomColor = c));
    mkBtns('cust-shoe', SHOE_OPT, draftStyle.shoe, 'shoe_', (s) => (draftStyle.shoe = s));
    mkCols('cust-shoe-color', S_COLS, draftStyle.shoeColor, (c) => (draftStyle.shoeColor = c));
    mkBtns('cust-face', FACE_OPT, draftStyle.face, 'face_', (f) => (draftStyle.face = f));

    const unpaid = getUnpaidStyleItems(draftStyle);
    const saveBtn = byId('btn-cust-save');
    if (unpaid.length > 0) {
      const sum = unpaid.reduce((s, i) => s + i.price, 0);
      saveBtn.textContent = `${fmtCoins(sum)} 결제 후 적용`;
    } else {
      saveBtn.textContent = '적용하고 나가기';
    }
  }

  function openShopRoom() {
    if (currentWorld !== 'shop') {
      lastWorldBeforeShop = currentWorld === 'garage' ? 'plaza' : currentWorld;
      lastPosBeforeShop.copy(player.group.position);
    }
    draftStyle = { ...(isMember ? playerStyle : sanitizeStyleForGuest(playerStyle)), action: currentAction };
    renderStyleUI();
    switchWorld('shop');
  }

  addEv(byId('btn-open-customizer'), 'click', openShopRoom);
  addEv(byId('btn-cust-close'), 'click', () => {
    const activeSt = isMember ? playerStyle : sanitizeStyleForGuest(playerStyle);
    buildAppearance(player, activeSt, fpSleeveMat, maxAniso);
    fpSkinMat.color.set(activeSt.skinTone || '#f2c8b8');
    player.action = currentAction;
    switchWorld(lastWorldBeforeShop, true);
  });
  addEv(byId('btn-cust-save'), 'click', () => {
    const unpaid = getUnpaidStyleItems(draftStyle);
    const finish = () => {
      playerStyle = { ...draftStyle };
      currentAction = playerStyle.action;
      saveStyle();
      buildAppearance(player, playerStyle, fpSleeveMat, maxAniso);
      fpSkinMat.color.set(playerStyle.skinTone || '#f2c8b8');
      player.action = currentAction;
      syncDockActive();
      sendPlayerMeta();
      switchWorld(lastWorldBeforeShop, true);
      showToast('새로운 스타일 샵 코디가 적용되었습니다!');
    };
    if (unpaid.length > 0) openCheckout(unpaid, finish);
    else finish();
  });

  // VIP GARAGE
  function rebuildGaragePreview() {
    garagePreviewHolder.traverse((obj) => {
      if (obj === garagePreviewHolder) return;
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else if (m.material) m.material.dispose();
    });
    garagePreviewHolder.clear();
    const built = buildPremiumVehicle(garageDraft.type, garageDraft.color, garageDraft.wrap, maxAniso);
    garagePreviewMesh = built.group;
    garagePreviewHolder.add(garagePreviewMesh);
  }

  function getUnpaidGarageItems(): CheckoutItem[] {
    const u: CheckoutItem[] = [];
    const vo = VEH_OPT.find((v) => v.id === garageDraft.type);
    const wo = WRAP_OPT.find((w) => w.id === garageDraft.wrap);
    if (vo && vo.price > 0 && !hasUnlocked(`veh_${vo.id}`)) {
      u.push({ key: `veh_${vo.id}`, label: vo.label, price: vo.price });
    }
    if (wo && wo.price > 0 && !hasUnlocked(`wrap_${wo.id}`)) {
      u.push({ key: `wrap_${wo.id}`, label: wo.label, price: wo.price });
    }
    return u;
  }

  function renderGarageUI() {
    const vEl = byId('garage-vehicles');
    vEl.innerHTML = '';
    VEH_OPT.forEach((v) => {
      const own = hasUnlocked(`veh_${v.id}`);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `opt-btn paid${garageDraft.type === v.id ? ' active' : ''}`;
      b.innerHTML = `${v.label}<span class="price-tag">${own ? '보유' : fmtCoins(v.price)}</span>`;
      b.onclick = () => {
        garageDraft.type = v.id;
        renderGarageUI();
        rebuildGaragePreview();
      };
      vEl.appendChild(b);
    });

    const cEl = byId('garage-colors');
    cEl.innerHTML = '';
    V_COLS.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `swatch-btn${garageDraft.color === c ? ' active' : ''}`;
      b.style.backgroundColor = c;
      b.onclick = () => {
        garageDraft.color = c;
        garageDraft.wrap = 'none';
        renderGarageUI();
        rebuildGaragePreview();
      };
      cEl.appendChild(b);
    });

    const wEl = byId('garage-wraps');
    wEl.innerHTML = '';
    WRAP_OPT.forEach((w) => {
      const isP = w.price > 0;
      const own = hasUnlocked(`wrap_${w.id}`);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `opt-btn${garageDraft.wrap === w.id ? ' active' : ''}${isP ? ' paid' : ''}`;
      b.innerHTML = `${w.label}${isP ? `<span class="price-tag">${own ? '보유' : fmtCoins(w.price)}</span>` : ''}`;
      b.onclick = () => {
        garageDraft.wrap = w.id;
        renderGarageUI();
        rebuildGaragePreview();
      };
      wEl.appendChild(b);
    });

    const unpaid = getUnpaidGarageItems();
    const spawnBtn = byId('btn-garage-spawn');
    if (unpaid.length > 0) {
      const sum = unpaid.reduce((s, i) => s + i.price, 0);
      spawnBtn.textContent = `${fmtCoins(sum)} 결제 후 소환 & 탑승`;
    } else {
      spawnBtn.textContent = '광장에 소환하고 탑승하기';
    }
  }

  function openGarageRoom() {
    if (currentWorld !== 'garage') {
      lastWorldBeforeShop = currentWorld === 'shop' ? 'plaza' : currentWorld;
      lastPosBeforeShop.copy(player.group.position);
    }
    renderGarageUI();
    rebuildGaragePreview();
    switchWorld('garage');
  }

  addEv(byId('btn-open-garage'), 'click', openGarageRoom);
  addEv(byId('btn-garage-close'), 'click', () => switchWorld(lastWorldBeforeShop, true));
  addEv(byId('btn-garage-spawn'), 'click', () => {
    const unpaid = getUnpaidGarageItems();
    const doSpawn = () => {
      // Remove any previously spawned vehicle (local + remote sync) before spawning a new one
      despawnMyVehicle(true);
      const vid = `veh_${mySessionId || 'local'}_${Date.now().toString(36)}`;
      const veh = buildPremiumVehicle(garageDraft.type, garageDraft.color, garageDraft.wrap, maxAniso, {
        id: vid,
        ownerId: mySessionId || 'local',
        ownerName: myNick,
      });
      veh.group.userData.vType = garageDraft.type;
      veh.group.userData.color = garageDraft.color;
      veh.group.userData.wrap = garageDraft.wrap;
      const rawX = lastWorldBeforeShop === 'plaza' ? lastPosBeforeShop.x : -58;
      const rawZ = lastWorldBeforeShop === 'plaza' ? lastPosBeforeShop.z : -15;
      const safePos = resolveHorizontalCollisions(rawX, rawZ, 0, 1.5, vid, 'plaza');
      veh.group.position.set(safePos.x, 0, safePos.z);
      veh.group.rotation.y = 0;
      plazaGroup.add(veh.group);
      plazaVehicles.push(veh);
      myVehicleEntity = veh;
      passengerVeh = null;
      curSeat = null;
      moveTarget = null;
      targetRing.visible = false;
      switchWorld('plaza', false, true);
      ridingVeh = veh;
      tmpVehOff.copy(veh.driverOff).applyAxisAngle(upAxis, veh.group.rotation.y);
      player.group.position.set(veh.group.position.x + tmpVehOff.x, tmpVehOff.y, veh.group.position.z + tmpVehOff.z);
      player.group.rotation.y = veh.group.rotation.y;
      wsSend({
        type: 'vehicle:spawn',
        id: veh.id,
        vType: garageDraft.type,
        color: garageDraft.color,
        wrap: garageDraft.wrap,
        x: veh.group.position.x,
        z: veh.group.position.z,
        ry: veh.group.rotation.y,
        driving: true,
      });
      showToast(`내 차량 ${veh.name} 소환 & 탑승 완료! (기존 차량은 자동 회수되었습니다)`);
    };
    if (unpaid.length > 0) openCheckout(unpaid, doSpawn);
    else doSpawn();
  });

  // ==========================================
  // 11. WORLD SWITCHING, SPLIT CAMERA & CONTROLS
  // ==========================================
  const fadeEl = byId('world-fade');
  const brandTitle = byId('brand-title');

  function applySplitCenterCam(isGarage: boolean) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isLandscapeSplit = w > 900 || w > h;
    if (isLandscapeSplit) {
      camera.setViewOffset(w, h, w * (w > 900 ? 0.25 : 0.26), 0, w, h);
    } else {
      camera.clearViewOffset();
    }
    if (isGarage) {
      camera.position.set(0, 2.75, 7.6);
      controls.target.set(0, 1.05, 0);
    } else {
      camera.position.set(0, 1.65, 5.2);
      controls.target.set(0, 1.25, 0);
    }
    camera.lookAt(controls.target);
  }

  function switchWorld(target: WorldId, restorePos = false, keepRide = false, forcePlazaCenter = false) {
    fadeEl.classList.add('active');
    setTmo(() => {
      const prevWorld = currentWorld;
      clearAllMovementKeys();
      if (isFishingMode) exitFishingMode(false);
      if ((prevWorld === 'club1' || prevWorld === 'club2') && target !== prevWorld) {
        standUpFromVipTable(true);
        clearSessionTableOccupancy();
      }
      currentWorld = target;
      curSeat = null;
      if (!keepRide) {
        if (ridingVeh) {
          wsSend({
            type: 'vehicle:update',
            id: ridingVeh.id,
            x: ridingVeh.group.position.x,
            z: ridingVeh.group.position.z,
            ry: ridingVeh.group.rotation.y,
            driving: false,
          });
          if (ridingVeh.passengerId) {
            wsSend({ type: 'ride:leave', vehicleId: ridingVeh.id });
            ridingVeh.passengerId = null;
          }
          ridingVeh = null;
        }
        if (passengerVeh) {
          wsSend({ type: 'ride:leave', vehicleId: passengerVeh.id });
          passengerVeh = null;
        }
      }
      moveTarget = null;
      targetRing.visible = false;

      plazaGroup.visible = target === 'plaza';
      club1Group.visible = target === 'club1';
      club2Group.visible = target === 'club2';
      shopGroup.visible = target === 'shop';
      garageGroup.visible = target === 'garage';
      slapGroup.visible = target === 'slap';
      armGroup.visible = target === 'arm';
      scene.environment = target === 'garage' || target === 'slap' || target === 'arm' ? envTex : null;

      if (target !== 'slap') {
        exitSlapMatchView(false);
        slapLobbyModal.classList.add('hidden');
      }
      if (target !== 'arm') {
        exitArmMatchView(false);
        armLobbyModal.classList.add('hidden');
      }

      const inStudio = target === 'shop' || target === 'garage';
      cameraMode = target === 'shop' ? 'shop' : target === 'garage' ? 'garage' : 'normal';
      customizerPanel.classList.toggle('hidden', target !== 'shop');
      garagePanel.classList.toggle('hidden', target !== 'garage');
      byId('hud-top').classList.toggle('studio-mode', inStudio);
      byId('action-dock').classList.toggle('hidden', inStudio);
      globalChatEl.classList.toggle('hidden', inStudio);
      if (inStudio) {
        byId('interact-prompt').classList.add('hidden');
        byId('ride-prompt').classList.add('hidden');
        byId('profile-prompt').classList.add('hidden');
        byId('btn-vip-shoutout').classList.add('hidden');
        lastInteractLabel = '';
        lastRideLabel = '';
        lastProfileLabel = '';
        hudMenuPopover.classList.add('hidden');
        hudMenuBtn.setAttribute('aria-expanded', 'false');
      } else {
        syncVipShoutoutUI();
      }
      controls.enabled = !inStudio && !isFirstPerson;

      if (target === 'shop') {
        player.group.visible = true;
        player.group.position.set(0, 0.28, 0);
        player.group.rotation.set(0, 0, 0);
        (scene.background as THREE.Color).setHex(0xf6ecd8);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0;
        ambientLight.intensity = 1.55;
        dirLight.intensity = 1.25;
        applySplitCenterCam(false);
      } else if (target === 'garage') {
        player.group.visible = false;
        (scene.background as THREE.Color).setHex(0xe3f1ec);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0;
        ambientLight.intensity = 1.5;
        dirLight.intensity = 1.3;
        applySplitCenterCam(true);
      } else {
        camera.clearViewOffset();
        player.group.visible = !isFirstPerson;
        if (target === 'plaza') {
          if (restorePos) {
            player.group.position.copy(lastPosBeforeShop);
          } else if (!keepRide) {
            if (forcePlazaCenter) {
              player.group.position.set(0, 0, 23.5);
            } else if (prevWorld === 'club1') {
              // Exit right in front of CLUB PULSE entrance
              player.group.position.set(0, 0, -16.2);
            } else if (prevWorld === 'club2') {
              // Exit right in front of CLUB NOIR entrance
              player.group.position.set(36, 0, -16.2);
            } else if (prevWorld === 'slap') {
              // Exit right in front of SLAP ARENA entrance
              player.group.position.set(64, 0, -12.2);
            } else if (prevWorld === 'arm') {
              // Exit right in front of ARM ARENA entrance (across street from SLAP ARENA)
              player.group.position.set(ARM_ARENA_EXIT_SPAWN.x, 0, ARM_ARENA_EXIT_SPAWN.z);
            } else if (prevWorld === 'shop') {
              // Exit right in front of Style Shop entrance
              player.group.position.set(-36, 0, -17.2);
            } else if (prevWorld === 'garage') {
              // Exit right in front of VIP Garage entrance
              player.group.position.set(-61, 0, -17.2);
            } else {
              player.group.position.set(0, 0, 23.5);
            }
          }
          player.group.rotation.set(0, prevWorld === 'arm' ? Math.PI : 0, 0);
          brandTitle.textContent = currentVillageName();
          currentZone = currentVillagePlazaLabel();
          audio.setMuffle(true);
          updateVillageSky();
          clubCamDist = desiredZoomDist;
          camera.position.set(
            player.group.position.x,
            8.8,
            prevWorld === 'arm' ? player.group.position.z - 11 : player.group.position.z + 11
          );
        } else if (target === 'slap') {
          // Spawn in the open center in front of the glowing stage, camera safely inside walls
          player.group.position.set(0, 0, 5.2);
          player.group.rotation.set(0, Math.PI, 0);
          (scene.background as THREE.Color).setHex(0x090f1a);
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.setHex(0x090f1a);
            scene.fog.density = 0.011;
          }
          ambientLight.intensity = 0.78;
          dirLight.intensity = 0.38;
          brandTitle.textContent = 'SLAP ARENA';
          currentZone = 'CHAMPIONSHIP';
          audio.setMuffle(false);
          clubCamDist = Math.min(desiredZoomDist, 8.2);
          camera.position.set(0, 4.6, 12.2);
          if (pendingServerSlapState) {
            const st = pendingServerSlapState;
            pendingServerSlapState = null;
            handleServerSlapState(st);
          }
        } else if (target === 'arm') {
          // Spawn facing the championship arm wrestling table
          player.group.position.set(0, 0, 5.2);
          player.group.rotation.set(0, Math.PI, 0);
          (scene.background as THREE.Color).setHex(0x111524);
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.setHex(0x111524);
            scene.fog.density = 0.011;
          }
          ambientLight.intensity = 0.85;
          dirLight.intensity = 0.42;
          brandTitle.textContent = 'ARM ARENA';
          currentZone = '팔씨름 챔피언십';
          audio.setMuffle(false);
          audio.nudgeModeChange();
          clubCamDist = Math.min(desiredZoomDist, 8.2);
          camera.position.set(0, 4.6, 12.2);
          if (pendingServerArmState) {
            const st = pendingServerArmState;
            pendingServerArmState = null;
            handleServerArmState(st);
          }
        } else if (target === 'club1') {
          if (restorePos) player.group.position.copy(lastPosBeforeShop);
          else player.group.position.set(0, 0, 2);
          player.group.rotation.set(0, Math.PI, 0);
          (scene.background as THREE.Color).setHex(0x1b1728);
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.setHex(0x1b1728);
            scene.fog.density = 0.008;
          }
          ambientLight.intensity = 0.82;
          dirLight.intensity = 0.35;
          brandTitle.textContent = 'CLUB PULSE';
          currentZone = '1F EDM';
          audio.setMuffle(false);
          clubCamDist = Math.min(desiredZoomDist, 9.5);
          camera.position.set(player.group.position.x, 6.2, player.group.position.z + 7.5);
        } else {
          if (restorePos) player.group.position.copy(lastPosBeforeShop);
          else player.group.position.set(0, 0, 8.2);
          player.group.rotation.set(0, Math.PI, 0);
          (scene.background as THREE.Color).setHex(0x132426);
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.setHex(0x132426);
            scene.fog.density = 0.008;
          }
          ambientLight.intensity = 0.85;
          dirLight.intensity = 0.35;
          brandTitle.textContent = 'CLUB NOIR';
          currentZone = 'NOIR 360°';
          audio.setMuffle(false);
          clubCamDist = Math.min(desiredZoomDist, 9.5);
          camera.position.set(player.group.position.x, 6.2, player.group.position.z + 7.5);
        }
        controls.rotateSpeed =
          target === 'club1' || target === 'club2' || target === 'slap' || target === 'arm' ? 0.3 : 0.42;
        controls.target.set(player.group.position.x, player.group.position.y + 1.5, player.group.position.z);
      }
      sendPlayerMeta();
      fadeEl.classList.remove('active');
    }, 240);
  }

  // ==========================================
  // WEEKLY RANKING BOARD & SLAP ARENA CONTROLLER
  // ==========================================
  const rankingModal = byId('modal-ranking');
  const rankingCountdownEl = byId('ranking-countdown');
  let latestRanking: WeeklyRankingSnapshot | null = null;

  function formatPrizeForRank(rank: number): string {
    if (rank === 1) return '30,000 C + 칭호';
    if (rank === 2) return '18,000 C';
    if (rank === 3) return '12,000 C';
    if (rank <= 10) return '5,000 C';
    return '';
  }

  function fmtActivityShort(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `${h}시간 ${m}분`;
    return `${m}분`;
  }

  function renderRankingColumn(containerId: string, entries: RankingEntry[]) {
    const el = byId(containerId);
    el.innerHTML = '';
    if (!entries.length) {
      el.innerHTML = '<div class="empty-tip">집계된 주간 기록이 아직 없습니다.</div>';
      return;
    }
    const myUid = myProfile?.uid || '';
    entries.slice(0, 50).forEach((item, idx) => {
      const rank = idx + 1;
      const isMe = Boolean(myUid && item.uid === myUid);
      const row = document.createElement('div');
      row.className = `ranking-row${isMe ? ' is-me' : ''}`;
      const rankCls = rank === 1 ? 'top1' : rank === 2 ? 'top2' : rank === 3 ? 'top3' : '';
      const prizeTxt = formatPrizeForRank(rank);
      row.innerHTML = `
        <div class="ranking-row-left">
          <span class="ranking-rank-num ${rankCls}">${rank}</span>
          <div class="ranking-name-wrap">
            <span class="ranking-name">${escapeHtml(item.name)}${isMe ? ' (나)' : ''}</span>
            <span class="ranking-uid">${escapeHtml(item.uid)}</span>
          </div>
        </div>
        <div class="ranking-row-right">
          <div class="ranking-metric">${escapeHtml(item.subText)}</div>
          ${prizeTxt ? `<div class="ranking-prize">${prizeTxt}</div>` : ''}
        </div>
      `;
      el.appendChild(row);
    });
  }

  function applyRankingSnapshot(snap: WeeklyRankingSnapshot) {
    latestRanking = snap;
    const topSlap = snap.slap[0] ? `${snap.slap[0].name} (${snap.slap[0].score}승)` : '도전자 모집중';
    const topAct = snap.activity[0] ? `${snap.activity[0].name} (${snap.activity[0].subText})` : '집계중';
    const topPop = snap.popularity[0] ? `${snap.popularity[0].name} (${snap.popularity[0].score}추천)` : '집계중';
    updateRankingBoard(topSlap, topAct, topPop);

    if (!rankingModal.classList.contains('hidden')) {
      renderRankingModalContents();
    }
  }

  function renderRankingModalContents() {
    if (!latestRanking) return;
    renderRankingColumn('ranking-list-slap', latestRanking.slap);
    renderRankingColumn('ranking-list-activity', latestRanking.activity);
    renderRankingColumn('ranking-list-pop', latestRanking.popularity);

    if (isMember && myProfile && latestRanking.myStats) {
      const ms = latestRanking.myStats;
      byId('ranking-my-slap').textContent = `내 기록: ${ms.slapWins}승 · 최고 ${ms.slapBestHit}점`;
      byId('ranking-my-activity').textContent = `내 기록: ${fmtActivityShort(ms.activitySec)}`;
      byId('ranking-my-pop').textContent = `내 기록: 추천 ${ms.likes}회`;
    } else {
      byId('ranking-my-slap').textContent = '내 기록: 회원 로그인 시 랭킹 반영';
      byId('ranking-my-activity').textContent = '내 기록: 회원 로그인 시 랭킹 반영';
      byId('ranking-my-pop').textContent = '내 기록: 회원 로그인 시 랭킹 반영';
    }
  }

  async function fetchWeeklyRankings() {
    try {
      const q = myProfile?.uid ? `?uid=${encodeURIComponent(myProfile.uid)}` : '';
      const resp = await fetch(`/api/rankings${q}`);
      const data = (await resp.json().catch(() => null)) as (WeeklyRankingSnapshot & { ok?: boolean }) | null;
      if (resp.ok && data?.ok) {
        applyRankingSnapshot(data);
      }
    } catch {
      /* ignore transient fetch failure */
    }
  }

  function openRankingModal() {
    rankingModal.classList.remove('hidden');
    renderRankingModalContents();
    void fetchWeeklyRankings();
    audio.playSfx(540, 780, 0.1);
  }

  addEv(byId('btn-ranking-close-x'), 'click', () => rankingModal.classList.add('hidden'));
  void fetchWeeklyRankings();

  // Live 1s weekly countdown timer
  setInt(() => {
    if (!latestRanking?.weekEndAt) return;
    const remMs = Math.max(0, latestRanking.weekEndAt - Date.now());
    const totalSec = Math.floor(remMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    rankingCountdownEl.textContent = `${days}일 ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, 1000);

  // ---- SLAP ARENA CONTROLLER (Unlimited Free Play + 24h Max 10 Friend-Invite Duels) ----
  const SLAP_FRIEND_DUEL_MAX_24H = 10;
  const SLAP_DAILY_REWARD_CAP = 10;
  const SLAP_PVP_WIN_REWARD = 600;
  const SLAP_PVP_LOSE_REWARD = 100;
  const SLAP_NPC_WIN_REWARD = 300;
  let slapFriendDuelUsed24h = 0;
  let slapFriendDuelNextResetMs = 0;

  const slapLobbyModal = byId('modal-slap-lobby');
  const slapMatchHud = byId('slap-match-hud');
  const slapGaugeBox = byId('slap-gauge-box');
  const slapGaugeNeedle = byId('slap-gauge-needle');
  const slapImpactCallout = byId('slap-impact-callout');
  const slapCrowdCheerEl = byId('slap-crowd-cheer');
  const slapQueuePvpBtn = byId<HTMLButtonElement>('btn-slap-queue-pvp');
  const slapInviteBanner = byId('slap-invite-banner');
  const slapInvitePendingEl = byId('slap-invite-pending');
  const slapInvitePendingText = byId('slap-invite-pending-text');
  const slapInviteListEl = byId('slap-invite-list');

  let outgoingSlapInvite: { inviteId: string; targetId: string; targetName: string } | null = null;
  let incomingSlapInvite: { inviteId: string; fromId: string; fromName: string } | null = null;
  let pendingServerSlapState: Record<string, unknown> | null = null;

  interface LocalSlapMatch {
    mode: 'npc' | 'pvp';
    matchId: string;
    isParticipant: boolean;
    mySide: 'left' | 'right' | null;
    leftName: string;
    rightName: string;
    leftHp: number;
    rightHp: number;
    turnSide: 'left' | 'right';
    round: number;
    maxRounds: number;
    turnsTaken: number;
    phase: 'aiming' | 'animating' | 'finished';
    gaugeSpeed: number;
    gaugePhase: number;
    bestMyHit: number;
  }

  let slapMatch: LocalSlapMatch | null = null;
  let slapQueued = false;
  let slapQueueCount = 0;
  let slapLeftAv: AvatarInstance | null = null;
  let slapRightAv: AvatarInstance | null = null;
  let slapAnimState: {
    attackerSide: 'left' | 'right';
    t: number;
    duration: number;
    power01: number;
    impactFired: boolean;
    bounceDustFired: boolean;
    damage: number;
    grade: string;
    isKo: boolean;
  } | null = null;
  let slapCamShake = 0;
  let slapHitstop = 0;
  let slapFlashAlpha = 0;
  let slapCamTrackX = 0;
  const slapNpcOpponents: Array<{ name: string; style: PlayerStyle }> = [
    {
      name: '챔피언 빅터',
      style: { ...DEF_STYLE, gender: 'male', hair: 'short', hairColor: '#23242b', top: 'techwear', topColor: '#f5f1e6', bottom: 'cargo', bottomColor: '#1f2937', face: 'chic' },
    },
    {
      name: '챔피언 현우',
      style: { ...DEF_STYLE, gender: 'male', hair: 'wolf', hairColor: '#5b4332', top: 'leather', topColor: '#2c3038', bottom: 'slim', bottomColor: '#2c3038', face: 'smirk' },
    },
    {
      name: '챔피언 태오',
      style: { ...DEF_STYLE, gender: 'male', hair: 'dandy', hairColor: '#23242b', top: 'hoodie', topColor: '#e8788a', bottom: 'jogger', bottomColor: '#2c3038', face: 'sunglasses' },
    },
  ];

  function ensureSlapRewardDay(w: CoinWalletState) {
    const today = todayDateKey();
    if (w.slapTicketDate !== today) {
      w.slapTicketDate = today;
      w.slapRewardCount = 0;
      saveCoinWallets();
    }
    if (typeof w.slapRewardCount !== 'number') w.slapRewardCount = 0;
  }

  function formatWaitHoursMins(ms: number): string {
    const totalMin = Math.max(1, Math.ceil(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
  }

  function handleServerSlapFriendLimit(msg: Record<string, unknown>) {
    slapFriendDuelUsed24h = Math.max(0, Number(msg.used) || 0);
    slapFriendDuelNextResetMs = Math.max(0, Number(msg.nextResetMs) || 0);
    syncSlapLobbyUI();
  }

  function grantSlapCoins(amount: number, label: string): boolean {
    if (!isMember || amount <= 0) return false;
    const w = getActiveWallet();
    if (!w) return false;
    ensureSlapRewardDay(w);
    if ((w.slapRewardCount || 0) >= SLAP_DAILY_REWARD_CAP) {
      showToast('오늘의 뺨 때리기 코인 보상 횟수(10회)를 모두 수령했습니다.');
      return false;
    }
    w.balance += amount;
    w.slapRewardCount = (w.slapRewardCount || 0) + 1;
    pushCoinLog(w, amount, label);
    saveCoinWallets();
    syncCoinUI();
    return true;
  }

  function syncSlapLobbyUI() {
    if (isMember) {
      const w = getActiveWallet();
      if (w) {
        ensureSlapRewardDay(w);
        byId('slap-ticket-status').textContent = `무제한 무료 참가 (일일 보상 ${w.slapRewardCount}/${SLAP_DAILY_REWARD_CAP})`;
      }
    } else {
      byId('slap-ticket-status').textContent = '무제한 연습 가능 (회원 가입 시 코인 보상 & 랭킹)';
    }
    const remFriend = Math.max(0, SLAP_FRIEND_DUEL_MAX_24H - slapFriendDuelUsed24h);
    byId('slap-friend-limit-status').textContent =
      remFriend > 0
        ? `${slapFriendDuelUsed24h} / ${SLAP_FRIEND_DUEL_MAX_24H}회 사용 (남음 ${remFriend}회)`
        : `${SLAP_FRIEND_DUEL_MAX_24H} / ${SLAP_FRIEND_DUEL_MAX_24H}회 완료 (${formatWaitHoursMins(slapFriendDuelNextResetMs)} 후 초기화)`;
    byId('slap-queue-status').textContent = `${slapQueueCount}명 대기 중`;
    slapQueuePvpBtn.classList.toggle('waiting', slapQueued);
    slapQueuePvpBtn.textContent = slapQueued
      ? '매칭 대기 중... (클릭하여 대기 취소)'
      : '실제 유저 대전 매칭 신청 (승리 +600 C)';
  }

  function zoneLabelKorean(w: WorldId): string {
    if (w === 'slap') return 'SLAP ARENA';
    if (w === 'arm') return 'ARM ARENA';
    if (w === 'club1') return 'CLUB PULSE';
    if (w === 'club2') return 'CLUB NOIR';
    if (w === 'shop') return '스타일 샵';
    if (w === 'garage') return 'VIP 차고';
    return currentVillagePlazaLabel();
  }

  function renderSlapInviteList() {
    slapInvitePendingEl.classList.toggle('hidden', !outgoingSlapInvite);
    if (outgoingSlapInvite) {
      slapInvitePendingText.textContent = `${outgoingSlapInvite.targetName}님의 수락을 기다리는 중...`;
    }
    slapInviteListEl.innerHTML = '';
    const friendNames = new Set(friendsList.map((f) => f.name));
    const friendUids = new Set(friendsList.map((f) => f.uid));
    const candidates = Array.from(remotePlayers.values())
      .filter((rp) => !blockedUsers.includes(rp.name))
      .map((rp) => ({
        rp,
        isFriend: friendNames.has(rp.name) || (rp.profile?.uid ? friendUids.has(rp.profile.uid) : false),
      }))
      .sort((a, b) => Number(b.isFriend) - Number(a.isFriend) || a.rp.name.localeCompare(b.rp.name));

    if (!candidates.length) {
      slapInviteListEl.innerHTML =
        '<div class="empty-tip">현재 접속 중인 다른 유저가 없습니다. 친구가 접속하면 이곳에서 바로 초대할 수 있습니다.</div>';
      return;
    }

    candidates.forEach(({ rp, isFriend }) => {
      const row = document.createElement('div');
      row.className = 'slap-invite-row';
      row.innerHTML = `
        <div class="slap-invite-user">
          <span class="slap-invite-badge${isFriend ? ' friend' : ''}">${isFriend ? '친구' : '접속 중'}</span>
          <span>${escapeHtml(rp.name)}</span>
          <span class="slap-invite-zone">${zoneLabelKorean(rp.world)}</span>
        </div>
        <button class="slap-invite-send-btn" type="button">초대하기</button>
      `;
      const btn = row.querySelector<HTMLButtonElement>('.slap-invite-send-btn')!;
      btn.addEventListener('click', () => {
        if (slapMatch) {
          showToast('현재 진행 중인 경기가 끝난 뒤 초대할 수 있습니다.');
          return;
        }
        if (slapFriendDuelUsed24h >= SLAP_FRIEND_DUEL_MAX_24H) {
          showToast(
            `친구 대전은 24시간 기준 최대 ${SLAP_FRIEND_DUEL_MAX_24H}회까지 가능합니다. (약 ${formatWaitHoursMins(slapFriendDuelNextResetMs)} 후 가능)`
          );
          return;
        }
        wsSend({ type: 'slap:invite', targetId: rp.id });
      });
      slapInviteListEl.appendChild(row);
    });
  }

  function handleSlapInviteSent(msg: Record<string, unknown>) {
    outgoingSlapInvite = {
      inviteId: String(msg.inviteId || ''),
      targetId: String(msg.targetId || ''),
      targetName: String(msg.targetName || '상대'),
    };
    renderSlapInviteList();
    showToast(`${outgoingSlapInvite.targetName}님에게 슬랩 아레나 1:1 대전 초대를 보냈습니다.`);
    audio.playSfx(520, 760, 0.12);
  }

  function handleSlapInviteReceived(msg: Record<string, unknown>) {
    const invId = String(msg.inviteId || '');
    const fromId = String(msg.fromId || '');
    const fromName = String(msg.fromName || '친구');
    if (!invId) return;
    incomingSlapInvite = { inviteId: invId, fromId, fromName };
    byId('slap-invite-banner-text').textContent = `${fromName}님이 SLAP ARENA 1:1 뺨 때리기 대전에 초대했습니다.`;
    slapInviteBanner.classList.remove('hidden');
    audio.playSfx(620, 980, 0.18);
  }

  function handleSlapInviteAccepted(msg: Record<string, unknown>) {
    const peerName = String(msg.peerName || '상대');
    outgoingSlapInvite = null;
    incomingSlapInvite = null;
    slapInviteBanner.classList.add('hidden');
    slapLobbyModal.classList.add('hidden');
    renderSlapInviteList();
    if (msg.autoEnter && currentWorld !== 'slap') {
      switchWorld('slap');
    }
    showToast(`${peerName}님과 1:1 친구 대전이 시작됩니다!`);
    audio.playSfx(560, 920, 0.16);
  }

  function handleSlapInviteDeclined(msg: Record<string, unknown>) {
    const name = String(msg.targetName || '상대');
    outgoingSlapInvite = null;
    renderSlapInviteList();
    showToast(`${name}님이 슬랩 대전 초대를 거절했습니다.`);
  }

  function handleSlapInviteCancelled(msg: Record<string, unknown>) {
    const invId = String(msg.inviteId || '');
    if (outgoingSlapInvite && (!invId || outgoingSlapInvite.inviteId === invId)) {
      outgoingSlapInvite = null;
      renderSlapInviteList();
    }
    if (incomingSlapInvite && (!invId || incomingSlapInvite.inviteId === invId)) {
      incomingSlapInvite = null;
      slapInviteBanner.classList.add('hidden');
    }
    if (typeof msg.reason === 'string' && msg.reason) {
      showToast(msg.reason);
    }
  }

  function openSlapLobbyModal() {
    syncSlapLobbyUI();
    renderSlapInviteList();
    slapLobbyModal.classList.remove('hidden');
  }

  function clearStageFighters() {
    if (slapLeftAv) {
      slapGroup.remove(slapLeftAv.group);
      disposeAvatar(slapLeftAv);
      slapLeftAv = null;
    }
    if (slapRightAv) {
      slapGroup.remove(slapRightAv.group);
      disposeAvatar(slapRightAv);
      slapRightAv = null;
    }
  }

  function spawnStageFighters(leftName: string, leftStyle: PlayerStyle, rightName: string, rightStyle: PlayerStyle) {
    clearStageFighters();
    slapLeftAv = createAvatar(leftName, leftStyle, false, null, undefined, maxAniso);
    slapLeftAv.group.position.set(-1.45, 0.6, -2.5);
    slapLeftAv.group.rotation.set(0, Math.PI / 2, 0);
    slapGroup.add(slapLeftAv.group);

    slapRightAv = createAvatar(rightName, rightStyle, false, null, undefined, maxAniso);
    slapRightAv.group.position.set(1.45, 0.6, -2.5);
    slapRightAv.group.rotation.set(0, -Math.PI / 2, 0);
    slapGroup.add(slapRightAv.group);
  }

  function syncSlapMatchHud() {
    if (!slapMatch || currentWorld !== 'slap') {
      slapMatchHud.classList.add('hidden');
      slapGaugeBox.classList.add('hidden');
      return;
    }
    slapMatchHud.classList.remove('hidden');
    byId('slap-left-name').textContent = slapMatch.leftName;
    byId('slap-right-name').textContent = slapMatch.rightName;
    byId('slap-left-hp-text').textContent = `${slapMatch.leftHp} / 100`;
    byId('slap-right-hp-text').textContent = `${slapMatch.rightHp} / 100`;
    byId('slap-left-hp-fill').style.width = `${slapMatch.leftHp}%`;
    byId('slap-right-hp-fill').style.width = `${slapMatch.rightHp}%`;
    byId('slap-round-label').textContent = `ROUND ${slapMatch.round} / ${slapMatch.maxRounds}`;

    const attackerName = slapMatch.turnSide === 'left' ? slapMatch.leftName : slapMatch.rightName;
    const isMyTurn = slapMatch.isParticipant && slapMatch.phase === 'aiming' && slapMatch.mySide === slapMatch.turnSide;
    if (slapMatch.phase === 'finished') {
      byId('slap-turn-status').textContent = '경기 종료';
    } else if (!slapMatch.isParticipant) {
      byId('slap-turn-status').textContent = `실시간 관전 중 · ${attackerName} 공격 차례`;
    } else if (isMyTurn) {
      byId('slap-turn-status').textContent = '내 공격 차례! SPACE로 타격';
    } else {
      byId('slap-turn-status').textContent = `${attackerName} 공격 준비 중...`;
    }

    byId('btn-slap-exit-match').classList.toggle('hidden', !slapMatch.isParticipant);
    slapGaugeBox.classList.toggle('hidden', !isMyTurn);
  }

  function pickCrowdCheerText(grade: string, isKo: boolean): string {
    if (isKo) {
      const list = [
        '관중 함성: 와아아아!! 완전 날아가 버렸다!! 전설의 KO!!',
        '관중 함성: 미쳤다!! 경기장 천장 뚫고 날아갈 기세!! KO!!',
        '관중 함성: 어우 소리 들렸어?! 역대급 뺨 때리기 KO!!',
      ];
      return list[Math.floor(Math.random() * list.length)];
    }
    if (grade === 'PERFECT') {
      const list = [
        '관중 함성: 와아아아!! 공중 두 바퀴 돌고 날아갔다!!',
        '관중 함성: 미친 풀스윙!! 초크 가루가 폭탄처럼 터졌다!!',
        '관중 함성: 완벽한 정중앙 타격!! 경기장이 들썩인다!!',
      ];
      return list[Math.floor(Math.random() * list.length)];
    }
    if (grade === 'CRITICAL') {
      const list = [
        '관중 함성: 오오오!! 붕 떠서 그대로 날아갔다!!',
        '관중 함성: 짝! 소리가 광장까지 울렸다!! 대박!!',
        '관중 함성: 강타 작렬!! 상대가 바닥을 구른다!!',
      ];
      return list[Math.floor(Math.random() * list.length)];
    }
    if (grade === 'GOOD') {
      return '관중 함성: 오오! 묵직하게 제대로 들어갔다!';
    }
    return '관중 함성: 에이~ 살짝 스쳤네! 다음 턴엔 제대로!';
  }

  function showSlapImpactCallout(text: string, isKo = false, cheerText?: string) {
    slapImpactCallout.textContent = text;
    slapImpactCallout.classList.toggle('ko', isKo);
    slapImpactCallout.classList.remove('hidden');
    if (cheerText) {
      slapCrowdCheerEl.textContent = cheerText;
      slapCrowdCheerEl.classList.remove('hidden');
    } else {
      slapCrowdCheerEl.classList.add('hidden');
    }
    setTmo(() => {
      slapImpactCallout.classList.add('hidden');
      slapCrowdCheerEl.classList.add('hidden');
    }, isKo ? 2800 : 1750);
  }

  function exitSlapMatchView(notifyServer = true) {
    if (notifyServer && (slapQueued || slapMatch?.mode === 'pvp' || outgoingSlapInvite)) {
      wsSend({ type: 'slap:leave' });
    }
    slapQueued = false;
    outgoingSlapInvite = null;
    const wasParticipant = Boolean(slapMatch?.isParticipant);
    slapMatch = null;
    slapAnimState = null;
    clearStageFighters();
    slapMatchHud.classList.add('hidden');
    slapGaugeBox.classList.add('hidden');
    slapImpactCallout.classList.add('hidden');
    slapCrowdCheerEl.classList.add('hidden');
    if (wasParticipant && currentWorld === 'slap') {
      player.group.visible = !isFirstPerson;
      byId('action-dock').classList.remove('hidden');
      controls.enabled = !isFirstPerson;
      player.group.position.set(0, 0, 5.2);
      controls.target.set(0, 1.5, 5.2);
      camera.position.set(0, 4.6, 12.2);
    }
    syncSlapLobbyUI();
  }

  function startNpcSlapMatch() {
    if (slapMatch) {
      showToast('이미 경기가 진행 중입니다.');
      return;
    }
    if (slapQueued) {
      slapQueued = false;
      wsSend({ type: 'slap:leave' });
    }
    slapLobbyModal.classList.add('hidden');
    const opp = slapNpcOpponents[Math.floor(Math.random() * slapNpcOpponents.length)];
    spawnStageFighters(myNick, { ...playerStyle }, opp.name, opp.style);
    slapMatch = {
      mode: 'npc',
      matchId: `npc_${Date.now()}`,
      isParticipant: true,
      mySide: 'left',
      leftName: myNick,
      rightName: opp.name,
      leftHp: 100,
      rightHp: 100,
      turnSide: 'left',
      round: 1,
      maxRounds: 3,
      turnsTaken: 0,
      phase: 'aiming',
      gaugeSpeed: 1.55 + Math.random() * 0.55,
      gaugePhase: Math.random() * Math.PI * 2,
      bestMyHit: 0,
    };
    player.group.visible = false;
    byId('action-dock').classList.add('hidden');
    controls.enabled = false;
    syncSlapMatchHud();
    showToast(`${opp.name}과 뺨 때리기 대결이 시작되었습니다! SPACE 키로 타격하세요.`);
    audio.playSfx(440, 660, 0.14);
  }

  function triggerSlapStrikeVisual(
    attackerSide: 'left' | 'right',
    damage: number,
    grade: string,
    accuracy: number,
    isKo: boolean
  ) {
    const p = Math.max(0.25, Math.min(1, accuracy));
    audio.playSlapWindupSfx();
    slapAnimState = {
      attackerSide,
      t: 0,
      duration: p >= 0.78 || isKo ? 2.0 : 1.45,
      power01: p,
      impactFired: false,
      bounceDustFired: false,
      damage,
      grade,
      isKo,
    };
  }

  function resolveLocalNpcTurn(accuracy: number) {
    if (!slapMatch || slapMatch.mode !== 'npc' || slapMatch.phase !== 'aiming') return;
    const m = slapMatch;
    m.phase = 'animating';
    const acc = Math.max(0, Math.min(1, accuracy));
    let damage = 14;
    let grade = 'WEAK';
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

    const attackerSide = m.turnSide;
    if (attackerSide === 'left') {
      m.rightHp = Math.max(0, m.rightHp - damage);
      if (damage > m.bestMyHit) m.bestMyHit = damage;
    } else {
      m.leftHp = Math.max(0, m.leftHp - damage);
    }
    m.turnsTaken += 1;
    const isKo = m.leftHp <= 0 || m.rightHp <= 0;
    triggerSlapStrikeVisual(attackerSide, damage, grade, acc, isKo);
    syncSlapMatchHud();

    const mId = m.matchId;
    setTmo(() => {
      if (!slapMatch || slapMatch.matchId !== mId) return;
      if (m.rightHp <= 0 || m.leftHp <= 0 || m.turnsTaken >= m.maxRounds * 2) {
        if (m.rightHp === m.leftHp && m.rightHp > 0) {
          m.maxRounds += 1;
        } else {
          m.phase = 'finished';
          const playerWon = m.rightHp <= 0 || m.leftHp > m.rightHp;
          syncSlapMatchHud();
          if (playerWon) {
            showSlapImpactCallout(`승리! ${m.rightHp <= 0 ? 'KO 승' : '판정 승'}`, true);
            if (isMember && myProfile) {
              const rewarded = grantSlapCoins(SLAP_NPC_WIN_REWARD, `뺨 때리기 챔피언 대전 승리 (${m.rightName})`);
              void fetch('/api/rankings/slap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uid: myProfile.uid, name: myProfile.name, won: true, bestHit: m.bestMyHit }),
              });
              showToast(
                rewarded
                  ? `뺨 때리기 승리! 시스템 보상 +${fmtCoins(SLAP_NPC_WIN_REWARD)} 지급 및 주간 랭킹 반영!`
                  : '뺨 때리기 승리! 주간 랭킹에 기록이 반영되었습니다.'
              );
            } else {
              showToast('연습 경기 승리! 회원 로그인 후 플레이하면 코인 보상과 랭킹이 지급됩니다.');
            }
            audio.playSfx(520, 1080, 0.25);
          } else {
            showSlapImpactCallout('패배... 다시 도전하세요!', false);
            if (isMember && myProfile && m.bestMyHit > 0) {
              void fetch('/api/rankings/slap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uid: myProfile.uid, name: myProfile.name, won: false, bestHit: m.bestMyHit }),
              });
            }
            showToast(`${m.rightName}에게 패배했습니다. (무료 티켓 경기로 코인 손실 없음)`);
          }
          setTmo(() => {
            if (slapMatch && slapMatch.matchId === mId) exitSlapMatchView(false);
          }, 2600);
          return;
        }
      }

      m.turnSide = attackerSide === 'left' ? 'right' : 'left';
      m.round = Math.floor(m.turnsTaken / 2) + 1;
      m.phase = 'aiming';
      m.gaugeSpeed = 1.55 + Math.random() * 0.72;
      m.gaugePhase = Math.random() * Math.PI * 2;
      syncSlapMatchHud();

      if (m.turnSide === 'right') {
        setTmo(() => {
          if (!slapMatch || slapMatch.matchId !== mId || slapMatch.phase !== 'aiming') return;
          // Champion NPC aims realistically (0.48 ~ 0.91 accuracy)
          const npcAcc = 0.46 + Math.random() * 0.46;
          resolveLocalNpcTurn(npcAcc);
        }, 1050);
      }
    }, acc >= 0.78 || isKo ? 2100 : 1550);
  }

  function submitMySlapStrike() {
    if (!slapMatch || !slapMatch.isParticipant || slapMatch.phase !== 'aiming') return;
    if (slapMatch.mySide !== slapMatch.turnSide) return;
    const needle01 = 0.5 + 0.5 * Math.sin(slapMatch.gaugePhase);
    const accuracy = Math.max(0, Math.min(1, 1 - Math.abs(needle01 - 0.5) * 2));
    markUserActive();
    if (slapMatch.mode === 'npc') {
      resolveLocalNpcTurn(accuracy);
    } else {
      slapMatch.phase = 'animating';
      syncSlapMatchHud();
      wsSend({ type: 'slap:hit', accuracy });
    }
  }

  function handleServerSlapState(msg: Record<string, unknown>) {
    const qIds = Array.isArray(msg.queueIds) ? (msg.queueIds as string[]) : [];
    slapQueueCount = qIds.length;
    slapQueued = Boolean(mySessionId && qIds.includes(mySessionId));
    syncSlapLobbyUI();

    if (currentWorld !== 'slap') {
      // Cache active PvP state if player is mid-teleport into slap arena after accepting an invite
      const rawMCheck = msg.match as Record<string, unknown> | null;
      if (rawMCheck && mySessionId) {
        const l = rawMCheck.left as { playerId?: string } | undefined;
        const r = rawMCheck.right as { playerId?: string } | undefined;
        if (l?.playerId === mySessionId || r?.playerId === mySessionId) {
          pendingServerSlapState = msg;
        }
      }
      return;
    }
    const rawM = msg.match as Record<string, unknown> | null;
    if (!rawM) {
      if (slapMatch?.mode === 'pvp') {
        exitSlapMatchView(false);
      }
      return;
    }

    const left = rawM.left as { playerId: string; name: string; hp: number; style?: PlayerStyle };
    const right = rawM.right as { playerId: string; name: string; hp: number; style?: PlayerStyle };
    const mId = String(rawM.matchId || '');
    const isLeft = left.playerId === mySessionId;
    const isRight = right.playerId === mySessionId;
    const isParticipant = isLeft || isRight;

    // If starting a fresh PvP match, replace any local NPC match
    if (!slapMatch || slapMatch.matchId !== mId) {
      if (isParticipant) {
        slapLobbyModal.classList.add('hidden');
        player.group.visible = false;
        byId('action-dock').classList.add('hidden');
        controls.enabled = false;
      }
      spawnStageFighters(
        left.name,
        { ...DEF_STYLE, ...(left.style || {}) },
        right.name,
        { ...DEF_STYLE, ...(right.style || {}) }
      );
      slapMatch = {
        mode: 'pvp',
        matchId: mId,
        isParticipant,
        mySide: isLeft ? 'left' : isRight ? 'right' : null,
        leftName: left.name,
        rightName: right.name,
        leftHp: left.hp,
        rightHp: right.hp,
        turnSide: rawM.turnSide === 'right' ? 'right' : 'left',
        round: Number(rawM.round) || 1,
        maxRounds: Number(rawM.maxRounds) || 3,
        turnsTaken: 0,
        phase: (rawM.phase as 'aiming' | 'animating' | 'finished') || 'aiming',
        gaugeSpeed: Number(rawM.gaugeSpeed) || 1.7,
        gaugePhase: Math.random() * Math.PI * 2,
        bestMyHit: 0,
      };
      if (isParticipant) {
        showToast(`실제 유저 대전 시작! ${left.name} vs ${right.name}`);
        audio.playSfx(480, 740, 0.16);
      }
    } else {
      slapMatch.leftHp = left.hp;
      slapMatch.rightHp = right.hp;
      slapMatch.turnSide = rawM.turnSide === 'right' ? 'right' : 'left';
      slapMatch.round = Number(rawM.round) || slapMatch.round;
      slapMatch.maxRounds = Number(rawM.maxRounds) || slapMatch.maxRounds;
      slapMatch.phase = (rawM.phase as 'aiming' | 'animating' | 'finished') || 'aiming';
      slapMatch.gaugeSpeed = Number(rawM.gaugeSpeed) || slapMatch.gaugeSpeed;
    }
    syncSlapMatchHud();
  }

  function handleServerSlapStrike(msg: Record<string, unknown>) {
    if (!slapMatch || slapMatch.mode !== 'pvp') return;
    const attackerSide = msg.attackerSide === 'right' ? 'right' : 'left';
    const damage = Number(msg.damage) || 15;
    const grade = String(msg.grade || 'GOOD');
    const acc = Number(msg.accuracy) || 0.5;
    slapMatch.leftHp = Number(msg.leftHp ?? slapMatch.leftHp);
    slapMatch.rightHp = Number(msg.rightHp ?? slapMatch.rightHp);
    slapMatch.phase = 'animating';
    const isKo = slapMatch.leftHp <= 0 || slapMatch.rightHp <= 0;
    triggerSlapStrikeVisual(attackerSide, damage, grade, acc, isKo);
    syncSlapMatchHud();
  }

  function handleServerSlapFinish(msg: Record<string, unknown>) {
    if (!slapMatch || slapMatch.mode !== 'pvp') return;
    const winnerId = String(msg.winnerId || '');
    const loserId = String(msg.loserId || '');
    const winnerName = String(msg.winnerName || '승자');
    const reason = String(msg.reason || 'points');
    slapMatch.phase = 'finished';
    syncSlapMatchHud();

    const reasonLabel = reason === 'ko' ? 'KO 승' : reason === 'forfeit' ? '기권 승' : '판정 승';
    showSlapImpactCallout(`${winnerName} ${reasonLabel}!`, true);

    if (winnerId === mySessionId) {
      if (isMember) {
        const rewarded = grantSlapCoins(SLAP_PVP_WIN_REWARD, `뺨 때리기 PvP 승리 (${reasonLabel})`);
        showToast(
          rewarded
            ? `PvP 승리! 시스템 보상 +${fmtCoins(SLAP_PVP_WIN_REWARD)} 지급 및 주간 랭킹 반영!`
            : 'PvP 승리! 주간 랭킹에 기록이 반영되었습니다.'
        );
      } else {
        showToast('PvP 승리! 회원 로그인 시 코인 보상과 랭킹이 지급됩니다.');
      }
      audio.playSfx(540, 1120, 0.28);
    } else if (loserId === mySessionId) {
      const loseCoin = Number(msg.loserRewardCoins) || SLAP_PVP_LOSE_REWARD;
      if (isMember && loseCoin > 0) {
        grantSlapCoins(loseCoin, '뺨 때리기 PvP 참가 보상');
        showToast(`${winnerName}에게 패배했습니다. 참가 보상 +${fmtCoins(loseCoin)} 지급!`);
      } else {
        showToast(`${winnerName}에게 패배했습니다.`);
      }
    }
  }

  addEv(byId('btn-slap-lobby-close'), 'click', () => slapLobbyModal.classList.add('hidden'));
  addEv(slapQueuePvpBtn, 'click', () => {
    if (slapMatch) {
      showToast('현재 진행 중인 경기가 종료된 후 매칭할 수 있습니다.');
      return;
    }
    if (!wsConnected) {
      showToast('서버 연결을 확인 중입니다. 챔피언 NPC 대전을 이용해보세요.');
      return;
    }
    if (slapQueued) {
      slapQueued = false;
      wsSend({ type: 'slap:leave' });
      syncSlapLobbyUI();
      showToast('실제 유저 대전 매칭 대기를 취소했습니다.');
    } else {
      slapQueued = true;
      wsSend({ type: 'slap:queue' });
      syncSlapLobbyUI();
      showToast('실제 유저 매칭 대기열에 등록되었습니다. 다른 유저가 참가하면 바로 시작됩니다.');
    }
  });
  addEv(byId('btn-slap-start-npc'), 'click', startNpcSlapMatch);
  bindFastTouchButton(addEv, byId('btn-slap-strike'), submitMySlapStrike);
  addEv(byId('btn-slap-exit-match'), 'click', () => {
    exitSlapMatchView(true);
    showToast('뺨 때리기 경기에서 퇴장했습니다.');
  });
  addEv(byId('btn-slap-invite-refresh'), 'click', () => {
    renderSlapInviteList();
    audio.playSfx(480, 660, 0.08);
  });
  addEv(byId('btn-slap-invite-cancel'), 'click', () => {
    outgoingSlapInvite = null;
    wsSend({ type: 'slap:invite_cancel' });
    renderSlapInviteList();
    showToast('대전 초대를 취소했습니다.');
  });
  addEv(byId('btn-slap-invite-accept'), 'click', () => {
    if (!incomingSlapInvite) return;
    const inv = incomingSlapInvite;
    incomingSlapInvite = null;
    slapInviteBanner.classList.add('hidden');
    if (slapFriendDuelUsed24h >= SLAP_FRIEND_DUEL_MAX_24H) {
      showToast(
        `친구 대전은 24시간 기준 최대 ${SLAP_FRIEND_DUEL_MAX_24H}회까지 가능합니다. (약 ${formatWaitHoursMins(slapFriendDuelNextResetMs)} 후 가능)`
      );
      wsSend({ type: 'slap:invite_decline', inviteId: inv.inviteId });
      return;
    }
    wsSend({ type: 'slap:invite_accept', inviteId: inv.inviteId });
  });
  addEv(byId('btn-slap-invite-decline'), 'click', () => {
    if (!incomingSlapInvite) return;
    const inv = incomingSlapInvite;
    incomingSlapInvite = null;
    slapInviteBanner.classList.add('hidden');
    wsSend({ type: 'slap:invite_decline', inviteId: inv.inviteId });
    showToast('슬랩 대전 초대를 거절했습니다.');
  });

  // ==========================================
  // ARM WRESTLING ARENA CONTROLLER (PvP · Friend Invite · 3-Tier NPC AI)
  // ==========================================
  const armLobbyModal = byId('modal-arm-lobby');
  const armMatchHud = byId('arm-match-hud');
  const armControlsDock = byId('arm-controls-dock');
  const armCalloutEl = byId('arm-callout');
  const armQueuePvpBtn = byId<HTMLButtonElement>('btn-arm-queue-pvp');
  const armInviteBanner = byId('arm-invite-banner');
  const armInvitePendingEl = byId('arm-invite-pending');
  const armInvitePendingText = byId('arm-invite-pending-text');
  const armInviteListEl = byId('arm-invite-list');
  const armBurstBtn = byId<HTMLButtonElement>('btn-arm-burst');

  const ARM_FRIEND_DUEL_MAX_24H = 10;
  const ARM_PVP_WIN_REWARD = 600;
  const ARM_PVP_LOSE_REWARD = 100;

  let armFriendDuelUsed24h = 0;
  let armFriendDuelNextResetMs = 0;
  let outgoingArmInvite: { inviteId: string; targetId: string; targetName: string } | null = null;
  let incomingArmInvite: { inviteId: string; fromId: string; fromName: string } | null = null;
  let pendingServerArmState: Record<string, unknown> | null = null;

  interface LocalArmMatch {
    mode: 'npc' | 'pvp';
    matchId: string;
    isParticipant: boolean;
    mySide: 'left' | 'right' | null;
    leftName: string;
    rightName: string;
    balance: number; // -100 (Right wins) .. +100 (Left wins)
    leftFever: number; // 0..100
    rightFever: number; // 0..100
    phase: 'countdown' | 'active' | 'finished';
    countdownSec: number;
    timeLeftSec: number;
    npcTier?: ArmNpcTierSpec;
    npcBurstCd?: number;
    lastTapAt: number;
    winnerSide?: 'left' | 'right';
  }

  let armMatch: LocalArmMatch | null = null;
  let armQueued = false;
  let armQueueCount = 0;
  let armLeftAv: AvatarInstance | null = null;
  let armRightAv: AvatarInstance | null = null;
  let armCamShake = 0;
  let armFlashAlpha = 0;
  let armCalloutTm: number | null = null;

  const armNpcStyles: Record<ArmNpcDifficulty, PlayerStyle> = {
    rookie: {
      ...DEF_STYLE,
      gender: 'male',
      hair: 'short',
      hairColor: '#3b2f2f',
      top: 'hoodie',
      topColor: '#38bdf8',
      bottom: 'jogger',
      bottomColor: '#1e293b',
      face: 'smile',
    },
    pro: {
      ...DEF_STYLE,
      gender: 'male',
      hair: 'wolf',
      hairColor: '#1f2937',
      top: 'techwear',
      topColor: '#f59e0b',
      bottom: 'cargo',
      bottomColor: '#18181b',
      face: 'smirk',
    },
    champion: {
      ...DEF_STYLE,
      gender: 'male',
      hair: 'dandy',
      hairColor: '#111827',
      top: 'leather',
      topColor: '#dc2626',
      bottom: 'slim',
      bottomColor: '#111827',
      face: 'sunglasses',
    },
  };

  function handleServerArmFriendLimit(msg: Record<string, unknown>) {
    armFriendDuelUsed24h = Math.max(0, Number(msg.used) || 0);
    armFriendDuelNextResetMs = Math.max(0, Number(msg.nextResetMs) || 0);
    syncArmLobbyUI();
  }

  function grantArmCoins(amount: number, label: string): boolean {
    if (!isMember || amount <= 0) return false;
    const w = getActiveWallet();
    if (!w) return false;
    ensureSlapRewardDay(w);
    if ((w.slapRewardCount || 0) >= SLAP_DAILY_REWARD_CAP) {
      showToast('오늘의 아레나 코인 보상 횟수(10회)를 모두 수령했습니다.');
      return false;
    }
    w.balance += amount;
    w.slapRewardCount = (w.slapRewardCount || 0) + 1;
    pushCoinLog(w, amount, label);
    saveCoinWallets();
    syncCoinUI();
    return true;
  }

  function syncArmLobbyUI() {
    const remFriend = Math.max(0, ARM_FRIEND_DUEL_MAX_24H - armFriendDuelUsed24h);
    byId('arm-friend-limit-status').textContent =
      remFriend > 0
        ? `${armFriendDuelUsed24h} / ${ARM_FRIEND_DUEL_MAX_24H}회 사용 (남음 ${remFriend}회)`
        : `${ARM_FRIEND_DUEL_MAX_24H} / ${ARM_FRIEND_DUEL_MAX_24H}회 완료 (${formatWaitHoursMins(armFriendDuelNextResetMs)} 후 초기화)`;
    byId('arm-queue-status').textContent = `${armQueueCount}명 대기 중`;
    armQueuePvpBtn.classList.toggle('waiting', armQueued);
    armQueuePvpBtn.textContent = armQueued
      ? '팔씨름 매칭 대기 중... (클릭하여 대기 취소)'
      : '실제 유저 팔씨름 매칭 신청 (승리 +600 C)';
  }

  function renderArmInviteList() {
    armInvitePendingEl.classList.toggle('hidden', !outgoingArmInvite);
    if (outgoingArmInvite) {
      armInvitePendingText.textContent = `${outgoingArmInvite.targetName}님의 수락을 기다리는 중...`;
    }
    armInviteListEl.innerHTML = '';
    const friendNames = new Set(friendsList.map((f) => f.name));
    const friendUids = new Set(friendsList.map((f) => f.uid));
    const candidates = Array.from(remotePlayers.values())
      .filter((rp) => !blockedUsers.includes(rp.name))
      .map((rp) => ({
        rp,
        isFriend: friendNames.has(rp.name) || (rp.profile?.uid ? friendUids.has(rp.profile.uid) : false),
      }))
      .sort((a, b) => Number(b.isFriend) - Number(a.isFriend) || a.rp.name.localeCompare(b.rp.name));

    if (!candidates.length) {
      armInviteListEl.innerHTML =
        '<div class="empty-tip">현재 접속 중인 다른 유저가 없습니다. 친구가 접속하면 이곳에서 팔씨름 대전에 바로 초대할 수 있습니다.</div>';
      return;
    }

    candidates.forEach(({ rp, isFriend }) => {
      const row = document.createElement('div');
      row.className = 'slap-invite-row';
      row.innerHTML = `
        <div class="slap-invite-user">
          <span class="slap-invite-badge${isFriend ? ' friend' : ''}">${isFriend ? '친구' : '접속 중'}</span>
          <span>${escapeHtml(rp.name)}</span>
          <span class="slap-invite-zone">${zoneLabelKorean(rp.world)}</span>
        </div>
        <button class="slap-invite-send-btn" type="button">초대하기</button>
      `;
      const btn = row.querySelector<HTMLButtonElement>('.slap-invite-send-btn')!;
      btn.addEventListener('click', () => {
        if (armMatch) {
          showToast('현재 진행 중인 경기가 끝난 뒤 초대할 수 있습니다.');
          return;
        }
        if (armFriendDuelUsed24h >= ARM_FRIEND_DUEL_MAX_24H) {
          showToast(
            `팔씨름 친구 대전은 24시간 기준 최대 ${ARM_FRIEND_DUEL_MAX_24H}회까지 가능합니다. (약 ${formatWaitHoursMins(armFriendDuelNextResetMs)} 후 가능)`
          );
          return;
        }
        wsSend({ type: 'arm:invite', targetId: rp.id });
      });
      armInviteListEl.appendChild(row);
    });
  }

  function openArmLobbyModal() {
    syncArmLobbyUI();
    renderArmInviteList();
    armLobbyModal.classList.remove('hidden');
  }

  function clearArmMatchFighters() {
    if (armLeftAv) {
      armGroup.remove(armLeftAv.group);
      disposeAvatar(armLeftAv);
      armLeftAv = null;
    }
    if (armRightAv) {
      armGroup.remove(armRightAv.group);
      disposeAvatar(armRightAv);
      armRightAv = null;
    }
  }

  function spawnArmMatchFighters(leftName: string, leftStyle: PlayerStyle, rightName: string, rightStyle: PlayerStyle) {
    clearArmMatchFighters();
    armLeftAv = createAvatar(leftName, leftStyle, false, null, undefined, maxAniso);
    armLeftAv.group.position.set(-1.35, 0.78, -2.5);
    armLeftAv.group.rotation.set(0, Math.PI / 2, 0);
    armGroup.add(armLeftAv.group);

    armRightAv = createAvatar(rightName, rightStyle, false, null, undefined, maxAniso);
    armRightAv.group.position.set(1.35, 0.78, -2.5);
    armRightAv.group.rotation.set(0, -Math.PI / 2, 0);
    armGroup.add(armRightAv.group);
  }

  function showArmCallout(text: string, isBurst = false, durationMs = 1500) {
    armCalloutEl.textContent = text;
    armCalloutEl.classList.toggle('burst', isBurst);
    armCalloutEl.classList.remove('hidden');
    if (armCalloutTm) window.clearTimeout(armCalloutTm);
    armCalloutTm = setTmo(() => {
      armCalloutEl.classList.add('hidden');
    }, durationMs);
  }

  function syncArmMatchHud() {
    if (!armMatch || currentWorld !== 'arm') {
      armMatchHud.classList.add('hidden');
      armControlsDock.classList.add('hidden');
      return;
    }
    armMatchHud.classList.remove('hidden');
    byId('arm-left-name').textContent = armMatch.leftName;
    byId('arm-right-name').textContent = armMatch.rightName;
    byId('arm-left-fever-txt').textContent = `버스트 ${Math.round(armMatch.leftFever)}%`;
    byId('arm-right-fever-txt').textContent = `버스트 ${Math.round(armMatch.rightFever)}%`;
    byId('arm-timer-label').textContent = `${Math.max(0, armMatch.timeLeftSec).toFixed(1)}초`;

    const pct = Math.max(0, Math.min(100, 50 + armMatch.balance / 2));
    byId('arm-balance-fill-left').style.width = `${pct.toFixed(1)}%`;
    byId('arm-balance-marker').style.left = `${pct.toFixed(1)}%`;

    const balEl = byId('arm-balance-pct');
    if (armMatch.balance >= 18) balEl.textContent = `${armMatch.leftName} 우세!`;
    else if (armMatch.balance <= -18) balEl.textContent = `${armMatch.rightName} 우세!`;
    else balEl.textContent = '팽팽한 접전!';

    const stEl = byId('arm-status-label');
    if (armMatch.phase === 'countdown') {
      stEl.textContent = `시작 카운트다운 ${Math.max(1, Math.ceil(armMatch.countdownSec))}초`;
    } else if (armMatch.phase === 'active') {
      stEl.textContent = armMatch.isParticipant ? 'SPACE 연타 · SHIFT 버스트!' : '실시간 팔씨름 관전 중';
    } else {
      stEl.textContent = '경기 종료';
    }

    byId('btn-arm-exit-match').classList.toggle('hidden', !armMatch.isParticipant);

    const showControls = armMatch.isParticipant && armMatch.phase !== 'finished';
    armControlsDock.classList.toggle('hidden', !showControls);
    if (showControls) {
      const myFever = armMatch.mySide === 'right' ? armMatch.rightFever : armMatch.leftFever;
      const feverPct = Math.max(0, Math.min(100, Math.round(myFever)));
      byId('arm-my-fever-pct').textContent = `${feverPct}%`;
      byId('arm-my-fever-fill').style.width = `${feverPct}%`;
      const ready = feverPct >= 100 && armMatch.phase === 'active';
      armBurstBtn.disabled = !ready;
      armBurstBtn.classList.toggle('ready', ready);
    }
  }

  function exitArmMatchView(notifyServer = true) {
    if (notifyServer && (armQueued || armMatch?.mode === 'pvp' || outgoingArmInvite)) {
      wsSend({ type: 'arm:leave' });
    }
    armQueued = false;
    outgoingArmInvite = null;
    const wasParticipant = Boolean(armMatch?.isParticipant);
    armMatch = null;
    clearArmMatchFighters();
    armMatchHud.classList.add('hidden');
    armControlsDock.classList.add('hidden');
    armCalloutEl.classList.add('hidden');
    if (wasParticipant && currentWorld === 'arm') {
      player.group.visible = !isFirstPerson;
      byId('action-dock').classList.remove('hidden');
      controls.enabled = !isFirstPerson;
      player.group.position.set(0, 0, 5.2);
      controls.target.set(0, 1.5, 5.2);
      camera.position.set(0, 4.6, 12.2);
    }
    audio.nudgeModeChange();
    syncArmLobbyUI();
  }

  function startNpcArmMatch(tierId: ArmNpcDifficulty) {
    if (armMatch) {
      showToast('이미 팔씨름 경기가 진행 중입니다.');
      return;
    }
    const spec = ARM_NPC_TIERS.find((t) => t.id === tierId) || ARM_NPC_TIERS[0];
    if (armQueued) {
      armQueued = false;
      wsSend({ type: 'arm:leave' });
    }
    armLobbyModal.classList.add('hidden');
    spawnArmMatchFighters(myNick, { ...playerStyle }, spec.name, armNpcStyles[spec.id]);
    armMatch = {
      mode: 'npc',
      matchId: `arm_npc_${Date.now()}`,
      isParticipant: true,
      mySide: 'left',
      leftName: myNick,
      rightName: spec.name,
      balance: 0,
      leftFever: 0,
      rightFever: 0,
      phase: 'countdown',
      countdownSec: 2.2,
      timeLeftSec: 35,
      npcTier: spec,
      npcBurstCd: spec.burstIntervalSec,
      lastTapAt: 0,
    };
    player.group.visible = false;
    byId('action-dock').classList.add('hidden');
    controls.enabled = false;
    showArmCallout(`READY... ${spec.title} ${spec.name}!`, false, 1800);
    showToast(`${spec.name}와 팔씨름 대결을 시작합니다! (승리 보상 +${fmtCoins(spec.rewardCoins)})`);
    audio.playSfx(420, 680, 0.16);
    syncArmMatchHud();
  }

  function finishNpcArmMatch(winnerSide: 'left' | 'right', reason: 'pin' | 'timeout') {
    if (!armMatch || armMatch.phase === 'finished') return;
    armMatch.phase = 'finished';
    armMatch.winnerSide = winnerSide;
    armMatch.balance = winnerSide === 'left' ? 100 : -100;
    const isWin = winnerSide === 'left';
    const spec = armMatch.npcTier;
    const reasonText = reason === 'pin' ? '완벽한 핀 승리!' : '시간 판정!';
    armRig.triggerPowerBurst(isWin ? 1 : -1, 1.4);
    armCamShake = 0.24;
    armFlashAlpha = 0.55;
    audio.playArmPinSfx();
    audio.nudgeModeChange();
    showArmCallout(isWin ? `${myNick} 승리! (${reasonText})` : `${armMatch.rightName} 승리!`, isWin, 2800);
    syncArmMatchHud();

    if (isWin && spec) {
      if (isMember) {
        const rewarded = grantArmCoins(spec.rewardCoins, `팔씨름 ${spec.title} 승리`);
        showToast(
          rewarded
            ? `${spec.name} 격파! 보상 +${fmtCoins(spec.rewardCoins)} 지급!`
            : `${spec.name} 격파! (일일 보상 10회 완료)`
        );
      } else {
        showToast(`${spec.name} 격파! 회원 로그인 시 코인 보상을 받을 수 있습니다.`);
      }
    } else if (spec) {
      showToast(`${spec.name}에게 패배했습니다. 파워 버스트(SHIFT)를 모아 다시 도전해보세요!`);
    }

    const finishedId = armMatch.matchId;
    setTmo(() => {
      if (armMatch && armMatch.matchId === finishedId) {
        exitArmMatchView(false);
      }
    }, 3200);
  }

  function triggerMyArmTap() {
    if (!armMatch || !armMatch.isParticipant || armMatch.phase !== 'active') return;
    const now = performance.now();
    if (now - armMatch.lastTapAt < 65) return;
    armMatch.lastTapAt = now;
    audio.playSfx(240 + Math.random() * 60, 310 + Math.random() * 80, 0.045);

    if (armMatch.mode === 'pvp') {
      wsSend({ type: 'arm:tap' });
      // Subtle immediate local prediction feel
      const dir = armMatch.mySide === 'right' ? -1 : 1;
      armMatch.balance = Math.max(-99, Math.min(99, armMatch.balance + dir * 2.1));
      if (armMatch.mySide === 'right') armMatch.rightFever = Math.min(100, armMatch.rightFever + 9.5);
      else armMatch.leftFever = Math.min(100, armMatch.leftFever + 9.5);
      syncArmMatchHud();
      return;
    }

    // NPC match local authority (rebalanced for tougher challenge across all tiers)
    armMatch.balance = Math.max(-100, Math.min(100, armMatch.balance + 3.25));
    armMatch.leftFever = Math.min(100, armMatch.leftFever + 7.5);
    if (armMatch.balance >= 100) {
      finishNpcArmMatch('left', 'pin');
      return;
    }
    syncArmMatchHud();
  }

  function triggerMyArmBurst() {
    if (!armMatch || !armMatch.isParticipant || armMatch.phase !== 'active') return;
    const myFever = armMatch.mySide === 'right' ? armMatch.rightFever : armMatch.leftFever;
    if (myFever < 100) return;

    if (armMatch.mode === 'pvp') {
      wsSend({ type: 'arm:burst' });
      return;
    }

    // NPC match power burst
    armMatch.leftFever = 0;
    armMatch.balance = Math.max(-100, Math.min(100, armMatch.balance + 16.5));
    armRig.triggerPowerBurst(1, 1.35);
    armCamShake = 0.22;
    armFlashAlpha = 0.45;
    audio.playArmBurstSfx();
    showArmCallout('POWER BURST!! 강력한 한 방!', true, 1200);
    if (armMatch.balance >= 100) {
      finishNpcArmMatch('left', 'pin');
      return;
    }
    syncArmMatchHud();
  }

  function handleServerArmState(msg: Record<string, unknown>) {
    const qIds = Array.isArray(msg.queueIds) ? (msg.queueIds as string[]) : [];
    armQueueCount = qIds.length;
    armQueued = Boolean(mySessionId && qIds.includes(mySessionId));
    syncArmLobbyUI();

    const rawM = msg.match as Record<string, unknown> | null;
    if (!rawM) {
      if (armMatch?.mode === 'pvp') {
        exitArmMatchView(false);
      }
      return;
    }
    if (currentWorld !== 'arm') {
      pendingServerArmState = msg;
      return;
    }

    const left = rawM.left as { playerId: string; name: string; fever: number; style?: Partial<PlayerStyle> };
    const right = rawM.right as { playerId: string; name: string; fever: number; style?: Partial<PlayerStyle> };
    const mId = String(rawM.matchId || '');
    const isLeft = left.playerId === mySessionId;
    const isRight = right.playerId === mySessionId;
    const isParticipant = isLeft || isRight;

    const prevPhase = armMatch?.matchId === mId ? armMatch.phase : null;
    if (!armMatch || armMatch.matchId !== mId) {
      armLobbyModal.classList.add('hidden');
      const lStyle: PlayerStyle = { ...DEF_STYLE, ...(left.style || {}) };
      const rStyle: PlayerStyle = { ...DEF_STYLE, ...(right.style || {}) };
      spawnArmMatchFighters(left.name, lStyle, right.name, rStyle);
      if (isParticipant) {
        player.group.visible = false;
        byId('action-dock').classList.add('hidden');
        controls.enabled = false;
        showArmCallout(`READY... ${left.name} vs ${right.name}!`, false, 2000);
        showToast(`실제 유저 팔씨름 대전! ${left.name} vs ${right.name}`);
        audio.playSfx(460, 740, 0.16);
      }
      armMatch = {
        mode: 'pvp',
        matchId: mId,
        isParticipant,
        mySide: isLeft ? 'left' : isRight ? 'right' : null,
        leftName: left.name,
        rightName: right.name,
        balance: Number(rawM.balance) || 0,
        leftFever: Number(left.fever) || 0,
        rightFever: Number(right.fever) || 0,
        phase: (rawM.phase as 'countdown' | 'active' | 'finished') || 'countdown',
        countdownSec: Number(rawM.countdownSec) || 2.4,
        timeLeftSec: Number(rawM.timeLeftSec) || 35,
        lastTapAt: 0,
      };
    } else {
      armMatch.balance = Number(rawM.balance) ?? armMatch.balance;
      armMatch.leftFever = Number(left.fever) ?? armMatch.leftFever;
      armMatch.rightFever = Number(right.fever) ?? armMatch.rightFever;
      armMatch.phase = (rawM.phase as 'countdown' | 'active' | 'finished') || armMatch.phase;
      armMatch.countdownSec = Number(rawM.countdownSec) ?? armMatch.countdownSec;
      armMatch.timeLeftSec = Number(rawM.timeLeftSec) ?? armMatch.timeLeftSec;
    }

    if (prevPhase === 'countdown' && armMatch.phase === 'active') {
      showArmCallout(formatPromptForDevice('GO!! SPACE 키를 연타하세요!'), true, 1200);
      audio.playSfx(580, 920, 0.18);
      audio.nudgeModeChange();
    }
    syncArmMatchHud();
  }

  function handleServerArmTick(msg: Record<string, unknown>) {
    if (!armMatch || armMatch.mode !== 'pvp' || armMatch.matchId !== String(msg.matchId || '')) return;
    armMatch.balance = Number(msg.balance) ?? armMatch.balance;
    armMatch.leftFever = Number(msg.leftFever) ?? armMatch.leftFever;
    armMatch.rightFever = Number(msg.rightFever) ?? armMatch.rightFever;
    armMatch.timeLeftSec = Number(msg.timeLeftSec) ?? armMatch.timeLeftSec;
    syncArmMatchHud();
  }

  function handleServerArmBurst(msg: Record<string, unknown>) {
    if (!armMatch || armMatch.mode !== 'pvp') return;
    const side = msg.side === 'right' ? 'right' : 'left';
    const name = String(msg.name || '선수');
    armMatch.balance = Number(msg.balance) ?? armMatch.balance;
    if (side === 'left') armMatch.leftFever = 0;
    else armMatch.rightFever = 0;
    armRig.triggerPowerBurst(side === 'left' ? 1 : -1, 1.35);
    armCamShake = 0.22;
    armFlashAlpha = 0.42;
    audio.playArmBurstSfx();
    showArmCallout(`${name} POWER BURST!!`, true, 1200);
    syncArmMatchHud();
  }

  function handleServerArmFinish(msg: Record<string, unknown>) {
    if (!armMatch || armMatch.mode !== 'pvp') return;
    const winnerSide = msg.winnerSide === 'right' ? 'right' : 'left';
    const winnerId = String(msg.winnerId || '');
    const loserId = String(msg.loserId || '');
    const winnerName = String(msg.winnerName || '승자');
    const reason = String(msg.reason || 'pin');
    armMatch.phase = 'finished';
    armMatch.winnerSide = winnerSide;
    armMatch.balance = winnerSide === 'left' ? 100 : -100;
    armRig.triggerPowerBurst(winnerSide === 'left' ? 1 : -1, 1.45);
    armCamShake = 0.26;
    armFlashAlpha = 0.55;
    audio.playArmPinSfx();
    audio.nudgeModeChange();
    syncArmMatchHud();

    const reasonLabel = reason === 'pin' ? '완벽한 핀 승' : reason === 'forfeit' ? '기권 승' : '판정 승';
    showArmCallout(`${winnerName} ${reasonLabel}!`, true, 2800);

    if (winnerId === mySessionId) {
      const winCoin = Number(msg.winnerRewardCoins) || ARM_PVP_WIN_REWARD;
      if (isMember) {
        const rewarded = grantArmCoins(winCoin, `팔씨름 PvP 승리 (${reasonLabel})`);
        showToast(rewarded ? `팔씨름 PvP 승리! 보상 +${fmtCoins(winCoin)} 지급!` : '팔씨름 PvP 승리!');
      } else {
        showToast('팔씨름 PvP 승리! 회원 로그인 시 코인 보상이 지급됩니다.');
      }
    } else if (loserId === mySessionId) {
      const loseCoin = Number(msg.loserRewardCoins) || ARM_PVP_LOSE_REWARD;
      if (isMember && loseCoin > 0) {
        grantArmCoins(loseCoin, '팔씨름 PvP 참가 보상');
        showToast(`${winnerName}에게 패배했습니다. 참가 보상 +${fmtCoins(loseCoin)} 지급!`);
      } else {
        showToast(`${winnerName}에게 패배했습니다.`);
      }
    }
  }

  function handleArmInviteSent(msg: Record<string, unknown>) {
    outgoingArmInvite = {
      inviteId: String(msg.inviteId || ''),
      targetId: String(msg.targetId || ''),
      targetName: String(msg.targetName || '상대'),
    };
    renderArmInviteList();
    showToast(`${outgoingArmInvite.targetName}님에게 팔씨름 1:1 대전 초대를 보냈습니다.`);
    audio.playSfx(520, 760, 0.12);
  }

  function handleArmInviteReceived(msg: Record<string, unknown>) {
    const invId = String(msg.inviteId || '');
    const fromId = String(msg.fromId || '');
    const fromName = String(msg.fromName || '친구');
    if (!invId) return;
    incomingArmInvite = { inviteId: invId, fromId, fromName };
    byId('arm-invite-banner-text').textContent = `${fromName}님이 ARM ARENA 1:1 팔씨름 대전에 초대했습니다.`;
    armInviteBanner.classList.remove('hidden');
    audio.playSfx(620, 980, 0.18);
  }

  function handleArmInviteAccepted(msg: Record<string, unknown>) {
    const peerName = String(msg.peerName || '상대');
    outgoingArmInvite = null;
    incomingArmInvite = null;
    armInviteBanner.classList.add('hidden');
    armLobbyModal.classList.add('hidden');
    renderArmInviteList();
    if (msg.autoEnter && currentWorld !== 'arm') {
      switchWorld('arm');
    }
    showToast(`${peerName}님과 1:1 팔씨름 친구 대전이 시작됩니다!`);
    audio.playSfx(560, 920, 0.16);
  }

  function handleArmInviteDeclined(msg: Record<string, unknown>) {
    const name = String(msg.targetName || '상대');
    outgoingArmInvite = null;
    renderArmInviteList();
    showToast(`${name}님이 팔씨름 대전 초대를 거절했습니다.`);
  }

  function handleArmInviteCancelled(msg: Record<string, unknown>) {
    const invId = String(msg.inviteId || '');
    if (outgoingArmInvite && (!invId || outgoingArmInvite.inviteId === invId)) {
      outgoingArmInvite = null;
      renderArmInviteList();
    }
    if (incomingArmInvite && (!invId || incomingArmInvite.inviteId === invId)) {
      incomingArmInvite = null;
      armInviteBanner.classList.add('hidden');
    }
    if (typeof msg.reason === 'string' && msg.reason) {
      showToast(msg.reason);
    }
  }

  addEv(byId('btn-arm-lobby-close'), 'click', () => armLobbyModal.classList.add('hidden'));
  addEv(armLobbyModal, 'click', (ev) => {
    if (ev.target === armLobbyModal) armLobbyModal.classList.add('hidden');
  });
  addEv(armQueuePvpBtn, 'click', () => {
    if (armMatch) {
      showToast('현재 진행 중인 경기가 종료된 후 매칭할 수 있습니다.');
      return;
    }
    if (!wsConnected) {
      showToast('서버 연결을 확인 중입니다. NPC 대전을 먼저 이용해보세요.');
      return;
    }
    if (armQueued) {
      armQueued = false;
      wsSend({ type: 'arm:leave' });
      syncArmLobbyUI();
      showToast('실제 유저 팔씨름 매칭 대기를 취소했습니다.');
    } else {
      armQueued = true;
      wsSend({ type: 'arm:queue' });
      syncArmLobbyUI();
      showToast('실제 유저 팔씨름 대기열에 등록되었습니다. 상대가 참가하면 바로 시작됩니다.');
    }
  });
  addEv(byId('btn-arm-npc-rookie'), 'click', () => startNpcArmMatch('rookie'));
  addEv(byId('btn-arm-npc-pro'), 'click', () => startNpcArmMatch('pro'));
  addEv(byId('btn-arm-npc-champion'), 'click', () => startNpcArmMatch('champion'));
  bindFastTouchButton(addEv, byId('btn-arm-tap'), triggerMyArmTap);
  bindFastTouchButton(addEv, armBurstBtn, triggerMyArmBurst);
  addEv(byId('btn-arm-exit-match'), 'click', () => {
    exitArmMatchView(true);
    showToast('팔씨름 경기에서 퇴장했습니다.');
  });
  addEv(byId('btn-arm-invite-refresh'), 'click', () => {
    renderArmInviteList();
    audio.playSfx(480, 660, 0.08);
  });
  addEv(byId('btn-arm-invite-cancel'), 'click', () => {
    outgoingArmInvite = null;
    wsSend({ type: 'arm:invite_cancel' });
    renderArmInviteList();
    showToast('팔씨름 대전 초대를 취소했습니다.');
  });
  addEv(byId('btn-arm-invite-accept'), 'click', () => {
    if (!incomingArmInvite) return;
    const inv = incomingArmInvite;
    incomingArmInvite = null;
    armInviteBanner.classList.add('hidden');
    if (armFriendDuelUsed24h >= ARM_FRIEND_DUEL_MAX_24H) {
      showToast(
        `팔씨름 친구 대전은 24시간 기준 최대 ${ARM_FRIEND_DUEL_MAX_24H}회까지 가능합니다. (약 ${formatWaitHoursMins(armFriendDuelNextResetMs)} 후 가능)`
      );
      wsSend({ type: 'arm:invite_decline', inviteId: inv.inviteId });
      return;
    }
    wsSend({ type: 'arm:invite_accept', inviteId: inv.inviteId });
  });
  addEv(byId('btn-arm-invite-decline'), 'click', () => {
    if (!incomingArmInvite) return;
    const inv = incomingArmInvite;
    incomingArmInvite = null;
    armInviteBanner.classList.add('hidden');
    wsSend({ type: 'arm:invite_decline', inviteId: inv.inviteId });
    showToast('팔씨름 대전 초대를 거절했습니다.');
  });

  // Movement & Camera Zoom
  const keys: Record<string, boolean> = {};
  function clearAllMovementKeys() {
    for (const k of Object.keys(keys)) {
      keys[k] = false;
    }
  }
  let moveTarget: THREE.Vector3 | null = null;
  let desiredZoomDist = 11.5;
  let clubCamDist = 11.5;
  let velY = 0;
  let fpYaw = 0;
  let fpPitch = 0;
  let isFpDrag = false;
  let isStudioDrag = false;
  let lastPx = 0;
  let lastPy = 0;

  const camBtn = byId('btn-camera');
  function toggleCamera() {
    if (cameraMode !== 'normal') return;
    isFirstPerson = !isFirstPerson;
    player.group.visible = !isFirstPerson;
    fpArmsGroup.visible = isFirstPerson;
    controls.enabled = !isFirstPerson;
    camBtn.textContent = isFirstPerson ? '1인칭 시점' : '3인칭 시점';
    if (isFirstPerson) {
      fpYaw = player.group.rotation.y + Math.PI;
      fpPitch = -0.05;
    } else {
      const f = new THREE.Vector3(Math.sin(player.group.rotation.y), 0, Math.cos(player.group.rotation.y));
      camera.position.copy(player.group.position).add(new THREE.Vector3(-f.x * 7, 4.5, -f.z * 7));
      controls.target.set(player.group.position.x, player.group.position.y + 1.5, player.group.position.z);
    }
    audio.playSfx(480, 720, 0.08);
  }
  addEv(camBtn, 'click', toggleCamera);

  // HUD Menu Popover & Guide (?) Modal
  const hudMenuBtn = byId('btn-menu-toggle');
  const hudMenuPopover = byId('hud-menu-popover');
  const guideModal = byId('modal-guide');

  function closeHudMenu() {
    hudMenuPopover.classList.add('hidden');
    hudMenuBtn.setAttribute('aria-expanded', 'false');
  }

  addEv(hudMenuBtn, 'click', (e) => {
    e.stopPropagation();
    const isHidden = hudMenuPopover.classList.toggle('hidden');
    hudMenuBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  hudMenuPopover.querySelectorAll('button').forEach((btn) => {
    addEv(btn, 'click', () => closeHudMenu());
  });

  addEv(document, 'click', (e) => {
    const target = e.target as Node | null;
    if (
      !hudMenuPopover.classList.contains('hidden') &&
      target &&
      !hudMenuPopover.contains(target) &&
      !hudMenuBtn.contains(target)
    ) {
      closeHudMenu();
    }
  });

  addEv(byId('btn-guide'), 'click', () => {
    closeHudMenu();
    guideModal.classList.remove('hidden');
  });
  addEv(byId('btn-guide-close'), 'click', () => guideModal.classList.add('hidden'));

  const tmpWheelOff = new THREE.Vector3();
  const tmpWheelSph = new THREE.Spherical();
  addEv(
    renderer.domElement,
    'wheel',
    (ev) => {
      const e = ev as WheelEvent;
      e.preventDefault();
      if (cameraMode !== 'normal' || isFirstPerson) return;

      // Normalize mouse wheel (line/page/pixel) & trackpad pinch/scroll deltas cleanly
      const scale = e.deltaMode === 1 ? 28 : e.deltaMode === 2 ? 320 : 1;
      const dx = e.deltaX * scale;
      const dy = e.deltaY * scale;

      if (e.ctrlKey || Math.abs(dy) >= Math.abs(dx)) {
        const rawStep = e.ctrlKey ? dy * 0.045 : dy * 0.012;
        const step = Math.max(-1.8, Math.min(1.8, rawStep));
        if (
          step < 0 &&
          (currentWorld === 'club1' || currentWorld === 'club2' || currentWorld === 'slap' || currentWorld === 'arm') &&
          clubCamDist < desiredZoomDist
        ) {
          desiredZoomDist = clubCamDist;
        }
        desiredZoomDist = Math.max(4.0, Math.min(26, desiredZoomDist + step));
      } else if (Math.abs(dx) > 0.5) {
        const isIndoor =
          currentWorld === 'club1' || currentWorld === 'club2' || currentWorld === 'slap' || currentWorld === 'arm';
        const yawSens = isIndoor ? 0.0016 : 0.0024;
        tmpWheelOff.copy(camera.position).sub(controls.target);
        tmpWheelSph.setFromVector3(tmpWheelOff);
        tmpWheelSph.theta -= dx * yawSens;
        tmpWheelOff.setFromSpherical(tmpWheelSph);
        camera.position.copy(controls.target).add(tmpWheelOff);
      }
    },
    { passive: false }
  );

  // Multi-touch safe 2-finger pinch zoom (strictly scoped to canvas targetTouches so joystick finger never interferes!)
  let pinchDist = 0;
  let canvasMultiTouchActive = false;
  addEv(
    renderer.domElement,
    'touchstart',
    (ev) => {
      const e = ev as TouchEvent;
      if (e.targetTouches.length >= 2) {
        canvasMultiTouchActive = true;
        pinchDist = Math.hypot(
          e.targetTouches[0].clientX - e.targetTouches[1].clientX,
          e.targetTouches[0].clientY - e.targetTouches[1].clientY
        );
      }
    },
    { passive: true }
  );
  addEv(
    renderer.domElement,
    'touchmove',
    (ev) => {
      const e = ev as TouchEvent;
      if (e.targetTouches.length === 2 && cameraMode === 'normal') {
        e.preventDefault();
        canvasMultiTouchActive = true;
        const d = Math.hypot(
          e.targetTouches[0].clientX - e.targetTouches[1].clientX,
          e.targetTouches[0].clientY - e.targetTouches[1].clientY
        );
        const delta = d - pinchDist;
        pinchDist = d;
        if (isFirstPerson) {
          // Pinching fingers together in 1st-person zooms back out to 3rd-person smoothly
          if (delta < -14) {
            toggleCamera();
          }
          return;
        }
        desiredZoomDist = Math.max(3.8, Math.min(26, desiredZoomDist - delta * 0.042));
      }
    },
    { passive: false }
  );
  addEv(
    renderer.domElement,
    'touchend',
    (ev) => {
      const e = ev as TouchEvent;
      if (e.targetTouches.length === 0) {
        setTmo(() => {
          canvasMultiTouchActive = false;
        }, 80);
      }
    },
    { passive: true }
  );

  // Pointer click-to-move, NPC profile click, 1P touch look & 360 studio drag
  let downX = 0;
  let downY = 0;
  let downOnCanvas = false;
  let canvasLookPointerId: number | null = null;
  let mobileCtrl: MobileControllerApi | null = null;
  const raycaster = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2();

  addEv(renderer.domElement, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerId === mobileCtrl?.getJoyPointerId()) return;
    downOnCanvas = true;
    downX = e.clientX;
    downY = e.clientY;
    lastPx = e.clientX;
    lastPy = e.clientY;
    canvasLookPointerId = e.pointerId;
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') {
      activeEl.blur();
    }
    if (cameraMode === 'shop' || cameraMode === 'garage') isStudioDrag = true;
    else if (isFirstPerson) isFpDrag = true;
  });

  addEv(window, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerId === mobileCtrl?.getJoyPointerId()) return;
    if (canvasLookPointerId !== null && e.pointerId !== canvasLookPointerId) return;
    if (isStudioDrag) {
      const dx = e.clientX - lastPx;
      lastPx = e.clientX;
      const studioSens = e.pointerType === 'touch' ? 0.0115 : 0.0085;
      if (cameraMode === 'shop') player.group.rotation.y += dx * studioSens;
      else if (cameraMode === 'garage' && garagePreviewMesh) garagePreviewMesh.rotation.y += dx * studioSens;
      return;
    }
    if (isFirstPerson && isFpDrag && !canvasMultiTouchActive) {
      const isClub = currentWorld === 'club1' || currentWorld === 'club2';
      const touchBoost = e.pointerType === 'touch' ? 1.45 : 1.0;
      const yawS = (isClub ? 0.0021 : 0.0028) * touchBoost;
      const pitchS = (isClub ? 0.0017 : 0.0022) * touchBoost;
      fpYaw -= (e.clientX - lastPx) * yawS;
      fpPitch = Math.max(-0.55, Math.min(0.65, fpPitch - (e.clientY - lastPy) * pitchS));
      lastPx = e.clientX;
      lastPy = e.clientY;
    }
  });

  addEv(window, 'pointerup', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerId === mobileCtrl?.getJoyPointerId()) return;
    if (canvasLookPointerId !== null && e.pointerId !== canvasLookPointerId) return;
    canvasLookPointerId = null;
    const startedOnCanvas = downOnCanvas;
    downOnCanvas = false;
    isStudioDrag = false;
    isFpDrag = false;
    if (canvasMultiTouchActive) return;
    if (!startedOnCanvas || e.target !== renderer.domElement) return;
    if (cameraMode !== 'normal' || slapMatch?.isParticipant || armMatch?.isParticipant || isFishingMode) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
    if (!byId('entry-overlay').classList.contains('hidden')) return;

    mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, camera);

    const npcList =
      currentWorld === 'plaza' ? plazaNpcs : currentWorld === 'club1' ? club1Npcs : currentWorld === 'club2' ? club2Npcs : [];
    const remoteAvList: AvatarInstance[] = [];
    for (const rp of remotePlayers.values()) {
      if (rp.world === currentWorld && rp.av.group.visible) remoteAvList.push(rp.av);
    }
    const clickableAvs = [...npcList.filter((n) => n.group.visible), ...remoteAvList];
    const hitNpc = raycaster.intersectObjects(
      clickableAvs.map((n) => n.group),
      true
    );
    if (hitNpc.length > 0) {
      let o: THREE.Object3D | null = hitNpc[0].object;
      while (o && !clickableAvs.find((n) => n.group === o)) o = o.parent;
      const found = clickableAvs.find((n) => n.group === o);
      if (found?.profile) {
        openUserProfile(found.profile);
        return;
      }
    }

    if (passengerVeh) return;

    const walkables =
      currentWorld === 'plaza'
        ? plazaWalkables
        : currentWorld === 'club1'
          ? club1Walkables
          : currentWorld === 'club2'
            ? club2Walkables
            : currentWorld === 'arm'
              ? armWalkables
              : slapWalkables;
    const hits = raycaster.intersectObjects(walkables, false);
    if (hits.length > 0) {
      curSeat = null;
      moveTarget = hits[0].point.clone();
      targetRing.position.set(moveTarget.x, moveTarget.y + 0.08, moveTarget.z);
      targetRing.visible = true;
    }
  });

  // Action dock & keyboard shortcuts
  function syncDockLocks() {
    rootEl.querySelectorAll<HTMLButtonElement>('.dock-btn[data-action]').forEach((b) => {
      const a = b.dataset.action || '';
      const f = ACTION_OPT.find((o) => o.id === a);
      b.classList.toggle('locked', !!(f && f.price > 0 && !hasUnlocked(a)));
    });
  }
  function syncDockActive() {
    rootEl.querySelectorAll<HTMLButtonElement>('.dock-btn[data-action]').forEach((b) =>
      b.classList.toggle('active', b.dataset.action === currentAction)
    );
  }
  syncDockLocks();
  syncDockActive();

  function setAct(a: string) {
    const f = ACTION_OPT.find((o) => o.id === a);
    if (f && f.price > 0 && !hasUnlocked(a)) {
      openCheckout([{ key: a, label: f.label, price: f.price }], () => {
        currentAction = a;
        player.action = a;
        syncDockActive();
        showToast(`${f.label} 액션 잠금 해제 완료!`);
      });
      return;
    }
    currentAction = a;
    player.action = a;
    syncDockActive();
  }

  rootEl.querySelectorAll<HTMLButtonElement>('.dock-btn[data-action]').forEach((b) =>
    addEv(b, 'click', () => setAct(b.dataset.action || 'idle'))
  );

  // ==========================================
  // 11B. MOBILE CONTROLLER BRIDGE (ISOLATED IN src/mobile/mobileController.ts)
  // ==========================================
  mobileCtrl = createMobileController({
    byId,
    addEv,
    escapeHtml,
    showToast,
    markUserActive,
    onJoystickMoveStart: () => {
      if (moveTarget) {
        moveTarget = null;
        targetRing.visible = false;
      }
      if (curSeat) {
        const wasVip = Boolean(curSeat.isVip);
        curSeat = null;
        if (wasVip) standUpFromVipTable(true);
        const safe = resolveHorizontalCollisions(
          player.group.position.x,
          player.group.position.z,
          player.group.position.y,
          0.62
        );
        player.group.position.x = safe.x;
        player.group.position.z = safe.z;
      }
    },
    getMenuSnapshot: () => {
      const vc = villageCounts[currentVillage] || { current: 1, max: MAX_REAL_PLAYERS };
      return {
        villageName: getVillageConfig(currentVillage).name,
        villageCountCurrent: vc.current,
        villageCountMax: vc.max,
        coinText: byId('coin-balance-display').textContent || '0 C',
        isMember: Boolean(isMember && myProfile),
        userName: isMember && myProfile ? myProfile.name : myNick,
        userUid: isMember && myProfile ? myProfile.uid : '',
        incomingFriendCount: incomingFriendReqs.length,
        outgoingFriendCount: outgoingFriendReqs.length,
        isFirstPerson,
        isAudioPlaying: audio.playing,
        isMobileChatOpen: globalChatEl.classList.contains('mobile-chat-open'),
        currentAction,
        actionOptions: ACTION_OPT,
        isActionUnlocked: hasUnlocked,
        formatCoins: fmtCoins,
      };
    },
    onOpenAuthOrProfile: () => authBtn.click(),
    onCopyUid: () => myUidBadge.click(),
    onOpenLogin: () => openLoginModal(),
    onOpenSignup: () => openSignupModal(false),
    onOpenCoinWallet: () => coinWalletBtn.click(),
    onOpenShop: () => openShopRoom(),
    onOpenGarage: () => openGarageRoom(),
    onSelectAction: (id) => setAct(id),
    onOpenFriends: () => openFriendsModal(),
    onOpenDmList: () => byId('btn-dm-list').click(),
    onToggleMobileChat: (forceOpen) => toggleMobileChat(forceOpen),
    onCloseMobileChat: () => closeMobileChat(),
    onOpenBlocklist: () => byId('btn-blocklist').click(),
    onOpenVillages: () => villageSwitchBtn.click(),
    onOpenGuide: () => guideModal.classList.remove('hidden'),
    onToggleCamera: () => toggleCamera(),
    onToggleSound: () => soundBtn.click(),
    onTakeSnapshot: () => takeSnap(),
  });

  // VIP LED Shoutout (VIP table purchaser only · per-option usage quota)
  const shoutModal = byId('modal-shoutout');
  const shoutInput = byId<HTMLInputElement>('shoutout-input');
  function openVipShoutoutModal() {
    if (!sessionOccupiedTable || sessionOccupiedTable.club !== currentWorld) {
      showToast('VIP 테이블을 구매한 본인만 전광판에 글을 쓸 수 있습니다!');
      return;
    }
    syncVipShoutoutUI();
    shoutModal.classList.remove('hidden');
    if (sessionOccupiedTable.shoutoutsLeft > 0) {
      setTmo(() => shoutInput.focus(), 40);
    }
  }
  function submitVipShoutout() {
    if (!sessionOccupiedTable || sessionOccupiedTable.club !== currentWorld) {
      shoutModal.classList.add('hidden');
      showToast('VIP 테이블 구매자 본인만 전광판 메시지를 송출할 수 있습니다.');
      return;
    }
    if (sessionOccupiedTable.shoutoutsLeft <= 0) {
      showToast('전광판 송출 횟수를 모두 사용했습니다! Q키로 추가 패키지를 주문해 횟수를 충전해보세요.');
      syncVipShoutoutUI();
      return;
    }
    const t = shoutInput.value.trim();
    if (!t) {
      showToast('전광판에 띄울 메시지를 입력해주세요.');
      return;
    }
    if (hasBadWord(t)) {
      showToast('부적절한 표현은 전광판에 띄울 수 없습니다.');
      return;
    }
    sessionOccupiedTable.shoutoutsLeft = Math.max(0, sessionOccupiedTable.shoutoutsLeft - 1);
    if (currentWorld === 'club1') updateLed1(t, `${myNick} VIP`, '#ffd166');
    else updateLed2(t, `${myNick} VIP`, '#ffd166');
    wsSend({ type: 'club:shoutout', club: currentWorld, text: t });
    shoutModal.classList.add('hidden');
    shoutInput.value = '';
    syncVipShoutoutUI();
    audio.playSfx(620, 960, 0.16);
    showToast(
      `클럽 대형 LED 전광판 송출 완료! (남은 횟수 ${sessionOccupiedTable.shoutoutsLeft}/${sessionOccupiedTable.shoutoutsTotal}회)`
    );
  }
  addEv(byId('btn-vip-shoutout'), 'click', openVipShoutoutModal);
  addEv(byId('btn-shoutout-close'), 'click', () => shoutModal.classList.add('hidden'));
  addEv(byId('btn-shoutout-send'), 'click', submitVipShoutout);
  addEv(shoutInput, 'keydown', (ev) => {
    const ke = ev as KeyboardEvent;
    if (ke.key === 'Enter') {
      ke.preventDefault();
      submitVipShoutout();
    }
  });

  // Interaction (E / Q), G-Key Vehicle Ride Permission & Nearby Profile Prompt (R)
  const interactBtn = byId('interact-prompt');
  const interactText = byId('interact-text');
  const vipOrderPromptBtn = byId('vip-order-prompt');
  const vipOrderPromptText = byId('vip-order-prompt-text');
  const ridePromptBtn = byId('ride-prompt');
  const ridePromptText = byId('ride-prompt-text');
  const profilePromptBtn = byId('profile-prompt');
  const profilePromptText = byId('profile-prompt-text');
  let nearbyProfileNpc: UserProfile | null = null;
  let lastInteractLabel = '';
  let lastVipOrderLabel = '';
  let lastRideLabel = '';
  let lastProfileLabel = '';

  addEv(vipOrderPromptBtn, 'click', () => {
    if (activeInteract?.type === 'table' && activeInteract.table) {
      const occ = remoteClubTables.get(activeInteract.table.id);
      if (!occ || occ.ownerId === mySessionId) {
        openTableVipModal(activeInteract.table);
      } else {
        showToast(`${occ.ownerName}님이 점유 중인 VIP 테이블입니다.`);
      }
    }
  });

  addEv(profilePromptBtn, 'click', () => {
    if (nearbyProfileNpc) openUserProfile(nearbyProfileNpc);
  });

  function handleRideKeyG() {
    if (cameraMode !== 'normal') return;
    // 1. Vehicle owner accepting an incoming passenger request
    if (incomingRideReq && Date.now() < incomingRideReq.expiresAt) {
      const req = incomingRideReq;
      incomingRideReq = null;
      wsSend({ type: 'ride:accept', vehicleId: req.vehicleId, requesterId: req.requesterId });
      showToast(`${req.requesterName}님의 차량 동승을 승낙했습니다!`);
      audio.playSfx(600, 940, 0.14);
      return;
    }

    // 2. Club VIP table owner accepting an incoming seating request
    if (incomingTableReq && Date.now() < incomingTableReq.expiresAt) {
      const req = incomingTableReq;
      incomingTableReq = null;
      wsSend({ type: 'table:accept', tableId: req.tableId, requesterId: req.requesterId });
      showToast(`${req.requesterName}님의 VIP 테이블 합석을 허락했습니다!`);
      audio.playSfx(600, 940, 0.14);
      return;
    }

    // 3. Requester near another person's 2-seater vehicle asking permission
    if (!ridingVeh && !passengerVeh && currentWorld === 'plaza' && nearbyOtherVeh) {
      const targetVeh = nearbyOtherVeh;
      if (targetVeh.isNpcDemo) {
        if (pendingDemoRide) return;
        pendingDemoRide = true;
        showToast(`${targetVeh.ownerName}님에게 차량 탑승 허락을 구했습니다...`);
        audio.playSfx(480, 680, 0.1);
        setTmo(() => {
          pendingDemoRide = false;
          if (disposed || currentWorld !== 'plaza' || ridingVeh || passengerVeh) return;
          approvedVehicleIds.add(targetVeh.id);
          ridingVeh = targetVeh;
          curSeat = null;
          moveTarget = null;
          targetRing.visible = false;
          showToast(`${targetVeh.ownerName}님이 차량 탑승을 허락했습니다! 직접 운전할 수 있습니다 (E 키로 하차)`);
          audio.playSfx(620, 960, 0.14);
        }, 700);
        return;
      }

      wsSend({ type: 'ride:request', vehicleId: targetVeh.id });
      showToast(`${targetVeh.ownerName}님에게 차량 탑승 허락을 구했습니다! 주인이 G 키로 승낙하면 바로 탑승됩니다.`);
      audio.playSfx(520, 780, 0.12);
      return;
    }

    // 4. Requester near another person's Club VIP table asking permission to sit
    if (!curSeat && (currentWorld === 'club1' || currentWorld === 'club2') && nearbyOtherTable) {
      const occ = nearbyOtherTable;
      if (occ.seats.length >= 4) {
        showToast('이 VIP 테이블은 이미 최대 4명 만석입니다.');
        return;
      }
      wsSend({ type: 'table:request', tableId: occ.tableId });
      showToast(`${occ.ownerName}님에게 VIP 테이블 합석 허락을 요청했습니다! 주인이 G 키로 허락하면 E 키로 앉을 수 있습니다.`);
      audio.playSfx(520, 780, 0.12);
    }
  }
  addEv(ridePromptBtn, 'click', handleRideKeyG);

  // ==========================================
  // 12B. LAKESIDE FISHING MINI-GAME & FISH EXCHANGE BOOTH
  // ==========================================
  const FISHING_STORE_KEY = 'village_fishing_state_v1';
  const fishingHudEl = byId('fishing-hud');
  const fishQuotaTextEl = byId('fish-quota-text');
  const fishBasketCountHudEl = byId('fish-basket-count-hud');
  const fishCalloutEl = byId('fishing-callout');
  const fishBattleBoxEl = byId('fishing-battle-box');
  const fishBattleLabelEl = byId('fish-battle-label');
  const fishBattleTimerEl = byId('fish-battle-timer');
  const fishProgressFillEl = byId('fish-progress-fill');
  const fishBattleTipEl = byId('fish-battle-tip');
  const fishActionBtn = byId<HTMLButtonElement>('btn-fish-action');
  const fishSubHintEl = byId('fishing-sub-hint');

  const fishExchangeModal = byId('modal-fish-exchange');
  const fishExQuotaEl = byId('fish-ex-quota');
  const fishExBasketCountEl = byId('fish-ex-basket-count');
  const fishExTotalCoinsEl = byId('fish-ex-total-coins');
  const fishExResetNoteEl = byId('fish-ex-reset-note');
  const fishTabBasketBtn = byId('tab-fish-basket');
  const fishTabDexBtn = byId('tab-fish-dex');
  const fishPaneBasketEl = byId('fish-pane-basket');
  const fishPaneDexEl = byId('fish-pane-dex');
  const fishBasketListEl = byId('fish-basket-list');
  const fishSellAllBtn = byId<HTMLButtonElement>('btn-fish-sell-all');
  const fishDexSummaryEl = byId('fish-dex-summary');
  const fishDexListEl = byId('fish-dex-list');

  type FishingPhase = 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught' | 'escaped';
  let isFishingMode = false;
  let fishPhase: FishingPhase = 'idle';
  let fishWaitTimer = 0;
  let fishNibbleTimer = 0;
  let fishNibbleAmt = 0;
  let fishBiteWindow = 0;
  let fishActiveSpecies: FishSpecies | null = null;
  let fishProgress = 30;
  let fishFightLeft = 10;
  let fishSurgeTimer = 0;
  let fishRodBend = 0;
  let fishCalloutTimer = 0;
  let fishResultCooldown = 0;
  let fishActiveTab: 'basket' | 'dex' = 'basket';

  function getFishingAccountKey(): string {
    if (isMember && myProfile) {
      return myProfile.phoneHash || myProfile.uid || 'member';
    }
    return 'guest';
  }

  function loadAllFishingSaves(): Record<string, FishingSaveState> {
    try {
      const raw = localStorage.getItem(FISHING_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, FishingSaveState>;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      /* ignore parse error */
    }
    return {};
  }

  const fishingSaves = loadAllFishingSaves();

  function saveAllFishingSaves() {
    try {
      localStorage.setItem(FISHING_STORE_KEY, JSON.stringify(fishingSaves));
    } catch {
      /* ignore quota error */
    }
  }

  function getFishingState(): FishingSaveState {
    const key = getFishingAccountKey();
    let st = fishingSaves[key];
    if (!st) {
      st = {
        basket: [],
        catchTimestamps: [],
        bestLengths: {},
        totalCaught: 0,
        totalEarnedCoins: 0,
      };
      fishingSaves[key] = st;
    }
    const cutoff = Date.now() - FISH_WINDOW_MS;
    const pruned = st.catchTimestamps.filter((ts) => typeof ts === 'number' && ts > cutoff);
    if (pruned.length !== st.catchTimestamps.length) {
      st.catchTimestamps = pruned;
      saveAllFishingSaves();
    }
    return st;
  }

  function getFishingQuotaInfo() {
    const st = getFishingState();
    const used = st.catchTimestamps.length;
    const remaining = Math.max(0, FISH_DAILY_CATCH_LIMIT - used);
    let nextResetMs = 0;
    if (used >= FISH_DAILY_CATCH_LIMIT && st.catchTimestamps.length > 0) {
      const oldest = Math.min(...st.catchTimestamps);
      nextResetMs = Math.max(0, oldest + FISH_WINDOW_MS - Date.now());
    }
    return { st, used, remaining, nextResetMs };
  }

  function renderFishSvg(bodyColor: string, finColor: string, silhouette = false): string {
    const b = silhouette ? '#cbd5e1' : bodyColor;
    const f = silhouette ? '#94a3b8' : finColor;
    const eye = silhouette ? '#94a3b8' : '#0f172a';
    return `<svg width="36" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
      <polygon points="9,12 2,5 4,12 2,19" fill="${f}" />
      <path d="M15,5 Q20,1 25,6 Z" fill="${f}" />
      <ellipse cx="20" cy="12" rx="12" ry="6.8" fill="${b}" />
      <circle cx="27" cy="10.2" r="1.6" fill="#ffffff" />
      <circle cx="27.4" cy="10.2" r="0.9" fill="${eye}" />
    </svg>`;
  }

  function difficultyStarsText(diff: number): string {
    return `${'★'.repeat(diff)}${'☆'.repeat(Math.max(0, 5 - diff))}`;
  }

  function showFishCallout(text: string, variant: 'bite' | 'success' | 'fail' | '', durationSec = 2.6) {
    fishCalloutEl.textContent = text;
    fishCalloutEl.className = `fishing-callout${variant ? ` ${variant}` : ''}`;
    fishCalloutEl.classList.remove('hidden');
    fishCalloutTimer = durationSec;
  }

  function syncFishingHudUI() {
    const { st, used, remaining, nextResetMs } = getFishingQuotaInfo();
    fishQuotaTextEl.textContent = `24시간 포획 ${used} / ${FISH_DAILY_CATCH_LIMIT}마리`;
    fishBasketCountHudEl.textContent = `어망 ${st.basket.length}마리`;

    const inBattle = fishPhase === 'reeling';
    fishBattleBoxEl.classList.toggle('hidden', !inBattle);
    fishBattleBoxEl.classList.toggle('surging', inBattle && fishSurgeTimer > 0);

    if (inBattle && fishActiveSpecies) {
      const diffStars = difficultyStarsText(fishActiveSpecies.difficulty);
      fishBattleLabelEl.textContent = formatPromptForDevice(
        fishSurgeTimer > 0
          ? `강한 저항! ${diffStars} (${fishActiveSpecies.difficultyText}) 더 빠르게 연타!`
          : `입질! ${diffStars} (${fishActiveSpecies.difficultyText}) SPACE 연타!`
      );
      fishBattleTimerEl.textContent = `${Math.max(0, fishFightLeft).toFixed(1)}초`;
      fishProgressFillEl.style.width = `${Math.max(0, Math.min(100, fishProgress)).toFixed(1)}%`;
      fishBattleTipEl.textContent = formatPromptForDevice(
        fishActiveSpecies.difficulty >= 4
          ? '대어입니다! 게이지가 떨어지지 않게 끝까지 빠르게 연타하세요!'
          : 'SPACE 키(또는 아래 버튼)를 빠르게 연타해 게이지를 100%까지 채우세요!'
      );
      fishActionBtn.textContent = formatPromptForDevice('당기기! SPACE 연타!');
      fishActionBtn.className = 'fishing-action-btn reeling';
      fishActionBtn.disabled = false;
      fishSubHintEl.textContent = '놓쳐도 24시간 포획 횟수(10마리)는 차감되지 않아요.';
      return;
    }

    if (fishPhase === 'bite') {
      fishActionBtn.textContent = formatPromptForDevice('입질! 지금 바로 SPACE 연타!');
      fishActionBtn.className = 'fishing-action-btn reeling';
      fishActionBtn.disabled = false;
      fishSubHintEl.textContent = formatPromptForDevice('찌가 물속으로 잠겼습니다! SPACE 키를 연타해 챔질하세요!');
      return;
    }

    if (fishPhase === 'waiting' || fishPhase === 'casting') {
      fishActionBtn.textContent = isMobileViewport()
        ? '입질 기다리는 중... (터치하여 걷어들이기)'
        : '입질 기다리는 중... (클릭하여 걷어들이기)';
      fishActionBtn.className = 'fishing-action-btn waiting';
      fishActionBtn.disabled = false;
      fishSubHintEl.textContent = '찌에 신호가 올 때까지 잠시 기다려주세요...';
      return;
    }

    if (remaining <= 0) {
      fishActionBtn.textContent = `24시간 포획 한도 도달 (${used}/${FISH_DAILY_CATCH_LIMIT}마리)`;
      fishActionBtn.className = 'fishing-action-btn waiting';
      fishActionBtn.disabled = true;
      fishSubHintEl.textContent = `${formatWaitHoursMins(nextResetMs)} 후 다시 포획 가능 · 옆 물고기 교환소에서 코인으로 바꿔보세요!`;
      return;
    }

    fishActionBtn.textContent = formatPromptForDevice('낚싯대 던지기 (SPACE)');
    fishActionBtn.className = 'fishing-action-btn';
    fishActionBtn.disabled = fishResultCooldown > 0;
    fishSubHintEl.textContent = `24시간 기준 횟수 제한 없이 최대 ${FISH_DAILY_CATCH_LIMIT}마리까지 포획 가능 (남은 포획 ${remaining}마리)`;
  }

  function startFishingCast() {
    if (!isFishingMode) return;
    if (fishResultCooldown > 0) return;
    const { remaining, nextResetMs } = getFishingQuotaInfo();
    if (remaining <= 0) {
      showToast(`24시간 최대 ${FISH_DAILY_CATCH_LIMIT}마리까지 포획 완료! (${formatWaitHoursMins(nextResetMs)} 후 초기화)`);
      syncFishingHudUI();
      return;
    }
    fishPhase = 'waiting';
    fishWaitTimer = 1.9 + Math.random() * 3.1;
    fishNibbleTimer = 0.7 + Math.random() * 1.1;
    fishNibbleAmt = 0;
    fishActiveSpecies = null;
    fishCalloutEl.classList.add('hidden');
    fishingRig.triggerSplash(0.85);
    audio.playSfx(320, 520, 0.12);
    syncFishingHudUI();
  }

  function triggerFishingReelTap() {
    if (!isFishingMode) return;
    markUserActive();
    if (fishPhase === 'idle' || fishPhase === 'caught' || fishPhase === 'escaped') {
      startFishingCast();
      return;
    }
    if (fishPhase === 'waiting') {
      return;
    }
    if (fishPhase === 'bite' && fishActiveSpecies) {
      fishPhase = 'reeling';
      fishProgress = 32;
      fishFightLeft = fishActiveSpecies.maxFightSec;
      fishSurgeTimer = 0;
      fishRodBend = 0.8;
      fishCalloutEl.classList.add('hidden');
      fishingRig.triggerSplash(1.2);
      audio.playSfx(520, 880, 0.12);
      syncFishingHudUI();
      return;
    }
    if (fishPhase === 'reeling' && fishActiveSpecies) {
      fishProgress = Math.min(100, fishProgress + fishActiveSpecies.tapGain);
      fishRodBend = Math.min(1, fishRodBend + 0.38);
      if (Math.random() < 0.32) fishingRig.triggerSplash(0.65);
      const pitch = 380 + fishProgress * 4.2;
      audio.playSfx(pitch, pitch + 90, 0.045);
      if (fishProgress >= 100) {
        completeFishCatch();
      } else {
        syncFishingHudUI();
      }
    }
  }

  function completeFishCatch() {
    if (!fishActiveSpecies) return;
    const sp = fishActiveSpecies;
    const st = getFishingState();
    const len = Math.round(sp.minCm + Math.random() * (sp.maxCm - sp.minCm));
    const rec: CaughtFishRecord = {
      uid: `fish_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      speciesId: sp.id,
      lengthCm: len,
      caughtAt: Date.now(),
    };
    st.basket.unshift(rec);
    st.catchTimestamps.push(rec.caughtAt);
    st.totalCaught += 1;
    const isNewRecord = !st.bestLengths[sp.id] || len > st.bestLengths[sp.id];
    if (isNewRecord) st.bestLengths[sp.id] = len;
    saveAllFishingSaves();

    fishPhase = 'caught';
    fishResultCooldown = 1.1;
    fishActiveSpecies = null;
    fishingRig.triggerCatchLeap(sp.bodyColor, sp.finColor);
    audio.nudgeModeChange();
    audio.playSfx(560, 1040, 0.22);

    const msg = `성공! [${sp.gradeLabel}] ${sp.name} ${len}cm · ${fmtCoins(sp.price)}`;
    showFishCallout(msg, 'success', 3.2);
    addChat('', `낚시 성공! [${sp.gradeLabel}] ${sp.name} (${len}cm, 시세 ${fmtCoins(sp.price)})을(를) 어망에 담았습니다!`, true);
    syncFishingHudUI();
  }

  function failFishCatch(reasonText: string) {
    fishPhase = 'escaped';
    fishResultCooldown = 0.85;
    fishActiveSpecies = null;
    fishingRig.triggerSplash(0.95);
    audio.nudgeModeChange();
    audio.playSfx(360, 180, 0.18);
    showFishCallout(reasonText, 'fail', 2.4);
    syncFishingHudUI();
  }

  function enterFishingMode() {
    if (isFishingMode || currentWorld !== 'plaza') return;
    if (ridingVeh || passengerVeh) {
      showToast('차량에서 하차한 뒤 호수 낚시터에 입장해주세요!');
      return;
    }
    if (slapMatch?.isParticipant) return;
    isFishingMode = true;
    fishPhase = 'idle';
    fishActiveSpecies = null;
    fishResultCooldown = 0;
    fishCalloutEl.classList.add('hidden');
    curSeat = null;
    moveTarget = null;
    targetRing.visible = false;
    closeHudMenu();

    player.group.position.set(FISH_STAND_POS.x, FISH_STAND_POS.y, FISH_STAND_POS.z);
    player.group.rotation.set(0, 0, 0);
    player.action = 'idle';
    if (isFirstPerson) {
      isFirstPerson = false;
      player.group.visible = true;
      fpArmsGroup.visible = false;
      byId('btn-camera').textContent = '3인칭 시점';
    }
    controls.enabled = false;
    fishingRig.setActive(true);

    byId('hud-top').classList.add('hidden');
    byId('action-dock').classList.add('hidden');
    globalChatEl.classList.add('hidden');
    interactBtn.classList.add('hidden');
    vipOrderPromptBtn.classList.add('hidden');
    ridePromptBtn.classList.add('hidden');
    profilePromptBtn.classList.add('hidden');
    lastInteractLabel = '';
    lastVipOrderLabel = '';
    lastRideLabel = '';
    lastProfileLabel = '';
    fishingHudEl.classList.remove('hidden');
    syncFishingHudUI();
    audio.setMuffle(false);
    audio.nudgeModeChange();
    audio.playSfx(440, 660, 0.12);
  }

  function exitFishingMode(restoreShorePos = true) {
    if (!isFishingMode) return;
    isFishingMode = false;
    fishPhase = 'idle';
    fishActiveSpecies = null;
    fishingRig.setActive(false);
    fishingHudEl.classList.add('hidden');
    fishCalloutEl.classList.add('hidden');
    byId('hud-top').classList.remove('hidden');
    byId('action-dock').classList.remove('hidden');
    globalChatEl.classList.remove('hidden');
    controls.enabled = cameraMode === 'normal' && !isFirstPerson;
    audio.setMuffle(currentWorld === 'plaza');
    audio.nudgeModeChange();
    if (restoreShorePos && currentWorld === 'plaza') {
      player.group.position.set(FISH_PIER_RING_POS.x, 0, FISH_PIER_RING_POS.z - 2.2);
      player.group.rotation.set(0, Math.PI, 0);
      controls.target.set(player.group.position.x, 1.5, player.group.position.z);
      camera.position.set(player.group.position.x, 7.6, player.group.position.z + 10.5);
    }
  }

  function updateFishingLoop(el: number, dt: number) {
    if (fishCalloutTimer > 0) {
      fishCalloutTimer -= dt;
      if (fishCalloutTimer <= 0) {
        fishCalloutEl.classList.add('hidden');
      }
    }
    if (fishResultCooldown > 0) {
      fishResultCooldown = Math.max(0, fishResultCooldown - dt);
      if (fishResultCooldown === 0 && (fishPhase === 'caught' || fishPhase === 'escaped')) {
        fishPhase = 'idle';
        syncFishingHudUI();
      }
    }

    fishNibbleAmt = Math.max(0, fishNibbleAmt - dt * 3.5);
    fishRodBend = Math.max(0, fishRodBend - dt * 1.4);

    if (fishPhase === 'waiting') {
      fishWaitTimer -= dt;
      fishNibbleTimer -= dt;
      if (fishNibbleTimer <= 0 && fishWaitTimer > 0.55) {
        fishNibbleAmt = 1;
        fishNibbleTimer = 1.0 + Math.random() * 1.4;
        fishingRig.triggerSplash(0.35);
        audio.playSfx(360, 410, 0.05);
      }
      if (fishWaitTimer <= 0) {
        fishActiveSpecies = pickRandomFishSpecies();
        fishPhase = 'bite';
        fishBiteWindow = 2.4;
        fishingRig.triggerSplash(1.3);
        audio.nudgeModeChange();
        audio.playSfx(680, 1020, 0.16);
        showFishCallout(
          `입질이다! [${difficultyStarsText(fishActiveSpecies.difficulty)}] SPACE 연타!`,
          'bite',
          2.4
        );
        syncFishingHudUI();
      }
    } else if (fishPhase === 'bite') {
      fishBiteWindow -= dt;
      if (fishBiteWindow <= 0) {
        failFishCatch('반응이 늦어 물고기가 도망쳤어요! 다시 던져보세요.');
      }
    } else if (fishPhase === 'reeling' && fishActiveSpecies) {
      fishFightLeft -= dt;
      if (fishSurgeTimer > 0) {
        fishSurgeTimer = Math.max(0, fishSurgeTimer - dt);
      } else if (Math.random() < fishActiveSpecies.surgeChance * dt) {
        fishSurgeTimer = 0.72 + fishActiveSpecies.difficulty * 0.08;
        fishProgress = Math.max(0, fishProgress - fishActiveSpecies.surgePower * 0.45);
        fishingRig.triggerSplash(1.1);
        audio.playSfx(240, 190, 0.08);
      }

      const drainMult = fishSurgeTimer > 0 ? 1.45 : 1.0;
      fishProgress = Math.max(0, fishProgress - fishActiveSpecies.drainPerSec * drainMult * dt);

      if (fishProgress <= 0) {
        failFishCatch('물고기 힘에 밀려 줄이 풀렸어요! 다시 도전해보세요.');
      } else if (fishFightLeft <= 0) {
        failFishCatch('시간이 초과되어 물고기를 놓쳤어요! (포획 횟수 차감 없음)');
      } else {
        syncFishingHudUI();
      }
    }

    fishingRig.setRodState(fishPhase, fishProgress / 100, fishRodBend, fishNibbleAmt, el, dt);
  }

  function renderFishExchangeModal() {
    const { st, used, remaining, nextResetMs } = getFishingQuotaInfo();
    const totalCoins = st.basket.reduce((acc, rec) => acc + (getFishSpecies(rec.speciesId)?.price || 0), 0);

    fishExQuotaEl.textContent = `${used} / ${FISH_DAILY_CATCH_LIMIT}마리`;
    fishExBasketCountEl.textContent = `${st.basket.length}마리`;
    fishExTotalCoinsEl.textContent = fmtCoins(totalCoins);

    if (remaining <= 0) {
      fishExResetNoteEl.textContent = `24시간 포획 한도(10마리)에 도달했습니다. ${formatWaitHoursMins(nextResetMs)} 후 다시 낚을 수 있어요.`;
      fishExResetNoteEl.classList.remove('hidden');
    } else {
      fishExResetNoteEl.classList.add('hidden');
    }

    fishTabBasketBtn.classList.toggle('active', fishActiveTab === 'basket');
    fishTabDexBtn.classList.toggle('active', fishActiveTab === 'dex');
    fishPaneBasketEl.classList.toggle('hidden', fishActiveTab !== 'basket');
    fishPaneDexEl.classList.toggle('hidden', fishActiveTab !== 'dex');

    // Basket list
    fishBasketListEl.innerHTML = '';
    if (st.basket.length === 0) {
      fishBasketListEl.innerHTML =
        '<div class="empty-tip">어망이 비어 있습니다. 호수 부두에서 E 키를 눌러 물고기를 잡아보세요!</div>';
    } else {
      st.basket.forEach((rec) => {
        const sp = getFishSpecies(rec.speciesId);
        if (!sp) return;
        const row = document.createElement('div');
        row.className = `fish-row grade-${sp.grade}`;
        row.innerHTML = `
          <div class="fish-row-left">
            <div class="fish-icon-box">${renderFishSvg(sp.bodyColor, sp.finColor)}</div>
            <div class="fish-row-info">
              <div class="fish-row-title">${escapeHtml(sp.name)} · ${rec.lengthCm}cm</div>
              <div class="fish-row-meta">${sp.gradeLabel} · ${difficultyStarsText(sp.difficulty)} (${sp.difficultyText})</div>
            </div>
          </div>
          <div class="fish-row-right">
            <span class="fish-price-val">+${fmtCoins(sp.price)}</span>
            <button class="fish-sell-one-btn" type="button">교환</button>
          </div>
        `;
        row.querySelector('.fish-sell-one-btn')?.addEventListener('click', () => {
          sellFishRecords([rec.uid]);
        });
        fishBasketListEl.appendChild(row);
      });
    }

    fishSellAllBtn.disabled = st.basket.length === 0;
    fishSellAllBtn.textContent =
      st.basket.length > 0
        ? `전체 물고기 코인 교환 (+${fmtCoins(totalCoins)})`
        : '교환할 물고기가 없습니다';

    // 18-species Encyclopedia & Price Table
    const discoveredCount = FISH_SPECIES.filter((sp) => Boolean(st.bestLengths[sp.id])).length;
    fishDexSummaryEl.textContent = `발견한 어종: ${discoveredCount} / ${FISH_SPECIES.length}종 · 누적 포획 ${st.totalCaught}마리`;
    fishDexListEl.innerHTML = '';
    FISH_SPECIES.forEach((sp) => {
      const bestCm = st.bestLengths[sp.id] || 0;
      const discovered = bestCm > 0;
      const row = document.createElement('div');
      row.className = `fish-row grade-${sp.grade}${discovered ? '' : ' undiscovered'}`;
      row.innerHTML = `
        <div class="fish-row-left">
          <div class="fish-icon-box">${renderFishSvg(sp.bodyColor, sp.finColor, !discovered)}</div>
          <div class="fish-row-info">
            <div class="fish-row-title">${escapeHtml(sp.name)} (${sp.gradeLabel})</div>
            <div class="fish-row-meta">${difficultyStarsText(sp.difficulty)} ${sp.difficultyText} · ${
              discovered ? `최대 기록 ${bestCm}cm` : '미발견'
            }</div>
          </div>
        </div>
        <div class="fish-row-right">
          <span class="fish-price-val">${fmtCoins(sp.price)}</span>
        </div>
      `;
      fishDexListEl.appendChild(row);
    });
  }

  function sellFishRecords(uids: string[]) {
    if (!uids.length) return;
    if (!isMember) {
      showToast('비회원은 코인을 수령할 수 없습니다. 회원가입 후 어망의 물고기를 코인으로 교환해보세요!');
      openSignupModal(false);
      return;
    }
    const w = getActiveWallet();
    if (!w) return;
    const st = getFishingState();
    const uidSet = new Set(uids);
    let earned = 0;
    let soldCount = 0;
    st.basket = st.basket.filter((rec) => {
      if (!uidSet.has(rec.uid)) return true;
      const sp = getFishSpecies(rec.speciesId);
      if (sp) earned += sp.price;
      soldCount += 1;
      return false;
    });
    if (soldCount <= 0) return;

    st.totalEarnedCoins += earned;
    saveAllFishingSaves();

    w.balance += earned;
    pushCoinLog(w, earned, `물고기 교환소 (${soldCount}마리 판매)`);
    saveCoinWallets();
    syncCoinUI();
    renderFishExchangeModal();
    if (isFishingMode) syncFishingHudUI();
    audio.playSfx(620, 1080, 0.2);
    showToast(`물고기 ${soldCount}마리를 ${fmtCoins(earned)}로 교환했습니다!`);
  }

  function openFishExchangeModal(tab: 'basket' | 'dex' = 'basket') {
    fishActiveTab = tab;
    renderFishExchangeModal();
    fishExchangeModal.classList.remove('hidden');
  }

  bindFastTouchButton(addEv, fishActionBtn, () => {
    if (!isFishingMode) return;
    if (fishPhase === 'waiting') {
      fishPhase = 'idle';
      syncFishingHudUI();
      showToast('낚싯줄을 걷어들였습니다.');
      return;
    }
    triggerFishingReelTap();
  });
  addEv(byId('btn-fish-open-exchange'), 'click', () => openFishExchangeModal('basket'));
  addEv(byId('btn-fish-exit'), 'click', () => exitFishingMode(true));
  addEv(byId('btn-fish-exchange-close'), 'click', () => fishExchangeModal.classList.add('hidden'));
  addEv(fishExchangeModal, 'click', (ev) => {
    if (ev.target === fishExchangeModal) fishExchangeModal.classList.add('hidden');
  });
  addEv(fishTabBasketBtn, 'click', () => {
    fishActiveTab = 'basket';
    renderFishExchangeModal();
  });
  addEv(fishTabDexBtn, 'click', () => {
    fishActiveTab = 'dex';
    renderFishExchangeModal();
  });
  addEv(fishSellAllBtn, 'click', () => {
    const st = getFishingState();
    sellFishRecords(st.basket.map((r) => r.uid));
  });

  function doInteract() {
    if (isFishingMode) return;
    if (!activeInteract) return;
    if (activeInteract.type === 'fishing') {
      enterFishingMode();
      return;
    }
    if (activeInteract.type === 'fish_exchange') {
      openFishExchangeModal('basket');
      return;
    }
    if (activeInteract.type === 'ranking') {
      openRankingModal();
      return;
    }
    if (activeInteract.type === 'slap_stage') {
      openSlapLobbyModal();
      return;
    }
    if (activeInteract.type === 'arm_stage') {
      openArmLobbyModal();
      return;
    }
    if (activeInteract.type === 'portal') {
      if (activeInteract.target === 'shop') openShopRoom();
      else if (activeInteract.target === 'garage') openGarageRoom();
      else if (activeInteract.target) switchWorld(activeInteract.target);
    } else if (activeInteract.type === 'exit') {
      switchWorld('plaza');
    } else if (activeInteract.type === 'bench' && activeInteract.bench) {
      if (curSeat) {
        const standX = curSeat.pos.x + (curSeat.look.x - curSeat.pos.x) * 0.12;
        const standZ = curSeat.pos.z + (curSeat.look.z - curSeat.pos.z) * 0.12;
        curSeat = null;
        const safe = resolveHorizontalCollisions(standX, standZ, player.group.position.y, 0.62);
        player.group.position.set(safe.x, player.group.position.y, safe.z);
      } else {
        curSeat = {
          pos: activeInteract.bench.seatPos,
          look: activeInteract.bench.lookTarget,
          label: activeInteract.bench.name,
          tag: `bench:${activeInteract.bench.name}`,
        };
      }
      moveTarget = null;
      targetRing.visible = false;
    } else if (activeInteract.type === 'vehicle' && activeInteract.veh) {
      if (passengerVeh) {
        const veh = passengerVeh;
        passengerVeh = null;
        if (!veh.isNpcDemo) wsSend({ type: 'ride:leave', vehicleId: veh.id });
        const exitOff = new THREE.Vector3(2.2, 0, 0).applyAxisAngle(upAxis, veh.group.rotation.y);
        const safe = resolveHorizontalCollisions(veh.group.position.x + exitOff.x, veh.group.position.z + exitOff.z, 0, 0.62);
        player.group.position.set(safe.x, 0, safe.z);
        showToast('동승에서 하차했습니다.');
      } else if (ridingVeh) {
        const veh = ridingVeh;
        ridingVeh = null;
        if (!veh.isNpcDemo) {
          wsSend({
            type: 'vehicle:update',
            id: veh.id,
            x: veh.group.position.x,
            z: veh.group.position.z,
            ry: veh.group.rotation.y,
            driving: false,
          });
          if (veh.ownerId === mySessionId && veh.passengerId) {
            wsSend({ type: 'ride:leave', vehicleId: veh.id });
            veh.passengerId = null;
          }
        }
        const exitOff = new THREE.Vector3(-2.3, 0, 0).applyAxisAngle(upAxis, veh.group.rotation.y);
        const safe = resolveHorizontalCollisions(veh.group.position.x + exitOff.x, veh.group.position.z + exitOff.z, 0, 0.62);
        player.group.position.set(safe.x, 0, safe.z);
        showToast('차량에서 하차했습니다.');
      } else {
        const veh = activeInteract.veh;
        const canBoard = veh.ownerId === mySessionId || approvedVehicleIds.has(veh.id);
        if (!canBoard) {
          showToast('타인의 차량은 주인에게 G 키로 허락을 받은 후 탑승할 수 있습니다!');
          return;
        }
        curSeat = null;
        moveTarget = null;
        targetRing.visible = false;
        if (veh.ownerId !== mySessionId && veh.group.userData.driving) {
          passengerVeh = veh;
          showToast(`${veh.ownerName}님 차량 조수석에 탑승했습니다! (E 키로 하차)`);
        } else {
          ridingVeh = veh;
          if (!veh.isNpcDemo) {
            wsSend({
              type: 'vehicle:update',
              id: veh.id,
              x: veh.group.position.x,
              z: veh.group.position.z,
              ry: veh.group.rotation.y,
              driving: veh.ownerId === mySessionId,
            });
          }
          showToast(
            veh.ownerId === mySessionId
              ? `내 차량 ${ridingVeh.name} 탑승 완료!`
              : `허락받은 ${veh.ownerName}님 차량 (${ridingVeh.name}) 탑승 완료! (E 키로 하차)`
          );
        }
      }
    } else if (activeInteract.type === 'table' && activeInteract.table) {
      const tb = activeInteract.table;
      if (curSeat?.isVip) {
        curSeat = null;
        standUpFromVipTable(true);
        const safe = resolveHorizontalCollisions(tb.x, tb.z + 2.8, tb.y, 0.62);
        player.group.position.set(safe.x, tb.y, safe.z);
        moveTarget = null;
        targetRing.visible = false;
        return;
      }
      const occ = remoteClubTables.get(tb.id);
      if (occ) {
        const isMine = occ.ownerId === mySessionId;
        const isFriend = !isMine && isOwnerMyFriend(occ);
        const isApproved = !isMine && occ.approvedIds.includes(mySessionId);
        if (occ.seats.length >= 4 && !occ.seats.some((s) => s.playerId === mySessionId)) {
          showToast(`${tb.name} 테이블은 최대 4명 만석입니다!`);
          return;
        }
        if (isMine || isFriend || isApproved) {
          if (wsConnected) {
            wsSend({ type: 'table:sit', tableId: tb.id, isFriend });
          } else {
            sitPlayerAtTableSeat(tb, 0, `${tb.name} (${occ.ownerName} VIP)`);
          }
          return;
        }
        showToast(`${occ.ownerName}님의 VIP 테이블입니다. G 키로 합석 허락을 요청하거나 친구 추가 시 바로 앉을 수 있습니다!`);
        return;
      }
      if (!isMember) {
        showToast('비회원은 VIP 테이블을 주문·이용할 수 없습니다. 회원 로그인 후 이용해주세요!');
        openLoginModal();
        return;
      }
      if (sessionOccupiedTable && sessionOccupiedTable.tableId === tb.id) {
        if (wsConnected) {
          wsSend({ type: 'table:sit', tableId: tb.id, isFriend: false });
        } else {
          sitPlayerAtTableSeat(tb, 0, `${tb.name} (${sessionOccupiedTable.pkg.short})`);
        }
      } else {
        openTableVipModal(tb);
      }
    }
  }
  addEv(interactBtn, 'click', doInteract);

  addEv(window, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    const activeEl = document.activeElement as HTMLElement | null;
    const tag = activeEl?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
      clearAllMovementKeys();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) {
      clearAllMovementKeys();
      return;
    }
    const c = e.code;
    keys[c] = true;
    if (c === 'KeyW' || c === 'KeyA' || c === 'KeyS' || c === 'KeyD' || c.startsWith('Arrow')) {
      moveTarget = null;
      targetRing.visible = false;
      if (curSeat) {
        const wasVip = Boolean(curSeat.isVip);
        curSeat = null;
        if (wasVip) standUpFromVipTable(true);
        const safe = resolveHorizontalCollisions(player.group.position.x, player.group.position.z, player.group.position.y, 0.62);
        player.group.position.x = safe.x;
        player.group.position.z = safe.z;
      }
    }
    if (c === 'Space') {
      if (isFishingMode) {
        e.preventDefault();
        if (!e.repeat) {
          triggerFishingReelTap();
        }
        return;
      }
      if (slapMatch && slapMatch.isParticipant && currentWorld === 'slap') {
        e.preventDefault();
        submitMySlapStrike();
        return;
      }
      if (armMatch && armMatch.isParticipant && currentWorld === 'arm') {
        e.preventDefault();
        if (!e.repeat) {
          triggerMyArmTap();
        }
        return;
      }
      if (cameraMode === 'normal' && !curSeat && !ridingVeh && !passengerVeh) {
        e.preventDefault();
        if (Math.abs(velY) < 0.05) {
          velY = 8.4;
          audio.playSfx(320, 560, 0.08);
        }
      }
    }
    if ((c === 'ShiftLeft' || c === 'ShiftRight') && armMatch && armMatch.isParticipant && currentWorld === 'arm') {
      e.preventDefault();
      if (!e.repeat) {
        triggerMyArmBurst();
      }
      return;
    }
    if (c === 'KeyV') toggleCamera();
    if (c === 'KeyE') doInteract();
    if (c === 'KeyQ' && activeInteract?.type === 'table' && activeInteract.table) {
      const occ = remoteClubTables.get(activeInteract.table.id);
      if (!occ || occ.ownerId === mySessionId) {
        openTableVipModal(activeInteract.table);
      } else {
        showToast(`${occ.ownerName}님이 점유 중인 VIP 테이블입니다.`);
      }
    }
    if (c === 'KeyB' && cameraMode === 'normal' && (currentWorld === 'club1' || currentWorld === 'club2')) {
      if (sessionOccupiedTable && sessionOccupiedTable.club === currentWorld) {
        openVipShoutoutModal();
      } else {
        showToast('VIP 테이블 구매자 본인만 B키로 클럽 대형 LED 전광판에 글을 쓸 수 있습니다.');
      }
    }
    if (c === 'KeyG') handleRideKeyG();
    if (c === 'KeyR' && cameraMode === 'normal' && !slapMatch?.isParticipant && !armMatch?.isParticipant) {
      if (nearbyProfileNpc) {
        openUserProfile(nearbyProfileNpc);
      } else {
        const list = (
          currentWorld === 'plaza'
            ? plazaNpcs
            : currentWorld === 'club1'
              ? club1Npcs
              : currentWorld === 'club2'
                ? club2Npcs
                : []
        ).filter((n) => n.group.visible && n.profile && !blockedUsers.includes(n.profile.name));
        let near: UserProfile | null = null;
        let md = 3.6;
        list.forEach((n) => {
          if (Math.abs(n.group.position.y - player.group.position.y) >= 2.2) return;
          const d = n.group.position.distanceTo(player.group.position);
          if (d < md && n.profile) {
            md = d;
            near = n.profile;
          }
        });
        for (const rp of remotePlayers.values()) {
          if (rp.world !== currentWorld || !rp.av.group.visible || blockedUsers.includes(rp.name)) continue;
          if (Math.abs(rp.av.group.position.y - player.group.position.y) >= 2.2) continue;
          const d = rp.av.group.position.distanceTo(player.group.position);
          if (d < md) {
            md = d;
            near = rp.profile;
          }
        }
        if (near) openUserProfile(near);
        else showToast('주변에 프로필을 볼 수 있는 유저가 없습니다.');
      }
    }
    if (c === 'Digit1') setAct('idle');
    if (c === 'Digit2') setAct('dance');
    if (c === 'Digit3') setAct('handsup');
    if (c === 'Digit4') setAct('wave');
    if (c === 'Digit5') setAct('backflip');
    if (c === 'Digit6') setAct('breakdance');
    if (c === 'Digit7') setAct('levitate');
    if (c === 'Escape') {
      if (!fishExchangeModal.classList.contains('hidden')) {
        fishExchangeModal.classList.add('hidden');
        return;
      }
      if (isFishingMode) {
        exitFishingMode(true);
        return;
      }
      closeHudMenu();
      [
        loginModal,
        signupModal,
        dmListModal,
        friendsModal,
        blockModal,
        reportModal,
        profileModal,
        photoLightboxModal,
        tableVipModal,
        checkoutModal,
        coinShopModal,
        shoutModal,
        guideModal,
        rankingModal,
        slapLobbyModal,
        armLobbyModal,
        villagesModal,
        fishExchangeModal,
      ].forEach((m) => m.classList.add('hidden'));
    }
  });

  addEv(window, 'keyup', (ev) => {
    const e = ev as KeyboardEvent;
    keys[e.code] = false;
    if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') {
      clearAllMovementKeys();
    }
  });

  addEv(window, 'blur', () => {
    clearAllMovementKeys();
    isStudioDrag = false;
    isFpDrag = false;
    downOnCanvas = false;
  });

  addEv(document, 'focusin', (ev) => {
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
      clearAllMovementKeys();
    }
  });

  // Snapshot
  const flashEl = byId('camera-flash');
  function takeSnap() {
    flashEl.classList.add('flash');
    setTmo(() => flashEl.classList.remove('flash'), 240);
    renderer.render(scene, camera);
    const cv = document.createElement('canvas');
    cv.width = renderer.domElement.width;
    cv.height = renderer.domElement.height;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(renderer.domElement, 0, 0);
    ctx.fillStyle = 'rgba(255, 250, 236, 0.94)';
    ctx.beginPath();
    ctx.roundRect(24, cv.height - 74, 490, 48, 24);
    ctx.fill();
    ctx.strokeStyle = '#45b87b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#4a3625';
    ctx.font = 'bold 21px "Nunito", "Noto Sans KR", sans-serif';
    ctx.fillText(`${brandTitle.textContent} · ${myNick}`, 46, cv.height - 42);
    const a = document.createElement('a');
    a.download = `${currentVillage}-village-${Date.now()}.png`;
    a.href = cv.toDataURL('image/png');
    a.click();
    showToast(`${currentVillageName()} 기념 스냅샷이 저장되었습니다!`);
  }
  addEv(byId('btn-snapshot'), 'click', takeSnap);

  // Real-Time Coin Earning (+1 C/sec, Daily Cap 15,000 C) + Background Tab Pause (3 min) + AFK Auto-Kick (30 min)
  function markUserActive() {
    lastActiveAt = Date.now();
    if (!afkWarningBanner.classList.contains('hidden')) {
      afkWarningBanner.classList.add('hidden');
    }
    if (bgEarnPaused && !document.hidden) {
      bgEarnPaused = false;
      syncCoinUI();
    }
  }

  function kickForAfk() {
    inWorldActive = false;
    wsEverEntered = false;
    if (coinDirtyTicks > 0) {
      saveCoinWallets();
      coinDirtyTicks = 0;
    }
    if (cloudWalletPassiveSec > 0) {
      void flushCloudAccountSync();
    }
    afkWarningBanner.classList.add('hidden');
    closeHudMenu();
    closeDmPanel();
    if (slapMatch) exitSlapMatchView(true);
    if (armMatch) exitArmMatchView(true);
    if (isFishingMode) exitFishingMode(false);
    [
      loginModal,
      signupModal,
      dmListModal,
      friendsModal,
      blockModal,
      reportModal,
      profileModal,
      photoLightboxModal,
      tableVipModal,
      checkoutModal,
      armLobbyModal,
      coinShopModal,
      shoutModal,
      guideModal,
      rankingModal,
      slapLobbyModal,
      villagesModal,
      fishExchangeModal,
    ].forEach((m) => m.classList.add('hidden'));
    if (wsReconnectTmo) {
      window.clearTimeout(wsReconnectTmo);
      wsReconnectTmo = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      ws = null;
      wsConnected = false;
    }
    audio.stop();
    syncEntryUI();
    syncCoinUI();
    byId('entry-overlay').classList.remove('hidden');
    showToast('30분 이상 움직임이 없어 코인 부정 적립 방지를 위해 자동 퇴장되었습니다.');
  }

  addEv(window, 'keydown', (ev) => {
    const ke = ev as KeyboardEvent;
    if (!ke.repeat) markUserActive();
  });
  addEv(window, 'pointerdown', () => markUserActive());
  addEv(window, 'wheel', () => markUserActive(), { passive: true });
  addEv(window, 'touchstart', () => markUserActive(), { passive: true });
  addEv(byId('btn-afk-stay'), 'click', () => {
    markUserActive();
    showToast(`활동이 확인되었습니다! ${currentVillageName()}를 계속 즐겨보세요.`);
    audio.playSfx(540, 780, 0.08);
  });
  addEv(document, 'visibilitychange', () => {
    clearAllMovementKeys();
    if (document.hidden) {
      hiddenSinceAt = Date.now();
      if (coinDirtyTicks > 0) {
        saveCoinWallets();
        coinDirtyTicks = 0;
      }
      if (cloudWalletPassiveSec > 0) {
        void flushCloudAccountSync();
      }
    } else {
      hiddenSinceAt = null;
      if (bgEarnPaused) {
        bgEarnPaused = false;
        showToast('탭 복귀 확인! 실시간 코인 적립이 재개되었습니다.');
      }
      clock.getDelta();
      syncCoinUI();
      if (renderPausedForHidden && !disposed) {
        renderPausedForHidden = false;
        rafId = window.requestAnimationFrame(animate);
      }
    }
  });

  let weeklyActivityAccumSec = 0;
  setInt(() => {
    if (!inWorldActive) return;
    const now = Date.now();
    const idleMs = now - lastActiveAt;

    // 30분 무응답 시 자동 퇴장
    if (idleMs >= AFK_KICK_MS) {
      kickForAfk();
      return;
    }

    // 25분 무응답 경고 배너
    if (idleMs >= AFK_WARN_MS) {
      const remSec = Math.max(1, Math.ceil((AFK_KICK_MS - idleMs) / 1000));
      const mm = Math.floor(remSec / 60);
      const ss = String(remSec % 60).padStart(2, '0');
      afkWarningText.textContent = `장시간 움직임이 없어 ${mm}분 ${ss}초 후 자동 퇴장됩니다.`;
      afkWarningBanner.classList.remove('hidden');
    }

    // 회원 실시간 접속 코인 적립 (+1 C/초, 일일 상한 15,000 C, 백그라운드 3분 정지)
    if (!isMember) return;
    if (document.hidden && hiddenSinceAt !== null && now - hiddenSinceAt >= BG_PAUSE_MS) {
      if (!bgEarnPaused) {
        bgEarnPaused = true;
        if (coinDirtyTicks > 0) {
          saveCoinWallets();
          coinDirtyTicks = 0;
        }
        syncCoinUI();
      }
      return;
    }
    if (bgEarnPaused) return;

    const w = getActiveWallet();
    if (!w) return;
    weeklyActivityAccumSec += 1;
    if (weeklyActivityAccumSec >= 30 && myProfile?.uid) {
      const sendSec = weeklyActivityAccumSec;
      weeklyActivityAccumSec = 0;
      void fetch('/api/rankings/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: myProfile.uid, name: myProfile.name, deltaSec: sendSec }),
      });
    }
    if (w.dailyEarned < DAILY_EARN_CAP) {
      w.balance += 1;
      w.dailyEarned += 1;
      coinDirtyTicks += 1;
      cloudWalletPassiveSec += 1;
      if (coinDirtyTicks >= 5 || w.dailyEarned === DAILY_EARN_CAP) {
        saveCoinWallets();
        coinDirtyTicks = 0;
      }
      if (cloudWalletPassiveSec >= 60 || w.dailyEarned === DAILY_EARN_CAP) {
        scheduleCloudSync(1500);
      }
      syncCoinUI();
      if (w.dailyEarned === DAILY_EARN_CAP) {
        showToast(`오늘의 실시간 접속 적립 상한(${fmtCoins(DAILY_EARN_CAP)})에 도달했습니다! 내일 다시 적립됩니다.`);
      }
    }
  }, 1000);

  // Entry (Guest vs Member) & Sound
  const soundBtn = byId('btn-sound');
  function enterWorldFromOverlay() {
    const totalCurrent = VILLAGE_LIST.reduce((acc, v) => acc + (villageCounts[v.id]?.current || 0), 0);
    const totalMax = VILLAGE_LIST.reduce((acc, v) => acc + (villageCounts[v.id]?.max || MAX_REAL_PLAYERS), 0);
    if (totalCurrent >= totalMax && !wsConnected) {
      showToast(`모든 빌리지 최대 접속 인원(${totalMax}명, NPC 제외)이 가득 찼습니다.`);
      return;
    }
    wsEverEntered = true;
    wsRoomFullBlocked = false;
    inWorldActive = true;
    bgEarnPaused = false;
    hiddenSinceAt = document.hidden ? Date.now() : null;
    markUserActive();
    syncCoinUI();
    byId('entry-overlay').classList.add('hidden');
    audio.init();
    audio.setMuffle(true);
    audio.start();
    updateVillageSky();
    connectRoomSocket();
  }

  addEv(byId('btn-entry-guest'), 'click', () => {
    enterWorldFromOverlay();
    showToast('비회원 접속으로 입장했습니다! 회원가입 시 1:1 대화와 친구 기능이 열립니다.');
  });

  addEv(byId('btn-entry-member-resume'), 'click', () => {
    enterWorldFromOverlay();
    if (myProfile) showToast(`${myProfile.name} (${myProfile.uid})님 환영합니다!`);
  });

  addEv(byId('btn-entry-switch-account'), 'click', async () => {
    if (firebaseUserUid) {
      await flushCloudAccountSync();
      try {
        await signOutGoogle();
      } catch (err) {
        console.error('Google sign out failed:', err);
      }
    }
    localStorage.removeItem('pulse_member_profile_v1');
    myProfile = null;
    isMember = false;
    myNick = genNick();
    syncAuthUI();
    showToast('다른 회원 계정으로 로그인하거나 비회원으로 입장할 수 있습니다.');
  });

  // Firebase Google Auth & Cloud Account Hydration
  const entryGoogleBtn = rootEl.querySelector<HTMLButtonElement>('#btn-entry-google-login');
  const modalGoogleBtn = rootEl.querySelector<HTMLButtonElement>('#btn-modal-google-login');
  let googleAuthBusy = false;

  async function triggerGoogleLogin() {
    if (googleAuthBusy) return;
    googleAuthBusy = true;
    if (entryGoogleBtn) entryGoogleBtn.disabled = true;
    if (modalGoogleBtn) modalGoogleBtn.disabled = true;
    pendingEnterAfterGoogle = true;
    try {
      await signInWithGoogle();
    } catch (err) {
      pendingEnterAfterGoogle = false;
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('Google 로그인이 취소되었습니다.');
      } else if (code === 'auth/popup-blocked') {
        showToast('브라우저 팝업이 차단되었습니다. 팝업 허용 후 다시 시도해주세요.');
      } else {
        showToast('Google 로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
      }
    } finally {
      googleAuthBusy = false;
      if (entryGoogleBtn) entryGoogleBtn.disabled = false;
      if (modalGoogleBtn) modalGoogleBtn.disabled = false;
    }
  }

  if (entryGoogleBtn) addEv(entryGoogleBtn, 'click', () => void triggerGoogleLogin());
  if (modalGoogleBtn) addEv(modalGoogleBtn, 'click', () => void triggerGoogleLogin());

  function applyHydratedCloudAccount(
    snap: CloudAccountSnapshot,
    publicProfileExists: boolean,
    friendDocIds: string[],
    phoneMasked?: string
  ) {
    cloudHydrating = true;
    try {
      const prevPhotos = myProfile?.uid === snap.profile.uid ? myProfile.photos : undefined;
      myProfile = {
        ...snap.profile,
        phoneHash: firebaseUserUid || snap.profile.phoneHash,
        phoneMasked: phoneMasked || myProfile?.phoneMasked,
        photos: prevPhotos,
      };
      isMember = true;
      playerStyle = { ...DEF_STYLE, ...snap.style };
      unlocked = new Set<string>([...FREE_KEYS, ...snap.unlocked]);
      ownedPasses = { ...snap.ownedPasses };
      blockedUsers = [...snap.blockedUsers];
      friendsList = [...snap.friends];

      const walletKey = myProfile.phoneHash || myProfile.uid;
      if (walletKey) {
        const today = todayDateKey();
        const w: CoinWalletState = {
          ...snap.wallet,
          dailyDate: today,
          dailyEarned: snap.wallet.dailyDate === today ? snap.wallet.dailyEarned : 0,
        };
        coinWalletsMap[walletKey] = w;
      }

      try {
        localStorage.setItem('pulse_member_profile_v1', JSON.stringify(myProfile));
        localStorage.setItem('pulse_player_style_v3', JSON.stringify(playerStyle));
        localStorage.setItem('pulse_unlocked_items_v2', JSON.stringify([...unlocked]));
        localStorage.setItem('pulse_owned_passes_v1', JSON.stringify(ownedPasses));
        localStorage.setItem('pulse_blocked_users_v1', JSON.stringify(blockedUsers));
        localStorage.setItem('pulse_friends_v1', JSON.stringify(friendsList));
        saveCoinWallets();
      } catch {
        /* ignore storage quota */
      }

      cloudUserDocExists = true;
      cloudPublicDocExists = publicProfileExists;
      cloudKnownFriendDocIds = new Set(friendDocIds);
    } finally {
      cloudHydrating = false;
    }

    syncAuthUI();
    if (friendsUiReady) renderFriendsList();
  }

  const unsubFirebaseAuth = subscribeAuth((fbUser) => {
    if (disposed) return;
    if (!fbUser) {
      firebaseUserUid = null;
      firebaseUserEmail = '';
      cloudUserDocExists = false;
      cloudPublicDocExists = false;
      cloudKnownFriendDocIds.clear();
      syncEntryUI();
      return;
    }
    const isVerified = Boolean(fbUser.emailVerified || fbUser.phoneNumber);
    if (!isVerified) {
      showToast('본인인증이 완료된 Google 또는 휴대폰 계정으로 로그인해주세요.');
      return;
    }
    if (phoneSignupPendingForm) {
      firebaseUserUid = fbUser.uid;
      firebaseUserEmail = fbUser.email || '';
      return;
    }

    const uid = fbUser.uid;
    firebaseUserUid = uid;
    firebaseUserEmail = fbUser.email || '';
    const phoneMasked = fbUser.phoneNumber ? maskKoreanPhone(fbUser.phoneNumber) : undefined;

    void (async () => {
      try {
        const loaded = await loadCloudAccount(uid);
        if (disposed || firebaseUserUid !== uid || phoneSignupPendingForm) return;

        if (loaded.exists && loaded.snapshot) {
          applyHydratedCloudAccount(
            loaded.snapshot,
            loaded.publicProfileExists,
            loaded.friendDocIds,
            phoneMasked
          );

          if (pendingEnterAfterGoogle) {
            pendingEnterAfterGoogle = false;
            loginModal.classList.add('hidden');
            if (!byId('entry-overlay').classList.contains('hidden')) {
              enterWorldFromOverlay();
            }
            if (myProfile) {
              showToast(`${myProfile.name} (${myProfile.uid})님, 클라우드 계정으로 로그인되었습니다!`);
            }
            audio.playSfx(620, 980, 0.16);
          }
        } else if (fbUser.phoneNumber) {
          // Brand-new Phone Auth user without Firestore profile yet: prompt profile signup form
          openSignupModal(false, {
            uid,
            masked: phoneMasked || '본인인증 완료',
          });
        } else {
          const rawDisplay = (fbUser.displayName || '').trim().slice(0, 18);
          const safeNick =
            rawDisplay && !hasBadWord(rawDisplay) ? rawDisplay : genNick();
          const initialProfile: UserProfile =
            myProfile && myProfile.uid && myProfile.name
              ? { ...myProfile }
              : {
                  uid: genUid(),
                  name: safeNick,
                  age: 25,
                  gender: '남성',
                  mbti: 'ENFP',
                  ideal: '대화 잘 통하는 분',
                  interest: '음악 · 라운지',
                  status: '',
                  address: '',
                  oneLiner: '',
                };

          myProfile = initialProfile;
          isMember = true;
          const wallet = getActiveWallet();
          try {
            localStorage.setItem('pulse_member_profile_v1', JSON.stringify(myProfile));
          } catch {
            /* ignore */
          }

          cloudUserDocExists = false;
          cloudPublicDocExists = loaded.publicProfileExists;
          cloudKnownFriendDocIds.clear();

          await flushCloudAccountSync();

          if (cloudUserDocExists && wallet && firebaseUserUid === uid) {
            void appendCloudCoinTransaction(
              uid,
              SIGNUP_BONUS_COINS,
              wallet.balance,
              'Google 클라우드 계정 생성 웰컴 보너스',
              'bonus'
            ).catch(() => {});
            if (friendsList.length > 0) {
              scheduleCloudFriendsSync(600);
            }
          }

          syncAuthUI();
          if (friendsUiReady) renderFriendsList();

          if (pendingEnterAfterGoogle) {
            pendingEnterAfterGoogle = false;
            loginModal.classList.add('hidden');
            if (!byId('entry-overlay').classList.contains('hidden')) {
              enterWorldFromOverlay();
            }
            showToast(
              `${initialProfile.name}님 환영합니다! 클라우드 계정 생성 + ${fmtCoins(SIGNUP_BONUS_COINS)} 지급!`
            );
            audio.playSfx(620, 980, 0.16);
          }
        }
      } catch (err) {
        pendingEnterAfterGoogle = false;
        console.error('Firebase cloud account load failed:', err);
        showToast('클라우드 계정 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
      }
    })();
  });
  cleanups.push(unsubFirebaseAuth);

  const entryLoginBox = byId('entry-login-box');
  const loginPhoneInput = byId<HTMLInputElement>('login-phone');
  const loginOtpArea = byId('login-otp-area');
  const loginOtpPreview = byId('login-otp-preview');
  const loginOtpInput = byId<HTMLInputElement>('login-otp');
  const loginSendBtn = byId<HTMLButtonElement>('btn-login-send-otp');
  const loginVerifyBtn = byId<HTMLButtonElement>('btn-login-verify');

  addEv(loginPhoneInput, 'input', () => {
    loginPhoneInput.value = formatPhoneDisplay(loginPhoneInput.value);
  });

  addEv(byId('btn-entry-member-login'), 'click', () => {
    const isNowHidden = entryLoginBox.classList.toggle('hidden');
    if (!isNowHidden) loginPhoneInput.focus();
  });

  addEv(byId('btn-entry-member-signup'), 'click', () => {
    pendingEnterAfterSignup = true;
    openSignupModal(false);
  });

  addEv(loginSendBtn, 'click', async () => {
    const digits = normalizePhoneDigits(loginPhoneInput.value);
    if (!/^01[016789]\d{7,8}$/.test(digits)) {
      setStatusBox('login-phone-status', '올바른 휴대폰 번호(예: 010-1234-5678)를 입력해주세요.', 'err');
      return;
    }
    loginSendBtn.disabled = true;
    loginOtpPreview.classList.add('hidden');
    setStatusBox('login-phone-status', 'SMS 인증번호를 발송하는 중입니다...', 'info');
    try {
      await sendFirebasePhoneOtp(digits);
      loginOtpArea.classList.remove('hidden');
      setStatusBox('login-phone-status', '휴대폰 문자로 받은 6자리 인증번호를 입력하고 로그인을 눌러주세요.', 'info');
      loginOtpInput.value = '';
      loginOtpInput.focus();
    } catch (err) {
      setStatusBox('login-phone-status', formatPhoneAuthError(err), 'err');
    } finally {
      loginSendBtn.disabled = false;
    }
  });

  addEv(loginVerifyBtn, 'click', async () => {
    const digits = normalizePhoneDigits(loginPhoneInput.value);
    const code = loginOtpInput.value.trim();
    if (!/^\d{6}$/.test(code)) {
      setStatusBox('login-phone-status', '6자리 숫자 인증번호를 입력해주세요.', 'err');
      return;
    }
    loginVerifyBtn.disabled = true;
    phoneSignupPendingForm = true;
    try {
      const fbUser = await verifyFirebasePhoneOtp(code);
      firebaseUserUid = fbUser.uid;
      firebaseUserEmail = fbUser.email || '';

      const loaded = await loadCloudAccount(fbUser.uid);
      if (loaded.exists && loaded.snapshot) {
        phoneSignupPendingForm = false;
        applyHydratedCloudAccount(
          loaded.snapshot,
          loaded.publicProfileExists,
          loaded.friendDocIds,
          maskKoreanPhone(fbUser.phoneNumber || digits)
        );
        enterWorldFromOverlay();
        if (myProfile) showToast(`${myProfile.name} (${myProfile.uid})님 클라우드 회원 접속 완료!`);
        audio.playSfx(620, 980, 0.16);
      } else {
        pendingEnterAfterSignup = true;
        openSignupModal(false, {
          uid: fbUser.uid,
          masked: maskKoreanPhone(fbUser.phoneNumber || digits),
        });
        showToast('처음 가입하는 번호입니다! 닉네임과 프로필을 입력해 가입을 완료해주세요.');
      }
    } catch (err) {
      phoneSignupPendingForm = false;
      setStatusBox('login-phone-status', formatPhoneAuthError(err), 'err');
    } finally {
      loginVerifyBtn.disabled = false;
    }
  });
  addEv(soundBtn, 'click', () => {
    if (!audio.ctx) audio.init();
    if (audio.playing) {
      audio.stop();
      soundBtn.textContent = '사운드 OFF';
    } else {
      audio.start();
      soundBtn.textContent = '사운드 ON';
    }
  });
  addEv(byId('btn-table-vip-close'), 'click', () => tableVipModal.classList.add('hidden'));

  // ==========================================
  // 12. SOLID COLLISION ENGINE, FLOOR HEIGHT & 2F TRANSPARENCY
  // ==========================================
  const collisionResult = { x: 0, z: 0 };

  function pushOutCircle(cx: number, cz: number, cr: number, px: number, pz: number, pr: number): [number, number] {
    const dx = px - cx;
    const dz = pz - cz;
    const minDist = cr + pr;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      if (distSq < 1e-6) {
        return [px + minDist, pz];
      }
      const d = Math.sqrt(distSq);
      const push = minDist - d;
      return [px + (dx / d) * push, pz + (dz / d) * push];
    }
    return [px, pz];
  }

  function pushOutBox(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    px: number,
    pz: number,
    pr: number
  ): [number, number] {
    const closestX = Math.max(minX, Math.min(maxX, px));
    const closestZ = Math.max(minZ, Math.min(maxZ, pz));
    const dx = px - closestX;
    const dz = pz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq >= pr * pr) return [px, pz];

    if (distSq < 1e-6) {
      // Strictly inside box: push out along nearest face
      const dLeft = Math.abs(px - minX);
      const dRight = Math.abs(maxX - px);
      const dTop = Math.abs(pz - minZ);
      const dBot = Math.abs(maxZ - pz);
      const m = Math.min(dLeft, dRight, dTop, dBot);
      if (m === dLeft) return [minX - pr, pz];
      if (m === dRight) return [maxX + pr, pz];
      if (m === dTop) return [px, minZ - pr];
      return [px, maxZ + pr];
    }

    const d = Math.sqrt(distSq);
    const push = pr - d;
    return [px + (dx / d) * push, pz + (dz / d) * push];
  }

  function resolveHorizontalCollisions(
    x: number,
    z: number,
    y: number,
    radius: number,
    ignoreVehId?: string,
    overrideWorld?: WorldId
  ): { x: number; z: number } {
    const world = overrideWorld || currentWorld;
    const lim = world === 'plaza' ? PLAZA_LIMIT : world === 'slap' || world === 'arm' ? 16.4 : CLUB_HALF - 1.6;
    let rx = Math.max(-lim, Math.min(lim, x));
    let rz = Math.max(-lim, Math.min(lim, z));

    const staticList: ColliderShape[] =
      world === 'plaza'
        ? plazaColliders
        : world === 'club1'
          ? club1Colliders
          : world === 'club2'
            ? club2Colliders
            : world === 'slap'
              ? slapColliders
              : world === 'arm'
                ? armColliders
                : [];
    const npcList = world === 'plaza' ? plazaNpcs : world === 'club1' ? club1Npcs : world === 'club2' ? club2Npcs : [];

    for (let pass = 0; pass < 2; pass++) {
      // 1. Static environment (buildings, benches, trees, lamps, fountain, clock tower, stages, tables/sofas)
      for (let i = 0; i < staticList.length; i++) {
        const c = staticList[i];
        if (c.yMin !== undefined && y < c.yMin) continue;
        if (c.yMax !== undefined && y > c.yMax) continue;
        if (c.kind === 'box') {
          if (rx + radius < c.minX || rx - radius > c.maxX || rz + radius < c.minZ || rz - radius > c.maxZ) continue;
          const out = pushOutBox(c.minX, c.maxX, c.minZ, c.maxZ, rx, rz, radius);
          rx = out[0];
          rz = out[1];
        } else {
          const sumR = c.r + radius;
          if (Math.abs(rx - c.x) > sumR || Math.abs(rz - c.z) > sumR) continue;
          const out = pushOutCircle(c.x, c.z, c.r, rx, rz, radius);
          rx = out[0];
          rz = out[1];
        }
      }

      // 2. Solid NPCs
      for (let i = 0; i < npcList.length; i++) {
        const n = npcList[i];
        if (!n.group.visible) continue;
        if (Math.abs(n.group.position.y - y) > 2.0) continue;
        const nx = n.group.position.x;
        const nz = n.group.position.z;
        const sumR = 0.62 + radius;
        if (Math.abs(rx - nx) > sumR || Math.abs(rz - nz) > sumR) continue;
        const out = pushOutCircle(nx, nz, 0.62, rx, rz, radius);
        rx = out[0];
        rz = out[1];
      }

      // 3. Solid Remote Real Players
      for (const rp of remotePlayers.values()) {
        if (rp.world !== world || !rp.av.group.visible) continue;
        if (rp.ridingVehId) continue; // People seated inside a vehicle use the vehicle collider
        if (Math.abs(rp.av.group.position.y - y) > 2.0) continue;
        const px = rp.av.group.position.x;
        const pz = rp.av.group.position.z;
        const sumR = 0.62 + radius;
        if (Math.abs(rx - px) > sumR || Math.abs(rz - pz) > sumR) continue;
        const out = pushOutCircle(px, pz, 0.62, rx, rz, radius);
        rx = out[0];
        rz = out[1];
      }

      // 4. Solid Parked / Active Vehicles in Plaza
      if (world === 'plaza') {
        for (let i = 0; i < plazaVehicles.length; i++) {
          const v = plazaVehicles[i];
          if (ignoreVehId && v.id === ignoreVehId) continue;
          const vr = v.twoSeater ? 1.55 : 0.95;
          const vx = v.group.position.x;
          const vz = v.group.position.z;
          const sumR = vr + radius;
          if (Math.abs(rx - vx) > sumR || Math.abs(rz - vz) > sumR) continue;
          const out = pushOutCircle(vx, vz, vr, rx, rz, radius);
          rx = out[0];
          rz = out[1];
        }
        for (const rv of remoteVehicles.values()) {
          if (ignoreVehId && rv.id === ignoreVehId) continue;
          const vr = rv.twoSeater ? 1.55 : 0.95;
          const vx = rv.group.position.x;
          const vz = rv.group.position.z;
          const sumR = vr + radius;
          if (Math.abs(rx - vx) > sumR || Math.abs(rz - vz) > sumR) continue;
          const out = pushOutCircle(vx, vz, vr, rx, rz, radius);
          rx = out[0];
          rz = out[1];
        }
      }

      rx = Math.max(-lim, Math.min(lim, rx));
      rz = Math.max(-lim, Math.min(lim, rz));
    }

    collisionResult.x = rx;
    collisionResult.z = rz;
    return collisionResult;
  }

  function getFloorY(x: number, z: number): number {
    if (currentWorld === 'plaza' || currentWorld === 'slap' || currentWorld === 'arm') return 0;
    if (currentWorld === 'club1') {
      if (Math.abs(Math.abs(x) - 18.5) <= 2.2 && z >= 8 && z <= 22) {
        return Math.max(0, Math.min(FLOOR2_Y, ((z - 8) / 14) * FLOOR2_Y));
      }
      if (z >= 22 || (Math.abs(x) >= 21 && z >= -20 && z <= 22)) {
        return player.group.position.y > 2.8 ? FLOOR2_Y : 0;
      }
      return 0;
    }
    if (Math.abs(z) <= 2.7 && Math.abs(x) >= 11 && Math.abs(x) <= 22) {
      return Math.max(0, Math.min(FLOOR2_Y, ((Math.abs(x) - 11) / 11) * FLOOR2_Y));
    }
    if (Math.abs(x) >= 22 || Math.abs(z) >= 22) {
      return player.group.position.y > 2.8 ? FLOOR2_Y : 0;
    }
    return 0;
  }

  function updateFloor2Transparency() {
    const py = player.group.position.y;
    const px = player.group.position.x;
    const pz = player.group.position.z;
    if (currentWorld === 'club1') {
      const under = py < 2.2 && (pz > 19.5 || (Math.abs(px) > 19.0 && pz > -22));
      const tOp = under ? 0.14 : 1.0;
      club1Floor2Mat.opacity += (tOp - club1Floor2Mat.opacity) * 0.14;
      club1RailMat.opacity = club1Floor2Mat.opacity;
    } else if (currentWorld === 'club2') {
      const under = py < 2.2 && (Math.abs(px) > 19.5 || Math.abs(pz) > 19.5);
      const tOp = under ? 0.14 : 1.0;
      club2Floor2Mat.opacity += (tOp - club2Floor2Mat.opacity) * 0.14;
    }
  }

  const tmpOffset = new THREE.Vector3();
  function applyCameraDistanceAndBounds() {
    if (isFirstPerson || cameraMode !== 'normal') return;
    tmpOffset.copy(camera.position).sub(controls.target);
    const lenSq = tmpOffset.lengthSq();
    if (lenSq < 0.001) tmpOffset.set(0, 4, 9);
    tmpOffset.normalize();

    if (currentWorld === 'club1' || currentWorld === 'club2' || currentWorld === 'slap' || currentWorld === 'arm') {
      // Exact ray-box spring-arm: shortens boom cleanly along orbit ray without distorting angle or wedging against walls
      const isArena = currentWorld === 'slap' || currentWorld === 'arm';
      const lim = isArena ? 16.4 : CLUB_HALF - 1.1;
      const minY = 1.15;
      const maxY = isArena ? 10.6 : WALL_HEIGHT - 1.2;
      const tx = controls.target.x;
      const ty = controls.target.y;
      const tz = controls.target.z;
      let maxT = desiredZoomDist;

      if (tmpOffset.x > 1e-4) maxT = Math.min(maxT, (lim - tx) / tmpOffset.x);
      else if (tmpOffset.x < -1e-4) maxT = Math.min(maxT, (-lim - tx) / tmpOffset.x);

      if (tmpOffset.z > 1e-4) maxT = Math.min(maxT, (lim - tz) / tmpOffset.z);
      else if (tmpOffset.z < -1e-4) maxT = Math.min(maxT, (-lim - tz) / tmpOffset.z);

      if (tmpOffset.y > 1e-4) maxT = Math.min(maxT, (maxY - ty) / tmpOffset.y);
      else if (tmpOffset.y < -1e-4) maxT = Math.min(maxT, (minY - ty) / tmpOffset.y);

      const targetDist = Math.max(1.9, Math.min(desiredZoomDist, maxT));
      if (targetDist < clubCamDist) {
        clubCamDist = targetDist;
      } else {
        clubCamDist += (targetDist - clubCamDist) * 0.16;
      }
      camera.position.copy(controls.target).addScaledVector(tmpOffset, clubCamDist);
    } else {
      clubCamDist += (desiredZoomDist - clubCamDist) * 0.18;
      camera.position.copy(controls.target).addScaledVector(tmpOffset, clubCamDist);
      camera.position.y = Math.max(1.2, camera.position.y);
    }
  }

  function checkInteract() {
    if (cameraMode !== 'normal') return;
    const p = player.group.position;
    let found: ActiveInteract | null = null;
    if (passengerVeh) {
      found = {
        type: 'vehicle',
        veh: passengerVeh,
        label: `E 키: ${passengerVeh.ownerName}님 차량 동승 하차하기`,
      };
    } else if (ridingVeh) {
      found = {
        type: 'vehicle',
        veh: ridingVeh,
        label: `E 키: 내 차량 (${ridingVeh.name}) 하차하기`,
      };
    } else if (curSeat) {
      const seatedTid = mySeatedTable?.tableId || sessionOccupiedTable?.tableId;
      found = curSeat.isVip
        ? {
            type: 'table',
            table: (currentWorld === 'club1' ? club1Tables : club2Tables).find((t) => t.id === seatedTid),
            label: `E 키: ${curSeat.label} 일어서기`,
          }
        : { type: 'bench', bench: plazaBenches[0], label: `E 키: ${curSeat.label} 일어서기` };
    } else if (currentWorld === 'plaza') {
      // Plaza: VIP 차고 (-61) | 스타일 샵 (-36) | 주간 랭킹 게시판 (-18.5) | CLUB PULSE (0) | CLUB NOIR (+36) | SLAP ARENA (+64)
      if (Math.hypot(p.x + 61, p.z + 22.5) < 4.5)
        found = { type: 'portal', target: 'garage', label: 'E 키: VIP 차고 (2인승 토이카 쇼룸) 입장' };
      else if (Math.hypot(p.x + 36, p.z + 22.5) < 4.5)
        found = { type: 'portal', target: 'shop', label: 'E 키: 스타일 샵 (패션·헤어 피팅룸) 입장' };
      else if (Math.hypot(p.x + 18.5, p.z + 21.8) < 4.5)
        found = { type: 'ranking', label: 'E 키: 주간 랭킹 게시판 (TOP 10 · 코인 보상) 보기' };
      else if (Math.hypot(p.x, p.z + 21.5) < 4.5)
        found = { type: 'portal', target: 'club1', label: 'E 키: CLUB PULSE (아일랜드 라이브 라운지) 입장' };
      else if (Math.hypot(p.x - 36, p.z + 21.5) < 4.5)
        found = { type: 'portal', target: 'club2', label: 'E 키: CLUB NOIR (별빛 360° 라운지) 입장' };
      else if (Math.hypot(p.x - 64, p.z + 17.5) < 4.5)
        found = { type: 'portal', target: 'slap', label: 'E 키: SLAP ARENA (뺨 때리기 챔피언십) 입장' };
      else if (Math.hypot(p.x - ARM_ARENA_RING_POS.x, p.z - ARM_ARENA_RING_POS.z) < 4.5)
        found = { type: 'portal', target: 'arm', label: 'E 키: ARM ARENA (팔씨름 챔피언십) 입장' };
      else if (Math.hypot(p.x - FISH_PIER_RING_POS.x, p.z - FISH_PIER_RING_POS.z) < 4.6)
        found = { type: 'fishing', label: 'E 키: 호수 낚시터 입장 (SPACE 연타 낚시)' };
      else if (Math.hypot(p.x - FISH_EXCHANGE_RING_POS.x, p.z - FISH_EXCHANGE_RING_POS.z) < 4.6)
        found = { type: 'fish_exchange', label: 'E 키: 물고기 교환소 (잡은 물고기 코인 교환)' };
      else {
        // Own vehicle OR owner-approved vehicle can be boarded with E key
        let boardVeh: VehicleInfo | null = null;
        let boardDist = 3.8;
        if (myVehicleEntity) {
          const d = Math.hypot(p.x - myVehicleEntity.group.position.x, p.z - myVehicleEntity.group.position.z);
          if (d < boardDist) {
            boardDist = d;
            boardVeh = myVehicleEntity;
          }
        }
        for (const v of plazaVehicles) {
          if (v === myVehicleEntity) continue;
          if (!approvedVehicleIds.has(v.id)) continue;
          const d = Math.hypot(p.x - v.group.position.x, p.z - v.group.position.z);
          if (d < boardDist) {
            boardDist = d;
            boardVeh = v;
          }
        }
        for (const rv of remoteVehicles.values()) {
          if (!approvedVehicleIds.has(rv.id)) continue;
          const d = Math.hypot(p.x - rv.group.position.x, p.z - rv.group.position.z);
          if (d < boardDist) {
            boardDist = d;
            boardVeh = rv;
          }
        }
        if (boardVeh) {
          const isMine = boardVeh.ownerId === mySessionId;
          found = {
            type: 'vehicle',
            veh: boardVeh,
            label: isMine
              ? `E 키: 내 차량 (${boardVeh.name}) 운전하기`
              : `E 키: ${boardVeh.ownerName}님 차량 (${boardVeh.name}) 탑승하기`,
          };
        }
        if (!found) {
          for (const b of plazaBenches) {
            if (Math.hypot(p.x - b.x, p.z - b.z) < 3.0) {
              found = { type: 'bench', bench: b, label: `E 키: ${b.name} 앉기` };
              break;
            }
          }
        }
      }
    } else if (currentWorld === 'club1') {
      if (p.y < 1.5 && Math.hypot(p.x + 11, p.z - 33) < 4.5) {
        found = { type: 'exit', label: `E 키: ${currentVillageName()} 광장으로 나가기` };
      } else {
        for (const tb of club1Tables) {
          if (Math.abs(p.y - tb.y) < 1.5 && Math.hypot(p.x - tb.x, p.z - tb.z) < 3.4) {
            const occ = remoteClubTables.get(tb.id);
            const isMine = Boolean((occ && occ.ownerId === mySessionId) || (isMember && sessionOccupiedTable?.tableId === tb.id));
            const seatCnt = occ ? occ.seats.length : isMine ? 1 : 0;
            if (!occ && !isMine) {
              found = { type: 'table', table: tb, label: `E 키: ${tb.name} VIP 테이블 주문하기 (최대 4인)` };
            } else if (isMine) {
              found = { type: 'table', table: tb, label: `E 키: ${tb.name} 착석 (${seatCnt}/4) · Q 키: VIP 추가주문` };
            } else if (occ && isOwnerMyFriend(occ)) {
              found = {
                type: 'table',
                table: tb,
                label:
                  seatCnt >= 4
                    ? `${occ.ownerName}님 VIP 테이블 만석 (4/4)`
                    : `E 키: 친구 ${occ.ownerName}님 테이블 바로 앉기 (${seatCnt}/4)`,
              };
            } else if (occ && occ.approvedIds.includes(mySessionId)) {
              found = {
                type: 'table',
                table: tb,
                label:
                  seatCnt >= 4
                    ? `${occ.ownerName}님 VIP 테이블 만석 (4/4)`
                    : `E 키: 허락받은 ${occ.ownerName}님 테이블 앉기 (${seatCnt}/4)`,
              };
            } else if (occ) {
              found = {
                type: 'table',
                table: tb,
                label: `${occ.ownerName}님 VIP 테이블 (${seatCnt}/4) · G 키 합석 허락 요청`,
              };
            }
            break;
          }
        }
      }
    } else if (currentWorld === 'slap') {
      if (slapMatch?.isParticipant) {
        found = null;
      } else if (Math.hypot(p.x, p.z - 14.3) < 4.5) {
        found = { type: 'exit', label: `E 키: ${currentVillageName()} 광장으로 나가기` };
      } else if (Math.hypot(p.x, p.z - 3.6) < 4.4) {
        found = { type: 'slap_stage', label: 'E 키: 뺨 때리기 경기 참가 (PvP / 챔피언 NPC)' };
      }
    } else if (currentWorld === 'arm') {
      if (armMatch?.isParticipant) {
        found = null;
      } else if (Math.hypot(p.x, p.z - 14.3) < 4.5) {
        found = { type: 'exit', label: `E 키: ${currentVillageName()} 광장으로 나가기` };
      } else if (Math.hypot(p.x, p.z - 3.6) < 4.4) {
        found = { type: 'arm_stage', label: 'E 키: 팔씨름 경기 참가 (PvP / 친구 / NPC)' };
      }
    } else if (currentWorld === 'club2') {
      if (p.y < 1.5 && Math.hypot(p.x, p.z - 33) < 4.5) {
        found = { type: 'exit', label: `E 키: ${currentVillageName()} 광장으로 나가기` };
      } else {
        for (const tb of club2Tables) {
          if (Math.abs(p.y - tb.y) < 1.5 && Math.hypot(p.x - tb.x, p.z - tb.z) < 3.5) {
            const occ = remoteClubTables.get(tb.id);
            const isMine = Boolean((occ && occ.ownerId === mySessionId) || (isMember && sessionOccupiedTable?.tableId === tb.id));
            const seatCnt = occ ? occ.seats.length : isMine ? 1 : 0;
            if (!occ && !isMine) {
              found = { type: 'table', table: tb, label: `E 키: ${tb.name} VIP 테이블 주문하기 (최대 4인)` };
            } else if (isMine) {
              found = { type: 'table', table: tb, label: `E 키: ${tb.name} 착석 (${seatCnt}/4) · Q 키: VIP 추가주문` };
            } else if (occ && isOwnerMyFriend(occ)) {
              found = {
                type: 'table',
                table: tb,
                label:
                  seatCnt >= 4
                    ? `${occ.ownerName}님 VIP 테이블 만석 (4/4)`
                    : `E 키: 친구 ${occ.ownerName}님 테이블 바로 앉기 (${seatCnt}/4)`,
              };
            } else if (occ && occ.approvedIds.includes(mySessionId)) {
              found = {
                type: 'table',
                table: tb,
                label:
                  seatCnt >= 4
                    ? `${occ.ownerName}님 VIP 테이블 만석 (4/4)`
                    : `E 키: 허락받은 ${occ.ownerName}님 테이블 앉기 (${seatCnt}/4)`,
              };
            } else if (occ) {
              found = {
                type: 'table',
                table: tb,
                label: `${occ.ownerName}님 VIP 테이블 (${seatCnt}/4) · G 키 합석 허락 요청`,
              };
            }
            break;
          }
        }
      }
    }

    activeInteract = found;
    const nextInteractLabel = found ? formatPromptForDevice(found.label) : '';
    if (nextInteractLabel !== lastInteractLabel) {
      lastInteractLabel = nextInteractLabel;
      if (nextInteractLabel) {
        interactText.textContent = nextInteractLabel;
        interactBtn.classList.remove('hidden');
      } else {
        interactBtn.classList.add('hidden');
      }
    }

    // VIP Table Extra Order Button (replaces PC Q-key cleanly on mobile, clickable on PC too)
    let nextVipOrderLabel = '';
    if (found?.type === 'table' && found.table) {
      const occ = remoteClubTables.get(found.table.id);
      if (occ && occ.ownerId === mySessionId) {
        nextVipOrderLabel = formatPromptForDevice(`Q 키: ${found.table.name} VIP 추가주문`);
      }
    }
    if (nextVipOrderLabel !== lastVipOrderLabel) {
      lastVipOrderLabel = nextVipOrderLabel;
      if (nextVipOrderLabel) {
        vipOrderPromptText.textContent = nextVipOrderLabel;
        vipOrderPromptBtn.classList.remove('hidden');
      } else {
        vipOrderPromptBtn.classList.add('hidden');
      }
    }

    // G-Key Permission Prompt (Vehicle ride OR Club VIP Table seating request/accept)
    let nextRideLabel = '';
    nearbyOtherVeh = null;
    nearbyOtherTable = null;
    if (incomingRideReq && Date.now() < incomingRideReq.expiresAt) {
      nextRideLabel = `G 키: ${incomingRideReq.requesterName}님 차량 탑승 승낙하기`;
    } else if (incomingTableReq && Date.now() < incomingTableReq.expiresAt) {
      incomingRideReq = null;
      nextRideLabel = `G 키: ${incomingTableReq.requesterName}님 VIP 테이블 합석 허락하기`;
    } else {
      incomingRideReq = null;
      incomingTableReq = null;
      if (!ridingVeh && !passengerVeh && currentWorld === 'plaza') {
        let bestVeh: VehicleInfo | null = null;
        let bestDist = 4.4;
        for (const v of plazaVehicles) {
          if (v.ownerId === mySessionId || !v.twoSeater || approvedVehicleIds.has(v.id)) continue;
          const d = Math.hypot(p.x - v.group.position.x, p.z - v.group.position.z);
          if (d < bestDist) {
            bestDist = d;
            bestVeh = v;
          }
        }
        for (const rv of remoteVehicles.values()) {
          if (rv.ownerId === mySessionId || !rv.twoSeater || approvedVehicleIds.has(rv.id)) continue;
          const d = Math.hypot(p.x - rv.group.position.x, p.z - rv.group.position.z);
          if (d < bestDist) {
            bestDist = d;
            bestVeh = rv;
          }
        }
        if (bestVeh) {
          nearbyOtherVeh = bestVeh;
          nextRideLabel = `G 키: ${bestVeh.ownerName}님 차량 탑승 허락 요청하기`;
        }
      } else if (!curSeat && (currentWorld === 'club1' || currentWorld === 'club2')) {
        const pool = currentWorld === 'club1' ? club1Tables : club2Tables;
        let bestOcc: ClubTableOccupancy | null = null;
        let bestDist = 3.8;
        for (const tb of pool) {
          if (Math.abs(p.y - tb.y) >= 1.5) continue;
          const occ = remoteClubTables.get(tb.id);
          if (!occ) continue;
          if (occ.ownerId === mySessionId || occ.approvedIds.includes(mySessionId) || isOwnerMyFriend(occ)) continue;
          if (occ.seats.length >= 4) continue;
          const d = Math.hypot(p.x - tb.x, p.z - tb.z);
          if (d < bestDist) {
            bestDist = d;
            bestOcc = occ;
          }
        }
        if (bestOcc) {
          nearbyOtherTable = bestOcc;
          nextRideLabel = `G 키: ${bestOcc.ownerName}님 VIP 테이블 합석 허락 요청하기 (${bestOcc.seats.length}/4)`;
        }
      }
    }

    const formattedRideLabel = nextRideLabel ? formatPromptForDevice(nextRideLabel) : '';
    if (formattedRideLabel !== lastRideLabel) {
      lastRideLabel = formattedRideLabel;
      if (formattedRideLabel) {
        ridePromptText.textContent = formattedRideLabel;
        ridePromptBtn.classList.remove('hidden');
      } else {
        ridePromptBtn.classList.add('hidden');
      }
    }

    // Nearby person profile prompt (R key on PC / touch button on Mobile) — tighter proximity radius (3.6m)
    const npcPool =
      currentWorld === 'plaza'
        ? plazaNpcs
        : currentWorld === 'club1'
          ? club1Npcs
          : currentWorld === 'club2'
            ? club2Npcs
            : [];
    let closestProf: UserProfile | null = null;
    let closestDist = 3.6;
    if (!slapMatch?.isParticipant && !armMatch?.isParticipant) {
      for (let i = 0; i < npcPool.length; i++) {
        const n = npcPool[i];
        if (!n.group.visible || !n.profile || blockedUsers.includes(n.profile.name)) continue;
        if (Math.abs(n.group.position.y - p.y) >= 2.2) continue;
        const d = n.group.position.distanceTo(p);
        if (d < closestDist) {
          closestDist = d;
          closestProf = n.profile;
        }
      }
      for (const rp of remotePlayers.values()) {
        if (rp.world !== currentWorld || !rp.av.group.visible || blockedUsers.includes(rp.name)) continue;
        if (Math.abs(rp.av.group.position.y - p.y) >= 2.2) continue;
        const d = rp.av.group.position.distanceTo(p);
        if (d < closestDist) {
          closestDist = d;
          closestProf = rp.profile;
        }
      }
    }
    nearbyProfileNpc = closestProf;
    const nextProfLabel = closestProf ? formatPromptForDevice(`R 키: ${closestProf.name}님 프로필 보기`) : '';
    if (nextProfLabel !== lastProfileLabel) {
      lastProfileLabel = nextProfLabel;
      if (nextProfLabel) {
        profilePromptText.textContent = nextProfLabel;
        profilePromptBtn.classList.remove('hidden');
      } else {
        profilePromptBtn.classList.add('hidden');
      }
    }
  }

  // ==========================================
  // 13. MAIN RENDER & ANIMATION LOOP (100-PLAYER OPTIMIZED)
  // ==========================================
  const clock = new THREE.Clock();
  const flashOverlay = byId('club-flash-overlay');
  const tmpFwd = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpMove = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpVehOff = new THREE.Vector3();
  const tmpPassOff = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  let rafId = 0;
  let softTimerId = 0;
  let renderPausedForHidden = false;
  let frameCount = 0;
  let lastNetSendAt = 0;
  let lastSentKey = '';
  const glCtx = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;

  function scheduleNext() {
    if (disposed) return;
    if (document.hidden) {
      renderPausedForHidden = true;
      return;
    }
    if (isSoftwareGl && glCtx && typeof glCtx.fenceSync === 'function') {
      const sync = glCtx.fenceSync(glCtx.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        glCtx.flush();
        const poll = () => {
          if (disposed || document.hidden) {
            glCtx.deleteSync(sync);
            if (document.hidden) renderPausedForHidden = true;
            return;
          }
          const st = glCtx.clientWaitSync(sync, 0, 0);
          if (st === glCtx.WAIT_FAILED || st === glCtx.ALREADY_SIGNALED || st === glCtx.CONDITION_SATISFIED) {
            glCtx.deleteSync(sync);
            rafId = window.requestAnimationFrame(animate);
          } else {
            softTimerId = window.setTimeout(poll, 4);
          }
        };
        softTimerId = window.setTimeout(poll, 16);
        return;
      }
    }
    rafId = window.requestAnimationFrame(animate);
  }

  function animate() {
    if (disposed) return;
    if (document.hidden) {
      renderPausedForHidden = true;
      return;
    }
    frameCount++;

    const dt = Math.min(clock.getDelta(), 0.05);
    const el = clock.elapsedTime;
    const bt = el * ((128 / 60) * Math.PI);

    // Subtle floating clouds, water shimmer & swimming lake fish in plaza (zero per-child loop)
    if (currentWorld === 'plaza') {
      cloudsGroup.position.x = Math.sin(el * 0.045) * 26;
      fountainWater.position.y = 0.82 + Math.sin(el * 3.2) * 0.035;
      updateVillageWeather(el, dt);
      fishingRig.updateLake(el, dt);
      if (isFishingMode) {
        updateFishingLoop(el, dt);
      }
    }
    updateAdBoards(el, dt);

    if (cameraMode === 'shop') {
      animAvatar(player, bt, el, 0.28, false, false, false, false);
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }
    if (cameraMode === 'garage') {
      if (garagePreviewMesh && !isStudioDrag) garagePreviewMesh.rotation.y += dt * 0.55;
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }

    // Smoothly update remote vehicles in Plaza BEFORE positioning passengers (zero 1-frame lag!)
    if (currentWorld === 'plaza' && remoteVehicles.size > 0) {
      for (const rv of remoteVehicles.values()) {
        if (ridingVeh && ridingVeh.id === rv.id) continue;
        if (typeof rv.group.userData.targetX === 'number') {
          rv.group.position.x = THREE.MathUtils.damp(rv.group.position.x, rv.group.userData.targetX, 11, dt);
          rv.group.position.z = THREE.MathUtils.damp(rv.group.position.z, rv.group.userData.targetZ, 11, dt);
          const dAng = Math.atan2(
            Math.sin(rv.group.userData.targetRy - rv.group.rotation.y),
            Math.cos(rv.group.userData.targetRy - rv.group.rotation.y)
          );
          rv.group.rotation.y += dAng * Math.min(1, dt * 11);
          if (rv.group.userData.driving) {
            rv.wheels.forEach((w) => (w.rotation.x += dt * 13));
          }
        }
      }
    }

    // Show/hide mobile joystick cleanly via isolated mobile controller
    const hideJoyNow =
      cameraMode !== 'normal' ||
      isFishingMode ||
      Boolean(slapMatch?.isParticipant) ||
      Boolean(armMatch?.isParticipant) ||
      !byId('entry-overlay').classList.contains('hidden');
    mobileCtrl?.syncTouchControlsVisibility(hideJoyNow);
    const joyVec = mobileCtrl ? mobileCtrl.getJoyVector() : { x: 0, y: 0 };

    // Movement & Solid Collisions
    let moving = false;
    if (isFishingMode && currentWorld === 'plaza') {
      player.group.position.set(FISH_STAND_POS.x, FISH_STAND_POS.y, FISH_STAND_POS.z);
      player.group.rotation.set(0, 0, 0);
      velY = 0;
    } else if (passengerVeh) {
      // Riding as a passenger in another player's 2-seater vehicle
      if (passengerVeh.passOff) {
        tmpPassOff.copy(passengerVeh.passOff).applyAxisAngle(upAxis, passengerVeh.group.rotation.y);
        player.group.position.set(
          passengerVeh.group.position.x + tmpPassOff.x,
          tmpPassOff.y,
          passengerVeh.group.position.z + tmpPassOff.z
        );
      } else {
        player.group.position.set(passengerVeh.group.position.x, 0.45, passengerVeh.group.position.z);
      }
      player.group.rotation.set(0, passengerVeh.group.rotation.y, 0);
      velY = 0;
    } else if (ridingVeh) {
      // Driving OWN or owner-approved vehicle directly
      if (isFirstPerson) {
        tmpFwd.set(-Math.sin(fpYaw), 0, -Math.cos(fpYaw));
      } else {
        camera.getWorldDirection(tmpFwd);
        tmpFwd.y = 0;
        tmpFwd.normalize();
      }
      tmpRight.crossVectors(tmpFwd, upAxis).normalize();
      tmpMove.set(0, 0, 0);
      if (keys['KeyW'] || keys['ArrowUp']) tmpMove.add(tmpFwd);
      if (keys['KeyS'] || keys['ArrowDown']) tmpMove.sub(tmpFwd);
      if (keys['KeyD'] || keys['ArrowRight']) tmpMove.add(tmpRight);
      if (keys['KeyA'] || keys['ArrowLeft']) tmpMove.sub(tmpRight);
      if (Math.abs(joyVec.y) > 0.01) tmpMove.addScaledVector(tmpFwd, joyVec.y);
      if (Math.abs(joyVec.x) > 0.01) tmpMove.addScaledVector(tmpRight, joyVec.x);

      const spd = ridingVeh.speed;
      const prevVx = ridingVeh.group.position.x;
      const prevVz = ridingVeh.group.position.z;
      let targetVx = prevVx;
      let targetVz = prevVz;

      const moveLenSq = tmpMove.lengthSq();
      if (moveLenSq > 0.0004) {
        const moveMag = Math.min(1, Math.sqrt(moveLenSq));
        tmpMove.normalize();
        targetVx += tmpMove.x * spd * moveMag * dt;
        targetVz += tmpMove.z * spd * moveMag * dt;
        ridingVeh.group.rotation.y = Math.atan2(tmpMove.x, tmpMove.z);
        moving = true;
      } else if (moveTarget) {
        const dx = moveTarget.x - prevVx;
        const dz = moveTarget.z - prevVz;
        const d = Math.hypot(dx, dz);
        if (d > 0.65) {
          targetVx += (dx / d) * spd * dt;
          targetVz += (dz / d) * spd * dt;
          ridingVeh.group.rotation.y = Math.atan2(dx, dz);
          moving = true;
        } else {
          moveTarget = null;
          targetRing.visible = false;
        }
      }

      if (moving) {
        const resolved = resolveHorizontalCollisions(targetVx, targetVz, 0, 1.48, ridingVeh.id);
        ridingVeh.group.position.x = resolved.x;
        ridingVeh.group.position.z = resolved.z;
        const movedDist = Math.hypot(resolved.x - prevVx, resolved.z - prevVz);
        if (moveTarget && movedDist < spd * dt * 0.14) {
          moveTarget = null;
          targetRing.visible = false;
          moving = false;
        }
      }

      if (moving) ridingVeh.wheels.forEach((w) => (w.rotation.x += dt * 15));
      if (ridingVeh.hoverGlow) {
        const pulse = 1 + Math.sin(el * 8) * 0.08;
        ridingVeh.hoverGlow.forEach((h) => h.scale.set(pulse, pulse, 1));
      }

      // Purely derive driver seat position from vehicle transform (zero feedback drift!)
      tmpVehOff.copy(ridingVeh.driverOff).applyAxisAngle(upAxis, ridingVeh.group.rotation.y);
      player.group.position.set(
        ridingVeh.group.position.x + tmpVehOff.x,
        tmpVehOff.y,
        ridingVeh.group.position.z + tmpVehOff.z
      );
      player.group.rotation.set(0, ridingVeh.group.rotation.y, 0);
      velY = 0;
    } else if (!curSeat && !slapMatch?.isParticipant && !armMatch?.isParticipant) {
      // Walking on foot with solid collisions & pure yaw facing direction (never inverted!)
      if (isFirstPerson) {
        tmpFwd.set(-Math.sin(fpYaw), 0, -Math.cos(fpYaw));
      } else {
        camera.getWorldDirection(tmpFwd);
        tmpFwd.y = 0;
        tmpFwd.normalize();
      }
      tmpRight.crossVectors(tmpFwd, upAxis).normalize();
      tmpMove.set(0, 0, 0);
      if (keys['KeyW'] || keys['ArrowUp']) tmpMove.add(tmpFwd);
      if (keys['KeyS'] || keys['ArrowDown']) tmpMove.sub(tmpFwd);
      if (keys['KeyD'] || keys['ArrowRight']) tmpMove.add(tmpRight);
      if (keys['KeyA'] || keys['ArrowLeft']) tmpMove.sub(tmpRight);
      if (Math.abs(joyVec.y) > 0.01) tmpMove.addScaledVector(tmpFwd, joyVec.y);
      if (Math.abs(joyVec.x) > 0.01) tmpMove.addScaledVector(tmpRight, joyVec.x);

      const spd = 11.2;
      const prevPx = player.group.position.x;
      const prevPz = player.group.position.z;
      let nextPx = prevPx;
      let nextPz = prevPz;
      let targetYaw: number | null = null;

      const moveLenSq = tmpMove.lengthSq();
      if (moveLenSq > 0.0004) {
        const moveMag = Math.min(1, Math.sqrt(moveLenSq));
        tmpMove.normalize();
        nextPx += tmpMove.x * spd * moveMag * dt;
        nextPz += tmpMove.z * spd * moveMag * dt;
        targetYaw = Math.atan2(tmpMove.x, tmpMove.z);
        moving = true;
      } else if (moveTarget) {
        const dx = moveTarget.x - prevPx;
        const dz = moveTarget.z - prevPz;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          nextPx += (dx / d) * spd * dt;
          nextPz += (dz / d) * spd * dt;
          targetYaw = Math.atan2(dx, dz);
          moving = true;
        } else {
          moveTarget = null;
          targetRing.visible = false;
        }
      }

      if (targetYaw !== null) {
        const curYaw = player.group.rotation.y;
        const dAng = Math.atan2(Math.sin(targetYaw - curYaw), Math.cos(targetYaw - curYaw));
        player.group.rotation.set(0, curYaw + dAng * Math.min(1, dt * 18), 0);
      } else if (player.group.rotation.x !== 0 || player.group.rotation.z !== 0) {
        player.group.rotation.set(0, player.group.rotation.y, 0);
      }

      const resolved = resolveHorizontalCollisions(nextPx, nextPz, player.group.position.y, 0.62);
      player.group.position.x = resolved.x;
      player.group.position.z = resolved.z;

      if (moveTarget && moving) {
        const movedDist = Math.hypot(resolved.x - prevPx, resolved.z - prevPz);
        if (movedDist < spd * dt * 0.14) {
          moveTarget = null;
          targetRing.visible = false;
          moving = false;
        }
      }

      const fy = getFloorY(player.group.position.x, player.group.position.z);
      if (velY !== 0 || player.group.position.y > fy + 0.05) {
        player.group.position.y += velY * dt;
        velY -= 24 * dt;
        if (player.group.position.y <= fy) {
          player.group.position.y = fy;
          velY = 0;
        }
      } else {
        player.group.position.y += (fy - player.group.position.y) * 0.32;
      }
    } else if (curSeat) {
      player.group.position.lerp(curSeat.pos, 0.28);
      // Pure yaw seating (never uses lookAt(), preventing Euler X/Z ±PI flip that caused walking backwards!)
      player.group.rotation.set(
        0,
        Math.atan2(curSeat.look.x - curSeat.pos.x, curSeat.look.z - curSeat.pos.z),
        0
      );
    }

    // Smoothly interpolate & LOD-animate up to 100 real remote players (zero lag!)
    if (remotePlayers.size > 0) {
      const camX = player.group.position.x;
      const camZ = player.group.position.z;
      let rIdx = 0;
      for (const rp of remotePlayers.values()) {
        rIdx++;
        if (rp.world !== currentWorld || !rp.av.group.visible) continue;
        const g = rp.av.group;
        g.position.x = THREE.MathUtils.damp(g.position.x, rp.targetX, 11, dt);
        g.position.y = THREE.MathUtils.damp(g.position.y, rp.targetY, 12, dt);
        g.position.z = THREE.MathUtils.damp(g.position.z, rp.targetZ, 11, dt);
        const dAng = Math.atan2(Math.sin(rp.targetRy - g.rotation.y), Math.cos(rp.targetRy - g.rotation.y));
        g.rotation.y += dAng * Math.min(1, dt * 11);

        const distSq = (g.position.x - camX) * (g.position.x - camX) + (g.position.z - camZ) * (g.position.z - camZ);
        // Hide distant floating nameplates > 45m to save sprite overdraw at 100 players
        rp.av.nickSprite.visible = distSq < 2025;
        // Distance-based animation update cadence
        const shouldAnim = distSq < 784 || (distSq < 3600 ? (frameCount + rIdx) % 2 === 0 : (frameCount + rIdx) % 4 === 0);
        if (shouldAnim) {
          rp.av.action = rp.action;
          animAvatar(
            rp.av,
            bt,
            el + rIdx * 0.13,
            g.position.y,
            currentWorld !== 'plaza' && !rp.moving,
            rp.sitting,
            rp.moving,
            Boolean(rp.ridingVehId)
          );
        }
      }
    }

    // Throttled outbound WebSocket sync (12.5 Hz)
    if (wsConnected) {
      const nowMs = performance.now();
      if (nowMs - lastNetSendAt >= 80) {
        const px = Number(player.group.position.x.toFixed(2));
        const py = Number(player.group.position.y.toFixed(2));
        const pz = Number(player.group.position.z.toFixed(2));
        const pry = Number(player.group.rotation.y.toFixed(2));
        const activeVehId = ridingVeh ? ridingVeh.id : passengerVeh ? passengerVeh.id : '';
        const stateKey = `${currentWorld}|${px}|${py}|${pz}|${pry}|${player.action}|${moving ? 1 : 0}|${curSeat ? 1 : 0}|${activeVehId}`;
        if (stateKey !== lastSentKey || nowMs - lastNetSendAt >= 1500) {
          lastSentKey = stateKey;
          lastNetSendAt = nowMs;
          wsSend({
            type: 'player:move',
            world: currentWorld,
            x: px,
            y: py,
            z: pz,
            ry: pry,
            action: player.action,
            moving,
            sitting: Boolean(curSeat),
            ridingVehId: activeVehId || null,
          });
          if (ridingVeh && !ridingVeh.isNpcDemo) {
            wsSend({
              type: 'vehicle:update',
              id: ridingVeh.id,
              x: Number(ridingVeh.group.position.x.toFixed(2)),
              z: Number(ridingVeh.group.position.z.toFixed(2)),
              ry: Number(ridingVeh.group.rotation.y.toFixed(3)),
              driving: ridingVeh.ownerId === mySessionId ? moving : false,
            });
          }
        }
      }
    }

    // Player & NPC animations
    animAvatar(
      player,
      bt,
      el,
      curSeat ? curSeat.pos.y : player.group.position.y,
      currentWorld !== 'plaza' && !moving && velY === 0,
      !!curSeat,
      moving,
      Boolean(ridingVeh || passengerVeh)
    );

    if (currentWorld === 'plaza') {
      const pX = player.group.position.x;
      const pZ = player.group.position.z;
      for (let i = 0; i < plazaNpcs.length; i++) {
        const n = plazaNpcs[i];
        const dx = n.group.position.x - pX;
        const dz = n.group.position.z - pZ;
        if (dx * dx + dz * dz < 900 || (frameCount + i) % 2 === 0) {
          animAvatar(n, bt, el, 0, false, false, false, false);
        }
      }
      flashOverlay.style.opacity = '0';
    } else if (currentWorld === 'club1') {
      const nz = player.group.position.y > 2.8 ? '2F' : '1F';
      if (nz !== currentZone) {
        currentZone = nz;
      }
      animAvatar(dj1Av, bt, el, 1.4, true, false);
      for (let i = 0; i < club1Npcs.length; i++) {
        if ((frameCount + i) % 2 === 0) {
          const n = club1Npcs[i];
          animAvatar(n, bt, el, n.baseY, true, false);
        }
      }
      const p0 = Math.pow(Math.abs(Math.sin(bt)), 3);
      limeFlashLight1.intensity = 175 + p0 * 165;
      blueFlashLight1.intensity = 175 + Math.pow(Math.abs(Math.cos(bt)), 3) * 165;
      djSpot1.intensity = 180 + p0 * 130;
      djLedBars1.forEach((b, i) => (b.scale.y = 0.35 + Math.abs(Math.sin(el * 8 + i)) * 2.1));
      speakers1.forEach((s) => s.scale.setScalar(1 + p0 * 0.05));
    } else if (currentWorld === 'slap') {
      animAvatar(slapRefereeAv, bt * 0.4, el, 0.6, false, false, false, false);
      slapSpotLeft.intensity = 210 + Math.sin(el * 2.4) * 28;
      slapSpotRight.intensity = 210 + Math.cos(el * 2.4) * 28;

      // Update precision timing gauge needle during active turn
      if (slapMatch && slapMatch.isParticipant && slapMatch.phase === 'aiming' && slapMatch.mySide === slapMatch.turnSide) {
        slapMatch.gaugePhase += dt * slapMatch.gaugeSpeed * Math.PI;
        const posPct = (0.5 + 0.5 * Math.sin(slapMatch.gaugePhase)) * 100;
        slapGaugeNeedle.style.left = `${posPct.toFixed(1)}%`;
      }

      // Update stage fighter idle & OVER-THE-TOP 3D slap windup, flying launch, helicopter flips & floor bounce
      slapCamTrackX = 0;
      if (slapLeftAv && slapRightAv) {
        // Always reset base world transforms cleanly before applying dramatic slap offsets
        slapLeftAv.group.position.set(-1.45, 0.6, -2.5);
        slapLeftAv.group.rotation.set(0, Math.PI / 2, 0);
        slapRightAv.group.position.set(1.45, 0.6, -2.5);
        slapRightAv.group.rotation.set(0, -Math.PI / 2, 0);
        animAvatar(slapLeftAv, bt * 0.5, el, 0.6, false, false, false, false);
        animAvatar(slapRightAv, bt * 0.5, el + 1.2, 0.6, false, false, false, false);

        if (slapAnimState) {
          if (slapHitstop > 0) {
            slapHitstop = Math.max(0, slapHitstop - dt);
          } else {
            slapAnimState.t += dt;
          }
          const st = slapAnimState;
          const atk = st.attackerSide === 'left' ? slapLeftAv : slapRightAv;
          const def = st.attackerSide === 'left' ? slapRightAv : slapLeftAv;
          const dirX = st.attackerSide === 'left' ? 1 : -1;
          const defBaseX = st.attackerSide === 'left' ? 1.45 : -1.45;
          const windupEnd = 0.28;

          if (st.t < windupEnd) {
            // Dramatic full-body coil wind-up!
            const u = st.t / windupEnd;
            const e = u * u;
            atk.rig.rotation.y = -1.15 * e;
            atk.rig.rotation.z = -0.22 * e;
            atk.rightArm.rotation.set(-0.45 * e, 0, -2.35 * e);
            atk.leftArm.rotation.set(0.35 * e, 0, 0.65 * e);
            slapRefereeAv.rig.rotation.y = -dirX * 0.32 * u;
          } else {
            if (!st.impactFired) {
              st.impactFired = true;
              const isMega = st.power01 >= 0.94 || st.isKo;
              const isCrit = st.power01 >= 0.78;
              slapHitstop = isMega ? 0.12 : isCrit ? 0.095 : 0.065;
              slapCamShake = isMega ? 0.92 : isCrit ? 0.58 : 0.26 + st.power01 * 0.22;
              slapFlashAlpha = isMega ? 0.55 : isCrit ? 0.34 : 0.14;
              audio.playSlapSfx(st.power01, st.isKo);
              triggerSlapChalkBurst(defBaseX - dirX * 0.15, 2.08, -2.5, dirX, st.power01);
              showSlapImpactCallout(
                st.isKo ? `KO!! ${st.grade} -${st.damage}` : `${st.grade}! -${st.damage}`,
                st.isKo || st.grade === 'PERFECT',
                pickCrowdCheerText(st.grade, st.isKo)
              );
              slapSpotLeft.intensity = 620;
              slapSpotRight.intensity = 620;
            }

            const postDur = Math.max(0.9, st.duration - windupEnd);
            const ft = Math.min(1, (st.t - windupEnd) / postDur);
            const easeOut = 1 - Math.pow(1 - ft, 3);

            // Attacker whip follow-through + victory fist pump on huge hit
            if (st.power01 >= 0.92 || st.isKo) {
              if (ft < 0.35) {
                atk.rig.rotation.y = 1.25 * (1 - ft);
                atk.rightArm.rotation.set(-1.55, 0, -0.35);
              } else {
                const pump = Math.abs(Math.sin(ft * 14)) * 0.28;
                atk.rig.position.y = pump;
                atk.leftArm.rotation.set(-2.75, 0, 0.35);
                atk.rightArm.rotation.set(-2.75, 0, -0.35);
              }
            } else {
              atk.rig.rotation.y = 1.05 * (1 - ft * 0.78);
              atk.rightArm.rotation.set(-1.45 * (1 - ft * 0.65), 0, -0.4 + easeOut * 0.35);
            }

            // Exaggerated Defender Flying Launch, Helicopter Flips & Floor Bounce!
            const isMega = st.power01 >= 0.94 || st.isKo;
            const isCrit = st.power01 >= 0.78;
            const isGood = st.power01 >= 0.45;

            if (isMega || isCrit) {
              const launchDist = isMega ? 8.6 : 4.9;
              const peakH = isMega ? 3.25 : 2.05;
              const spins = isMega ? Math.PI * 5.0 : Math.PI * 3.0; // 2.5 or 1.5 full airborne flips!
              const flightEnd = 0.42;
              const bounce1End = 0.62;
              const bounce2End = 0.76;

              let dx = 0;
              let dy = 0;
              let spinX = 0;
              let spinY = 0;
              let flail = 0;

              if (ft < flightEnd) {
                const u = ft / flightEnd;
                dx = launchDist * 0.78 * u;
                dy = Math.sin(u * Math.PI) * peakH;
                spinX = -spins * u;
                spinY = dirX * u * 3.2;
                flail = Math.sin(ft * 44) * 1.65;
              } else {
                if (!st.bounceDustFired) {
                  st.bounceDustFired = true;
                  const landX = defBaseX + dirX * launchDist * 0.78;
                  const landFloor = Math.abs(landX) > 5.2 ? 0.15 : 0.75;
                  triggerSlapChalkBurst(landX, landFloor, -2.5, dirX, st.power01 * 0.72);
                }
                if (ft < bounce1End) {
                  const u = (ft - flightEnd) / (bounce1End - flightEnd);
                  dx = launchDist * (0.78 + 0.16 * u);
                  dy = Math.sin(u * Math.PI) * (isMega ? 0.95 : 0.55);
                  spinX = -spins - u * Math.PI * 0.6;
                  flail = Math.sin(ft * 32) * 0.9;
                } else if (ft < bounce2End) {
                  const u = (ft - bounce1End) / (bounce2End - bounce1End);
                  dx = launchDist * (0.94 + 0.06 * u);
                  dy = Math.sin(u * Math.PI) * (isMega ? 0.36 : 0.18);
                  spinX = -Math.PI * 0.5;
                } else if (st.isKo) {
                  // KO: stay sprawled flat on arena floor twitching comically!
                  dx = launchDist;
                  dy = 0;
                  spinX = -Math.PI * 0.5;
                  flail = Math.sin(ft * 40) * 0.18;
                } else {
                  // Scramble up & sprint back to the podium mark!
                  const rec = (ft - bounce2End) / (1 - bounce2End);
                  const recEase = rec * rec * (3 - 2 * rec);
                  dx = launchDist * (1 - recEase);
                  dy = Math.abs(Math.sin(rec * Math.PI * 4)) * 0.25;
                  spinX = -Math.PI * 0.5 * (1 - recEase);
                }
              }

              const worldX = defBaseX + dirX * dx;
              const floorBase = Math.abs(worldX) > 5.2 ? 0.0 : 0.6;
              def.group.position.x = worldX;
              def.group.position.y = floorBase + dy + (spinX < -1.0 ? 0.38 : 0);
              def.rig.rotation.x = spinX;
              def.rig.rotation.y = spinY;
              def.leftArm.rotation.set(-1.6 + flail, 0, 1.3);
              def.rightArm.rotation.set(-1.6 - flail, 0, -1.3);
              def.leftLeg.rotation.x = flail * 0.7;
              def.rightLeg.rotation.x = -flail * 0.7;
              slapCamTrackX = dirX * Math.min(3.4, dx * 0.38);

              // Referee freaks out, jumps & grabs head!
              const refJump = Math.sin(Math.min(1, ft * 2.2) * Math.PI) * 0.55;
              slapRefereeAv.rig.position.y = refJump;
              slapRefereeAv.rig.rotation.y = dirX * 0.85 * Math.min(1, ft * 3);
              slapRefereeAv.leftArm.rotation.set(-2.55, 0, 0.55);
              slapRefereeAv.rightArm.rotation.set(-2.55, 0, -0.55);
            } else if (isGood) {
              // Violent head snap + 2.2m stumble back with waving arms
              const wave = Math.sin(ft * Math.PI);
              const dx = wave * 2.2;
              def.group.position.x = defBaseX + dirX * dx;
              def.group.position.y = 0.6 + Math.abs(Math.sin(ft * Math.PI * 3)) * 0.24;
              def.rig.rotation.z = -wave * 0.58;
              def.rig.rotation.y = wave * 1.25;
              def.leftArm.rotation.set(-1.2, 0, 1.1 + Math.sin(ft * 28) * 0.6);
              def.rightArm.rotation.set(-1.2, 0, -1.1 - Math.sin(ft * 28) * 0.6);
              slapCamTrackX = dirX * dx * 0.25;
              slapRefereeAv.rig.rotation.y = dirX * 0.48 * wave;
            } else {
              // Weak hit: comic stagger & wobble
              const snap = Math.sin(Math.min(1, ft * 2.0) * Math.PI);
              def.group.position.x = defBaseX + dirX * snap * 0.62;
              def.rig.rotation.z = -snap * 0.35 + Math.sin(ft * 24) * 0.14 * (1 - ft);
              def.rig.rotation.y = snap * 0.75;
              slapRefereeAv.rig.rotation.y = dirX * 0.28 * (1 - ft);
            }

            if (st.t >= st.duration && !st.isKo) {
              slapAnimState = null;
            }
          }
        }
      }

      // Update chalk dust & gold shockwave particles
      for (let i = 0; i < slapChalkPool.length; i++) {
        const pt = slapChalkPool[i];
        if (pt.life <= 0) continue;
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.mesh.visible = false;
          continue;
        }
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.vx *= Math.max(0, 1 - dt * 2.1);
        pt.vz *= Math.max(0, 1 - dt * 2.1);
        pt.vy += 0.45 * dt;
        const ratio = pt.life / pt.maxLife;
        pt.mesh.scale.addScalar(dt * 1.45);
        (pt.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.86;
      }
      if (slapFlashAlpha > 0.005) {
        slapFlashAlpha = Math.max(0, slapFlashAlpha - dt * 2.6);
        flashOverlay.style.background =
          'radial-gradient(circle, rgba(255,248,210,0.95), rgba(245,158,11,0.45))';
        flashOverlay.style.opacity = slapFlashAlpha.toFixed(3);
      } else {
        flashOverlay.style.opacity = '0';
      }
    } else if (currentWorld === 'arm') {
      animAvatar(armRefereeAv, bt * 0.45, el, 0.78, false, false, false, false);
      const isActiveArm = Boolean(armMatch && armMatch.phase === 'active');
      armRig.spotLeft.intensity = (isActiveArm ? 255 : 205) + Math.sin(el * (isActiveArm ? 5.2 : 2.2)) * 32;
      armRig.spotRight.intensity = (isActiveArm ? 255 : 205) + Math.cos(el * (isActiveArm ? 5.2 : 2.2)) * 32;

      // Local NPC Arm Wrestling Match Simulation (Countdown -> Active Tug-of-War & AI Power Bursts -> Pin/Timeout)
      if (armMatch && armMatch.mode === 'npc' && armMatch.phase !== 'finished') {
        if (armMatch.phase === 'countdown') {
          armMatch.countdownSec -= dt;
          if (armMatch.countdownSec <= 0) {
            armMatch.phase = 'active';
            armMatch.countdownSec = 0;
            showArmCallout(formatPromptForDevice('GO!! SPACE 키를 빠르게 연타하세요!'), true, 1200);
            audio.playSfx(580, 920, 0.18);
            audio.nudgeModeChange();
          }
          syncArmMatchHud();
        } else if (armMatch.phase === 'active' && armMatch.npcTier) {
          const spec = armMatch.npcTier;
          armMatch.timeLeftSec = Math.max(0, armMatch.timeLeftSec - dt);
          // Organic surging NPC push resistance
          const rhythm = 0.86 + Math.sin(el * 3.8) * 0.14 + Math.cos(el * 7.3) * 0.08;
          armMatch.balance = Math.max(-100, Math.min(100, armMatch.balance - spec.pushPerSec * rhythm * dt));
          armMatch.rightFever = Math.min(100, armMatch.rightFever + (100 / Math.max(1.5, spec.burstIntervalSec)) * dt);

          armMatch.npcBurstCd = (armMatch.npcBurstCd ?? spec.burstIntervalSec) - dt;
          if (armMatch.npcBurstCd <= 0) {
            armMatch.npcBurstCd = spec.burstIntervalSec * (0.85 + Math.random() * 0.35);
            armMatch.rightFever = 0;
            armMatch.balance = Math.max(-100, armMatch.balance - spec.burstPower);
            armRig.triggerPowerBurst(-1, 1.05);
            armCamShake = 0.15;
            armFlashAlpha = 0.28;
            audio.playArmBurstSfx();
            showArmCallout(`${spec.name} 기합 돌진!!`, false, 950);
          }

          if (armMatch.balance <= -100) {
            finishNpcArmMatch('right', 'pin');
          } else if (armMatch.timeLeftSec <= 0) {
            finishNpcArmMatch(armMatch.balance >= 0 ? 'left' : 'right', 'timeout');
          } else if (frameCount % 3 === 0) {
            syncArmMatchHud();
          }
        }
      } else if (armMatch && armMatch.mode === 'pvp' && armMatch.phase === 'countdown') {
        armMatch.countdownSec = Math.max(0, armMatch.countdownSec - dt);
        if (frameCount % 5 === 0) syncArmMatchHud();
      }

      const bal = armMatch ? armMatch.balance : 0;
      const tension01 = isActiveArm ? 0.35 + (1 - Math.abs(bal) / 100) * 0.65 : 0;
      armRig.setArmState(bal, tension01, isActiveArm, dt);
      armRig.updateSparks(dt);

      // Animate Arm Wrestling match avatars leaning into the grip!
      if (armLeftAv && armRightAv) {
        armLeftAv.group.position.set(-1.35, 0.78, -2.5);
        armLeftAv.group.rotation.set(0, Math.PI / 2, 0);
        armRightAv.group.position.set(1.35, 0.78, -2.5);
        armRightAv.group.rotation.set(0, -Math.PI / 2, 0);
        animAvatar(armLeftAv, bt * 0.5, el, 0.78, false, false, false, false);
        animAvatar(armRightAv, bt * 0.5, el + 1.1, 0.78, false, false, false, false);

        const norm = bal / 100; // -1..+1
        const shake = isActiveArm ? Math.sin(el * 36) * 0.045 : 0;
        if (armMatch?.phase === 'finished') {
          const leftWon = armMatch.winnerSide === 'left';
          const winAv = leftWon ? armLeftAv : armRightAv;
          const loseAv = leftWon ? armRightAv : armLeftAv;
          winAv.rig.position.y = Math.abs(Math.sin(el * 10)) * 0.24;
          winAv.leftArm.rotation.set(-2.7, 0, 0.32);
          winAv.rightArm.rotation.set(-2.7, 0, -0.32);
          loseAv.rig.rotation.x = 0.28;
          loseAv.leftArm.rotation.set(0.35, 0, 0.25);
          loseAv.rightArm.rotation.set(0.35, 0, -0.25);
        } else {
          // Both players lean over the table with locked right arm raised forward!
          armLeftAv.rig.rotation.x = 0.2 + norm * 0.14 + shake;
          armLeftAv.rig.rotation.z = -norm * 0.14;
          armLeftAv.rightArm.rotation.set(-1.28, 0, -0.18 - norm * 0.35);
          armLeftAv.leftArm.rotation.set(-0.62, 0, 0.45);

          armRightAv.rig.rotation.x = 0.2 - norm * 0.14 - shake;
          armRightAv.rig.rotation.z = norm * 0.14;
          armRightAv.rightArm.rotation.set(-1.28, 0, -0.18 + norm * 0.35);
          armRightAv.leftArm.rotation.set(-0.62, 0, 0.45);
        }
        armRefereeAv.rig.rotation.y = norm * 0.45;
      }

      if (armFlashAlpha > 0.005) {
        armFlashAlpha = Math.max(0, armFlashAlpha - dt * 2.5);
        flashOverlay.style.background =
          'radial-gradient(circle, rgba(254,240,138,0.9), rgba(245,158,11,0.4))';
        flashOverlay.style.opacity = armFlashAlpha.toFixed(3);
      } else {
        flashOverlay.style.opacity = '0';
      }
    } else {
      animAvatar(dj2Av, bt, el, 1.2, true, false);
      for (let i = 0; i < club2Npcs.length; i++) {
        if ((frameCount + i) % 2 === 0) {
          const n = club2Npcs[i];
          animAvatar(n, bt, el, n.baseY, true, false);
        }
      }
      led2Cube.rotation.y += dt * 0.45;
      goldLight2.intensity = 190 + Math.abs(Math.sin(bt)) * 130;
      limeFlashLight2.intensity = 180 + Math.abs(Math.cos(bt)) * 140;
    }

    // 60s Champagne Girl Show
    if (champagneShow?.active && champagneShow.club === currentWorld) {
      const rem = champagneShow.endTime - Date.now();
      if (rem <= 0) {
        stopChampagneShow();
        showToast('VIP 샴페인 쇼가 종료되었습니다! (테이블은 계속 점유 가능)');
      } else {
        const pkg = champagneShow.pkg;
        const flashVal = Math.pow(Math.max(0, Math.sin(el * (16 + pkg.intensity * 10))), 6);
        if (currentWorld === 'club1') strobeLight1.intensity = flashVal * 460 * pkg.intensity;
        else strobeLight2.intensity = flashVal * 460 * pkg.intensity;

        champagneShow.spotLight.intensity = 220 + Math.sin(el * 18) * 140 * pkg.intensity;
        flashOverlay.style.background = `radial-gradient(circle, rgba(255,250,230,${0.26 * pkg.intensity}), rgba(255,205,102,${0.18 * pkg.intensity}))`;
        flashOverlay.style.opacity = String(flashVal * 0.55 * pkg.intensity);

        champagneShow.girls.forEach((g, idx) => {
          if (!g.arrived && g.wpIdx < g.path.length) {
            const wp = g.path[g.wpIdx];
            const dx = wp.x - g.av.group.position.x;
            const dz = wp.z - g.av.group.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.45) {
              g.wpIdx++;
              if (g.wpIdx >= g.path.length) g.arrived = true;
            } else {
              const spd = 7.4;
              g.av.group.position.x += (dx / dist) * spd * dt;
              g.av.group.position.z += (dz / dist) * spd * dt;
              g.av.group.position.y = calcClubFloorY(champagneShow!.club, g.av.group.position.x, g.av.group.position.z);
              g.av.group.rotation.set(0, Math.atan2(dx, dz), 0);
              animAvatar(g.av, bt, el, g.av.group.position.y, false, false, true);
            }
          } else {
            const tb = champagneShow!.table;
            const ang = g.angleOff + el * (1.1 + pkg.intensity * 0.5);
            g.av.group.position.x = tb.x + Math.cos(ang) * 2.55;
            g.av.group.position.z = tb.z + Math.sin(ang) * 2.55;
            g.av.group.position.y = tb.y;
            g.av.group.rotation.set(
              0,
              Math.atan2(tb.x - g.av.group.position.x, tb.z - g.av.group.position.z),
              0
            );
            animAvatar(g.av, bt * 1.1, el + idx, tb.y, true, false, false);
          }
          g.spark.scale.setScalar(0.8 + Math.abs(Math.sin(el * 18 + idx)) * 0.8);
          g.spark.rotation.y += dt * 10;
        });
      }
    } else if (currentWorld !== 'slap' && currentWorld !== 'arm') {
      strobeLight1.intensity = 0;
      strobeLight2.intensity = 0;
      flashOverlay.style.opacity = '0';
    }

    // Camera follow (Lakeside Fishing Camera, Slap/Arm Broadcast Camera, 1P, or 3P Orbit)
    if (isFishingMode && currentWorld === 'plaza') {
      const damp = 1 - Math.exp(-6.5 * dt);
      const targetCamX = FISH_STAND_POS.x + 5.2;
      const targetCamY = 5.4;
      const targetCamZ = FISH_STAND_POS.z - 5.6;
      camera.position.x += (targetCamX - camera.position.x) * damp;
      camera.position.y += (targetCamY - camera.position.y) * damp;
      camera.position.z += (targetCamZ - camera.position.z) * damp;
      controls.target.x += (FISH_LAKE_POS.x - controls.target.x) * damp;
      controls.target.y += (0.85 - controls.target.y) * damp;
      controls.target.z += (FISH_LAKE_POS.z - 2.6 - controls.target.z) * damp;
      camera.lookAt(controls.target);
    } else if (currentWorld === 'slap' && slapMatch?.isParticipant) {
      const damp = 1 - Math.exp(-7.5 * dt);
      const sx = slapCamShake > 0.005 ? (Math.random() - 0.5) * slapCamShake : 0;
      const sy = slapCamShake > 0.005 ? (Math.random() - 0.5) * slapCamShake : 0;
      slapCamShake = Math.max(0, slapCamShake - dt * 1.8);
      const targetCamX = slapCamTrackX * 0.55;
      const targetCamZ = Math.abs(slapCamTrackX) > 1.2 ? 4.9 : 3.55;
      camera.position.x += (targetCamX + sx - camera.position.x) * damp;
      camera.position.y += (2.95 + sy - camera.position.y) * damp;
      camera.position.z += (targetCamZ - camera.position.z) * damp;
      controls.target.x += (slapCamTrackX - controls.target.x) * damp;
      controls.target.y += (1.92 - controls.target.y) * damp;
      controls.target.z += (-2.5 - controls.target.z) * damp;
      camera.lookAt(controls.target);
    } else if (currentWorld === 'arm' && armMatch?.isParticipant) {
      const damp = 1 - Math.exp(-7.5 * dt);
      const sx = armCamShake > 0.005 ? (Math.random() - 0.5) * armCamShake : 0;
      const sy = armCamShake > 0.005 ? (Math.random() - 0.5) * armCamShake : 0;
      armCamShake = Math.max(0, armCamShake - dt * 1.6);
      const balShift = (armMatch.balance / 100) * 0.45;
      camera.position.x += (balShift + sx - camera.position.x) * damp;
      camera.position.y += (3.2 + sy - camera.position.y) * damp;
      camera.position.z += (2.95 - camera.position.z) * damp;
      controls.target.x += (balShift * 0.5 - controls.target.x) * damp;
      controls.target.y += (1.92 - controls.target.y) * damp;
      controls.target.z += (-2.5 - controls.target.z) * damp;
      camera.lookAt(controls.target);
    } else if (isFirstPerson) {
      camera.position.set(player.group.position.x, player.group.position.y + 1.98, player.group.position.z);
      tmpEuler.set(fpPitch, fpYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(tmpEuler);
      fpArmsGroup.position.y = Math.sin(bt * 2) * (moving ? 0.025 : 0.012);
    } else {
      tmpPos.set(player.group.position.x, player.group.position.y + 1.5, player.group.position.z);
      tmpDir.copy(tmpPos).sub(controls.target);
      controls.target.add(tmpDir);
      camera.position.add(tmpDir);
      controls.update();
      applyCameraDistanceAndBounds();
    }

    if (currentWorld === 'club1' || currentWorld === 'club2') {
      updateFloor2Transparency();
    }
    if (frameCount % 2 === 0 && !isFishingMode) checkInteract();
    renderer.render(scene, camera);
    scheduleNext();
  }

  addEv(window, 'resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (cameraMode === 'shop') applySplitCenterCam(false);
    else if (cameraMode === 'garage') applySplitCenterCam(true);
  });

  syncVillageUI(currentVillage);
  animate();

  // Full cleanup on React unmount
  return () => {
    disposed = true;
    clearPhoneAuthSession();
    if (cloudSyncTimer !== null) {
      window.clearTimeout(cloudSyncTimer);
      cloudSyncTimer = null;
    }
    if (cloudFriendsTimer !== null) {
      window.clearTimeout(cloudFriendsTimer);
      cloudFriendsTimer = null;
    }
    if (coinDirtyTicks > 0) {
      saveCoinWallets();
      coinDirtyTicks = 0;
    }
    if (cloudWalletPassiveSec > 0 && firebaseUserUid && isMember && myProfile) {
      void flushCloudAccountSync();
    }
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(softTimerId);
    if (wsReconnectTmo) window.clearTimeout(wsReconnectTmo);
    if (ws) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      ws = null;
    }
    clearStageFighters();
    slapRefereeAv.group.parent?.remove(slapRefereeAv.group);
    disposeAvatar(slapRefereeAv);
    clearArmMatchFighters();
    armRefereeAv.group.parent?.remove(armRefereeAv.group);
    disposeAvatar(armRefereeAv);
    for (const rp of remotePlayers.values()) {
      rp.av.group.parent?.remove(rp.av.group);
      disposeAvatar(rp.av);
    }
    remotePlayers.clear();
    remoteVehicles.clear();
    intervals.forEach((id) => window.clearInterval(id));
    timeouts.forEach((id) => window.clearTimeout(id));
    cleanups.forEach((fn) => fn());
    audio.stop();
    controls.dispose();
    envTex.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === canvasMount) {
      canvasMount.removeChild(renderer.domElement);
    }
  };
}
