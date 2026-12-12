import * as THREE from 'three';
import { createSignMesh } from './textures';
import {
  FISH_EXCHANGE_POS,
  FISH_EXCHANGE_RING_POS,
  FISH_LAKE_POS,
  FISH_PIER_RING_POS,
  FISH_STAND_POS,
  type ColliderShape,
  type VillageId,
} from './types';

export interface FishingVisualRig {
  dynamicRoots: THREE.Object3D[];
  applyTheme: (village: VillageId) => void;
  updateLake: (elapsedSec: number, dt: number) => void;
  setActive: (active: boolean) => void;
  setRodState: (
    phase: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught' | 'escaped',
    progress01: number,
    bend01: number,
    bobberNibble: number,
    elapsedSec: number,
    dt: number
  ) => void;
  triggerSplash: (intensity?: number) => void;
  triggerCatchLeap: (bodyHex: string, finHex: string) => void;
}

interface SplashDrop {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SwimFish {
  group: THREE.Group;
  tail: THREE.Mesh;
  angle: number;
  speed: number;
  rx: number;
  rz: number;
  phase: number;
}

function addLakeRing(parent: THREE.Group, x: number, z: number, colHex: number) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.85, 30),
    new THREE.MeshBasicMaterial({ color: colHex, side: THREE.DoubleSide, transparent: true, opacity: 0.94 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.08, z);
  parent.add(m);
}

export function buildFishingLakeArea(
  plazaGroup: THREE.Group,
  plazaColliders: ColliderShape[],
  maxAniso: number
): FishingVisualRig {
  const lakeGroup = new THREE.Group();
  const lx = FISH_LAKE_POS.x;
  const lz = FISH_LAKE_POS.z;
  lakeGroup.position.set(lx, 0, lz);
  plazaGroup.add(lakeGroup);

  const lakeDynamicGroup = new THREE.Group();
  lakeDynamicGroup.position.set(lx, 0, lz);
  plazaGroup.add(lakeDynamicGroup);

  // 1. Multi-layered Lake Basin (Sand/Pebble Shoreline + Deep Bed + Shimmering Turquoise Surface)
  const bankMat = new THREE.MeshLambertMaterial({ color: 0xf4dca8 });
  const bank = new THREE.Mesh(new THREE.CylinderGeometry(18.8, 19.8, 0.14, 40), bankMat);
  bank.scale.set(1, 1, 0.78);
  bank.position.y = 0.06;
  lakeGroup.add(bank);

  const deepBedMat = new THREE.MeshLambertMaterial({ color: 0x0e7490 });
  const deepBed = new THREE.Mesh(new THREE.CylinderGeometry(16.6, 17.2, 0.12, 36), deepBedMat);
  deepBed.scale.set(1, 1, 0.76);
  deepBed.position.y = 0.09;
  lakeGroup.add(deepBed);

  // Procedural shimmering water texture (high-contrast gentle ripples & caustic glow)
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = 512;
  waterCanvas.height = 512;
  const wctx = waterCanvas.getContext('2d')!;
  const wGrad = wctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  wGrad.addColorStop(0, '#38d9f5');
  wGrad.addColorStop(0.55, '#1ab4de');
  wGrad.addColorStop(1, '#0d88b5');
  wctx.fillStyle = wGrad;
  wctx.fillRect(0, 0, 512, 512);
  wctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  wctx.lineWidth = 3;
  for (let i = 0; i < 24; i++) {
    const cx = 70 + ((i * 89) % 372);
    const cy = 70 + ((i * 137) % 372);
    const rr = 14 + (i % 5) * 9;
    wctx.beginPath();
    wctx.ellipse(cx, cy, rr * 1.4, rr * 0.55, 0, 0, Math.PI * 2);
    wctx.stroke();
  }
  const waterTex = new THREE.CanvasTexture(waterCanvas);
  waterTex.colorSpace = THREE.SRGBColorSpace;
  waterTex.anisotropy = maxAniso;

  const waterSurfaceMat = new THREE.MeshLambertMaterial({
    map: waterTex,
    transparent: true,
    opacity: 0.88,
  });
  const waterSurface = new THREE.Mesh(new THREE.CircleGeometry(16.8, 40), waterSurfaceMat);
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.scale.set(1, 0.76, 1);
  waterSurface.position.y = 0.16;
  lakeDynamicGroup.add(waterSurface);

  // Shore boulders & pebbles rimming the pond (leaving pier opening around north angle -PI/2)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const rockCoords: [number, number, number, number, number][] = [];
  const rockPalette = [0x94a3b8, 0xb6bec8, 0x8d99ae, 0xd4c7b0, 0x7c8a99];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    // Skip northern pier gap (angle around -Math.PI/2 => 3*PI/2 => sin < -0.82 && |cos| < 0.36)
    const rx = Math.cos(a) * 17.6;
    const rz = Math.sin(a) * 13.8;
    if (rz < -10.5 && Math.abs(rx) < 4.8) continue;
    const sx = 0.85 + ((i * 17) % 10) * 0.12;
    const sy = 0.55 + ((i * 23) % 7) * 0.08;
    const sz = 0.8 + ((i * 13) % 9) * 0.11;
    rockCoords.push([rx, rz, sx, sy, sz]);
  }
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  rockCoords.forEach(([rx, rz, sx, sy, sz], idx) => {
    dummy.position.set(rx, sy * 0.42, rz);
    dummy.rotation.set((idx % 3) * 0.3, idx * 0.9, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
    tmpCol.setHex(rockPalette[idx % rockPalette.length]);
    rockInst.setColorAt(idx, tmpCol);
  });
  rockInst.computeBoundingSphere();
  lakeGroup.add(rockInst);

  // Floating Lily Pads & Lotus Blossoms (around edges, clear of center fishing zone)
  const padMat = new THREE.MeshLambertMaterial({ color: 0x22c55e });
  const lotusMat = new THREE.MeshLambertMaterial({ color: 0xff8fab });
  const lotusCenterMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  [
    [-11.5, -4.5, 1.2, true],
    [-10.0, -6.2, 0.85, false],
    [11.2, -3.8, 1.15, true],
    [12.4, 3.6, 1.05, false],
    [-9.2, 7.6, 1.25, true],
    [8.2, 8.2, 1.0, true],
  ].forEach(([px, pz, sc, hasFlower]) => {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(Number(sc), Number(sc), 0.05, 14, 1, false, 0.25, Math.PI * 1.85),
      padMat
    );
    pad.position.set(Number(px), 0.18, Number(pz));
    pad.rotation.y = Number(px) * 0.5;
    lakeGroup.add(pad);
    if (hasFlower) {
      const flower = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.38, 6), lotusMat);
      flower.position.set(Number(px), 0.35, Number(pz));
      flower.rotation.x = Math.PI;
      lakeGroup.add(flower);
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lotusCenterMat);
      center.position.set(Number(px), 0.38, Number(pz));
      lakeGroup.add(center);
    }
  });

  // Cattail reeds around the south-west & south-east banks
  const reedStemMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
  const reedHeadMat = new THREE.MeshLambertMaterial({ color: 0x713f12 });
  [
    [-16.2, 5.2],
    [-15.4, 6.4],
    [-13.8, 9.2],
    [15.8, 4.8],
    [14.2, 8.4],
    [-14.5, -7.8],
  ].forEach(([rx, rz]) => {
    for (let k = 0; k < 3; k++) {
      const ox = rx + (k - 1) * 0.45;
      const oz = rz + ((k % 2) - 0.5) * 0.4;
      const h = 1.65 + k * 0.28;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, h, 6), reedStemMat);
      stem.position.set(ox, h / 2, oz);
      stem.rotation.z = (k - 1) * 0.08;
      lakeGroup.add(stem);
      if (k !== 1) {
        const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.38, 4, 6), reedHeadMat);
        head.position.set(ox + (k - 1) * 0.09, h - 0.18, oz);
        lakeGroup.add(head);
      }
    }
  });

  // 2. Animated Swimming Fish Shadows Beneath the Water Surface
  const swimFishes: SwimFish[] = [];
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x064e63, transparent: true, opacity: 0.46 });
  for (let i = 0; i < 6; i++) {
    const fg = new THREE.Group();
    const sc = 0.65 + (i % 3) * 0.28;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55 * sc, 10, 8), shadowMat);
    body.scale.set(0.48, 0.16, 1.35);
    fg.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32 * sc, 0.65 * sc, 4), shadowMat);
    tail.rotation.x = Math.PI / 2;
    tail.scale.set(0.9, 0.25, 1);
    tail.position.z = -0.82 * sc;
    fg.add(tail);
    fg.position.y = 0.14;
    lakeDynamicGroup.add(fg);
    swimFishes.push({
      group: fg,
      tail,
      angle: (i / 6) * Math.PI * 2,
      speed: (i % 2 === 0 ? 1 : -1) * (0.24 + (i % 3) * 0.08),
      rx: 4.5 + (i % 3) * 3.1,
      rz: 3.2 + ((i + 1) % 3) * 2.2,
      phase: i * 1.4,
    });
  }

  // 3. Wooden Fishing Pier (North shore extending south over the water)
  const pierWoodMat = new THREE.MeshLambertMaterial({ color: 0xc5894f });
  const pierDarkMat = new THREE.MeshLambertMaterial({ color: 0x7c4d26 });
  const pierGroup = new THREE.Group();
  pierGroup.position.set(lx, 0, lz - 12.2); // z = 65.8 center, spans z = 61.8 .. 69.8
  plazaGroup.add(pierGroup);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.28, 8.2), pierWoodMat);
  deck.position.set(0, 0.14, 0);
  pierGroup.add(deck);

  // Subtle plank seams on top of pier
  for (let i = -3.6; i <= 3.6; i += 0.8) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(4.96, 0.03, 0.07), pierDarkMat);
    seam.position.set(0, 0.285, i);
    pierGroup.add(seam);
  }

  // Timber mooring posts along both pier sides
  [
    [-2.25, -3.5],
    [2.25, -3.5],
    [-2.25, 0],
    [2.25, 0],
    [-2.25, 3.6],
    [2.25, 3.6],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 1.55, 8), pierDarkMat);
    post.position.set(px, 0.72, pz);
    pierGroup.add(post);
  });

  // Side timber rails
  [-2.25, 2.25].forEach((px) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 7.1), pierDarkMat);
    rail.position.set(px, 1.12, 0.05);
    pierGroup.add(rail);
  });

  // Cozy dock lantern on front-left post
  const lanternBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.2, 0.42, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe89c })
  );
  lanternBody.position.set(-2.25, 1.72, 3.6);
  pierGroup.add(lanternBody);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.25, 8), pierDarkMat);
  lanternCap.position.set(-2.25, 2.02, 3.6);
  pierGroup.add(lanternCap);

  // Tackle box & fish bucket props on pier corner
  const tackleBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.48, 0.52),
    new THREE.MeshLambertMaterial({ color: 0xef4444 })
  );
  tackleBox.position.set(1.55, 0.52, 2.7);
  pierGroup.add(tackleBox);
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.25, 0.54, 12),
    new THREE.MeshLambertMaterial({ color: 0x38bdf8 })
  );
  bucket.position.set(-1.55, 0.55, 2.8);
  pierGroup.add(bucket);

  // Pier Signpost ("호수 낚시터")
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 8), pierDarkMat);
  signPost.position.set(lx - 3.6, 1.6, FISH_PIER_RING_POS.z - 0.5);
  plazaGroup.add(signPost);
  const lakeSignLondon = createSignMesh(4.6, 1.55, '호수 낚시터', 'E 키로 낚시 · 24시간 10마리', '#0ea5e9', '#fff9ec', maxAniso);
  lakeSignLondon.position.set(lx - 3.6, 3.3, FISH_PIER_RING_POS.z - 0.56);
  lakeSignLondon.rotation.y = Math.PI;
  const lakeSignLondonFront = createSignMesh(4.6, 1.55, '호수 낚시터', 'E 키로 낚시 · 24시간 10마리', '#0ea5e9', '#fff9ec', maxAniso);
  lakeSignLondonFront.position.set(lx - 3.6, 3.3, FISH_PIER_RING_POS.z - 0.44);
  plazaGroup.add(lakeSignLondon, lakeSignLondonFront);

  // Glowing turquoise entry ring right at the pier start
  addLakeRing(plazaGroup, FISH_PIER_RING_POS.x, FISH_PIER_RING_POS.z, 0x0ea5e9);

  // Solid colliders covering the lake water (keep pier walkable while preventing walking on water!)
  plazaColliders.push(
    { kind: 'circle', x: lx, z: lz + 1.8, r: 12.2, tag: 'lake-center' },
    { kind: 'circle', x: lx - 9.8, z: lz, r: 8.2, tag: 'lake-west' },
    { kind: 'circle', x: lx + 9.8, z: lz, r: 8.2, tag: 'lake-east' }
  );

  // 4. Lakeside Fish Exchange Booth (물고기 교환소) right next to the lake!
  const exGroup = new THREE.Group();
  exGroup.position.set(FISH_EXCHANGE_POS.x, 0, FISH_EXCHANGE_POS.z);
  plazaGroup.add(exGroup);

  const boothBaseMat = new THREE.MeshLambertMaterial({ color: 0xe6d5b8 });
  const boothWoodMat = new THREE.MeshLambertMaterial({ color: 0x8c552b });
  const boothWallMat = new THREE.MeshLambertMaterial({ color: 0xfff8eb });

  const exBase = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.34, 5.4), boothBaseMat);
  exBase.position.y = 0.17;
  exGroup.add(exBase);

  const exBackWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.5, 0.38), boothWallMat);
  exBackWall.position.set(0, 2.05, -2.1);
  exGroup.add(exBackWall);

  // Front wooden counter + ice display tray with colorful fish props
  const exCounter = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.25, 1.35), boothWoodMat);
  exCounter.position.set(0, 0.96, 1.75);
  exGroup.add(exCounter);

  const iceTray = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.24, 0.95),
    new THREE.MeshLambertMaterial({ color: 0xe0f2fe })
  );
  iceTray.position.set(-1.3, 1.66, 1.75);
  exGroup.add(iceTray);

  [
    [-2.2, 0xfb923c],
    [-1.3, 0x38bdf8],
    [-0.4, 0xfacc15],
  ].forEach(([fx, fcol]) => {
    const propFish = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshLambertMaterial({ color: Number(fcol) })
    );
    propFish.scale.set(1.5, 0.45, 0.65);
    propFish.position.set(Number(fx), 1.84, 1.75);
    propFish.rotation.y = 0.3;
    exGroup.add(propFish);
  });

  // Brass coin scale on right side of counter
  const scaleBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.38, 0.18, 12),
    new THREE.MeshLambertMaterial({ color: 0xf59e0b })
  );
  scaleBase.position.set(1.9, 1.68, 1.75);
  exGroup.add(scaleBase);
  const scaleStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8),
    new THREE.MeshLambertMaterial({ color: 0xfbbf24 })
  );
  scaleStem.position.set(1.9, 2.05, 1.75);
  exGroup.add(scaleStem);
  const scalePan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.28, 0.12, 12),
    new THREE.MeshLambertMaterial({ color: 0xfde047 })
  );
  scalePan.position.set(1.9, 2.38, 1.75);
  exGroup.add(scalePan);

  // 4 corner pillars
  [
    [-3.25, -2.1],
    [3.25, -2.1],
    [-3.25, 2.1],
    [3.25, 2.1],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.85, 0.32), boothWoodMat);
    p.position.set(px, 2.22, pz);
    exGroup.add(p);
  });

  // Dual-Theme Exchange Booth Roof (London striped coastal awning vs Seoul Hanok kiwa roof!)
  const exLondonRoof = new THREE.Group();
  const stripeCols = [0x0ea5e9, 0xfffaf0];
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.32, 6.2),
      new THREE.MeshLambertMaterial({ color: stripeCols[i % 2] })
    );
    slat.position.set(-3.4 + i * 1.36, 4.35, 0.15);
    slat.rotation.x = 0.14;
    exLondonRoof.add(slat);
  }
  exGroup.add(exLondonRoof);

  const exSeoulRoof = new THREE.Group();
  const kiwaRoof = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 2.1, 4),
    new THREE.MeshLambertMaterial({ color: 0x263140 })
  );
  kiwaRoof.rotation.y = Math.PI / 4;
  kiwaRoof.scale.set(1.18, 1, 0.88);
  kiwaRoof.position.set(0, 5.05, 0);
  exSeoulRoof.add(kiwaRoof);
  const dancheongBand = new THREE.Mesh(
    new THREE.BoxGeometry(7.3, 0.34, 5.1),
    new THREE.MeshLambertMaterial({ color: 0x16a34a })
  );
  dancheongBand.position.set(0, 3.98, 0);
  exSeoulRoof.add(dancheongBand);
  [-2.6, 2.6].forEach((lxOff) => {
    const lRed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.27, 0.32, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5a6e })
    );
    lRed.position.set(lxOff, 3.45, 2.35);
    const lBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.22, 0.32, 8),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
    );
    lBlue.position.set(lxOff, 3.14, 2.35);
    exSeoulRoof.add(lRed, lBlue);
  });
  exSeoulRoof.visible = false;
  exGroup.add(exSeoulRoof);

  // Crisp Fish Exchange Signboard (roof fascia + directly mounted on booth walls!)
  const exSignFront = createSignMesh(6.0, 1.65, '물고기 교환소', '잡은 물고기 → 코인 즉시 교환', '#d97706', '#fff9ec', maxAniso);
  exSignFront.position.set(0, 5.35, 2.48);
  exGroup.add(exSignFront);

  // Wall lettering on the front counter wall (facing player at E-ring)
  const exCounterWallSign = createSignMesh(5.6, 1.02, '물고기 교환소', 'E 키로 어망 판매 · 도감 확인', '#b45309', '#fff7e6', maxAniso);
  exCounterWallSign.position.set(0, 0.96, 2.45);
  exGroup.add(exCounterWallSign);

  // Wall lettering on the inner back wall (facing front counter)
  const exInnerWallSign = createSignMesh(5.6, 1.65, '물고기 교환소', '광어 · 방어 · 참치 · 연어 최고가 매입', '#0284c7', '#fffaf0', maxAniso);
  exInnerWallSign.position.set(0, 2.72, -1.89);
  exGroup.add(exInnerWallSign);

  // Wall lettering on the rear exterior wall (facing plaza / north side so players walking up from plaza read it immediately!)
  const exRearWallSign = createSignMesh(5.8, 1.8, '물고기 교환소', '잡은 물고기 코인 교환 · 시세표', '#d97706', '#fff9ec', maxAniso);
  exRearWallSign.position.set(0, 2.45, -2.32);
  exRearWallSign.rotation.y = Math.PI;
  exGroup.add(exRearWallSign);

  // Lakeside wall panel + lettering (west side facing the fishing lake!)
  const exWestWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.5, 4.2), boothWallMat);
  exWestWall.position.set(-3.32, 2.05, 0);
  exGroup.add(exWestWall);
  const exWestWallSign = createSignMesh(3.8, 1.45, '물고기 교환소', '물고기 → 코인 교환', '#0284c7', '#fff9ec', maxAniso);
  exWestWallSign.position.set(-3.49, 2.45, 0);
  exWestWallSign.rotation.y = -Math.PI / 2;
  exGroup.add(exWestWallSign);

  addLakeRing(plazaGroup, FISH_EXCHANGE_RING_POS.x, FISH_EXCHANGE_RING_POS.z, 0xf59e0b);

  plazaColliders.push({
    kind: 'box',
    minX: FISH_EXCHANGE_POS.x - 4.1,
    maxX: FISH_EXCHANGE_POS.x + 4.1,
    minZ: FISH_EXCHANGE_POS.z - 2.9,
    maxZ: FISH_EXCHANGE_POS.z + 2.9,
    tag: 'fish-exchange-booth',
  });

  // 5. Interactive 3D Fishing Rig (Rod, Dynamic Line, Bobber, Water Ripple, Splash Pool, Celebratory Leaping Fish)
  const fishingRigGroup = new THREE.Group();
  fishingRigGroup.visible = false;
  plazaGroup.add(fishingRigGroup);

  // Fishing rod pivot anchored near player's right hand on the pier
  const rodPivot = new THREE.Group();
  rodPivot.position.set(FISH_STAND_POS.x + 0.42, FISH_STAND_POS.y + 1.15, FISH_STAND_POS.z + 0.25);
  fishingRigGroup.add(rodPivot);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 0.55, 8),
    new THREE.MeshLambertMaterial({ color: 0xd4a373 })
  );
  grip.rotation.x = Math.PI / 2 - 0.45;
  grip.position.set(0, 0.1, 0.15);
  rodPivot.add(grip);

  const reel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10),
    new THREE.MeshLambertMaterial({ color: 0xf59e0b })
  );
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.06, 0.14, 0.34);
  rodPivot.add(reel);

  const rodSeg1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.048, 2.1, 8),
    new THREE.MeshLambertMaterial({ color: 0x334155 })
  );
  rodSeg1.rotation.x = Math.PI / 2 - 0.42;
  rodSeg1.position.set(0, 0.58, 1.25);
  rodPivot.add(rodSeg1);

  const rodTipPivot = new THREE.Group();
  rodTipPivot.position.set(0, 0.98, 2.18);
  rodPivot.add(rodTipPivot);

  const rodSeg2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.03, 1.9, 8),
    new THREE.MeshLambertMaterial({ color: 0x0ea5e9 })
  );
  rodSeg2.rotation.x = Math.PI / 2 - 0.24;
  rodSeg2.position.set(0, 0.24, 0.92);
  rodTipPivot.add(rodSeg2);

  const rodTipMarker = new THREE.Object3D();
  rodTipMarker.position.set(0, 0.46, 1.84);
  rodTipPivot.add(rodTipMarker);

  // 3D Bobber floating in water
  const bobberGroup = new THREE.Group();
  const bobTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff2e4c })
  );
  const bobBot = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  const bobPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  bobPin.position.y = 0.26;
  bobberGroup.add(bobTop, bobBot, bobPin);
  bobberGroup.position.set(lx, 0.22, lz - 2.2);
  fishingRigGroup.add(bobberGroup);

  // Expanding ripple ring around bobber
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rippleMesh = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.5, 24), rippleMat);
  rippleMesh.rotation.x = -Math.PI / 2;
  rippleMesh.position.set(lx, 0.2, lz - 2.2);
  fishingRigGroup.add(rippleMesh);
  let ripplePhase = 0;

  // Dynamic Fishing Line (updated per frame via BufferAttribute)
  const linePositions = new Float32Array(18); // 6 points curved line
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const fishingLine = new THREE.Line(
    lineGeo,
    new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 })
  );
  fishingLine.frustumCulled = false;
  fishingRigGroup.add(fishingLine);

  // Splash Droplet Pool
  const splashPool: SplashDrop[] = [];
  const dropGeo = new THREE.SphereGeometry(0.12, 6, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    m.visible = false;
    fishingRigGroup.add(m);
    splashPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55 });
  }

  // Celebratory 3D Leaping Fish
  const leapFishGroup = new THREE.Group();
  const leapBodyMat = new THREE.MeshLambertMaterial({ color: 0xfb923c });
  const leapFinMat = new THREE.MeshLambertMaterial({ color: 0xfde047 });
  const leapBody = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), leapBodyMat);
  leapBody.scale.set(0.55, 0.72, 1.55);
  leapFishGroup.add(leapBody);
  const leapTail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.55, 4), leapFinMat);
  leapTail.rotation.x = Math.PI / 2;
  leapTail.position.z = -0.82;
  leapFishGroup.add(leapTail);
  const leapDorsal = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 4), leapFinMat);
  leapDorsal.position.set(0, 0.42, -0.05);
  leapDorsal.rotation.x = -0.4;
  leapFishGroup.add(leapDorsal);
  const leapEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  leapEyeL.position.set(0.22, 0.1, 0.38);
  const leapEyeR = leapEyeL.clone();
  leapEyeR.position.x = -0.22;
  leapFishGroup.add(leapEyeL, leapEyeR);
  leapFishGroup.visible = false;
  fishingRigGroup.add(leapFishGroup);
  let leapTimer = 0;

  const tmpTipWorld = new THREE.Vector3();

  const triggerSplash = (intensity = 1) => {
    const bx = bobberGroup.position.x;
    const bz = bobberGroup.position.z;
    let spawned = 0;
    const targetCount = Math.min(14, Math.floor(6 + intensity * 6));
    for (let i = 0; i < splashPool.length && spawned < targetCount; i++) {
      const p = splashPool[i];
      if (p.life > 0) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.1 + Math.random() * 1.9) * intensity;
      p.vx = Math.cos(ang) * spd;
      p.vy = (2.6 + Math.random() * 2.8) * intensity;
      p.vz = Math.sin(ang) * spd;
      p.life = 0.48 + Math.random() * 0.25;
      p.maxLife = p.life;
      p.mesh.position.set(bx, 0.22, bz);
      p.mesh.scale.setScalar(0.7 + Math.random() * 0.65);
      p.mesh.visible = true;
      spawned++;
    }
    ripplePhase = 0.05;
  };

  const triggerCatchLeap = (bodyHex: string, finHex: string) => {
    leapBodyMat.color.set(bodyHex);
    leapFinMat.color.set(finHex);
    leapTimer = 1.05;
    leapFishGroup.visible = true;
    triggerSplash(1.5);
  };

  const updateLake = (elapsedSec: number, dt: number) => {
    // Gentle lake water shimmer
    waterSurface.position.y = 0.16 + Math.sin(elapsedSec * 1.6) * 0.014;
    waterSurface.rotation.z = Math.sin(elapsedSec * 0.25) * 0.04;

    // Swimming fish shadows beneath water surface
    for (let i = 0; i < swimFishes.length; i++) {
      const sf = swimFishes[i];
      sf.angle += sf.speed * dt;
      const nx = Math.cos(sf.angle) * sf.rx;
      const nz = Math.sin(sf.angle) * sf.rz;
      const dx = -Math.sin(sf.angle) * sf.rx * sf.speed;
      const dz = Math.cos(sf.angle) * sf.rz * sf.speed;
      sf.group.position.set(nx, 0.145, nz);
      sf.group.rotation.y = Math.atan2(dx, dz);
      sf.tail.rotation.y = Math.sin(elapsedSec * 7.5 + sf.phase) * 0.42;
    }

    // Update splash drops
    for (let i = 0; i < splashPool.length; i++) {
      const p = splashPool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 11.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const sc = Math.max(0.05, (p.life / p.maxLife) * 0.95);
      p.mesh.scale.setScalar(sc);
      if (p.mesh.position.y < 0.15) {
        p.life = 0;
        p.mesh.visible = false;
      }
    }

    // Update celebratory leaping fish arc
    if (leapTimer > 0) {
      leapTimer -= dt;
      if (leapTimer <= 0) {
        leapFishGroup.visible = false;
      } else {
        const u = 1 - leapTimer / 1.05;
        const fx = lx + Math.sin(u * Math.PI * 2) * 0.6;
        const fz = THREE.MathUtils.lerp(lz - 2.2, FISH_STAND_POS.z + 1.4, u);
        const fy = 0.25 + Math.sin(u * Math.PI) * 3.8;
        leapFishGroup.position.set(fx, fy, fz);
        leapFishGroup.rotation.set(-Math.cos(u * Math.PI) * 1.1, Math.PI, Math.sin(u * 18) * 0.25);
        leapFishGroup.scale.setScalar(1.15);
      }
    }
  };

  const setRodState = (
    phase: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'caught' | 'escaped',
    progress01: number,
    bend01: number,
    bobberNibble: number,
    elapsedSec: number,
    dt: number
  ) => {
    const baseBobX = lx;
    const baseBobZ = lz - 2.2; // z = 75.8, ~7.4m in front of the pier

    if (phase === 'idle' || phase === 'caught' || phase === 'escaped') {
      rodPivot.rotation.x = THREE.MathUtils.damp(rodPivot.rotation.x, -0.18, 8, dt);
      rodPivot.rotation.z = THREE.MathUtils.damp(rodPivot.rotation.z, 0, 8, dt);
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, 0.08, 8, dt);
      bobberGroup.visible = false;
      fishingLine.visible = false;
      rippleMat.opacity = 0;
      return;
    }

    bobberGroup.visible = true;
    fishingLine.visible = true;

    if (phase === 'casting') {
      rodPivot.rotation.x = THREE.MathUtils.damp(rodPivot.rotation.x, 0.28, 12, dt);
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, 0.22, 12, dt);
      bobberGroup.position.set(baseBobX, 0.22, baseBobZ);
    } else if (phase === 'waiting') {
      rodPivot.rotation.x = THREE.MathUtils.damp(rodPivot.rotation.x, 0.04, 8, dt);
      rodPivot.rotation.z = THREE.MathUtils.damp(rodPivot.rotation.z, 0, 8, dt);
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, 0.12 + bobberNibble * 0.2, 10, dt);
      const waveY = 0.21 + Math.sin(elapsedSec * 3.2) * 0.045 - bobberNibble * 0.16;
      bobberGroup.position.set(baseBobX + Math.sin(elapsedSec * 1.1) * 0.18, waveY, baseBobZ);
    } else if (phase === 'bite') {
      rodPivot.rotation.x = THREE.MathUtils.damp(rodPivot.rotation.x, 0.26 + Math.sin(elapsedSec * 28) * 0.06, 16, dt);
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, 0.55, 16, dt);
      bobberGroup.position.set(
        baseBobX + Math.sin(elapsedSec * 24) * 0.35,
        0.05 + Math.sin(elapsedSec * 30) * 0.08,
        baseBobZ + Math.cos(elapsedSec * 18) * 0.25
      );
    } else if (phase === 'reeling') {
      // Dynamic battle: bobber moves closer to pier as progress01 -> 1 while darting sideways
      const pullZ = THREE.MathUtils.lerp(baseBobZ + 1.2, FISH_STAND_POS.z + 2.4, progress01);
      const dartX = baseBobX + Math.sin(elapsedSec * 11.5) * (1.8 - progress01 * 0.9);
      const dipY = 0.14 + Math.sin(elapsedSec * 20) * 0.09;
      bobberGroup.position.set(dartX, dipY, pullZ);
      rodPivot.rotation.x = THREE.MathUtils.damp(rodPivot.rotation.x, -0.22 + bend01 * 0.38, 14, dt);
      rodPivot.rotation.z = THREE.MathUtils.damp(rodPivot.rotation.z, -Math.sin(elapsedSec * 11.5) * 0.18, 12, dt);
      rodTipPivot.rotation.x = THREE.MathUtils.damp(rodTipPivot.rotation.x, 0.35 + bend01 * 0.55, 14, dt);
    }

    // Ripple ring pulse
    if (phase === 'bite' || phase === 'reeling' || ripplePhase > 0) {
      ripplePhase += dt * (phase === 'reeling' ? 2.4 : 1.7);
      if (ripplePhase > 1) {
        ripplePhase = phase === 'bite' || phase === 'reeling' ? 0.02 : 0;
      }
      if (ripplePhase > 0) {
        const sc = 0.8 + ripplePhase * 3.4;
        rippleMesh.position.set(bobberGroup.position.x, 0.2, bobberGroup.position.z);
        rippleMesh.scale.set(sc, sc, 1);
        rippleMat.opacity = (1 - ripplePhase) * 0.78;
      } else {
        rippleMat.opacity = 0;
      }
    } else {
      rippleMat.opacity = 0;
    }

    // Update curved fishing line from rod tip to bobber
    rodPivot.updateMatrixWorld(true);
    rodTipMarker.getWorldPosition(tmpTipWorld);
    const bx = bobberGroup.position.x;
    const by = bobberGroup.position.y + 0.18;
    const bz = bobberGroup.position.z;
    const sag = phase === 'reeling' || phase === 'bite' ? 0.08 : 0.65;
    const attr = lineGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const px = THREE.MathUtils.lerp(tmpTipWorld.x, bx, t);
      const py = THREE.MathUtils.lerp(tmpTipWorld.y, by, t) - Math.sin(t * Math.PI) * sag;
      const pz = THREE.MathUtils.lerp(tmpTipWorld.z, bz, t);
      attr.setXYZ(i, px, py, pz);
    }
    attr.needsUpdate = true;
  };

  const applyTheme = (village: VillageId) => {
    const isSeoul = village === 'seoul';
    const isTokyo = village === 'tokyo';
    const isZermatt = village === 'zermatt';
    exLondonRoof.visible = !isSeoul && !isTokyo;
    exSeoulRoof.visible = isSeoul || isTokyo;
    bankMat.color.setHex(isZermatt ? 0xe8f3fc : isTokyo ? 0xd2d7df : isSeoul ? 0xd9e0e8 : 0xf4dca8);
    boothBaseMat.color.setHex(isZermatt ? 0x94a3b8 : isTokyo ? 0xbfc6d1 : isSeoul ? 0xcfd6de : 0xe6d5b8);
    boothWallMat.color.setHex(isZermatt ? 0xe5c8a8 : isTokyo ? 0xfbf5ec : isSeoul ? 0xfcf8ee : 0xfff8eb);
    boothWoodMat.color.setHex(isZermatt ? 0x4a2c1a : isTokyo ? 0xb91c1c : isSeoul ? 0x9b3636 : 0x8c552b);
  };

  return {
    dynamicRoots: [lakeDynamicGroup, fishingRigGroup],
    applyTheme,
    updateLake,
    setActive: (active: boolean) => {
      fishingRigGroup.visible = active;
      if (!active) {
        leapFishGroup.visible = false;
        rippleMat.opacity = 0;
      }
    },
    setRodState,
    triggerSplash,
    triggerCatchLeap,
  };
}
