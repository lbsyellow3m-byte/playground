import * as THREE from 'three';
import { createFloorTex, createSignMesh } from './textures';
import {
  ARM_ARENA_POS,
  ARM_ARENA_RING_POS,
  FLOOR2_Y,
  getVillageConfig,
  type BenchInfo,
  type ClubTableInfo,
  type ColliderShape,
  type VehicleInfo,
  type VillageId,
} from './types';
import { buildPremiumVehicle } from './vehicles';
import { buildAllAdBoards, type AdSlideConfig, type AdSlotMeta } from './adBoards';
import { buildFishingLakeArea, type FishingVisualRig } from './fishingWorld';
import { buildArmArenaInterior, type ArmArenaRig } from './armWorld';
import { createVillageBackdrops } from './villageBackdrops';

export interface SlapChalkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface WorldHandles {
  plazaGroup: THREE.Group;
  club1Group: THREE.Group;
  club2Group: THREE.Group;
  shopGroup: THREE.Group;
  garageGroup: THREE.Group;
  slapGroup: THREE.Group;
  armGroup: THREE.Group;
  garagePreviewHolder: THREE.Group;
  plazaWalkables: THREE.Object3D[];
  club1Walkables: THREE.Object3D[];
  club2Walkables: THREE.Object3D[];
  slapWalkables: THREE.Object3D[];
  armWalkables: THREE.Object3D[];
  plazaColliders: ColliderShape[];
  club1Colliders: ColliderShape[];
  club2Colliders: ColliderShape[];
  slapColliders: ColliderShape[];
  armColliders: ColliderShape[];
  plazaBenches: BenchInfo[];
  plazaVehicles: VehicleInfo[];
  club1Tables: ClubTableInfo[];
  club2Tables: ClubTableInfo[];
  villageLampLights: THREE.PointLight[];
  villageLampBulbs: THREE.Mesh[];
  villageLampHalos: THREE.Sprite[];
  cloudsGroup: THREE.Group;
  fountainWater: THREE.Mesh;
  club1Floor2Mat: THREE.MeshLambertMaterial;
  club1RailMat: THREE.MeshLambertMaterial;
  club2Floor2Mat: THREE.MeshLambertMaterial;
  limeFlashLight1: THREE.PointLight;
  blueFlashLight1: THREE.PointLight;
  djSpot1: THREE.PointLight;
  strobeLight1: THREE.PointLight;
  djLedBars1: THREE.Mesh[];
  speakers1: THREE.Mesh[];
  updateLed1: (msg: string, author?: string, col?: string) => void;
  goldLight2: THREE.PointLight;
  limeFlashLight2: THREE.PointLight;
  strobeLight2: THREE.PointLight;
  led2Cube: THREE.Group;
  updateLed2: (msg: string, author?: string, col?: string) => void;
  updateRankingBoard: (topSlap: string, topActivity: string, topPop: string) => void;
  slapSpotLeft: THREE.PointLight;
  slapSpotRight: THREE.PointLight;
  slapChalkPool: SlapChalkParticle[];
  triggerSlapChalkBurst: (x: number, y: number, z: number, dirX: number, power01: number) => void;
  updateAdBoards: (elapsedSec: number, dt: number) => void;
  updateAdCampaigns: (slides: AdSlideConfig[]) => void;
  setSlotAd: (slotId: string, slide: AdSlideConfig | null) => void;
  adSlots: AdSlotMeta[];
  applyVillageTheme: (village: VillageId) => void;
  updateVillageWeather: (elapsedSec: number, dt: number) => void;
  fishingRig: FishingVisualRig;
  armRig: ArmArenaRig;
}

function addRing(p: THREE.Group, x: number, z: number, col: number) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.52, 32),
    new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.06, z);
  p.add(m);
}

function addExit(
  p: THREE.Group,
  x: number,
  z: number,
  maxAniso: number,
  exitSignUpdaters?: Array<(villageName: string) => void>
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const f = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 4.9, 0.55),
    new THREE.MeshLambertMaterial({ color: 0x45b87b })
  );
  f.position.y = 2.45;
  g.add(f);
  const inn = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 4.2),
    new THREE.MeshBasicMaterial({ color: 0x162b22 })
  );
  inn.rotation.y = Math.PI;
  inn.position.set(0, 2.2, -0.3);
  g.add(inn);
  const sg = createSignMesh(4.8, 1.5, 'EXIT · 런던 빌리지 광장', 'E 키로 나가기', '#45b87b', '#fff9ec', maxAniso);
  sg.rotation.y = Math.PI;
  sg.position.set(0, 5.8, -0.22);
  g.add(sg);
  if (exitSignUpdaters) {
    exitSignUpdaters.push((villageName: string) => {
      const next = createSignMesh(4.8, 1.5, `EXIT · ${villageName} 광장`, 'E 키로 나가기', '#45b87b', '#fff9ec', maxAniso);
      const oldMat = sg.material as THREE.MeshBasicMaterial;
      const newMat = next.material as THREE.MeshBasicMaterial;
      if (oldMat.map) oldMat.map.dispose();
      oldMat.map = newMat.map;
      oldMat.needsUpdate = true;
      next.geometry.dispose();
      newMat.dispose();
    });
  }
  p.add(g);
  addRing(p, x, z - 2.2, 0x45b87b);
}

function mkTableSign(lbl: string, col = '#f2a93b', maxAniso = 8) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  );
  sp.scale.set(2.45, 0.62, 1);
  sp.position.set(0, 2.1, 0);
  const upd = (t: string, hi = false) => {
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = hi ? 'rgba(255, 114, 148, 0.96)' : 'rgba(255, 250, 236, 0.94)';
    ctx.beginPath();
    ctx.roundRect(22, 18, 468, 92, 36);
    ctx.fill();
    ctx.strokeStyle = hi ? '#ffe082' : '#d8c5a0';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = hi ? '#ffffff' : col;
    ctx.font = '800 34px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, 256, 66);
    tex.needsUpdate = true;
  };
  upd(lbl, false);
  return { sprite: sp, updateSign: upd };
}

export function buildAllWorlds(scene: THREE.Scene, maxAniso: number): WorldHandles {
  const plazaGroup = new THREE.Group();
  const club1Group = new THREE.Group();
  const club2Group = new THREE.Group();
  const shopGroup = new THREE.Group();
  const garageGroup = new THREE.Group();
  const slapGroup = new THREE.Group();
  const armGroup = new THREE.Group();
  club1Group.visible = club2Group.visible = shopGroup.visible = garageGroup.visible = slapGroup.visible = armGroup.visible = false;
  scene.add(plazaGroup, club1Group, club2Group, shopGroup, garageGroup, slapGroup, armGroup);

  const plazaWalkables: THREE.Object3D[] = [];
  const club1Walkables: THREE.Object3D[] = [];
  const club2Walkables: THREE.Object3D[] = [];
  const slapWalkables: THREE.Object3D[] = [];
  const armWalkables: THREE.Object3D[] = [];
  const plazaColliders: ColliderShape[] = [];
  const club1Colliders: ColliderShape[] = [];
  const club2Colliders: ColliderShape[] = [];
  const slapColliders: ColliderShape[] = [];
  const armColliders: ColliderShape[] = [];
  const plazaBenches: BenchInfo[] = [];
  const plazaVehicles: VehicleInfo[] = [];
  const club1Tables: ClubTableInfo[] = [];
  const club2Tables: ClubTableInfo[] = [];
  const villageLampLights: THREE.PointLight[] = [];
  const villageLampBulbs: THREE.Mesh[] = [];
  const villageLampHalos: THREE.Sprite[] = [];

  // ==========================================
  // 1. MULTI-VILLAGE PLAZA (320x320 · LONDON, SEOUL, TOKYO & ZERMATT THEMES)
  // ==========================================
  let activeVillageTheme: VillageId = 'london';
  const londonThemeGroup = new THREE.Group();
  const seoulThemeGroup = new THREE.Group();
  const tokyoThemeGroup = new THREE.Group();
  const zermattThemeGroup = new THREE.Group();
  seoulThemeGroup.visible = false;
  tokyoThemeGroup.visible = false;
  zermattThemeGroup.visible = false;
  plazaGroup.add(londonThemeGroup, seoulThemeGroup, tokyoThemeGroup, zermattThemeGroup);
  const exitSignUpdaters: Array<(villageName: string) => void> = [];
  const buildingThemeSwappers: Array<(v: VillageId) => void> = [];

  // Shimmering ocean / Han River / Tokyo Bay / Alpine Glacier rim outside the plaza
  const oceanMat = new THREE.MeshLambertMaterial({ color: 0x12c2e9 });
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), oceanMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.y = -0.9;
  plazaGroup.add(oceanMesh);

  // Sandy beach rim (London) / Han River granite (Seoul) / Odaiba stone (Tokyo) / Snow bank (Zermatt)
  const beachMat = new THREE.MeshLambertMaterial({ color: 0xffd97d });
  const beachBase = new THREE.Mesh(new THREE.BoxGeometry(348, 0.85, 348), beachMat);
  beachBase.position.y = -0.48;
  plazaGroup.add(beachBase);

  // Lush meadow grass (London) / Cherry-blossom grass (Seoul) / Sakura turf (Tokyo) / Alpine powder snow (Zermatt)
  const londonGrassTex = createFloorTex('ac_grass', 42, maxAniso);
  const seoulGrassTex = createFloorTex('seoul_grass', 42, maxAniso);
  const tokyoGrassTex = createFloorTex('tokyo_grass', 42, maxAniso);
  const zermattSnowTex = createFloorTex('zermatt_snow', 38, maxAniso);
  const plazaFloorMat = new THREE.MeshLambertMaterial({ map: londonGrassTex });
  const plazaFloor = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), plazaFloorMat);
  plazaFloor.rotation.x = -Math.PI / 2;
  plazaGroup.add(plazaFloor);
  plazaWalkables.push(plazaFloor);

  // Warm terracotta bricks (London) / Gwanghwamun granite (Seoul) / Shibuya slate (Tokyo) / Snow-dusted Alpine cobbles (Zermatt)
  const cobbleTexPlaza = createFloorTex('ac_cobble', 18, maxAniso);
  const seoulCobbleTex = createFloorTex('seoul_cobble', 18, maxAniso);
  const tokyoCobbleTex = createFloorTex('tokyo_cobble', 18, maxAniso);
  const zermattCobbleTex = createFloorTex('zermatt_cobble', 18, maxAniso);
  const cobbleMat = new THREE.MeshLambertMaterial({
    map: cobbleTexPlaza,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Grand central oval/square town court in front of the 5 village buildings
  const centerCourt = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 0.06, 36), cobbleMat);
  centerCourt.position.set(0, 0.01, 4);
  plazaGroup.add(centerCourt);

  const frontWalk = new THREE.Mesh(new THREE.PlaneGeometry(156, 22), cobbleMat);
  frontWalk.rotation.x = -Math.PI / 2;
  frontWalk.position.set(-4, 0.03, -18);
  plazaGroup.add(frontWalk);

  const aveNS = new THREE.Mesh(new THREE.PlaneGeometry(22, 290), cobbleMat);
  aveNS.rotation.x = -Math.PI / 2;
  aveNS.position.set(0, 0.025, 10);
  plazaGroup.add(aveNS);

  const aveEW = new THREE.Mesh(new THREE.PlaneGeometry(290, 22), cobbleMat);
  aveEW.rotation.x = -Math.PI / 2;
  aveEW.position.set(0, 0.028, 16);
  plazaGroup.add(aveEW);

  // Cute Multi-Village Building Builder (London Cottage vs Seoul Hanok vs Tokyo Machiya vs Zermatt Swiss Chalet!)
  function createVillageBuilding(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    title: string,
    sub: string,
    seoulSub: string,
    tokyoSub: string,
    zermattSub: string,
    accHex: string,
    wallHex: number,
    roofHex: number,
    awningHex: number,
    seoulAccentHex = 0xc93b3b,
    tokyoAccentHex = 0xdc2626,
    rotY = 0
  ) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    if (rotY !== 0) g.rotation.y = rotY;

    const wallMat = new THREE.MeshLambertMaterial({ color: wallHex });
    const stoneBaseMat = new THREE.MeshLambertMaterial({ color: 0xf0d8a8 });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x8c552b });
    const roofMat = new THREE.MeshLambertMaterial({ color: roofHex });
    const awningMat = new THREE.MeshLambertMaterial({ color: awningHex });
    const creamMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
    const winGlow = new THREE.MeshBasicMaterial({ color: 0xffe875 });

    // Grounded soft shadow pad under building (zero runtime shadowMap cost)
    const bShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(w + 4.0, d + 4.0),
      new THREE.MeshBasicMaterial({ color: 0x3b4a33, transparent: true, opacity: 0.22, depthWrite: false })
    );
    bShadow.rotation.x = -Math.PI / 2;
    bShadow.position.y = 0.04;
    g.add(bShadow);

    // Stone foundation + cozy stucco/Hanji walls + timber corner pillars
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 1.3, d + 1.0), stoneBaseMat);
    foundation.position.y = 0.65;
    g.add(foundation);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h / 2 + 0.6;
    g.add(body);

    [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [-w / 2, d / 2],
      [w / 2, d / 2],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, h + 1.0, 12), woodMat);
      post.position.set(px, (h + 1.0) / 2, pz);
      g.add(post);
    });

    // ---- LONDON COTTAGE ROOF & SIGNBOARD ----
    const londonParts = new THREE.Group();
    const roofHeight = 5.4;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.78, roofHeight, 4),
      roofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    roof.position.y = h + 0.6 + roofHeight / 2 - 0.3;
    londonParts.add(roof);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.4, 1.8), new THREE.MeshLambertMaterial({ color: 0xc97b63 }));
    chimney.position.set(w * 0.28, h + 3.2, -d * 0.12);
    londonParts.add(chimney);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.32, 2.8), awningMat);
    awning.position.set(0, 5.2, d / 2 + 1.25);
    awning.rotation.x = 0.26;
    londonParts.add(awning);

    const sgLondon = createSignMesh(Math.min(w - 2.5, 11.4), 2.75, title, sub, accHex, '#fffaf0', maxAniso);
    sgLondon.position.set(0, h - 1.6, d / 2 + 0.35);
    londonParts.add(sgLondon);
    g.add(londonParts);

    // ---- SEOUL HANOK KIWA ROOF, DANCHEONG EAVES & CHEONGSACHORONG LANTERNS ----
    const seoulParts = new THREE.Group();
    seoulParts.visible = false;
    const kiwaDark = new THREE.MeshLambertMaterial({ color: 0x2c3645 });
    const kiwaRidge = new THREE.MeshLambertMaterial({ color: 0x1c232e });
    const dancheongJade = new THREE.MeshLambertMaterial({ color: 0x1fa37b });
    const dancheongRed = new THREE.MeshLambertMaterial({ color: seoulAccentHex });
    const goldTrimMat = new THREE.MeshLambertMaterial({ color: 0xf6c453 });

    // Dancheong wooden beam frieze directly beneath Hanok eaves
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 0.75, d + 1.6), dancheongJade);
    frieze.position.y = h + 0.75;
    seoulParts.add(frieze);
    const friezeRed = new THREE.Mesh(new THREE.BoxGeometry(w + 1.9, 0.28, d + 1.9), dancheongRed);
    friezeRed.position.y = h + 0.42;
    seoulParts.add(friezeRed);

    // Sweeping wide Hanok Kiwa lower eave slab + stepped hipped tile roof + curved roof ridge (용마루)
    const lowerEave = new THREE.Mesh(new THREE.BoxGeometry(w + 4.4, 0.55, d + 4.4), kiwaDark);
    lowerEave.position.y = h + 1.3;
    seoulParts.add(lowerEave);

    // Upturned Hanok corner eave tips (추녀)
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([cx, cz]) => {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 2.2), kiwaRidge);
      tip.position.set(cx * (w / 2 + 2.0), h + 1.72, cz * (d / 2 + 2.0));
      tip.rotation.z = cx * 0.28;
      tip.rotation.x = -cz * 0.28;
      seoulParts.add(tip);
    });

    const kiwaSlope = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(w, d) * 0.28, Math.max(w, d) * 0.78, 4.1, 4), kiwaDark);
    kiwaSlope.rotation.y = Math.PI / 4;
    kiwaSlope.scale.set((w + 2.2) / Math.max(w, d), 1, (d + 2.2) / Math.max(w, d));
    kiwaSlope.position.y = h + 3.45;
    seoulParts.add(kiwaSlope);

    const ridgeBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.65, 0.9), kiwaRidge);
    ridgeBar.position.y = h + 5.6;
    seoulParts.add(ridgeBar);
    [-w * 0.36, w * 0.36].forEach((rx) => {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), goldTrimMat);
      finial.position.set(rx, h + 5.95, 0);
      seoulParts.add(finial);
    });

    // Mini Hanok Kiwa porch overhang above doorway
    const porchEave = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.42, 2.7), kiwaDark);
    porchEave.position.set(0, 5.3, d / 2 + 1.25);
    porchEave.rotation.x = 0.22;
    seoulParts.add(porchEave);
    const porchBeam = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.24, 2.5), dancheongRed);
    porchBeam.position.set(0, 5.02, d / 2 + 1.2);
    seoulParts.add(porchBeam);

    // Glowing red-and-blue Cheongsachorong lanterns flanking the doorway
    const redGlow = new THREE.MeshBasicMaterial({ color: 0xff5a6e });
    const blueGlow = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    [-3.1, 3.1].forEach((lx) => {
      const topHalf = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.55, 10), redGlow);
      topHalf.position.set(lx, 4.35, d / 2 + 1.65);
      seoulParts.add(topHalf);
      const botHalf = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.55, 10), blueGlow);
      botHalf.position.set(lx, 3.82, d / 2 + 1.65);
      seoulParts.add(botHalf);
      const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.28, 10), kiwaRidge);
      lCap.position.set(lx, 4.74, d / 2 + 1.65);
      seoulParts.add(lCap);
    });

    // Seoul-styled crisp dark-navy & gold signboard
    const sgSeoul = createSignMesh(Math.min(w - 2.5, 11.4), 2.75, title, seoulSub, '#ffd166', '#162133', maxAniso);
    sgSeoul.position.set(0, h - 1.6, d / 2 + 0.35);
    seoulParts.add(sgSeoul);
    g.add(seoulParts);

    // ---- TOKYO MACHIYA KAWARA ROOF, VERMILION BEAMS & CHOCHIN PAPER LANTERNS ----
    const tokyoParts = new THREE.Group();
    tokyoParts.visible = false;
    const kawaraMat = new THREE.MeshLambertMaterial({ color: 0x202532 });
    const kawaraDark = new THREE.MeshLambertMaterial({ color: 0x151822 });
    const vermilionMat = new THREE.MeshLambertMaterial({ color: tokyoAccentHex });
    const cedarMat = new THREE.MeshLambertMaterial({ color: 0x5c3622 });
    const goldAccentMat = new THREE.MeshLambertMaterial({ color: 0xfbbf24 });

    // Wooden koushi frieze & vermilion beam beneath Machiya roof
    const tkFrieze = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.72, d + 1.4), cedarMat);
    tkFrieze.position.y = h + 0.7;
    tokyoParts.add(tkFrieze);
    const tkVermBar = new THREE.Mesh(new THREE.BoxGeometry(w + 1.9, 0.3, d + 1.9), vermilionMat);
    tkVermBar.position.y = h + 0.36;
    tokyoParts.add(tkVermBar);

    // Wide tiered Japanese Kawara eave + steep gabled hip roof + ornamental red-gold ridge (大棟)
    const tkEave = new THREE.Mesh(new THREE.BoxGeometry(w + 4.8, 0.52, d + 4.8), kawaraMat);
    tkEave.position.y = h + 1.24;
    tokyoParts.add(tkEave);
    const tkSlope = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(w, d) * 0.24, Math.max(w, d) * 0.8, 4.3, 4),
      kawaraMat
    );
    tkSlope.rotation.y = Math.PI / 4;
    tkSlope.scale.set((w + 2.4) / Math.max(w, d), 1, (d + 2.4) / Math.max(w, d));
    tkSlope.position.y = h + 3.5;
    tokyoParts.add(tkSlope);

    const tkRidge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.7, 0.95), kawaraDark);
    tkRidge.position.y = h + 5.75;
    tokyoParts.add(tkRidge);
    const tkRidgeTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.22, 1.05), vermilionMat);
    tkRidgeTrim.position.y = h + 5.38;
    tokyoParts.add(tkRidgeTrim);
    [-w * 0.39, w * 0.39].forEach((rx) => {
      const shachihoko = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.05, 8), goldAccentMat);
      shachihoko.position.set(rx, h + 6.3, 0);
      tokyoParts.add(shachihoko);
    });

    // Japanese wooden porch awning with vermilion trim & noren curtain bar
    const tkPorchRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.36, 2.8), kawaraMat);
    tkPorchRoof.position.set(0, 5.35, d / 2 + 1.3);
    tkPorchRoof.rotation.x = 0.24;
    tokyoParts.add(tkPorchRoof);
    const tkNoren = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.78, 0.14), vermilionMat);
    tkNoren.position.set(0, 4.55, d / 2 + 1.55);
    tokyoParts.add(tkNoren);

    // Flanking glowing crimson Chochin paper lanterns (提灯)
    const chochinGlow = new THREE.MeshBasicMaterial({ color: 0xff3b4e });
    const chochinGold = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    [-3.15, 3.15].forEach((lx) => {
      const lanternBody = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), chochinGlow);
      lanternBody.scale.set(0.92, 1.28, 0.92);
      lanternBody.position.set(lx, 4.12, d / 2 + 1.72);
      tokyoParts.add(lanternBody);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 12), chochinGold);
      band.position.set(lx, 4.12, d / 2 + 1.72);
      tokyoParts.add(band);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.16, 10), kawaraDark);
      capTop.position.set(lx, 4.76, d / 2 + 1.72);
      tokyoParts.add(capTop);
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.14, 10), kawaraDark);
      capBot.position.set(lx, 3.48, d / 2 + 1.72);
      tokyoParts.add(capBot);
    });

    // Tokyo neon-crimson & dark obsidian signboard
    const sgTokyo = createSignMesh(Math.min(w - 2.5, 11.4), 2.75, title, tokyoSub, '#ff4d6d', '#141422', maxAniso);
    sgTokyo.position.set(0, h - 1.6, d / 2 + 0.35);
    tokyoParts.add(sgTokyo);
    g.add(tokyoParts);

    // ---- ZERMATT SWISS ALPINE TIMBER CHALET ROOF, HEAVY SNOW BLANKET & HEARTH LANTERNS ----
    const zermattParts = new THREE.Group();
    zermattParts.visible = false;
    const alpineTimberMat = new THREE.MeshLambertMaterial({ color: 0x5a3822 });
    const alpineDarkWood = new THREE.MeshLambertMaterial({ color: 0x3d2415 });
    const snowCapMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
    const iceTrimMat = new THREE.MeshLambertMaterial({ color: 0xbae6fd });
    const swissRedMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const hearthGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

    // Dark larch upper cornice + carved Alpine balcony ledge on front facade
    const zmTimberBand = new THREE.Mesh(new THREE.BoxGeometry(w + 1.5, 0.72, d + 1.5), alpineTimberMat);
    zmTimberBand.position.y = h + 0.62;
    zermattParts.add(zmTimberBand);
    const zmBalconyFloor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.32, 1.85), alpineDarkWood);
    zmBalconyFloor.position.set(0, h - 3.35, d / 2 + 0.9);
    zermattParts.add(zmBalconyFloor);
    const zmBalconyRail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.85, 0.18), alpineTimberMat);
    zmBalconyRail.position.set(0, h - 2.8, d / 2 + 1.72);
    zermattParts.add(zmBalconyRail);
    const zmBalconySnow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.24, 0.38), snowCapMat);
    zmBalconySnow.position.set(0, h - 2.34, d / 2 + 1.72);
    zermattParts.add(zmBalconySnow);

    // Wide overhanging Swiss Chalet wooden roof + thick snow blanket draped over top
    const zmEave = new THREE.Mesh(new THREE.BoxGeometry(w + 5.0, 0.52, d + 5.0), alpineDarkWood);
    zmEave.position.y = h + 1.12;
    zermattParts.add(zmEave);
    const zmEaveSnow = new THREE.Mesh(new THREE.BoxGeometry(w + 5.3, 0.42, d + 5.3), snowCapMat);
    zmEaveSnow.position.y = h + 1.52;
    zermattParts.add(zmEaveSnow);
    const zmRoofBase = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(w, d) * 0.16, Math.max(w, d) * 0.82, 4.6, 4),
      alpineDarkWood
    );
    zmRoofBase.rotation.y = Math.PI / 4;
    zmRoofBase.scale.set((w + 2.6) / Math.max(w, d), 1, (d + 2.6) / Math.max(w, d));
    zmRoofBase.position.y = h + 3.65;
    zermattParts.add(zmRoofBase);
    const zmRoofSnow = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(w, d) * 0.15, Math.max(w, d) * 0.8, 4.45, 4),
      snowCapMat
    );
    zmRoofSnow.rotation.y = Math.PI / 4;
    zmRoofSnow.scale.set((w + 2.45) / Math.max(w, d), 1, (d + 2.45) / Math.max(w, d));
    zmRoofSnow.position.y = h + 4.02;
    zermattParts.add(zmRoofSnow);

    // Cozy Alpine stone chimney with snow cap
    const zmChimney = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.4, 2.1), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    zmChimney.position.set(w * 0.3, h + 4.3, -d * 0.22);
    zermattParts.add(zmChimney);
    const zmChimneySnow = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.5, 2.45), snowCapMat);
    zmChimneySnow.position.set(w * 0.3, h + 6.6, -d * 0.22);
    zermattParts.add(zmChimneySnow);

    // Snow-draped porch roof + icicle trim + warm brass Alpine lanterns
    const zmPorchWood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.34, 2.9), alpineDarkWood);
    zmPorchWood.position.set(0, 5.28, d / 2 + 1.35);
    zmPorchWood.rotation.x = 0.24;
    zermattParts.add(zmPorchWood);
    const zmPorchSnow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.32, 3.0), snowCapMat);
    zmPorchSnow.position.set(0, 5.56, d / 2 + 1.35);
    zmPorchSnow.rotation.x = 0.24;
    zermattParts.add(zmPorchSnow);
    const zmIcicleBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.18, 0.12), iceTrimMat);
    zmIcicleBar.position.set(0, 4.86, d / 2 + 2.75);
    zermattParts.add(zmIcicleBar);

    [-3.15, 3.15].forEach((lx) => {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.42, 6), alpineDarkWood);
      cap.position.set(lx, 4.55, d / 2 + 1.72);
      zermattParts.add(cap);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.66, 8), hearthGlowMat);
      bulb.position.set(lx, 4.05, d / 2 + 1.72);
      zermattParts.add(bulb);
      const baseLan = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.16, 6), alpineDarkWood);
      baseLan.position.set(lx, 3.68, d / 2 + 1.72);
      zermattParts.add(baseLan);
    });

    // Small Swiss emblem shield mounted above porch
    const zmShield = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.18), swissRedMat);
    zmShield.position.set(0, 6.25, d / 2 + 0.45);
    zermattParts.add(zmShield);
    const zmCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.2, 0.22), snowCapMat);
    zmCrossH.position.set(0, 6.25, d / 2 + 0.47);
    zermattParts.add(zmCrossH);
    const zmCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.66, 0.22), snowCapMat);
    zmCrossV.position.set(0, 6.25, d / 2 + 0.47);
    zermattParts.add(zmCrossV);

    // Zermatt glacier-blue & alpine navy signboard
    const sgZermatt = createSignMesh(Math.min(w - 2.5, 11.4), 2.75, title, zermattSub, '#7dd3fc', '#122436', maxAniso);
    sgZermatt.position.set(0, h - 1.55, d / 2 + 0.35);
    zermattParts.add(sgZermatt);
    g.add(zermattParts);

    // Cute rounded wooden doorway + porch step (shared)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.6, 0.45), woodMat);
    doorFrame.position.set(0, 2.35, d / 2 + 0.15);
    g.add(doorFrame);
    const doorInner = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.1, 0.52), new THREE.MeshLambertMaterial({ color: 0x6b4528 }));
    doorInner.position.set(0, 2.15, d / 2 + 0.18);
    g.add(doorInner);
    const doorGlass = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), winGlow);
    doorGlass.position.set(0, 3.0, d / 2 + 0.46);
    g.add(doorGlass);
    const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 2.2), stoneBaseMat);
    step.position.set(0, 0.175, d / 2 + 1.1);
    g.add(step);

    // Cozy windows with shutters & flower boxes
    const winPositions = [-w * 0.32, w * 0.32];
    winPositions.forEach((wx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 0.3), creamMat);
      frame.position.set(wx, 3.4, d / 2 + 0.12);
      g.add(frame);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.0), winGlow);
      glass.position.set(wx, 3.4, d / 2 + 0.29);
      g.add(glass);

      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 0.1), creamMat);
      barV.position.set(wx, 3.4, d / 2 + 0.31);
      g.add(barV);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.1), creamMat);
      barH.position.set(wx, 3.4, d / 2 + 0.31);
      g.add(barH);

      const box = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.65, 0.75), woodMat);
      box.position.set(wx, 1.85, d / 2 + 0.45);
      g.add(box);
      const foliage = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshLambertMaterial({ color: 0x2ecc40 }));
      foliage.scale.set(2.3, 0.65, 0.75);
      foliage.position.set(wx, 2.28, d / 2 + 0.45);
      g.add(foliage);
    });

    plazaGroup.add(g);

    buildingThemeSwappers.push((v: VillageId) => {
      const isSeoul = v === 'seoul';
      const isTokyo = v === 'tokyo';
      const isZermatt = v === 'zermatt';
      londonParts.visible = v === 'london';
      seoulParts.visible = isSeoul;
      tokyoParts.visible = isTokyo;
      zermattParts.visible = isZermatt;
      wallMat.color.setHex(isZermatt ? 0xd9b38c : isTokyo ? 0xf7f1e3 : isSeoul ? 0xfcf8ee : wallHex);
      stoneBaseMat.color.setHex(isZermatt ? 0x64748b : isTokyo ? 0x6b7280 : isSeoul ? 0xcfd6de : 0xf0d8a8);
      woodMat.color.setHex(isZermatt ? 0x4a2c1a : isTokyo ? 0x3b231a : isSeoul ? 0x9b3636 : 0x8c552b);
    });

    // Solid building collider (exact same footprint across all villages!)
    plazaColliders.push({
      kind: 'box',
      minX: x - w / 2 - 0.55,
      maxX: x + w / 2 + 0.55,
      minZ: z - d / 2 - 0.55,
      maxZ: z + d / 2 + 0.55,
      tag: title,
    });
  }

  // Plaza buildings: VIP 차고 (-61) | 스타일 샵 (-36) | 주간 랭킹 안내판 (-18.5) | CLUB PULSE (0) | CLUB NOIR (+36) | SLAP ARENA (+64)
  createVillageBuilding(-61, -30, 18, 10.5, 13, 'VIP 차고', '2인승 토이카 쇼룸', '서울 2인승 슈퍼카 쇼룸', '도쿄 시부야 토이카 쇼룸', '체르마트 알프스 쇼룸', '#00a8ff', 0xfff8e6, 0x00b8a9, 0xffb703, 0x2563eb, 0xdc2626);
  createVillageBuilding(-36, -30, 19, 10.8, 13, '스타일 샵', '런던 빌리지 피팅 샵', '서울 성수 · 홍대 스타일 샵', '하라주쿠 · 시부야 스타일 샵', '체르마트 윈터 스타일 샵', '#ff7a1a', 0xfff6e5, 0x2ecc40, 0xff7a1a, 0xe84393, 0xe11d48);
  createVillageBuilding(0, -32, 22, 12.0, 16, 'CLUB PULSE', 'ISLAND LIVE LOUNGE', 'SEOUL LIVE LOUNGE', 'SHIBUYA LIVE LOUNGE', 'ALPINE LIVE LOUNGE', '#00c96e', 0xfff4e0, 0xff3e6c, 0x00c96e, 0xd63031, 0xef4444);
  createVillageBuilding(36, -32, 22, 12.0, 16, 'CLUB NOIR', 'STARLIGHT 360° LOUNGE', 'GANGNAM 360° LOUNGE', 'ROPPONGI 360° LOUNGE', 'MATTERHORN 360° LOUNGE', '#ff9f1c', 0xfaf0dc, 0x2b59c3, 0xffca28, 0x6c5ce7, 0x991b1b);
  createVillageBuilding(64, -26, 18, 11.2, 14, 'SLAP ARENA', '뺨 때리기 챔피언십', '서울 뺨 때리기 챔피언십', '도쿄 뺨 때리기 챔피언십', '체르마트 뺨 때리기 챔피언십', '#e63946', 0xeef2f7, 0x1d3557, 0xe63946, 0xe63946, 0xdc2626);
  // ARM ARENA (팔씨름장): directly across East-West Avenue facing SLAP ARENA!
  createVillageBuilding(
    ARM_ARENA_POS.x,
    ARM_ARENA_POS.z,
    18,
    11.2,
    14,
    'ARM ARENA',
    '팔씨름 챔피언십',
    '서울 팔씨름 챔피언십',
    '도쿄 팔씨름 챔피언십',
    '체르마트 팔씨름 챔피언십',
    '#f59e0b',
    0xfef9ec,
    0x1e293b,
    0xf59e0b,
    0xd97706,
    0xb91c1c,
    Math.PI
  );
  const armApron = new THREE.Mesh(new THREE.PlaneGeometry(22, 10), cobbleMat);
  armApron.rotation.x = -Math.PI / 2;
  armApron.position.set(ARM_ARENA_POS.x, 0.03, ARM_ARENA_POS.z - 9.2);
  plazaGroup.add(armApron);

  addRing(plazaGroup, -61, -22.5, 0x00a8ff);
  addRing(plazaGroup, -36, -22.5, 0xff9f1c);
  addRing(plazaGroup, 0, -21.5, 0x00e676);
  addRing(plazaGroup, 36, -21.5, 0xff3e86);
  addRing(plazaGroup, 64, -17.5, 0xe63946);
  addRing(plazaGroup, ARM_ARENA_RING_POS.x, ARM_ARENA_RING_POS.z, 0xf59e0b);

  // Large Composite Weekly Ranking Billboard between 스타일 샵 (-36) and CLUB PULSE (0) at x = -18.5, z = -26.5
  const rankBoardCanvas = document.createElement('canvas');
  rankBoardCanvas.width = 1024;
  rankBoardCanvas.height = 640;
  const rankBoardCtx = rankBoardCanvas.getContext('2d')!;
  const rankBoardTex = new THREE.CanvasTexture(rankBoardCanvas);
  rankBoardTex.colorSpace = THREE.SRGBColorSpace;
  rankBoardTex.anisotropy = maxAniso;

  let lastTopSlap = '현우 (14승)';
  let lastTopActivity = '지아 (5시간 55분)';
  let lastTopPop = '지아 (27추천)';

  const updateRankingBoard = (topSlap: string, topActivity: string, topPop: string) => {
    lastTopSlap = topSlap;
    lastTopActivity = topActivity;
    lastTopPop = topPop;
    const ctx = rankBoardCtx;
    ctx.fillStyle =
      activeVillageTheme === 'zermatt'
        ? '#0f1f33'
        : activeVillageTheme === 'tokyo'
          ? '#161626'
          : activeVillageTheme === 'seoul'
            ? '#171b2d'
            : '#13202d';
    ctx.fillRect(0, 0, 1024, 640);
    // Crisp gold / dancheong / tokyo-crimson / zermatt-glacier outer frame
    ctx.strokeStyle =
      activeVillageTheme === 'zermatt'
        ? '#38bdf8'
        : activeVillageTheme === 'tokyo'
          ? '#ef4444'
          : activeVillageTheme === 'seoul'
            ? '#ff6b9d'
            : '#f59e0b';
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, 984, 600);
    // Header band
    ctx.fillStyle =
      activeVillageTheme === 'zermatt'
        ? '#16314c'
        : activeVillageTheme === 'tokyo'
          ? '#261829'
          : activeVillageTheme === 'seoul'
            ? '#25213d'
            : '#1e3246';
    ctx.fillRect(34, 34, 956, 126);
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 44px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALL VILLAGE WEEKLY RANKING', 512, 92);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 24px "Noto Sans KR", sans-serif';
    ctx.fillText('전체 빌리지 유저 통합 주간 랭킹  ·  E 키를 눌러 순위 & 보상 확인', 512, 136);

    const cols = [
      { title: '뺨 때리기 챔피언', val: topSlap, accent: '#ef4444', reward: '1위 30,000 C' },
      { title: '주간 최장 활동왕', val: topActivity, accent: '#10b981', reward: '1위 30,000 C' },
      { title: '주간 인기스타', val: topPop, accent: '#f59e0b', reward: '1위 30,000 C' },
    ];
    cols.forEach((c, idx) => {
      const bx = 54 + idx * 314;
      ctx.fillStyle = '#1b2b3b';
      ctx.beginPath();
      ctx.roundRect(bx, 186, 290, 340, 18);
      ctx.fill();
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.fillStyle = c.accent;
      ctx.fillRect(bx, 186, 290, 56);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.title, bx + 145, 223);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 22px "Noto Sans KR", sans-serif';
      ctx.fillText('현재 1위', bx + 145, 295);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 34px "Noto Sans KR", sans-serif';
      ctx.fillText(c.val || '-', bx + 145, 355);

      ctx.fillStyle = '#fde68a';
      ctx.font = '800 22px "Noto Sans KR", sans-serif';
      ctx.fillText(c.reward, bx + 145, 455);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('매주 월요일 00:00 정산  ·  부문별 TOP 10 코인 보상 지급', 512, 578);
    rankBoardTex.needsUpdate = true;
  };
  updateRankingBoard(lastTopSlap, lastTopActivity, lastTopPop);

  {
    const bx = -18.5;
    const bz = -26.5;
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);

    const plinthMat = new THREE.MeshLambertMaterial({ color: 0xe8d7b7 });
    const woodPostMat = new THREE.MeshLambertMaterial({ color: 0x6b4226 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x22303c, roughness: 0.42, metalness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.8 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x1d3557 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.7, 2.6), plinthMat);
    plinth.position.y = 0.35;
    bg.add(plinth);

    [-4.5, 4.5].forEach((px) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 7.6, 12), woodPostMat);
      col.position.set(px, 4.1, 0);
      bg.add(col);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), goldMat);
      cap.position.set(px, 8.05, 0);
      bg.add(cap);
    });

    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(9.2, 5.8, 0.55), frameMat);
    boardFrame.position.set(0, 4.65, 0);
    bg.add(boardFrame);

    const screenFront = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 5.35),
      new THREE.MeshBasicMaterial({ map: rankBoardTex })
    );
    screenFront.position.set(0, 4.65, 0.29);
    bg.add(screenFront);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.48, 2.5), roofMat);
    roof.position.set(0, 7.85, 0.15);
    roof.rotation.x = 0.14;
    bg.add(roof);

    const trimBar = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.18, 0.25), goldMat);
    trimBar.position.set(0, 7.62, 1.35);
    bg.add(trimBar);

    plazaGroup.add(bg);
    addRing(plazaGroup, bx, -21.8, 0xf59e0b);
    plazaColliders.push({
      kind: 'box',
      minX: bx - 5.4,
      maxX: bx + 5.4,
      minZ: bz - 1.45,
      maxZ: bz + 1.45,
      tag: 'ranking-board',
    });
  }

  // Cozy Central Stone Water Fountain (London) & Gyeongbokgung Lotus Dancheong Fountain (Seoul) at (0, 16)
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(0, 0, 16);
  const fStone = new THREE.MeshLambertMaterial({ color: 0xf5ebd6 });
  const fBasin = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.9, 28), fStone);
  fBasin.position.y = 0.45;
  fountainGroup.add(fBasin);
  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(3.85, 3.85, 0.2, 22),
    new THREE.MeshLambertMaterial({ color: 0x22d3ee })
  );
  fountainWater.position.y = 0.82;
  fountainGroup.add(fountainWater);

  // London fountain tier (toggled in londonTheme)
  const londonFountainTier = new THREE.Group();
  const fPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 3.2, 20), fStone);
  fPillar.position.y = 1.8;
  londonFountainTier.add(fPillar);
  const fBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 0.8, 0.65, 24), fStone);
  fBowl.position.y = 3.25;
  londonFountainTier.add(fBowl);
  const fTopJet = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 14), new THREE.MeshBasicMaterial({ color: 0x72efdd, transparent: true, opacity: 0.9 }));
  fTopJet.position.y = 4.05;
  londonFountainTier.add(fTopJet);
  fountainGroup.add(londonFountainTier);

  // Seoul Dancheong Lotus Pavilion Fountain Tier (toggled in seoulTheme)
  const seoulFountainTier = new THREE.Group();
  seoulFountainTier.visible = false;
  const sGranite = new THREE.MeshLambertMaterial({ color: 0xdce2e8 });
  const sRed = new THREE.MeshLambertMaterial({ color: 0xc93b3b });
  const sJade = new THREE.MeshLambertMaterial({ color: 0x1fa37b });
  const sKiwa = new THREE.MeshLambertMaterial({ color: 0x283242 });
  const sGold = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  const sPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 1.6, 8), sGranite);
  sPedestal.position.y = 1.5;
  seoulFountainTier.add(sPedestal);
  const sLotusBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 1.15, 0.68, 8), new THREE.MeshLambertMaterial({ color: 0xffb3c6 }));
  sLotusBowl.position.y = 2.45;
  seoulFountainTier.add(sLotusBowl);
  // 4 mini crimson Dancheong pavilion posts + upturned Kiwa mini-roof
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.85, 8), sRed);
    p.position.set(Math.cos(a) * 1.15, 3.6, Math.sin(a) * 1.15);
    seoulFountainTier.add(p);
  }
  const sEaveTrim = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.0, 0.25, 8), sJade);
  sEaveTrim.position.y = 4.55;
  seoulFountainTier.add(sEaveTrim);
  const sRoof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.55, 8), sKiwa);
  sRoof.position.y = 5.4;
  seoulFountainTier.add(sRoof);
  const sOrb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), sGold);
  sOrb.position.y = 6.35;
  seoulFountainTier.add(sOrb);
  fountainGroup.add(seoulFountainTier);

  // Tokyo Zen Torii & Lantern Fountain Tier (toggled in tokyoTheme)
  const tokyoFountainTier = new THREE.Group();
  tokyoFountainTier.visible = false;
  const tBasalt = new THREE.MeshLambertMaterial({ color: 0x3b4252 });
  const tVermilion = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
  const tDarkRoof = new THREE.MeshLambertMaterial({ color: 0x181b24 });
  const tGoldGlow = new THREE.MeshBasicMaterial({ color: 0xffdf6b });
  const tPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 1.5, 8), tBasalt);
  tPedestal.position.y = 1.45;
  tokyoFountainTier.add(tPedestal);
  const tWaterBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.15, 0.56, 12), tBasalt);
  tWaterBowl.position.y = 2.35;
  tokyoFountainTier.add(tWaterBowl);
  // Mini vermilion Torii framing the center fountain
  [-1.35, 1.35].forEach((tx) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.8, 10), tVermilion);
    col.position.set(tx, 3.8, 0);
    tokyoFountainTier.add(col);
  });
  const tNuki = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.22, 0.26), tVermilion);
  tNuki.position.set(0, 4.7, 0);
  tokyoFountainTier.add(tNuki);
  const tKasagi = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.32, 0.42), tDarkRoof);
  tKasagi.position.set(0, 5.25, 0);
  tokyoFountainTier.add(tKasagi);
  const tLanternCore = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), tGoldGlow);
  tLanternCore.position.set(0, 3.35, 0);
  tokyoFountainTier.add(tLanternCore);
  fountainGroup.add(tokyoFountainTier);

  // Zermatt Alpine Glacier & Snow-Capped Lantern Fountain Tier (toggled in zermattTheme)
  const zermattFountainTier = new THREE.Group();
  zermattFountainTier.visible = false;
  const zGranite = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
  const zWood = new THREE.MeshLambertMaterial({ color: 0x4a2c1a });
  const zSnow = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
  const zIceGlow = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const zWarmGlow = new THREE.MeshBasicMaterial({ color: 0xffe082 });
  const zPedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, 1.6, 8), zGranite);
  zPedestal.position.y = 1.45;
  zermattFountainTier.add(zPedestal);
  const zIceSpire = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), zIceGlow);
  zIceSpire.scale.set(0.85, 1.5, 0.85);
  zIceSpire.position.y = 3.1;
  zermattFountainTier.add(zIceSpire);
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.7, 8), zWood);
    post.position.set(Math.cos(ang) * 1.45, 3.35, Math.sin(ang) * 1.45);
    zermattFountainTier.add(post);
  }
  const zCanopyWood = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.7, 8), zWood);
  zCanopyWood.position.y = 5.35;
  zermattFountainTier.add(zCanopyWood);
  const zCanopySnow = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.55, 8), zSnow);
  zCanopySnow.position.y = 5.6;
  zermattFountainTier.add(zCanopySnow);
  const zFinial = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), zWarmGlow);
  zFinial.position.y = 6.55;
  zermattFountainTier.add(zFinial);
  fountainGroup.add(zermattFountainTier);

  plazaGroup.add(fountainGroup);
  plazaColliders.push({ kind: 'circle', x: 0, z: 16, r: 4.85, tag: 'fountain' });

  // Landmark at (78, -42): London Pastel Clock Tower vs Seoul N Seoul Tower (same footprint collider!)
  function createVillageClockTower(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const creamStone = new THREE.MeshLambertMaterial({ color: 0xfff5df });
    const mintRoof = new THREE.MeshLambertMaterial({ color: 0x00b894 });
    const woodTrim = new THREE.MeshLambertMaterial({ color: 0x8c552b });

    const base = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6, 11.5), new THREE.MeshLambertMaterial({ color: 0xe6cb9e }));
    base.position.y = 3;
    g.add(base);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(9.6, 30, 9.6), creamStone);
    shaft.position.y = 21;
    g.add(shaft);
    const clockBox = new THREE.Mesh(new THREE.BoxGeometry(10.8, 10.5, 10.8), creamStone);
    clockBox.position.y = 41;
    g.add(clockBox);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.9, 12.0), woodTrim);
    cornice.position.y = 35.8;
    g.add(cornice);
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(8.5, 12.5, 4), mintRoof);
    roof1.rotation.y = Math.PI / 4;
    roof1.position.y = 52.5;
    g.add(roof1);
    const bellBall = new THREE.Mesh(new THREE.SphereGeometry(1.6, 14, 12), new THREE.MeshLambertMaterial({ color: 0xffca28 }));
    bellBall.position.y = 59.5;
    g.add(bellBall);

    // Cute leaf-rimmed clock face
    const cc = document.createElement('canvas');
    cc.width = 256;
    cc.height = 256;
    const cctx = cc.getContext('2d')!;
    cctx.fillStyle = '#fffbf0';
    cctx.beginPath();
    cctx.arc(128, 128, 116, 0, Math.PI * 2);
    cctx.fill();
    cctx.strokeStyle = '#00c96e';
    cctx.lineWidth = 14;
    cctx.stroke();
    cctx.strokeStyle = '#5a422f';
    cctx.lineWidth = 9;
    cctx.lineCap = 'round';
    cctx.beginPath();
    cctx.moveTo(128, 128);
    cctx.lineTo(128, 56);
    cctx.moveTo(128, 128);
    cctx.lineTo(182, 138);
    cctx.stroke();
    const cTex = new THREE.CanvasTexture(cc);
    cTex.colorSpace = THREE.SRGBColorSpace;
    const cMat = new THREE.MeshBasicMaterial({ map: cTex });
    [
      [0, 41, 5.48, 0],
      [0, 41, -5.48, Math.PI],
      [5.48, 41, 0, Math.PI / 2],
      [-5.48, 41, 0, -Math.PI / 2],
    ].forEach(([cx, cy, cz, ry]) => {
      const face = new THREE.Mesh(new THREE.CircleGeometry(4.0, 32), cMat);
      face.position.set(cx, cy, cz);
      face.rotation.y = ry;
      g.add(face);
    });
    londonThemeGroup.add(g);
    plazaColliders.push({
      kind: 'box',
      minX: x - 6.0,
      maxX: x + 6.0,
      minZ: z - 6.0,
      maxZ: z + 6.0,
      tag: 'clocktower',
    });
  }
  createVillageClockTower(78, -42);

  // Iconic N Seoul Tower (N 서울타워) at (78, -42) inside seoulThemeGroup!
  function createNSeoulTower(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const graniteMat = new THREE.MeshLambertMaterial({ color: 0xd8dee6 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const deckDark = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const winGlow = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    const neonPink = new THREE.MeshBasicMaterial({ color: 0xff5d8f });
    const neonCyan = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe63946 });

    // Namsan stone pavilion base
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.2, 11.6), graniteMat);
    base1.position.y = 2.6;
    g.add(base1);
    const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.75, 12.2), new THREE.MeshLambertMaterial({ color: 0x2c3645 }));
    baseTrim.position.y = 5.5;
    g.add(baseTrim);

    // Tall sleek pure-white cylindrical concrete shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.75, 34, 16), whiteMat);
    shaft.position.y = 22.5;
    g.add(shaft);

    // Neon accent rings climbing the shaft
    [16, 24, 32].forEach((ry, idx) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.22, 8, 20), idx % 2 === 0 ? neonPink : neonCyan);
      r.rotation.x = Math.PI / 2;
      r.position.y = ry;
      g.add(r);
    });

    // Multi-tier iconic octagonal observation deck with glowing panoramic windows!
    const podLower = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 3.8, 3.2, 8), whiteMat);
    podLower.position.y = 40.2;
    g.add(podLower);

    const podGlass1 = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 3.4, 8), deckDark);
    podGlass1.position.y = 43.4;
    g.add(podGlass1);
    const podGlowBand1 = new THREE.Mesh(new THREE.CylinderGeometry(7.32, 7.32, 1.4, 8), winGlow);
    podGlowBand1.position.y = 43.4;
    g.add(podGlowBand1);

    const podRing1 = new THREE.Mesh(new THREE.TorusGeometry(7.45, 0.32, 8, 24), neonPink);
    podRing1.rotation.x = Math.PI / 2;
    podRing1.position.y = 45.2;
    g.add(podRing1);

    const podUpper = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 6.2, 3.4, 8), whiteMat);
    podUpper.position.y = 46.8;
    g.add(podUpper);
    const podGlowBand2 = new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.65, 1.15, 8), neonCyan);
    podGlowBand2.position.y = 47.0;
    g.add(podGlowBand2);

    const podRoof = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.4, 2.2, 8), deckDark);
    podRoof.position.y = 49.6;
    g.add(podRoof);

    // Iconic red-and-white striped broadcasting spire + glowing beacon
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15 - i * 0.16, 1.3 - i * 0.16, 3.2, 10),
        i % 2 === 0 ? redMat : whiteMat
      );
      seg.position.y = 52.2 + i * 3.1;
      g.add(seg);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3b5c }));
    beacon.position.y = 70.6;
    g.add(beacon);

    const towerSign = createSignMesh(9.2, 2.4, 'N SEOUL TOWER', '남산 서울타워', '#ff5d8f', '#151c2e', maxAniso);
    towerSign.position.set(0, 3.0, 5.95);
    g.add(towerSign);

    seoulThemeGroup.add(g);
  }
  createNSeoulTower(78, -42);

  // Seoul Welcome Hanok Arch Gate (서울 빌리지 홍살문/기와 아치) spanning high over main N-S avenue at z = 42!
  {
    const gate = new THREE.Group();
    gate.position.set(0, 0, 42);
    const redColMat = new THREE.MeshLambertMaterial({ color: 0xc93b3b });
    const jadeMat = new THREE.MeshLambertMaterial({ color: 0x1fa37b });
    const kiwaMat = new THREE.MeshLambertMaterial({ color: 0x283242 });
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0xd8dee6 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });

    [-11.8, 11.8].forEach((px) => {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), stoneMat);
      plinth.position.set(px, 0.8, 0);
      gate.add(plinth);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 9.2, 12), redColMat);
      col.position.set(px, 5.4, 0);
      gate.add(col);
    });
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.9, 1.25), redColMat);
    beam1.position.set(0, 9.4, 0);
    gate.add(beam1);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.65, 1.65), jadeMat);
    beam2.position.set(0, 10.2, 0);
    gate.add(beam2);
    const archRoof = new THREE.Mesh(new THREE.BoxGeometry(28.8, 0.75, 4.2), kiwaMat);
    archRoof.position.set(0, 10.9, 0);
    gate.add(archRoof);
    const archRidge = new THREE.Mesh(new THREE.BoxGeometry(26.4, 0.65, 0.95), new THREE.MeshLambertMaterial({ color: 0x1b222d }));
    archRidge.position.set(0, 11.55, 0);
    gate.add(archRidge);
    [-13.5, 13.5].forEach((rx) => {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), goldMat);
      fin.position.set(rx, 11.85, 0);
      gate.add(fin);
    });

    // Double-sided SEOUL VILLAGE welcome signboard hanging from the arch
    const gateSignFront = createSignMesh(10.6, 2.5, 'SEOUL VILLAGE', '서울 빌리지 광장', '#ffd166', '#162133', maxAniso);
    gateSignFront.position.set(0, 8.6, 0.72);
    gate.add(gateSignFront);
    const gateSignBack = createSignMesh(10.6, 2.5, 'SEOUL VILLAGE', '서울 빌리지 광장', '#ffd166', '#162133', maxAniso);
    gateSignBack.rotation.y = Math.PI;
    gateSignBack.position.set(0, 8.6, -0.72);
    gate.add(gateSignBack);

    seoulThemeGroup.add(gate);
  }

  // Iconic Tokyo Tower (도쿄 타워) at (78, -42) inside tokyoThemeGroup!
  function createTokyoTower(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe63946 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const footMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const deckDark = new THREE.MeshLambertMaterial({ color: 0x161b2a });
    const deckGlow = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const neonRed = new THREE.MeshBasicMaterial({ color: 0xff3b5c });

    // FootTown base podium (same 11.6x11.6 collider footprint)
    const base = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.4, 11.4), footMat);
    base.position.y = 2.2;
    g.add(base);

    // 4 flaring red-orange steel legs converging to Main Deck
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.45, 24.5, 1.45), redMat);
      leg.position.set(sx * 3.1, 15.2, sz * 3.1);
      leg.rotation.z = sx * 0.14;
      leg.rotation.x = -sz * 0.14;
      g.add(leg);
    });

    // Horizontal lattice cross-rings along lower body (red/white alternating)
    [
      { y: 11, w: 8.6, mat: whiteMat },
      { y: 18, w: 6.8, mat: redMat },
      { y: 24, w: 5.4, mat: whiteMat },
    ].forEach((b) => {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.0, b.w), b.mat);
      ring.position.y = b.y;
      g.add(ring);
    });

    // Iconic Main Observation Deck (2-story glowing glass box)
    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.2, 8.8), deckDark);
    mainDeck.position.y = 28.2;
    g.add(mainDeck);
    const mainGlow = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.7, 9.0), deckGlow);
    mainGlow.position.y = 28.2;
    g.add(mainGlow);
    const mainTrim = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.55, 9.2), redMat);
    mainTrim.position.y = 30.5;
    g.add(mainTrim);

    // Tapering upper lattice shaft (alternating red & white tiers)
    const tiers = [
      { y: 33.4, rTop: 2.3, rBot: 2.8, h: 4.8, mat: redMat },
      { y: 38.2, rTop: 1.85, rBot: 2.3, h: 4.8, mat: whiteMat },
      { y: 42.8, rTop: 1.45, rBot: 1.85, h: 4.4, mat: redMat },
    ];
    tiers.forEach((tr) => {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(tr.rTop, tr.rBot, tr.h, 4), tr.mat);
      seg.rotation.y = Math.PI / 4;
      seg.position.y = tr.y;
      g.add(seg);
    });

    // Top Observation Deck
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.0, 4.4), deckDark);
    topDeck.position.y = 46.6;
    g.add(topDeck);
    const topGlow = new THREE.Mesh(new THREE.BoxGeometry(4.55, 1.15, 4.55), deckGlow);
    topGlow.position.y = 46.6;
    g.add(topGlow);

    // Striped red & white spire antenna + glowing warning beacon
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95 - i * 0.13, 1.1 - i * 0.13, 3.4, 8),
        i % 2 === 0 ? whiteMat : redMat
      );
      seg.position.y = 49.8 + i * 3.3;
      g.add(seg);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), neonRed);
    beacon.position.y = 69.8;
    g.add(beacon);

    const towerSign = createSignMesh(9.2, 2.4, 'TOKYO TOWER', '도쿄 타워 · 전망대', '#ff4d6d', '#141422', maxAniso);
    towerSign.position.set(0, 2.6, 5.85);
    g.add(towerSign);

    tokyoThemeGroup.add(g);
  }
  createTokyoTower(78, -42);

  // Grand Vermilion Torii Gate (도쿄 빌리지 대형 도리이) spanning high over main N-S avenue at z = 42!
  {
    const torii = new THREE.Group();
    torii.position.set(0, 0, 42);
    const vermilionMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const blackCapMat = new THREE.MeshLambertMaterial({ color: 0x161922 });
    const stoneBaseMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });

    [-11.8, 11.8].forEach((px) => {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 1.8, 12), stoneBaseMat);
      plinth.position.set(px, 0.9, 0);
      torii.add(plinth);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 10.2, 14), vermilionMat);
      col.position.set(px, 6.2, 0);
      torii.add(col);
    });
    // Lower tie beam (Nuki)
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(27.8, 0.85, 1.05), vermilionMat);
    nuki.position.set(0, 9.1, 0);
    torii.add(nuki);
    // Upper beam (Shimaki) + wide black Kasagi roof lintel with upturned tips
    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(28.8, 0.72, 1.35), vermilionMat);
    shimaki.position.set(0, 11.15, 0);
    torii.add(shimaki);
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(30.4, 0.78, 1.85), blackCapMat);
    kasagi.position.set(0, 11.85, 0);
    torii.add(kasagi);
    [-15.2, 15.2].forEach((tx) => {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 1.85), blackCapMat);
      tip.position.set(tx, 12.15, 0);
      tip.rotation.z = tx < 0 ? -0.22 : 0.22;
      torii.add(tip);
    });
    // Center strut (Gakuzuka)
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.9, 0.85), vermilionMat);
    strut.position.set(0, 10.1, 0);
    torii.add(strut);

    const gateSignFront = createSignMesh(10.6, 2.5, 'TOKYO VILLAGE', '도쿄 빌리지 광장', '#ff4d6d', '#141422', maxAniso);
    gateSignFront.position.set(0, 8.85, 0.72);
    torii.add(gateSignFront);
    const gateSignBack = createSignMesh(10.6, 2.5, 'TOKYO VILLAGE', '도쿄 빌리지 광장', '#ff4d6d', '#141422', maxAniso);
    gateSignBack.rotation.y = Math.PI;
    gateSignBack.position.set(0, 8.85, -0.72);
    torii.add(gateSignBack);

    tokyoThemeGroup.add(torii);
  }

  // ---- ZERMATT SWISS ALPS LANDMARKS: CHALET OBSERVATORY TOWER, GRAND TIMBER ARCH & MATTERHORN MOUNTAIN RING ----
  function createZermattChaletTower(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const timberMat = new THREE.MeshLambertMaterial({ color: 0x5a3822 });
    const darkWoodMat = new THREE.MeshLambertMaterial({ color: 0x3b2214 });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
    const swissRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const warmGlow = new THREE.MeshBasicMaterial({ color: 0xffe082 });
    const clockFaceMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const handMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });

    // Heavy granite Alpine podium (exact 11.4x11.4 footprint)
    const base = new THREE.Mesh(new THREE.BoxGeometry(11.4, 5.6, 11.4), stoneMat);
    base.position.y = 2.8;
    g.add(base);
    const baseSnowTrim = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.45, 11.9), snowMat);
    baseSnowTrim.position.y = 5.75;
    g.add(baseSnowTrim);

    // Timber chalet shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(7.8, 17.5, 7.8), timberMat);
    shaft.position.y = 14.4;
    g.add(shaft);

    // Warm chalet glowing windows on all 4 sides
    for (let side = 0; side < 4; side++) {
      const wg = new THREE.Group();
      wg.rotation.y = (side * Math.PI) / 2;
      const win1 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), warmGlow);
      win1.position.set(0, 12.2, 3.94);
      wg.add(win1);
      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), warmGlow);
      win2.position.set(0, 18.0, 3.94);
      wg.add(win2);
      g.add(wg);
    }

    // Overhanging wooden alpine observation deck with snow rim
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.4, 9.6), darkWoodMat);
    deck.position.y = 25.0;
    g.add(deck);
    const deckGlow = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.8, 9.8), warmGlow);
    deckGlow.position.y = 25.0;
    g.add(deckGlow);
    const deckSnow = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.48, 10.4), snowMat);
    deckSnow.position.y = 27.38;
    g.add(deckSnow);

    // Iconic Swiss clock dials on front & back
    [-1, 1].forEach((dir) => {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.25, 20), swissRed);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, 29.8, dir * 3.95);
      g.add(rim);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.3, 20), clockFaceMat);
      face.rotation.x = Math.PI / 2;
      face.position.set(0, 29.8, dir * 3.98);
      g.add(face);
      const hHand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 0.36), handMat);
      hHand.position.set(0.32 * dir, 30.1, dir * 4.02);
      hHand.rotation.z = -0.5 * dir;
      g.add(hHand);
      const mHand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.6, 0.36), handMat);
      mHand.position.set(-0.25 * dir, 30.35, dir * 4.02);
      mHand.rotation.z = 0.35 * dir;
      g.add(mHand);
    });

    // Upper belfry box + steep snow-covered Alpine spire roof + golden star beacon
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.4, 7.2), timberMat);
    belfry.position.y = 30.1;
    g.add(belfry);
    const spireWood = new THREE.Mesh(new THREE.ConeGeometry(6.2, 13.5, 4), darkWoodMat);
    spireWood.rotation.y = Math.PI / 4;
    spireWood.position.y = 39.4;
    g.add(spireWood);
    const spireSnow = new THREE.Mesh(new THREE.ConeGeometry(5.95, 13.0, 4), snowMat);
    spireSnow.rotation.y = Math.PI / 4;
    spireSnow.position.y = 39.95;
    g.add(spireSnow);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), warmGlow);
    beacon.position.y = 47.4;
    g.add(beacon);

    // Swiss cross crest plaque on base
    const crest = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 0.25), swissRed);
    crest.position.set(0, 8.2, 4.0);
    g.add(crest);
    const cH = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.3), snowMat);
    cH.position.set(0, 8.2, 4.03);
    g.add(cH);
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.4, 0.3), snowMat);
    cV.position.set(0, 8.2, 4.03);
    g.add(cV);

    const towerSign = createSignMesh(9.4, 2.4, 'ZERMATT ALPS', '마터호른 전망대 · 시계탑', '#7dd3fc', '#122436', maxAniso);
    towerSign.position.set(0, 2.8, 5.85);
    g.add(towerSign);

    zermattThemeGroup.add(g);
  }
  createZermattChaletTower(78, -42);

  // Grand Snow-Capped Swiss Timber Welcome Arch spanning high over main N-S avenue at z = 42!
  {
    const arch = new THREE.Group();
    arch.position.set(0, 0, 42);
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const larchMat = new THREE.MeshLambertMaterial({ color: 0x5a3822 });
    const darkWood = new THREE.MeshLambertMaterial({ color: 0x3b2214 });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
    const swissRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const lanternGlow = new THREE.MeshBasicMaterial({ color: 0xffe082 });

    [-11.8, 11.8].forEach((px) => {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), stoneMat);
      plinth.position.set(px, 1.1, 0);
      arch.add(plinth);
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.35, 9.6, 1.35), larchMat);
      col.position.set(px, 6.8, 0);
      arch.add(col);
      // Swiss cross shield on each pillar
      const sh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 0.2), swissRed);
      sh.position.set(px, 6.5, 0.72);
      arch.add(sh);
      const shH = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.24), snowMat);
      shH.position.set(px, 6.5, 0.74);
      arch.add(shH);
      const shV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), snowMat);
      shV.position.set(px, 6.5, 0.74);
      arch.add(shV);
      // Warm alpine lantern hanging inside arch pillars
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), lanternGlow);
      lan.position.set(px > 0 ? px - 1.35 : px + 1.35, 9.2, 0);
      arch.add(lan);
    });

    const beam = new THREE.Mesh(new THREE.BoxGeometry(27.6, 1.15, 1.45), larchMat);
    beam.position.set(0, 11.2, 0);
    arch.add(beam);
    const roofWood = new THREE.Mesh(new THREE.BoxGeometry(30.4, 1.0, 3.6), darkWood);
    roofWood.position.set(0, 12.15, 0);
    arch.add(roofWood);
    const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(30.8, 0.65, 3.9), snowMat);
    roofSnow.position.set(0, 12.9, 0);
    arch.add(roofSnow);
    const roofRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 1.9, 30.2, 3), snowMat);
    roofRidge.rotation.z = Math.PI / 2;
    roofRidge.scale.set(1, 1, 1.15);
    roofRidge.position.set(0, 13.85, 0);
    arch.add(roofRidge);

    const signFront = createSignMesh(11.4, 2.55, 'ZERMATT VILLAGE', '체르마트 알프스 설원 광장', '#7dd3fc', '#122436', maxAniso);
    signFront.position.set(0, 10.65, 0.85);
    arch.add(signFront);
    const signBack = createSignMesh(11.4, 2.55, 'ZERMATT VILLAGE', '체르마트 알프스 설원 광장', '#7dd3fc', '#122436', maxAniso);
    signBack.rotation.y = Math.PI;
    signBack.position.set(0, 10.65, -0.85);
    arch.add(signBack);

    zermattThemeGroup.add(arch);
  }

  // 360-degree outer city skyline & landmark backdrops for all 4 villages (London, Seoul, Tokyo, Zermatt)
  const villageBackdrops = createVillageBackdrops(maxAniso);
  plazaGroup.add(villageBackdrops.root);

  // Cute London Postboxes vs Seoul Cheongsachorong Lantern Pillars (same 6 collider positions!)
  function createVillagePostbox(x: number, z: number, ry = 0) {
    // London postbox
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const postMat = new THREE.MeshLambertMaterial({ color: 0x8c552b });
    const boxMat = new THREE.MeshLambertMaterial({ color: 0xff3b4e });
    const creamMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.5, 12), postMat);
    pole.position.y = 0.75;
    g.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.82, 1.25), boxMat);
    box.position.y = 1.75;
    g.add(box);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.25, 14), boxMat);
    top.rotation.x = Math.PI / 2;
    top.position.y = 2.15;
    g.add(top);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.22), creamMat);
    flag.position.set(0.58, 2.05, 0.15);
    g.add(flag);
    londonThemeGroup.add(g);

    // Seoul traditional stone & Cheongsachorong lantern pillar!
    const sg = new THREE.Group();
    sg.position.set(x, 0, z);
    sg.rotation.y = ry;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 1.1), new THREE.MeshLambertMaterial({ color: 0xcfd6de }));
    base.position.y = 0.375;
    sg.add(base);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.4, 10), new THREE.MeshLambertMaterial({ color: 0xb93434 }));
    col.position.y = 1.85;
    sg.add(col);
    const lRed = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.58, 10), new THREE.MeshBasicMaterial({ color: 0xff5a6e }));
    lRed.position.y = 3.15;
    sg.add(lRed);
    const lBlue = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.38, 0.58, 10), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
    lBlue.position.y = 2.6;
    sg.add(lBlue);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.52, 4), new THREE.MeshLambertMaterial({ color: 0x283242 }));
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 3.66;
    sg.add(cap);
    seoulThemeGroup.add(sg);

    // Tokyo glowing Japanese drink vending machine + mini red chochin accent!
    const tg = new THREE.Group();
    tg.position.set(x, 0, z);
    tg.rotation.y = ry;
    const vmBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.35, 0.92), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
    vmBody.position.y = 1.18;
    tg.add(vmBody);
    const vmTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.42, 0.96), new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
    vmTop.position.y = 2.28;
    tg.add(vmTop);
    const vmWin = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.15), new THREE.MeshBasicMaterial({ color: 0xffe8a3 }));
    vmWin.position.set(0, 1.48, 0.47);
    tg.add(vmWin);
    const vmSlot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.08), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    vmSlot.position.set(0, 0.48, 0.46);
    tg.add(vmSlot);
    const vmLantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b4e }));
    vmLantern.scale.set(1, 1.25, 1);
    vmLantern.position.set(0, 2.82, 0);
    tg.add(vmLantern);
    tokyoThemeGroup.add(tg);

    // Zermatt Snow-Capped Swiss Alpine Trail Signpost + Glowing Brass Lantern!
    const zg = new THREE.Group();
    zg.position.set(x, 0, z);
    zg.rotation.y = ry;
    const zBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.7, 1.15), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    zBase.position.y = 0.35;
    zg.add(zBase);
    const zPole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 2.75, 10), new THREE.MeshLambertMaterial({ color: 0x4a2c1a }));
    zPole.position.y = 1.85;
    zg.add(zPole);
    const zArrow1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.1), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    zArrow1.position.set(0.45, 2.35, 0);
    zg.add(zArrow1);
    const zArrow2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, 0.1), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    zArrow2.position.set(-0.4, 2.02, 0.12);
    zArrow2.rotation.y = 0.45;
    zg.add(zArrow2);
    const zShield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.14), new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
    zShield.position.set(0, 1.5, 0.19);
    zg.add(zShield);
    const zLanGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.56, 8), new THREE.MeshBasicMaterial({ color: 0xffe082 }));
    zLanGlow.position.y = 3.25;
    zg.add(zLanGlow);
    const zCapSnow = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.46, 6), new THREE.MeshLambertMaterial({ color: 0xf8fbff }));
    zCapSnow.position.y = 3.72;
    zg.add(zCapSnow);
    zermattThemeGroup.add(zg);

    plazaColliders.push({ kind: 'circle', x, z, r: 0.85, tag: 'postbox' });
  }
  [
    [-18, -14, 0],
    [18, -14, 0],
    [-50, 26, Math.PI / 2],
    [50, 26, -Math.PI / 2],
    [-18, 62, 0],
    [18, 62, 0],
  ].forEach(([x, z, ry]) => createVillagePostbox(x, z, ry));

  // Shared warm lantern halo sprite texture (zero PointLight shader cost!)
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hctx = haloCanvas.getContext('2d')!;
  const hGrad = hctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  hGrad.addColorStop(0, 'rgba(255, 244, 184, 0.92)');
  hGrad.addColorStop(0.45, 'rgba(255, 210, 110, 0.42)');
  hGrad.addColorStop(1, 'rgba(255, 200, 90, 0)');
  hctx.fillStyle = hGrad;
  hctx.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const lampMetalMat = new THREE.MeshLambertMaterial({ color: 0x455852 });
  const lampBaseGeo = new THREE.CylinderGeometry(0.26, 0.4, 1.0, 10);
  const lampPoleGeo = new THREE.CylinderGeometry(0.1, 0.14, 4.9, 8);
  const lampBulbGeo = new THREE.SphereGeometry(0.42, 10, 10);
  const lampCapGeo = new THREE.ConeGeometry(0.62, 0.5, 10);

  // Cozy Animal Crossing Rounded Village Streetlamps (glow halos + only 2 pooled central PointLights for 60fps!)
  function createVillageLamp(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(lampBaseGeo, lampMetalMat);
    base.position.y = 0.5;
    g.add(base);
    const pole = new THREE.Mesh(lampPoleGeo, lampMetalMat);
    pole.position.y = 3.4;
    g.add(pole);
    const bulb = new THREE.Mesh(lampBulbGeo, new THREE.MeshBasicMaterial({ color: 0xfff0b3 }));
    bulb.position.y = 6.1;
    g.add(bulb);
    const cap = new THREE.Mesh(lampCapGeo, lampMetalMat);
    cap.position.y = 6.62;
    g.add(cap);
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, 6.1, 0);
    halo.scale.set(5.4, 5.4, 1);
    halo.visible = false;
    g.add(halo);
    villageLampBulbs.push(bulb);
    villageLampHalos.push(halo);
    plazaGroup.add(g);
    plazaColliders.push({ kind: 'circle', x, z, r: 0.55, tag: 'lamp' });
  }
  [
    [-15, -16],
    [15, -16],
    [-46, -16],
    [46, -16],
    [-15, 16],
    [15, 16],
    [-58, 16],
    [58, 16],
    [-15, 58],
    [15, 58],
    [-68, 56],
    [58, 58],
    [-15, 105],
    [15, 105],
    [-95, 16],
    [95, 16],
  ].forEach(([x, z]) => createVillageLamp(x, z));

  // Just 2 warm night-time PointLights for the plaza court (instead of 14 heavy lights!)
  [
    [-22, 12, -8],
    [22, 12, 18],
  ].forEach(([lx, ly, lz]) => {
    const lt = new THREE.PointLight(0xffd584, 0, 120, 1.2);
    lt.position.set(lx, ly, lz);
    plazaGroup.add(lt);
    villageLampLights.push(lt);
  });

  // Cozy Animal Crossing Wooden Picket Fence around island perimeter
  const picketMat = new THREE.MeshLambertMaterial({ color: 0xf4e8d1 });
  const railMat = new THREE.MeshLambertMaterial({ color: 0xd9c29c });
  const picketGeo = new THREE.CylinderGeometry(0.32, 0.35, 2.3, 6);
  const picketPositions: [number, number][] = [];
  for (let i = -154; i <= 154; i += 6) {
    picketPositions.push([i, -154], [i, 154], [-154, i], [154, i]);
  }
  const picketInst = new THREE.InstancedMesh(picketGeo, picketMat, picketPositions.length);
  const dummy = new THREE.Object3D();
  picketPositions.forEach(([px, pz], idx) => {
    dummy.position.set(px, 1.15, pz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    picketInst.setMatrixAt(idx, dummy.matrix);
  });
  picketInst.computeBoundingSphere();
  plazaGroup.add(picketInst);

  [
    [308, 0.32, 0.22, 0, 1.55, -154],
    [308, 0.32, 0.22, 0, 1.55, 154],
    [0.22, 0.32, 308, -154, 1.55, 0],
    [0.22, 0.32, 308, 154, 1.55, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railMat);
    rail.position.set(x, y, z);
    plazaGroup.add(rail);
  });

  // Lush InstancedMesh Animal Crossing Fluffy Round-Canopy Trees + Fruit Trees (fast Lambert)
  const treeCoords: [number, number, number][] = [];
  const seeded = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < 120; i++) {
    const tx = (seeded(i * 3 + 1) - 0.5) * 290;
    const tz = (seeded(i * 3 + 2) - 0.5) * 290;
    if (Math.abs(tx) < 18) continue;
    if (Math.abs(tz - 16) < 18) continue;
    if (tz < -8 && tz > -52 && tx > -76 && tx < 78) continue;
    if (Math.hypot(tx, tz - 4) < 46) continue;
    if (Math.hypot(tx - 78, tz + 42) < 16) continue;
    if (tx > -72 && tx < -14 && tz > 54 && tz < 102) continue;
    if (tx > 48 && tx < 80 && tz > 24 && tz < 52) continue;
    treeCoords.push([tx, tz, 0.85 + seeded(i * 3 + 3) * 0.45]);
  }

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.45, 0.72, 3.6, 8),
    new THREE.MeshLambertMaterial({ color: 0x8c552b }),
    treeCoords.length
  );
  const leafMainInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(2.55, 12, 10),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    treeCoords.length
  );
  const leafTopInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1.85, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    treeCoords.length
  );
  const leafPalette = [0x2ecc40, 0x4cd936, 0x1fb547, 0x70e038, 0xff6b9d];
  const fruitPositions: [number, number, number, number][] = [];
  const tmpCol = new THREE.Color();

  treeCoords.forEach(([tx, tz, sc], idx) => {
    dummy.position.set(tx, 1.8 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.set(0, seeded(idx) * Math.PI * 2, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    plazaColliders.push({ kind: 'circle', x: tx, z: tz, r: 0.85 * sc, tag: 'tree' });

    dummy.position.set(tx, 4.7 * sc, tz);
    dummy.scale.set(sc * 1.08, sc * 0.92, sc * 1.08);
    dummy.updateMatrix();
    leafMainInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, 6.2 * sc, tz);
    dummy.scale.set(sc, sc * 0.88, sc);
    dummy.updateMatrix();
    leafTopInst.setMatrixAt(idx, dummy.matrix);

    const colHex = idx % 9 === 0 ? leafPalette[4] : leafPalette[idx % 4];
    tmpCol.setHex(colHex);
    leafMainInst.setColorAt(idx, tmpCol);
    tmpCol.offsetHSL(0, 0, 0.05);
    leafTopInst.setColorAt(idx, tmpCol);

    if (idx % 3 === 0 && idx % 9 !== 0) {
      const fCol = idx % 6 === 0 ? 0xff2e4c : 0xff9100;
      fruitPositions.push([tx + 1.5 * sc, 4.4 * sc, tz + 1.2 * sc, fCol]);
      fruitPositions.push([tx - 1.4 * sc, 4.9 * sc, tz + 1.3 * sc, fCol]);
    }
  });
  trunkInst.computeBoundingSphere();
  leafMainInst.computeBoundingSphere();
  leafTopInst.computeBoundingSphere();
  plazaGroup.add(trunkInst, leafMainInst, leafTopInst);

  let fruitInstRef: THREE.InstancedMesh | null = null;
  if (fruitPositions.length > 0) {
    const fruitInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.42, 8, 8),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      fruitPositions.length
    );
    fruitPositions.forEach(([fx, fy, fz, col], idx) => {
      dummy.position.set(fx, fy, fz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fruitInst.setMatrixAt(idx, dummy.matrix);
      tmpCol.setHex(col);
      fruitInst.setColorAt(idx, tmpCol);
    });
    fruitInst.computeBoundingSphere();
    fruitInstRef = fruitInst;
    plazaGroup.add(fruitInst);
  }

  // Snow-Laden Swiss Alpine Spruce/Pine Cones (InstancedMesh, visible ONLY in Zermatt!)
  const pineLowInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.65, 3.6, 8),
    new THREE.MeshLambertMaterial({ color: 0x1e4d3a }),
    treeCoords.length
  );
  const pineMidInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.1, 3.2, 8),
    new THREE.MeshLambertMaterial({ color: 0x245e47 }),
    treeCoords.length
  );
  const pineSnowInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.65, 2.55, 8),
    new THREE.MeshLambertMaterial({ color: 0xf8fbff }),
    treeCoords.length
  );
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const rotY = seeded(idx + 50) * Math.PI * 2;
    dummy.rotation.set(0, rotY, 0);
    dummy.position.set(tx, 3.7 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    pineLowInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, 5.55 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    pineMidInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx, 7.15 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    pineSnowInst.setMatrixAt(idx, dummy.matrix);
  });
  pineLowInst.computeBoundingSphere();
  pineMidInst.computeBoundingSphere();
  pineSnowInst.computeBoundingSphere();
  zermattThemeGroup.add(pineLowInst, pineMidInst, pineSnowInst);

  const seoulLeafPalette = [0xffa6c9, 0xffc4db, 0xffd54f, 0x3ba86b, 0xff85b3];
  const tokyoLeafPalette = [0xffb7c5, 0xffd1dc, 0xdc2626, 0xef4444, 0x2f7d4b];
  const applyTreePalette = (village: VillageId) => {
    const isSeoul = village === 'seoul';
    const isTokyo = village === 'tokyo';
    const isZermatt = village === 'zermatt';
    leafMainInst.visible = !isZermatt;
    leafTopInst.visible = !isZermatt;
    if (!isZermatt) {
      for (let idx = 0; idx < treeCoords.length; idx++) {
        const colHex = isTokyo
          ? tokyoLeafPalette[idx % tokyoLeafPalette.length]
          : isSeoul
            ? seoulLeafPalette[idx % seoulLeafPalette.length]
            : idx % 9 === 0
              ? leafPalette[4]
              : leafPalette[idx % 4];
        tmpCol.setHex(colHex);
        leafMainInst.setColorAt(idx, tmpCol);
        tmpCol.offsetHSL(0, 0, 0.05);
        leafTopInst.setColorAt(idx, tmpCol);
      }
      if (leafMainInst.instanceColor) leafMainInst.instanceColor.needsUpdate = true;
      if (leafTopInst.instanceColor) leafTopInst.instanceColor.needsUpdate = true;
    }
    if (fruitInstRef) fruitInstRef.visible = village === 'london';
  };

  // Cheerful Animal Crossing Flower Clusters (InstancedMesh petals - hidden in snowy Zermatt)
  const flowerCount = 140;
  const flowerInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.32, 6, 6),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    flowerCount
  );
  const flowerColors = [0xff3e86, 0xffd60a, 0xffffff, 0xff6b35, 0x38b6ff];
  for (let i = 0; i < flowerCount; i++) {
    const ang = seeded(i * 5 + 11) * Math.PI * 2;
    const rad = 45 + seeded(i * 5 + 12) * 95;
    let fx = Math.cos(ang) * rad;
    let fz = Math.sin(ang) * rad + 10;
    if (fx > -70 && fx < -16 && fz > 56 && fz < 100) {
      fx = Math.abs(fx);
    }
    if (fx > 50 && fx < 78 && fz > 25 && fz < 50) {
      fz = -fz;
    }
    dummy.position.set(fx, 0.22, fz);
    dummy.scale.set(1.2, 0.65, 1.2);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(flowerColors[i % flowerColors.length]);
    flowerInst.setColorAt(i, tmpCol);
  }
  flowerInst.computeBoundingSphere();
  plazaGroup.add(flowerInst);

  // Continuous Falling Snowflakes for Zermatt Village (single THREE.Points draw call, zero per-frame GC!)
  const SNOW_COUNT = 1200;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSpeeds = new Float32Array(SNOW_COUNT);
  const snowPhases = new Float32Array(SNOW_COUNT);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPositions[i * 3] = (seeded(i * 11 + 1) - 0.5) * 290;
    snowPositions[i * 3 + 1] = 0.5 + seeded(i * 11 + 2) * 48;
    snowPositions[i * 3 + 2] = (seeded(i * 11 + 3) - 0.5) * 290;
    snowSpeeds[i] = 2.4 + seeded(i * 11 + 4) * 3.1;
    snowPhases[i] = seeded(i * 11 + 5) * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  const snowPosAttr = new THREE.BufferAttribute(snowPositions, 3);
  snowGeo.setAttribute('position', snowPosAttr);

  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 64;
  snowCanvas.height = 64;
  const sCtx = snowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  sGrad.addColorStop(0.55, 'rgba(240, 249, 255, 0.85)');
  sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 64, 64);
  const snowTex = new THREE.CanvasTexture(snowCanvas);
  snowTex.colorSpace = THREE.SRGBColorSpace;

  const snowPoints = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      map: snowTex,
      color: 0xffffff,
      size: 0.92,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  plazaGroup.add(snowPoints);

  const updateVillageWeather = (elapsedSec: number, dt: number) => {
    villageBackdrops.update(elapsedSec, dt);
    if (!snowPoints.visible) return;
    const arr = snowPosAttr.array as Float32Array;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const idx3 = i * 3;
      const ph = snowPhases[i];
      arr[idx3] += Math.sin(elapsedSec * 0.85 + ph) * 1.35 * dt + 0.45 * dt;
      arr[idx3 + 1] -= snowSpeeds[i] * dt;
      arr[idx3 + 2] += Math.cos(elapsedSec * 0.72 + ph) * 1.05 * dt;
      if (arr[idx3 + 1] < 0.2) {
        arr[idx3 + 1] = 46 + (i % 7);
      }
      if (arr[idx3] > 145) arr[idx3] = -145;
      if (arr[idx3] < -145) arr[idx3] = 145;
      if (arr[idx3 + 2] > 145) arr[idx3 + 2] = -145;
      if (arr[idx3 + 2] < -145) arr[idx3 + 2] = 145;
    }
    snowPosAttr.needsUpdate = true;
  };

  // Fluffy Stylized Floating Animal Crossing Clouds (single InstancedMesh draw call!)
  const cloudsGroup = new THREE.Group();
  const cloudPuffOffsets = [
    [0, 0, 0, 5.5],
    [-4.2, -0.6, 0.5, 4.0],
    [4.4, -0.5, -0.3, 4.2],
    [0.8, 1.6, 0.4, 3.8],
  ];
  const cloudCount = 12;
  const cloudInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    cloudCount * cloudPuffOffsets.length
  );
  let cIdx = 0;
  for (let i = 0; i < cloudCount; i++) {
    const cx = (seeded(i * 7 + 1) - 0.5) * 320;
    const cy = 44 + seeded(i * 7 + 2) * 18;
    const cz = (seeded(i * 7 + 3) - 0.5) * 320;
    cloudPuffOffsets.forEach(([px, py, pz, r]) => {
      dummy.position.set(cx + px, cy + py, cz + pz);
      dummy.scale.set(r, r, r);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cloudInst.setMatrixAt(cIdx++, dummy.matrix);
    });
  }
  cloudInst.computeBoundingSphere();
  cloudsGroup.add(cloudInst);
  plazaGroup.add(cloudsGroup);

  // Cozy Wooden Park Benches (exact same coordinates as original!)
  const benchWoodMat = new THREE.MeshLambertMaterial({ color: 0xd97d34 });
  const benchLegMat = new THREE.MeshLambertMaterial({ color: 0x2d4a3e });
  [
    [-22, 2, 0],
    [22, 2, 0],
    [-22, 32, Math.PI],
    [22, 32, Math.PI],
    [-48, 2, 0],
    [48, 2, 0],
  ].forEach(([x, z, ry], i) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const s = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.18, 0.96), benchWoodMat);
    s.position.y = 0.58;
    s.castShadow = true;
    g.add(s);
    const b = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.62, 0.14), benchWoodMat);
    b.position.set(0, 0.94, -0.4);
    g.add(b);
    [-1.35, 1.35].forEach((lx) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.58, 0.84), benchLegMat);
      l.position.set(lx, 0.29, 0);
      g.add(l);
    });
    plazaGroup.add(g);
    const benchName = `런던 빌리지 벤치 #${i + 1}`;
    plazaBenches.push({
      name: benchName,
      x,
      z,
      seatPos: new THREE.Vector3(x, 0, z),
      lookTarget: new THREE.Vector3(x + Math.sin(ry) * 4, 0, z + Math.cos(ry) * 4),
    });
    plazaColliders.push({
      kind: 'box',
      minX: x - 1.72,
      maxX: x + 1.72,
      minZ: z - 0.58,
      maxZ: z + 0.58,
      tag: `bench:${benchName}`,
    });
  });

  // Resident-owned parked 2-seater vehicle (demonstrates G-key ride permission request even solo; only owner can drive!)
  const npcRoadster = buildPremiumVehicle('convertible', '#69b8f0', 'none', maxAniso, {
    id: 'veh_npc_doyun',
    ownerId: 'npc_doyun',
    ownerName: '도윤',
    isNpcDemo: true,
  });
  npcRoadster.group.position.set(-14, 0, 10);
  npcRoadster.group.rotation.y = Math.PI * 0.25;
  plazaGroup.add(npcRoadster.group);
  plazaVehicles.push(npcRoadster);

  // ==========================================
  // 2. STYLE BOUTIQUE (COZY ABLE-STYLE FITTING ROOM) & VIP GARAGE SHOWROOM
  // ==========================================
  const sFl = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 26),
    new THREE.MeshLambertMaterial({ map: createFloorTex('shop', 6, maxAniso) })
  );
  sFl.rotation.x = -Math.PI / 2;
  shopGroup.add(sFl);

  const sWm = new THREE.MeshLambertMaterial({ color: 0xf7efe0 });
  const sTrim = new THREE.MeshLambertMaterial({ color: 0xc29362 });
  [
    [26, 10, 0.5, 0, 5, -7],
    [0.5, 10, 26, -10, 5, 0],
    [0.5, 10, 26, 10, 5, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sWm);
    m.position.set(x, y, z);
    shopGroup.add(m);
  });
  // Wainscoting wood rail + woven cozy rug under fitting pedestal
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(24, 2.2, 0.55), new THREE.MeshLambertMaterial({ color: 0xdbe6d5 }));
  wainscot.position.set(0, 1.1, -6.92);
  shopGroup.add(wainscot);

  const rug = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 0.04, 32),
    new THREE.MeshLambertMaterial({ color: 0xf0c987 })
  );
  rug.position.y = 0.02;
  shopGroup.add(rug);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.28, 40), sTrim);
  ped.position.y = 0.14;
  shopGroup.add(ped);
  const pedR = new THREE.Mesh(
    new THREE.TorusGeometry(2.16, 0.05, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0x45b87b })
  );
  pedR.rotation.x = Math.PI / 2;
  pedR.position.y = 0.29;
  shopGroup.add(pedR);

  const sSign = createSignMesh(6.4, 1.85, '스타일 샵', '런던 빌리지 피팅 스튜디오', '#45b87b', '#fffaf0', maxAniso);
  sSign.position.set(0, 4.4, -6.6);
  shopGroup.add(sSign);
  const shopSpot = new THREE.PointLight(0xfff6e5, 95, 28);
  shopSpot.position.set(1.2, 5.8, 4.5);
  shopGroup.add(shopSpot);

  // VIP GARAGE (Playful Toy-Workshop Showroom)
  const gFl = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshStandardMaterial({ map: createFloorTex('garage', 8, maxAniso), roughness: 0.5 })
  );
  gFl.rotation.x = -Math.PI / 2;
  garageGroup.add(gFl);

  const gWm = new THREE.MeshStandardMaterial({ color: 0xe6f2ee, roughness: 0.78 });
  [
    [34, 12, 0.5, 0, 6, -9],
    [0.5, 12, 34, -13, 6, 0],
    [0.5, 12, 34, 13, 6, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gWm);
    m.position.set(x, y, z);
    garageGroup.add(m);
  });

  const gPed = new THREE.Mesh(
    new THREE.CylinderGeometry(3.45, 3.75, 0.26, 48),
    new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.55 })
  );
  gPed.position.y = 0.13;
  garageGroup.add(gPed);
  const gPedR = new THREE.Mesh(
    new THREE.TorusGeometry(3.52, 0.06, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0x3ba7c9 })
  );
  gPedR.rotation.x = Math.PI / 2;
  gPedR.position.y = 0.27;
  garageGroup.add(gPedR);

  const gSign = createSignMesh(7.8, 2.2, 'VIP 차고', '2인승 토이카 & 호버바이크 쇼룸', '#3ba7c9', '#fffaf0', maxAniso);
  gSign.position.set(0, 5.2, -8.6);
  garageGroup.add(gSign);
  const gSpot1 = new THREE.PointLight(0xfff9eb, 125, 32);
  gSpot1.position.set(2, 7.5, 5);
  garageGroup.add(gSpot1);
  const gSpot2 = new THREE.PointLight(0xd9f5ff, 85, 28);
  gSpot2.position.set(-4, 6, 4);
  garageGroup.add(gSpot2);

  const garagePreviewHolder = new THREE.Group();
  garagePreviewHolder.position.set(0, 0.26, 0);
  garageGroup.add(garagePreviewHolder);

  // ==========================================
  // 3. CLUB 1 (PULSE · COZY ISLAND LIVE HOUSE) & CLUB 2 (NOIR · STARLIGHT 360° LOUNGE)
  // ==========================================
  const club1Floor2Mat = new THREE.MeshLambertMaterial({ color: 0x453a54, transparent: true, opacity: 1.0 });
  const club1RailMat = new THREE.MeshLambertMaterial({ color: 0x6ee7c2, transparent: true, opacity: 1.0 });
  const club2Floor2Mat = new THREE.MeshLambertMaterial({ color: 0x2c474a, transparent: true, opacity: 1.0 });

  // CLUB 1 (PULSE)
  const limeFlashLight1 = new THREE.PointLight(0x7be892, 220, 110);
  limeFlashLight1.position.set(-18, 15, -10);
  club1Group.add(limeFlashLight1);
  const blueFlashLight1 = new THREE.PointLight(0x69d2ff, 220, 110);
  blueFlashLight1.position.set(18, 15, -10);
  club1Group.add(blueFlashLight1);
  const djSpot1 = new THREE.PointLight(0xff7aa8, 220, 100);
  djSpot1.position.set(0, 15, 14);
  club1Group.add(djSpot1);
  const strobeLight1 = new THREE.PointLight(0xfff7e6, 0, 160);
  strobeLight1.position.set(0, 16, 0);
  club1Group.add(strobeLight1);

  const f1 = new THREE.Mesh(
    new THREE.PlaneGeometry(72, 72),
    new THREE.MeshLambertMaterial({ map: createFloorTex('club_wood', 14, maxAniso) })
  );
  f1.rotation.x = -Math.PI / 2;
  club1Group.add(f1);
  club1Walkables.push(f1);

  const wm1 = new THREE.MeshLambertMaterial({ color: 0x2b2638 });
  [
    [72, 19, 0.8, 0, 9.5, -36],
    [72, 19, 0.8, 0, 9.5, 36],
    [0.8, 19, 72, -36, 9.5, 0],
    [0.8, 19, 72, 36, 9.5, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm1);
    m.position.set(x, y, z);
    club1Group.add(m);
  });
  addExit(club1Group, -11, 35.2, maxAniso, exitSignUpdaters);

  // 2F Balcony + Glass Railings + Glowing Pastel Stairs (pooled geometries & materials!)
  const glassRailMat = new THREE.MeshBasicMaterial({ color: 0xdff5ff, transparent: true, opacity: 0.24, depthWrite: false });
  [
    [15, 42, -28.5, 1],
    [15, 42, 28.5, 1],
    [72, 14, 0, 29],
  ].forEach(([w, d, x, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), club1Floor2Mat);
    m.position.set(x, FLOOR2_Y - 0.2, z);
    club1Group.add(m);
    club1Walkables.push(m);
  });
  [
    [0.15, 42, -21.05, 1],
    [0.15, 42, 21.05, 1],
    [32.8, 0.15, 0, 22.05],
  ].forEach(([w, d, x, z]) => {
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, 1.15, d), glassRailMat);
    g.position.set(x, FLOOR2_Y + 0.575, z);
    club1Group.add(g);
    const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.12, d + 0.05), club1RailMat);
    r.position.set(x, FLOOR2_Y + 1.18, z);
    club1Group.add(r);
  });
  const stair1Geo = new THREE.BoxGeometry(4, FLOOR2_Y / 18, 14 / 18 + 0.06);
  const stair1Mat = new THREE.MeshLambertMaterial({ color: 0x4d4360 });
  const stair1StripGeo = new THREE.BoxGeometry(3.9, 0.05, 0.07);
  const stair1StripMat = new THREE.MeshBasicMaterial({ color: 0x7be892 });
  [-18.5, 18.5].forEach((cx) => {
    for (let i = 0; i < 18; i++) {
      const h = (FLOOR2_Y / 18) * (i + 1);
      const z = 8 + (14 / 18) * (i + 0.5);
      const st = new THREE.Mesh(stair1Geo, stair1Mat);
      st.position.set(cx, h - FLOOR2_Y / 36, z);
      club1Group.add(st);
      club1Walkables.push(st);
      const sp = new THREE.Mesh(stair1StripGeo, stair1StripMat);
      sp.position.set(cx, h + 0.01, z - 14 / 36);
      club1Group.add(sp);
    }
  });

  // Cozy Stylized Live Stage + LED Screen
  const stage1 = new THREE.Group();
  stage1.position.set(0, 0, -29.5);
  const s1B = new THREE.Mesh(new THREE.BoxGeometry(28, 1.4, 8.2), new THREE.MeshLambertMaterial({ color: 0x5c4638 }));
  s1B.position.y = 0.7;
  stage1.add(s1B);
  const s1D = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 2.0), new THREE.MeshLambertMaterial({ color: 0x30293d }));
  s1D.position.set(0, 2.07, 1.6);
  stage1.add(s1D);

  const djLedBars1: THREE.Mesh[] = [];
  const djBarGeo = new THREE.BoxGeometry(0.48, 2.2, 0.24);
  const djBarGreen = new THREE.MeshBasicMaterial({ color: 0x7be892 });
  const djBarBlue = new THREE.MeshBasicMaterial({ color: 0x69d2ff });
  for (let i = -3; i <= 3; i++) {
    const b = new THREE.Mesh(djBarGeo, i % 2 === 0 ? djBarGreen : djBarBlue);
    b.position.set(i * 1.15, 2.4, 2.65);
    stage1.add(b);
    djLedBars1.push(b);
  }
  const speakers1: THREE.Mesh[] = [];
  const speakerGeo = new THREE.BoxGeometry(3.2, 6.8, 2.8);
  const speakerMat = new THREE.MeshLambertMaterial({ color: 0x2a2636 });
  [-10.2, 10.2].forEach((sx) => {
    const sp = new THREE.Mesh(speakerGeo, speakerMat);
    sp.position.set(sx, 4.8, 0.6);
    stage1.add(sp);
    speakers1.push(sp);
  });

  const led1C = document.createElement('canvas');
  led1C.width = 1024;
  led1C.height = 320;
  const led1Ctx = led1C.getContext('2d')!;
  const led1Tex = new THREE.CanvasTexture(led1C);
  led1Tex.anisotropy = maxAniso;
  led1Tex.colorSpace = THREE.SRGBColorSpace;
  function updateLed1(m: string, a = 'DJ ASTER', col = '#7be892') {
    led1Ctx.fillStyle = '#1b1829';
    led1Ctx.fillRect(0, 0, 1024, 320);
    led1Ctx.strokeStyle = col;
    led1Ctx.lineWidth = 10;
    led1Ctx.beginPath();
    led1Ctx.roundRect(14, 14, 996, 292, 32);
    led1Ctx.stroke();
    led1Ctx.fillStyle = '#7de2ff';
    led1Ctx.font = 'bold 28px "Nunito", "Noto Sans KR", sans-serif';
    led1Ctx.textAlign = 'center';
    led1Ctx.fillText(`✦ CLUB PULSE · ${a} ✦`, 512, 82);
    led1Ctx.fillStyle = '#fff9ec';
    led1Ctx.font = 'bold 50px "Nunito", "Noto Sans KR", sans-serif';
    led1Ctx.fillText(m, 512, 198);
    led1Tex.needsUpdate = true;
  }
  updateLed1('LONDON VILLAGE · VIP TABLE OPEN', 'DJ ASTER');
  const led1M = new THREE.Mesh(new THREE.PlaneGeometry(26, 7.6), new THREE.MeshBasicMaterial({ map: led1Tex }));
  led1M.position.set(0, 7.8, -3.2);
  stage1.add(led1M);
  club1Group.add(stage1);
  club1Colliders.push({
    kind: 'box',
    minX: -14.2,
    maxX: 14.2,
    minZ: -33.8,
    maxZ: -25.2,
    yMin: -1,
    yMax: 2.8,
    tag: 'stage1',
  });

  // Cozy Rounded VIP Tables in Club 1 (pooled geometries & fast Lambert materials!)
  const tTop1 = new THREE.MeshLambertMaterial({ color: 0xf4ead5 });
  const tSf1 = new THREE.MeshLambertMaterial({ color: 0xd66b88 });
  const tLegMat = new THREE.MeshLambertMaterial({ color: 0x8b6242 });
  const tTopGeo = new THREE.CylinderGeometry(1.5, 1.5, 0.16, 16);
  const tEdgeGeo = new THREE.TorusGeometry(1.52, 0.055, 6, 18);
  const tLegGeo = new THREE.CylinderGeometry(0.35, 0.48, 0.84, 10);
  const tSofa1Geo = new THREE.BoxGeometry(2.1, 0.56, 0.72);
  const accMatCache = new Map<number, THREE.MeshBasicMaterial>();
  const getAccMat = (hex: number) => {
    let m = accMatCache.get(hex);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: hex });
      accMatCache.set(hex, m);
    }
    return m;
  };
  let c1i = 1;
  function addC1T(x: number, y: number, z: number, acc: number) {
    const id = `club1_t${c1i}`;
    const name = `PULSE #${c1i++}`;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const top = new THREE.Mesh(tTopGeo, tTop1);
    top.position.y = 0.86;
    g.add(top);
    const ed = new THREE.Mesh(tEdgeGeo, getAccMat(acc));
    ed.rotation.x = Math.PI / 2;
    ed.position.y = 0.84;
    g.add(ed);
    const lg = new THREE.Mesh(tLegGeo, tLegMat);
    lg.position.y = 0.42;
    g.add(lg);
    [-1.85, 1.85].forEach((dz) => {
      const s = new THREE.Mesh(tSofa1Geo, tSf1);
      s.position.set(0, 0.28, dz);
      g.add(s);
    });
    const bottlesGroup = new THREE.Group();
    g.add(bottlesGroup);
    const sg = mkTableSign(name, '#5a422f', maxAniso);
    g.add(sg.sprite);
    club1Group.add(g);
    club1Tables.push({
      id,
      club: 'club1',
      name,
      x,
      y,
      z,
      seatPos: new THREE.Vector3(x - 0.55, y, z + 1.85),
      seatPositions: [
        new THREE.Vector3(x - 0.55, y, z + 1.85),
        new THREE.Vector3(x + 0.55, y, z + 1.85),
        new THREE.Vector3(x - 0.55, y, z - 1.85),
        new THREE.Vector3(x + 0.55, y, z - 1.85),
      ],
      lookTarget: new THREE.Vector3(x, y, z),
      updateSign: sg.updateSign,
      bottlesGroup,
    });
    club1Colliders.push(
      { kind: 'circle', x, z, r: 1.62, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` },
      { kind: 'box', minX: x - 1.12, maxX: x + 1.12, minZ: z - 2.25, maxZ: z - 1.45, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` },
      { kind: 'box', minX: x - 1.12, maxX: x + 1.12, minZ: z + 1.45, maxZ: z + 2.25, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` }
    );
  }
  [-15, -7, 1, 9, 17].forEach((z, i) => {
    addC1T(-28.5, 0, z, i % 2 === 0 ? 0x7be892 : 0x69d2ff);
    addC1T(28.5, 0, z, i % 2 === 0 ? 0x69d2ff : 0x7be892);
  });
  [-14, -5, 4, 13].forEach((z) => {
    addC1T(-28.5, FLOOR2_Y, z, 0xf2c14e);
    addC1T(28.5, FLOOR2_Y, z, 0xf2c14e);
  });
  [-12, 0, 12].forEach((x) => addC1T(x, FLOOR2_Y, 29.5, 0xff7aa8));

  // CLUB 2 (NOIR · STARLIGHT 360° LOUNGE)
  const goldLight2 = new THREE.PointLight(0xffd670, 220, 110);
  goldLight2.position.set(16, 15, 10);
  club2Group.add(goldLight2);
  const limeFlashLight2 = new THREE.PointLight(0x7be8c2, 220, 110);
  limeFlashLight2.position.set(-16, 15, -10);
  club2Group.add(limeFlashLight2);
  const strobeLight2 = new THREE.PointLight(0xfff8e6, 0, 160);
  strobeLight2.position.set(0, 16, 0);
  club2Group.add(strobeLight2);

  const f2C = new THREE.Mesh(
    new THREE.PlaneGeometry(72, 72),
    new THREE.MeshLambertMaterial({ map: createFloorTex('club_terrazzo', 12, maxAniso) })
  );
  f2C.rotation.x = -Math.PI / 2;
  club2Group.add(f2C);
  club2Walkables.push(f2C);

  const wm2 = new THREE.MeshLambertMaterial({ color: 0x20383c });
  [
    [72, 19, 0.8, 0, 9.5, -36],
    [72, 19, 0.8, 0, 9.5, 36],
    [0.8, 19, 72, -36, 9.5, 0],
    [0.8, 19, 72, 36, 9.5, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm2);
    m.position.set(x, y, z);
    club2Group.add(m);
  });
  addExit(club2Group, 0, 35.2, maxAniso, exitSignUpdaters);

  const djP = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 6.2, 1.2, 24),
    new THREE.MeshLambertMaterial({ color: 0x453b34 })
  );
  djP.position.y = 0.6;
  club2Group.add(djP);
  const djR = new THREE.Mesh(
    new THREE.TorusGeometry(5.8, 0.14, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd670 })
  );
  djR.rotation.x = Math.PI / 2;
  djR.position.y = 1.22;
  club2Group.add(djR);
  club2Colliders.push({ kind: 'circle', x: 0, z: 0, r: 6.1, yMin: -1, yMax: 2.8, tag: 'dj2' });

  const led2C = document.createElement('canvas');
  led2C.width = 1024;
  led2C.height = 320;
  const led2Ctx = led2C.getContext('2d')!;
  const led2Tex = new THREE.CanvasTexture(led2C);
  led2Tex.anisotropy = maxAniso;
  led2Tex.colorSpace = THREE.SRGBColorSpace;
  function updateLed2(m: string, a = 'DJ NOIR', col = '#ffd670') {
    led2Ctx.fillStyle = '#182b2e';
    led2Ctx.fillRect(0, 0, 1024, 320);
    led2Ctx.strokeStyle = col;
    led2Ctx.lineWidth = 10;
    led2Ctx.beginPath();
    led2Ctx.roundRect(14, 14, 996, 292, 32);
    led2Ctx.stroke();
    led2Ctx.fillStyle = '#7be8c2';
    led2Ctx.font = 'bold 28px "Nunito", "Noto Sans KR", sans-serif';
    led2Ctx.textAlign = 'center';
    led2Ctx.fillText(`✦ CLUB NOIR 360° · ${a} ✦`, 512, 82);
    led2Ctx.fillStyle = '#fff9ec';
    led2Ctx.font = 'bold 48px "Nunito", "Noto Sans KR", sans-serif';
    led2Ctx.fillText(m, 512, 198);
    led2Tex.needsUpdate = true;
  }
  updateLed2('NOIR STARLIGHT · VIP TABLE OPEN', 'DJ NOIR');

  const led2Cube = new THREE.Group();
  led2Cube.position.set(0, 10.2, 0);
  const led2Mat = new THREE.MeshBasicMaterial({ map: led2Tex });
  const led2FaceGeo = new THREE.PlaneGeometry(12.4, 3.9);
  [
    [0, 0, 6.2, 0],
    [0, 0, -6.2, Math.PI],
    [6.2, 0, 0, Math.PI / 2],
    [-6.2, 0, 0, -Math.PI / 2],
  ].forEach(([x, y, z, ry]) => {
    const p = new THREE.Mesh(led2FaceGeo, led2Mat);
    p.position.set(x, y, z);
    p.rotation.y = ry;
    led2Cube.add(p);
  });
  club2Group.add(led2Cube);

  [
    [72, 14, 0, -29],
    [72, 14, 0, 29],
    [14, 44, -29, 0],
    [14, 44, 29, 0],
  ].forEach(([w, d, x, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), club2Floor2Mat);
    m.position.set(x, FLOOR2_Y - 0.2, z);
    club2Group.add(m);
    club2Walkables.push(m);
  });

  const gRail = new THREE.MeshLambertMaterial({ color: 0xf2c14e });
  const stair2Geo = new THREE.BoxGeometry(11 / 16 + 0.06, FLOOR2_Y / 16, 5.2);
  const stair2Mat = new THREE.MeshLambertMaterial({ color: 0x325052 });
  const stair2StripGeo = new THREE.BoxGeometry(0.08, 0.05, 5.1);
  const stair2StripMat = new THREE.MeshBasicMaterial({ color: 0xffd670 });
  [-1, 1].forEach((dir) => {
    for (let i = 0; i < 16; i++) {
      const h = (FLOOR2_Y / 16) * (i + 1);
      const x = dir * (11 + (11 / 16) * (i + 0.5));
      const st = new THREE.Mesh(stair2Geo, stair2Mat);
      st.position.set(x, h - FLOOR2_Y / 32, 0);
      club2Group.add(st);
      club2Walkables.push(st);
      const sp = new THREE.Mesh(stair2StripGeo, stair2StripMat);
      sp.position.set(x - dir * (11 / 32), h + 0.01, 0);
      club2Group.add(sp);
    }
  });

  const tTop2Mat = new THREE.MeshLambertMaterial({ color: 0xf7efe0 });
  const tSf2Mat = new THREE.MeshLambertMaterial({ color: 0xc28a58 });
  const tSofa2Geo = new THREE.BoxGeometry(2.4, 0.58, 0.78);
  let c2i = 1;
  [
    [-16, 0, -16],
    [16, 0, -16],
    [-16, 0, 16],
    [16, 0, 16],
    [-28, FLOOR2_Y, -14],
    [-28, FLOOR2_Y, 14],
    [28, FLOOR2_Y, -14],
    [28, FLOOR2_Y, 14],
    [-12, FLOOR2_Y, -28],
    [12, FLOOR2_Y, -28],
    [-12, FLOOR2_Y, 28],
    [12, FLOOR2_Y, 28],
  ].forEach(([x, y, z]) => {
    const id = `club2_t${c2i}`;
    const name = `NOIR VIP #${c2i++}`;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const top = new THREE.Mesh(tTopGeo, tTop2Mat);
    top.position.y = 0.86;
    g.add(top);
    const rim = new THREE.Mesh(tEdgeGeo, gRail);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.86;
    g.add(rim);
    const lg = new THREE.Mesh(tLegGeo, tLegMat);
    lg.position.y = 0.42;
    g.add(lg);
    [-2.0, 2.0].forEach((dz) => {
      const sf = new THREE.Mesh(tSofa2Geo, tSf2Mat);
      sf.position.set(0, 0.29, dz);
      g.add(sf);
    });
    const bottlesGroup = new THREE.Group();
    g.add(bottlesGroup);
    const sg = mkTableSign(name, '#5a422f', maxAniso);
    g.add(sg.sprite);
    club2Group.add(g);
    club2Tables.push({
      id,
      club: 'club2',
      name,
      x,
      y,
      z,
      seatPos: new THREE.Vector3(x - 0.6, y, z + 2.0),
      seatPositions: [
        new THREE.Vector3(x - 0.6, y, z + 2.0),
        new THREE.Vector3(x + 0.6, y, z + 2.0),
        new THREE.Vector3(x - 0.6, y, z - 2.0),
        new THREE.Vector3(x + 0.6, y, z - 2.0),
      ],
      lookTarget: new THREE.Vector3(x, y, z),
      updateSign: sg.updateSign,
      bottlesGroup,
    });
    club2Colliders.push(
      { kind: 'circle', x, z, r: 1.62, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` },
      { kind: 'box', minX: x - 1.25, maxX: x + 1.25, minZ: z - 2.42, maxZ: z - 1.58, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` },
      { kind: 'box', minX: x - 1.25, maxX: x + 1.25, minZ: z + 1.58, maxZ: z + 2.42, yMin: y - 1, yMax: y + 2.4, tag: `table:${id}` }
    );
  });

  // ==========================================
  // 5. SLAP ARENA INTERIOR (38x38 Championship Stadium)
  // ==========================================
  const slapFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 38),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.72, metalness: 0.15 })
  );
  slapFloor.rotation.x = -Math.PI / 2;
  slapGroup.add(slapFloor);
  slapWalkables.push(slapFloor);

  // Arena walls (dark stadium shell with crimson/blue neon horizontal bands)
  const arenaWallMat = new THREE.MeshLambertMaterial({ color: 0x0b1220 });
  [
    [38, 15, 0.8, 0, 7.5, -18],
    [38, 15, 0.8, 0, 7.5, 18],
    [0.8, 15, 38, -18, 7.5, 0],
    [0.8, 15, 38, 18, 7.5, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), arenaWallMat);
    m.position.set(x, y, z);
    slapGroup.add(m);
  });

  // Dramatic backlit arena banner behind stage
  const arenaBanner = createSignMesh(
    18,
    3.6,
    'LONDON SLAP ARENA',
    'PRECISION TIMING CHAMPIONSHIP  ·  SPACEBAR STRIKE',
    '#e63946',
    '#0f172a',
    maxAniso
  );
  arenaBanner.position.set(0, 6.8, -17.4);
  slapGroup.add(arenaBanner);

  // Horizontal blue/red neon stadium strips
  const stripBlue = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
  const stripRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  [-17.5, 17.5].forEach((wx) => {
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 34), stripBlue);
    b1.position.set(wx, 4.2, 0);
    slapGroup.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 34), stripRed);
    b2.position.set(wx, 9.5, 0);
    slapGroup.add(b2);
  });

  // Elevated center championship stage (y = 0.6)
  const stageBase = new THREE.Mesh(
    new THREE.BoxGeometry(10.4, 0.6, 6.4),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 })
  );
  stageBase.position.set(0, 0.3, -2.5);
  slapGroup.add(stageBase);

  const stageMatTop = new THREE.Mesh(
    new THREE.PlaneGeometry(9.8, 5.8),
    new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.65, metalness: 0.2 })
  );
  stageMatTop.rotation.x = -Math.PI / 2;
  stageMatTop.position.set(0, 0.615, -2.5);
  slapGroup.add(stageMatTop);

  // Glowing stage perimeter rim
  const stageRimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  [
    [10.45, 0.1, 0.12, 0, 0.62, 0.72],
    [10.45, 0.1, 0.12, 0, 0.62, -5.72],
    [0.12, 0.1, 6.45, -5.22, 0.62, -2.5],
    [0.12, 0.1, 6.45, 5.22, 0.62, -2.5],
  ].forEach(([w, h, d, x, y, z]) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stageRimMat);
    r.position.set(x, y, z);
    slapGroup.add(r);
  });

  // Narrow Slap Podium Table right in the center (matches PunchDown / Power Slap table!)
  const podiumGroup = new THREE.Group();
  podiumGroup.position.set(0, 0.6, -2.5);
  const podiumMetal = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.65 });
  const podiumTopMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.55, metalness: 0.25 });
  const podiumPed = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.96, 1.85), podiumMetal);
  podiumPed.position.y = 0.48;
  podiumGroup.add(podiumPed);
  const podiumTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 2.35), podiumTopMat);
  podiumTop.position.y = 1.01;
  podiumGroup.add(podiumTop);
  const podiumTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.04, 2.39),
    new THREE.MeshBasicMaterial({ color: 0xe63946 })
  );
  podiumTrim.position.y = 0.96;
  podiumGroup.add(podiumTrim);

  // White chalk powder bowl on podium edge
  const chalkBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.16, 0.12, 16),
    new THREE.MeshLambertMaterial({ color: 0x334155 })
  );
  chalkBowl.position.set(0, 1.12, 0.82);
  podiumGroup.add(chalkBowl);
  const chalkMound = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshLambertMaterial({ color: 0xf8fafc })
  );
  chalkMound.scale.set(1, 0.45, 1);
  chalkMound.position.set(0, 1.16, 0.82);
  podiumGroup.add(chalkMound);
  slapGroup.add(podiumGroup);

  // Fighter standing marker circles on stage (-1.45 & +1.45)
  [-1.45, 1.45].forEach((fx, idx) => {
    const mk = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x3b82f6 : 0xef4444, side: THREE.DoubleSide })
    );
    mk.rotation.x = -Math.PI / 2;
    mk.position.set(fx, 0.63, -2.5);
    slapGroup.add(mk);
  });

  // Overhead truss + 3 volumetric blue/white spotlight cones aimed at the stage
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
  const trussBar = new THREE.Mesh(new THREE.BoxGeometry(16, 0.35, 0.35), trussMat);
  trussBar.position.set(0, 11.2, -2.5);
  slapGroup.add(trussBar);

  const beamConfigs: Array<[number, number, number, number]> = [
    [-4.8, 0x3b82f6, 0.24, 0.12],
    [0, 0xe0f2fe, 0, 0.1],
    [4.8, 0x6366f1, -0.24, 0.12],
  ];
  beamConfigs.forEach(([bx, col, rz, op]) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 10.8, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: op,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    cone.position.set(bx * 0.72, 6.0, -2.5);
    cone.rotation.z = rz;
    slapGroup.add(cone);
  });

  const slapSpotLeft = new THREE.PointLight(0x60a5fa, 220, 26);
  slapSpotLeft.position.set(-4.2, 8.5, 0.5);
  const slapSpotRight = new THREE.PointLight(0xf8fafc, 220, 26);
  slapSpotRight.position.set(4.2, 8.5, 0.5);
  slapGroup.add(slapSpotLeft, slapSpotRight);

  // Stage Match Interaction Ring (E key to open Slap Match panel) & Exit Portal to Plaza
  addRing(slapGroup, 0, 3.6, 0xe63946);
  addExit(slapGroup, 0, 16.5, maxAniso, exitSignUpdaters);

  // Colliders for Slap Arena stage & walls
  slapColliders.push(
    { kind: 'box', minX: -5.4, maxX: 5.4, minZ: -5.9, maxZ: 0.9, tag: 'slap-stage' },
    { kind: 'box', minX: -18.5, maxX: 18.5, minZ: -18.5, maxZ: -17.3, tag: 'slap-wall' },
    { kind: 'box', minX: -18.5, maxX: 18.5, minZ: 17.3, maxZ: 18.5, tag: 'slap-wall' },
    { kind: 'box', minX: -18.5, maxX: -17.3, minZ: -18.5, maxZ: 18.5, tag: 'slap-wall' },
    { kind: 'box', minX: 17.3, maxX: 18.5, minZ: -18.5, maxZ: 18.5, tag: 'slap-wall' }
  );

  // Pooled Chalk Dust + Gold Shockwave Impact Particle System (52 puffs)
  const slapChalkGroup = new THREE.Group();
  const slapChalkPool: SlapChalkParticle[] = [];
  const chalkGeo = new THREE.SphereGeometry(0.2, 8, 8);
  for (let i = 0; i < 52; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const m = new THREE.Mesh(chalkGeo, mat);
    m.visible = false;
    slapChalkGroup.add(m);
    slapChalkPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.9 });
  }
  slapGroup.add(slapChalkGroup);

  const triggerSlapChalkBurst = (x: number, y: number, z: number, dirX: number, power01: number) => {
    const p = Math.max(0.3, Math.min(1, power01));
    const isBig = p >= 0.78;
    for (let i = 0; i < slapChalkPool.length; i++) {
      const pt = slapChalkPool[i];
      pt.mesh.visible = true;
      pt.mesh.position.set(
        x + (Math.random() - 0.5) * 0.35,
        y + (Math.random() - 0.5) * 0.35,
        z + (Math.random() - 0.5) * 0.35
      );
      const spd = (2.2 + Math.random() * 5.6) * (0.65 + p * 1.15);
      pt.vx = dirX * spd + (Math.random() - 0.5) * 2.2;
      pt.vy = 1.0 + Math.random() * 3.8 * p;
      pt.vz = (Math.random() - 0.5) * 3.6;
      pt.maxLife = 0.65 + Math.random() * 0.7;
      pt.life = pt.maxLife;
      const sc = 0.6 + Math.random() * 1.25 * p;
      pt.mesh.scale.setScalar(sc);
      const mat = pt.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isBig && i % 4 === 0 ? 0xffd166 : 0xf8fafc);
      mat.opacity = 0.92;
    }
  };

  // Stadium & Indoor Advertising Boards (Plaza Sky Scoreboards, Slap Arena, Club Pulse & Club Noir)
  const adSystem = buildAllAdBoards(
    {
      plazaGroup,
      plazaColliders,
      slapGroup,
      club1Group,
      club2Group,
    },
    maxAniso
  );

  // Fishing Lake, Pier, Animated Fish Shadows & Lakeside Fish Exchange Booth (Shared across all villages!)
  const fishingRig = buildFishingLakeArea(plazaGroup, plazaColliders, maxAniso);

  // Arm Wrestling Championship Arena Interior (Shared across all villages!)
  const armRig = buildArmArenaInterior(armGroup, armWalkables, armColliders, maxAniso, exitSignUpdaters);

  // Freeze static world matrices once so Three.js skips redundant per-frame matrix updates
  const dynamicRoots = new Set<THREE.Object3D>([
    cloudsGroup,
    fountainWater,
    snowPoints,
    led2Cube,
    garagePreviewHolder,
    slapChalkGroup,
    ...villageBackdrops.dynamicRoots,
    ...fishingRig.dynamicRoots,
    ...armRig.dynamicRoots,
    ...adSystem.dynamicRoots,
    ...djLedBars1,
    ...speakers1,
    ...plazaVehicles.map((v) => v.group),
    ...club1Tables.map((t) => t.bottlesGroup),
    ...club2Tables.map((t) => t.bottlesGroup),
  ]);
  const freezeStaticTree = (root: THREE.Object3D) => {
    root.updateMatrixWorld(true);
    const visit = (node: THREE.Object3D) => {
      if (dynamicRoots.has(node)) return;
      if (node !== root) {
        node.updateMatrix();
        node.matrixAutoUpdate = false;
      }
      for (let i = 0; i < node.children.length; i++) {
        visit(node.children[i]);
      }
    };
    visit(root);
  };
  freezeStaticTree(plazaGroup);
  freezeStaticTree(club1Group);
  freezeStaticTree(club2Group);
  freezeStaticTree(shopGroup);
  freezeStaticTree(garageGroup);
  freezeStaticTree(slapGroup);
  freezeStaticTree(armGroup);

  const applyVillageTheme = (village: VillageId) => {
    activeVillageTheme = village;
    const isSeoul = village === 'seoul';
    const isTokyo = village === 'tokyo';
    const isZermatt = village === 'zermatt';
    const vCfg = getVillageConfig(village);

    londonThemeGroup.visible = village === 'london';
    seoulThemeGroup.visible = isSeoul;
    tokyoThemeGroup.visible = isTokyo;
    zermattThemeGroup.visible = isZermatt;
    villageBackdrops.applyTheme(village);
    londonFountainTier.visible = village === 'london';
    seoulFountainTier.visible = isSeoul;
    tokyoFountainTier.visible = isTokyo;
    zermattFountainTier.visible = isZermatt;
    flowerInst.visible = !isZermatt;
    snowPoints.visible = isZermatt;

    oceanMat.color.setHex(isZermatt ? 0x9ad8f5 : isTokyo ? 0x16538e : isSeoul ? 0x1e81c9 : 0x12c2e9);
    beachMat.color.setHex(isZermatt ? 0xeef6ff : isTokyo ? 0x9ca3af : isSeoul ? 0xd4dbe4 : 0xffd97d);
    fStone.color.setHex(isZermatt ? 0xcbd5e1 : isTokyo ? 0x4b5563 : isSeoul ? 0xdce2e8 : 0xf5ebd6);
    picketMat.color.setHex(isZermatt ? 0x4a2c1a : isTokyo ? 0x2a2d3a : isSeoul ? 0x465160 : 0xf4e8d1);
    railMat.color.setHex(isZermatt ? 0xe8f3fc : isTokyo ? 0xdc2626 : isSeoul ? 0x8c3b3b : 0xd9c29c);

    plazaFloorMat.map = isZermatt
      ? zermattSnowTex
      : isTokyo
        ? tokyoGrassTex
        : isSeoul
          ? seoulGrassTex
          : londonGrassTex;
    plazaFloorMat.needsUpdate = true;
    cobbleMat.map = isZermatt
      ? zermattCobbleTex
      : isTokyo
        ? tokyoCobbleTex
        : isSeoul
          ? seoulCobbleTex
          : cobbleTexPlaza;
    cobbleMat.needsUpdate = true;

    buildingThemeSwappers.forEach((fn) => fn(village));
    fishingRig.applyTheme(village);
    armRig.applyTheme(village);
    applyTreePalette(village);
    updateRankingBoard(lastTopSlap, lastTopActivity, lastTopPop);
    exitSignUpdaters.forEach((fn) => fn(vCfg.name));
    plazaBenches.forEach((b, idx) => {
      b.name = `${vCfg.name} 벤치 #${idx + 1}`;
    });
  };

  return {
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
    updateAdBoards: adSystem.updateAdBoards,
    updateAdCampaigns: adSystem.updateAdCampaigns,
    setSlotAd: adSystem.setSlotAd,
    adSlots: adSystem.slots,
    applyVillageTheme,
    updateVillageWeather,
    fishingRig,
    armRig,
  };
}
