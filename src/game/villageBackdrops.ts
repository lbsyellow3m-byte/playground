import * as THREE from 'three';
import { type VillageId } from './types';

export interface VillageBackdropsApi {
  root: THREE.Group;
  dynamicRoots: THREE.Object3D[];
  applyTheme: (village: VillageId) => void;
  update: (elapsedSec: number, dt: number) => void;
}

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Procedural glowing skyscraper/townhouse window facade texture (SRGBColorSpace).
 * Looks crisp both during daylight and glowing warmly at night.
 */
function createBuildingWindowTex(
  palette: 'london_brick' | 'london_glass' | 'seoul_tower' | 'seoul_apt' | 'tokyo_neon' | 'zermatt_chalet',
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  if (palette === 'london_brick') {
    ctx.fillStyle = '#8b4c39';
    ctx.fillRect(0, 0, 256, 512);
    // Subtle stone cornice bands
    ctx.fillStyle = '#d6c7ae';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(0, y, 256, 6);
    }
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 4; col++) {
        const wx = 18 + col * 60;
        const wy = 16 + r * 64;
        ctx.fillStyle = '#efe7d6';
        ctx.fillRect(wx - 3, wy - 3, 34, 42);
        const lit = seeded(r * 13 + col * 7 + 1) > 0.32;
        ctx.fillStyle = lit ? (seeded(r * 5 + col) > 0.5 ? '#ffe799' : '#ffd166') : '#29374a';
        ctx.fillRect(wx, wy, 28, 36);
      }
    }
  } else if (palette === 'london_glass') {
    ctx.fillStyle = '#243547';
    ctx.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 16; r++) {
      for (let col = 0; col < 6; col++) {
        const lit = seeded(r * 17 + col * 11 + 3) > 0.42;
        ctx.fillStyle = lit ? '#d8f3ff' : '#1b2836';
        ctx.fillRect(10 + col * 40, 8 + r * 32, 30, 20);
      }
    }
  } else if (palette === 'seoul_tower') {
    ctx.fillStyle = '#1d2d44';
    ctx.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 18; r++) {
      for (let col = 0; col < 6; col++) {
        const rnd = seeded(r * 19 + col * 9 + 5);
        ctx.fillStyle = rnd > 0.52 ? '#e0f2fe' : rnd > 0.34 ? '#ffe49e' : '#152236';
        ctx.fillRect(10 + col * 40, 6 + r * 28, 32, 18);
      }
    }
    // Crisp floor divider lines
    ctx.fillStyle = '#0f172a';
    for (let y = 0; y < 512; y += 28) ctx.fillRect(0, y, 256, 3);
  } else if (palette === 'seoul_apt') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 14; r++) {
      for (let col = 0; col < 4; col++) {
        const rnd = seeded(r * 23 + col * 13 + 7);
        ctx.fillStyle = rnd > 0.4 ? '#fff1b8' : rnd > 0.25 ? '#bae6fd' : '#334155';
        ctx.fillRect(14 + col * 60, 10 + r * 36, 44, 22);
      }
    }
  } else if (palette === 'tokyo_neon') {
    ctx.fillStyle = '#15192b';
    ctx.fillRect(0, 0, 256, 512);
    const neonCols = ['#ff3b6b', '#00e5ff', '#ffd166', '#a855f7', '#f8fafc'];
    for (let r = 0; r < 16; r++) {
      for (let col = 0; col < 6; col++) {
        const rnd = seeded(r * 29 + col * 17 + 11);
        ctx.fillStyle = rnd > 0.55 ? '#ffe8a3' : rnd > 0.35 ? '#bae6fd' : '#1e2640';
        ctx.fillRect(8 + col * 40, 8 + r * 31, 30, 18);
      }
    }
    // Vibrant vertical & horizontal Tokyo neon sign bands
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = neonCols[i % neonCols.length];
      ctx.fillRect(14 + i * 88, 60 + i * 95, 22, 130);
    }
    ctx.fillStyle = '#ff3b6b';
    ctx.fillRect(0, 420, 256, 22);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, 190, 256, 14);
  } else {
    // Zermatt Alpine wooden chalet planks + warm cozy hearth windows
    ctx.fillStyle = '#6b4428';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#53331c';
    for (let y = 0; y < 512; y += 24) ctx.fillRect(0, y, 256, 4);
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 3; col++) {
        const wx = 24 + col * 78;
        const wy = 40 + r * 116;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(wx - 4, wy - 4, 58, 58);
        ctx.fillStyle = seeded(r * 7 + col * 11) > 0.2 ? '#ffdb70' : '#ffb84d';
        ctx.fillRect(wx, wy, 50, 50);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to create a glowing ferris wheel (used for London Eye & Tokyo Odaiba Wheel)
 */
function buildFerrisWheel(
  radius: number,
  rimColor: number,
  capsuleColor: number,
  legColor: number
): { group: THREE.Group; wheel: THREE.Group } {
  const group = new THREE.Group();
  const rimMat = new THREE.MeshBasicMaterial({ color: rimColor });
  const spokeMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const capMat = new THREE.MeshBasicMaterial({ color: capsuleColor });
  const legMat = new THREE.MeshLambertMaterial({ color: legColor });

  const centerY = radius + 12;

  // A-frame support legs
  [-1, 1].forEach((side) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, centerY + 6, 8), legMat);
    leg.position.set(side * (radius * 0.34), centerY * 0.5, 0);
    leg.rotation.z = side * 0.24;
    group.add(leg);
  });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5.2, 14), legMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.y = centerY;
  group.add(hub);

  // Rotating wheel rim + spokes + glowing passenger capsules
  const wheel = new THREE.Group();
  wheel.position.y = centerY;

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 1.1, 10, 40), rimMat);
  wheel.add(outerRim);
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, 0.55, 8, 32), spokeMat);
  wheel.add(innerRim);

  const spokeCount = 16;
  for (let i = 0; i < spokeCount; i++) {
    const ang = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.45, radius * 2, 0.45), spokeMat);
    spoke.rotation.z = ang;
    wheel.add(spoke);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), capMat);
    cap.scale.set(1.25, 0.9, 0.9);
    cap.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, 0);
    wheel.add(cap);
  }

  group.add(wheel);
  return { group, wheel };
}

/**
 * Helper to lay out a ring of instanced outer buildings around the 320x320 square village perimeter.
 */
function buildPerimeterSkylineRing(
  parent: THREE.Group,
  count: number,
  innerRadius: number,
  outerRadius: number,
  minW: number,
  maxW: number,
  minH: number,
  maxH: number,
  material: THREE.Material,
  seedOffset: number,
  baseY = 0,
  tintPalette?: number[],
  excludeFn?: (x: number, z: number) => boolean
) {
  const coords: Array<{ x: number; z: number; w: number; h: number; d: number; ry: number; colIdx: number }> = [];
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (seeded(i * 3 + seedOffset) - 0.5) * 0.06;
    const r = innerRadius + seeded(i * 5 + seedOffset + 1) * (outerRadius - innerRadius);
    // Project onto slightly rounded square around the 320x320 island so buildings hug all 4 sides evenly
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const sqBoost = 1 / Math.max(Math.abs(cosA), Math.abs(sinA), 0.72);
    const blendedR = THREE.MathUtils.lerp(r, r * Math.min(sqBoost, 1.32), 0.52);
    const x = cosA * blendedR;
    const z = sinA * blendedR;
    if (Math.abs(x) < 194 && Math.abs(z) < 194) continue;
    if (excludeFn && excludeFn(x, z)) continue;

    const w = minW + seeded(i * 7 + seedOffset + 2) * (maxW - minW);
    const d = minW + seeded(i * 7 + seedOffset + 3) * (maxW - minW);
    const h = minH + seeded(i * 11 + seedOffset + 4) * (maxH - minH);
    const ry = Math.atan2(-x, -z) + (seeded(i * 13 + seedOffset + 5) - 0.5) * 0.35;
    coords.push({ x, z, w, h, d, ry, colIdx: i });
  }
  if (coords.length === 0) return;

  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, coords.length);
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  coords.forEach((b, idx) => {
    dummy.position.set(b.x, baseY + b.h * 0.5, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.rotation.set(0, b.ry, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    if (tintPalette && tintPalette.length > 0) {
      tmpCol.setHex(tintPalette[b.colIdx % tintPalette.length]);
      inst.setColorAt(idx, tmpCol);
    }
  });
  inst.computeBoundingSphere();
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  parent.add(inst);
}

/**
 * Helper to create an outer ground embankment frame surrounding the river/bay channel
 * (4 massive strips forming a continuous horizon city landmass outside the moat).
 */
function buildOuterLandFrame(
  parent: THREE.Group,
  innerHalf: number,
  outerHalf: number,
  yTop: number,
  groundColor: number,
  wallColor: number
) {
  const groundMat = new THREE.MeshLambertMaterial({ color: groundColor });
  const wallMat = new THREE.MeshLambertMaterial({ color: wallColor });
  const depth = outerHalf - innerHalf;
  const fullSpan = outerHalf * 2;
  const h = 4.2;

  // North & South land banks
  [-1, 1].forEach((dir) => {
    const zCenter = dir * (innerHalf + depth * 0.5);
    const land = new THREE.Mesh(new THREE.BoxGeometry(fullSpan, h, depth), groundMat);
    land.position.set(0, yTop - h * 0.5, zCenter);
    parent.add(land);

    // Stone seawall / embankment facing the river
    const quay = new THREE.Mesh(new THREE.BoxGeometry(innerHalf * 2 + 8, 2.2, 4.5), wallMat);
    quay.position.set(0, yTop - 0.8, dir * innerHalf);
    parent.add(quay);
  });

  // East & West land banks
  [-1, 1].forEach((dir) => {
    const xCenter = dir * (innerHalf + depth * 0.5);
    const land = new THREE.Mesh(new THREE.BoxGeometry(depth, h, innerHalf * 2), groundMat);
    land.position.set(xCenter, yTop - h * 0.5, 0);
    parent.add(land);

    const quay = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.2, innerHalf * 2 + 8), wallMat);
    quay.position.set(dir * innerHalf, yTop - 0.8, 0);
    parent.add(quay);
  });
}

export function createVillageBackdrops(maxAniso: number): VillageBackdropsApi {
  const root = new THREE.Group();
  const dynamicRoots: THREE.Object3D[] = [];

  const londonGroup = new THREE.Group();
  const seoulGroup = new THREE.Group();
  const tokyoGroup = new THREE.Group();
  const zermattGroup = new THREE.Group();
  seoulGroup.visible = false;
  tokyoGroup.visible = false;
  zermattGroup.visible = false;
  root.add(londonGroup, seoulGroup, tokyoGroup, zermattGroup);

  const londonBrickTex = createBuildingWindowTex('london_brick', maxAniso);
  const londonGlassTex = createBuildingWindowTex('london_glass', maxAniso);
  const seoulTowerTex = createBuildingWindowTex('seoul_tower', maxAniso);
  const seoulAptTex = createBuildingWindowTex('seoul_apt', maxAniso);
  const tokyoNeonTex = createBuildingWindowTex('tokyo_neon', maxAniso);
  const zermattChaletTex = createBuildingWindowTex('zermatt_chalet', maxAniso);

  // =========================================================================
  // 1. LONDON VILLAGE BACKDROP (Thames Embankment, Big Ben, London Eye,
  //    Tower Bridge, The Shard, The Gherkin, St. Paul's & Brick Townhouses)
  // =========================================================================
  let londonEyeWheel: THREE.Group | null = null;
  {
    // Thames stone embankment & lush British green parkland ring starting right outside the river
    buildOuterLandFrame(londonGroup, 202, 540, 0.8, 0x3f8f47, 0x9ca3af);

    // Classic brick townhouse & Georgian terrace perimeter (360 degrees)
    buildPerimeterSkylineRing(
      londonGroup,
      115,
      212,
      275,
      12,
      22,
      14,
      32,
      new THREE.MeshLambertMaterial({ map: londonBrickTex }),
      101,
      0.8,
      [0xffffff, 0xf2e6d8, 0xe8d5c4, 0xf7efe4]
    );
    // Secondary taller City of London glass skyline behind the townhouses
    buildPerimeterSkylineRing(
      londonGroup,
      56,
      268,
      338,
      16,
      28,
      34,
      78,
      new THREE.MeshLambertMaterial({ map: londonGlassTex }),
      202,
      0.8,
      [0xdbeafe, 0xcbd5e1, 0xe2e8f0]
    );

    // Rolling British green countryside hills on the outer horizon
    const hillMat = new THREE.MeshLambertMaterial({ color: 0x2f7d41 });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const hr = 375 + seeded(i * 9 + 1) * 45;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(58 + seeded(i * 9 + 2) * 32, 12, 8), hillMat);
      hill.scale.set(1.8, 0.45, 1.3);
      hill.position.set(Math.cos(ang) * hr, -4, Math.sin(ang) * hr);
      londonGroup.add(hill);
    }

    // --- Landmark A: Big Ben & Houses of Parliament (North Bank) ---
    {
      const bb = new THREE.Group();
      bb.position.set(-42, 0.8, -222);
      const stoneMat = new THREE.MeshLambertMaterial({ color: 0xd9be8c });
      const darkRoof = new THREE.MeshLambertMaterial({ color: 0x2a3441 });
      const dialGlow = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
      const goldTrim = new THREE.MeshLambertMaterial({ color: 0xf59e0b });

      // Westminster Palace horizontal wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(68, 18, 18), stoneMat);
      wing.position.set(-22, 9, 0);
      bb.add(wing);
      const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(70, 4.5, 19), darkRoof);
      wingRoof.position.set(-22, 20, 0);
      bb.add(wingRoof);

      // Elizabeth Tower (Big Ben) shaft
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(13.5, 62, 13.5), stoneMat);
      shaft.position.set(18, 31, 0);
      bb.add(shaft);
      // Glowing 4-sided clock chamber
      const clockBox = new THREE.Mesh(new THREE.BoxGeometry(15.2, 13, 15.2), stoneMat);
      clockBox.position.set(18, 66, 0);
      bb.add(clockBox);
      for (let side = 0; side < 4; side++) {
        const dial = new THREE.Mesh(new THREE.CircleGeometry(4.8, 20), dialGlow);
        const rad = 7.75;
        const a = (side * Math.PI) / 2;
        dial.position.set(18 + Math.sin(a) * rad, 66, Math.cos(a) * rad);
        dial.rotation.y = a;
        bb.add(dial);
      }
      // Steep pyramidal Victorian spire + golden finial
      const spire = new THREE.Mesh(new THREE.ConeGeometry(10.8, 26, 4), darkRoof);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(18, 85, 0);
      bb.add(spire);
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 8, 8), goldTrim);
      finial.position.set(18, 100, 0);
      bb.add(finial);
      londonGroup.add(bb);
    }

    // --- Landmark B: London Eye (North-West Bank, gently rotating!) ---
    {
      const eye = buildFerrisWheel(44, 0xf8fafc, 0x7dd3fc, 0xcbd5e1);
      eye.group.position.set(-222, 0.8, -110);
      eye.group.rotation.y = Math.PI * 0.36;
      londonGroup.add(eye.group);
      londonEyeWheel = eye.wheel;
      dynamicRoots.push(eye.wheel);
    }

    // --- Landmark C: Tower Bridge (East Bank spanning the Thames!) ---
    {
      const tb = new THREE.Group();
      tb.position.set(206, 0, 10);
      tb.rotation.y = Math.PI / 2;
      const stone = new THREE.MeshLambertMaterial({ color: 0xd6c7b2 });
      const blueSteel = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
      const slate = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const roadMat = new THREE.MeshLambertMaterial({ color: 0x3f4756 });
      const lampGlow = new THREE.MeshBasicMaterial({ color: 0xffe082 });

      // Bridge roadway deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(118, 2.8, 12), roadMat);
      deck.position.y = 10;
      tb.add(deck);
      // Twin Gothic towers
      [-28, 28].forEach((tx) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 16), stone);
        pier.position.set(tx, 5, 0);
        tb.add(pier);
        const tower = new THREE.Mesh(new THREE.BoxGeometry(11.5, 42, 12), stone);
        tower.position.set(tx, 30, 0);
        tb.add(tower);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 14, 4), slate);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(tx, 57, 0);
        tb.add(roof);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.2, 12.6), blueSteel);
        stripe.position.set(tx, 41, 0);
        tb.add(stripe);
      });
      // High-level twin sky walkways
      [-3.2, 3.2].forEach((wz) => {
        const walk = new THREE.Mesh(new THREE.BoxGeometry(56, 3.2, 2.4), blueSteel);
        walk.position.set(0, 42, wz);
        tb.add(walk);
      });
      // Suspension cables sloping down to outer abutments
      [-1, 1].forEach((dir) => {
        const cable = new THREE.Mesh(new THREE.BoxGeometry(34, 1.3, 1.3), blueSteel);
        cable.position.set(dir * 45, 25, 0);
        cable.rotation.z = -dir * 0.72;
        tb.add(cable);
      });
      // Glowing bridge deck lamps
      for (let lx = -50; lx <= 50; lx += 16) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), lampGlow);
        orb.position.set(lx, 13.5, 5.2);
        tb.add(orb);
      }
      londonGroup.add(tb);
    }

    // --- Landmark D: The Shard & The Gherkin (North-East Skyline) ---
    {
      const shardMat = new THREE.MeshLambertMaterial({ color: 0x93c5fd });
      const shard = new THREE.Mesh(new THREE.ConeGeometry(22, 145, 4), shardMat);
      shard.rotation.y = Math.PI / 4;
      shard.position.set(165, 72.5, -245);
      londonGroup.add(shard);
      const shardGlow = new THREE.Mesh(new THREE.ConeGeometry(12, 136, 4), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      shardGlow.rotation.y = Math.PI / 4;
      shardGlow.position.set(165, 72.5, -245);
      londonGroup.add(shardGlow);

      // The Gherkin ribbed bullet skyscraper
      const gherkin = new THREE.Mesh(
        new THREE.SphereGeometry(16, 14, 14),
        new THREE.MeshLambertMaterial({ map: londonGlassTex })
      );
      gherkin.scale.set(1, 3.2, 1);
      gherkin.position.set(238, 48, -172);
      londonGroup.add(gherkin);
    }

    // --- Landmark E: St. Paul's Cathedral Dome (South-West Bank) ---
    {
      const sp = new THREE.Group();
      sp.position.set(-228, 0.8, 125);
      const paleStone = new THREE.MeshLambertMaterial({ color: 0xebe3d3 });
      const domeLead = new THREE.MeshLambertMaterial({ color: 0x64748b });
      const base = new THREE.Mesh(new THREE.BoxGeometry(36, 22, 44), paleStone);
      base.position.y = 11;
      sp.add(base);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(14, 15, 16, 18), paleStone);
      drum.position.y = 28;
      sp.add(drum);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(14.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeLead);
      dome.position.y = 35;
      sp.add(dome);
      const lantern = new THREE.Mesh(new THREE.ConeGeometry(3.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe082 }));
      lantern.position.y = 53;
      sp.add(lantern);
      londonGroup.add(sp);
    }

    // Iconic Red Double-Decker Bus props along outer Thames Embankment
    const busRed = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const busWin = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });
    [
      [-115, -206, 0],
      [92, -206, Math.PI],
      [-206, 22, Math.PI / 2],
      [75, 206, 0],
    ].forEach(([bx, bz, bry]) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 1.0, bz);
      bg.rotation.y = bry;
      const body = new THREE.Mesh(new THREE.BoxGeometry(11, 5.2, 3.6), busRed);
      body.position.y = 2.8;
      bg.add(body);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(11.2, 1.3, 3.7), busWin);
      strip.position.y = 4.1;
      bg.add(strip);
      londonGroup.add(bg);
    });
  }

  // =========================================================================
  // 2. SEOUL VILLAGE BACKDROP (Han River, Lotte World Tower, 63 Building,
  //    Illuminated Han River Bridges, Bukhansan Mountains & Gangnam Skyline)
  // =========================================================================
  {
    // Hangang Riverside Park embankments on all 4 sides
    buildOuterLandFrame(seoulGroup, 202, 540, 0.8, 0x489c61, 0xcbd5e1);

    // Modern Seoul apartment blocks & Gangnam/Yeouido skyscrapers all 360°
    buildPerimeterSkylineRing(
      seoulGroup,
      88,
      214,
      275,
      14,
      24,
      22,
      54,
      new THREE.MeshLambertMaterial({ map: seoulAptTex }),
      303,
      0.8,
      [0xffffff, 0xf1f5f9, 0xede9e0]
    );
    buildPerimeterSkylineRing(
      seoulGroup,
      68,
      260,
      340,
      16,
      28,
      44,
      96,
      new THREE.MeshLambertMaterial({ map: seoulTowerTex }),
      404,
      0.8,
      [0xe0f2fe, 0xcbd5e1, 0xf8fafc]
    );

    // Bukhansan / Namsan / Gwanaksan Mountain Ring framing Seoul's horizon
    const mtnMat = new THREE.MeshLambertMaterial({ color: 0x2c5e4a });
    const mtnPeakMat = new THREE.MeshLambertMaterial({ color: 0x3d735c });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.15;
      const r = 365 + seeded(i * 13 + 7) * 50;
      const ht = 68 + seeded(i * 13 + 8) * 58;
      const rad = 64 + seeded(i * 13 + 9) * 32;
      const mtn = new THREE.Mesh(
        new THREE.ConeGeometry(rad, ht, 6),
        i % 2 === 0 ? mtnMat : mtnPeakMat
      );
      mtn.position.set(Math.cos(ang) * r, ht * 0.42 - 4, Math.sin(ang) * r);
      mtn.rotation.y = seeded(i * 5) * Math.PI;
      seoulGroup.add(mtn);
    }

    // --- Landmark A: Lotte World Tower (롯데월드타워, North-East Bank) ---
    {
      const lwt = new THREE.Group();
      lwt.position.set(218, 0.8, -192);
      const glassMat = new THREE.MeshLambertMaterial({ map: seoulTowerTex, color: 0xdbeafe });
      const glowRib = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
      const crownGlow = new THREE.MeshBasicMaterial({ color: 0xfef08a });

      const spire = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 18.5, 168, 8), glassMat);
      spire.position.y = 84;
      lwt.add(spire);
      // Glowing vertical light fins along the tapered tower
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 155, 22), glowRib);
        fin.position.y = 78;
        fin.rotation.y = (i * Math.PI) / 4;
        fin.scale.set(1, 1, 0.72);
        lwt.add(fin);
      }
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 14, 8), crownGlow);
      crown.position.y = 172;
      lwt.add(crown);
      seoulGroup.add(lwt);
    }

    // --- Landmark B: 63 Building (63빌딩, West Bank) ---
    {
      const b63 = new THREE.Group();
      b63.position.set(-228, 0.8, -72);
      const goldGlass = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
      const goldShine = new THREE.MeshBasicMaterial({ color: 0xfde68a });
      const main = new THREE.Mesh(new THREE.BoxGeometry(18, 108, 34), goldGlass);
      main.position.y = 54;
      b63.add(main);
      const topSlope = new THREE.Mesh(new THREE.CylinderGeometry(9, 18, 22, 4), goldShine);
      topSlope.rotation.y = Math.PI / 4;
      topSlope.scale.set(0.68, 1, 1.32);
      topSlope.position.y = 114;
      b63.add(topSlope);
      seoulGroup.add(b63);
    }

    // --- Landmark C: Illuminated Han River Cable-Stayed Bridges (East & South-West) ---
    const buildHanBridge = (x: number, z: number, ry: number, accentHex: number) => {
      const br = new THREE.Group();
      br.position.set(x, 0, z);
      br.rotation.y = ry;
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const roadMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const ledMat = new THREE.MeshBasicMaterial({ color: accentHex });

      const deck = new THREE.Mesh(new THREE.BoxGeometry(148, 2.6, 13), roadMat);
      deck.position.y = 10;
      br.add(deck);
      const ledLine = new THREE.Mesh(new THREE.BoxGeometry(148, 0.9, 13.6), ledMat);
      ledLine.position.y = 8.6;
      br.add(ledLine);

      [-34, 34].forEach((px) => {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.8, 48, 10), whiteMat);
        pylon.position.set(px, 24, 0);
        br.add(pylon);
        [-1, 1].forEach((dir) => {
          const cable = new THREE.Mesh(new THREE.BoxGeometry(28, 0.7, 0.7), ledMat);
          cable.position.set(px + dir * 13, 28, 0);
          cable.rotation.z = -dir * 0.9;
          br.add(cable);
        });
      });
      seoulGroup.add(br);
    };
    buildHanBridge(198, 72, Math.PI / 2, 0xff6b9d);
    buildHanBridge(-198, 86, Math.PI / 2, 0x38bdf8);

    // --- Landmark D: Gyeongbokgung Palace Roof Silhouette (North Bank) ---
    {
      const pal = new THREE.Group();
      pal.position.set(-55, 0.8, -225);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(64, 12, 22), new THREE.MeshLambertMaterial({ color: 0xb93838 }));
      wall.position.y = 6;
      pal.add(wall);
      const kiwa = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const roof1 = new THREE.Mesh(new THREE.CylinderGeometry(18, 34, 9, 4), kiwa);
      roof1.rotation.y = Math.PI / 4;
      roof1.scale.set(1.5, 1, 0.72);
      roof1.position.y = 16;
      pal.add(roof1);
      const roof2 = new THREE.Mesh(new THREE.CylinderGeometry(10, 22, 8, 4), kiwa);
      roof2.rotation.y = Math.PI / 4;
      roof2.scale.set(1.4, 1, 0.7);
      roof2.position.y = 24;
      pal.add(roof2);
      seoulGroup.add(pal);
    }
  }

  // =========================================================================
  // 3. TOKYO VILLAGE BACKDROP (Mt. Fuji, Tokyo Skytree, Rainbow Bridge,
  //    Shibuya/Shinjuku Neon Skyscrapers, 5-Story Pagoda & Odaiba Wheel)
  // =========================================================================
  let tokyoWheel: THREE.Group | null = null;
  {
    // Odaiba waterfront promenade & urban Tokyo bayshore
    buildOuterLandFrame(tokyoGroup, 202, 540, 0.8, 0x2b3347, 0x64748b);

    // Dense 360° Shibuya / Shinjuku glowing neon skyscraper skyline
    buildPerimeterSkylineRing(
      tokyoGroup,
      115,
      212,
      280,
      13,
      24,
      22,
      62,
      new THREE.MeshLambertMaterial({ map: tokyoNeonTex }),
      505,
      0.8,
      [0xffffff, 0xf8fafc, 0xffe4e6, 0xe0f2fe],
      // Keep sightline toward Mt. Fuji (North-West) open!
      (x, z) => x < -140 && z < -140
    );
    buildPerimeterSkylineRing(
      tokyoGroup,
      64,
      268,
      345,
      16,
      28,
      50,
      102,
      new THREE.MeshLambertMaterial({ map: tokyoNeonTex }),
      606,
      0.8,
      [0xe0f2fe, 0xfce7f3, 0xffffff],
      (x, z) => x < -120 && z < -120
    );

    // --- Landmark A: Iconic Mount Fuji (후지산, North-West Horizon!) ---
    {
      const fuji = new THREE.Group();
      fuji.position.set(-255, -2, -268);
      const base = new THREE.Mesh(
        new THREE.ConeGeometry(138, 128, 12),
        new THREE.MeshLambertMaterial({ color: 0x3b4d71 })
      );
      base.position.y = 64;
      fuji.add(base);
      // Iconic symmetrical snow cap with slightly flattened volcanic crater top
      const snowCap = new THREE.Mesh(
        new THREE.CylinderGeometry(13, 56, 46, 12),
        new THREE.MeshLambertMaterial({ color: 0xf8fbff })
      );
      snowCap.position.y = 105;
      fuji.add(snowCap);
      tokyoGroup.add(fuji);
    }

    // --- Landmark B: Tokyo Skytree (도쿄 스카이트리, North-East Skyline) ---
    {
      const skytree = new THREE.Group();
      skytree.position.set(228, 0.8, -182);
      const steel = new THREE.MeshLambertMaterial({ color: 0xdbeafe });
      const deckCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const deckPink = new THREE.MeshBasicMaterial({ color: 0xff4d6d });

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 16, 102, 6), steel);
      lower.position.y = 51;
      skytree.add(lower);
      const deck1 = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 11.5, 10, 14), deckCyan);
      deck1.position.y = 104;
      skytree.add(deck1);
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 6.2, 34, 8), steel);
      mid.position.y = 126;
      skytree.add(mid);
      const deck2 = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 7.5, 14), deckPink);
      deck2.position.y = 144;
      skytree.add(deck2);
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 3.2, 42, 8), steel);
      antenna.position.y = 168;
      skytree.add(antenna);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), deckPink);
      tip.position.y = 190;
      skytree.add(tip);
      tokyoGroup.add(skytree);
    }

    // --- Landmark C: Odaiba Rainbow Bridge (레인보우 브리지, South Bay) ---
    {
      const rb = new THREE.Group();
      rb.position.set(24, 0, 204);
      const white = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const road = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const deckGlow = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      const cableGlow = new THREE.MeshBasicMaterial({ color: 0xff4d6d });

      const span = new THREE.Mesh(new THREE.BoxGeometry(176, 3.2, 14), road);
      span.position.y = 12;
      rb.add(span);
      const neonTrim = new THREE.Mesh(new THREE.BoxGeometry(176, 1.1, 14.6), deckGlow);
      neonTrim.position.y = 10.2;
      rb.add(neonTrim);

      [-48, 48].forEach((tx) => {
        [-5.2, 5.2].forEach((tz) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 56, 3.6), white);
          leg.position.set(tx, 28, tz);
          rb.add(leg);
        });
        const bar1 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.8, 13.5), white);
        bar1.position.set(tx, 36, 0);
        rb.add(bar1);
        const bar2 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.8, 13.5), white);
        bar2.position.set(tx, 52, 0);
        rb.add(bar2);
      });
      // Glowing parabolic suspension cables
      const midCable = new THREE.Mesh(new THREE.BoxGeometry(96, 1.1, 1.1), cableGlow);
      midCable.position.set(0, 34, 5.4);
      rb.add(midCable);
      const midCable2 = midCable.clone();
      midCable2.position.z = -5.4;
      rb.add(midCable2);
      tokyoGroup.add(rb);
    }

    // --- Landmark D: Sensoji 5-Story Pagoda (아사쿠사 오층탑, West Bank) ---
    {
      const pag = new THREE.Group();
      pag.position.set(-222, 0.8, -32);
      const red = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const roof = new THREE.MeshLambertMaterial({ color: 0x1e2432 });
      const gold = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

      for (let floor = 0; floor < 5; floor++) {
        const w = 18 - floor * 2.1;
        const y = floor * 11 + 5.5;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 7.5, w * 0.72), red);
        body.position.y = y;
        pag.add(body);
        const eave = new THREE.Mesh(new THREE.ConeGeometry(w * 0.85, 4.2, 4), roof);
        eave.rotation.y = Math.PI / 4;
        eave.position.y = y + 4.8;
        pag.add(eave);
      }
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 16, 8), gold);
      spire.position.y = 64;
      pag.add(spire);
      tokyoGroup.add(pag);
    }

    // --- Landmark E: Odaiba Neon Ferris Wheel (South-West Bank) ---
    {
      const wheel = buildFerrisWheel(38, 0xff4d6d, 0x00e5ff, 0x94a3b8);
      wheel.group.position.set(-218, 0.8, 138);
      wheel.group.rotation.y = -Math.PI * 0.25;
      tokyoGroup.add(wheel.group);
      tokyoWheel = wheel.wheel;
      dynamicRoots.push(wheel.wheel);
    }
  }

  // =========================================================================
  // 4. ZERMATT VILLAGE BACKDROP (360° Swiss Alps Mountain Ring, Colossal
  //    Matterhorn Peak, Snowy Foothills, Hillside Chalet Village, Pine Slopes,
  //    Animated Alpine Cable Car Gondolas & Glacier Express Stone Viaduct!)
  // =========================================================================
  const cableGondolas: Array<{ mesh: THREE.Group; offset: number }> = [];
  const cableStart = new THREE.Vector3(-212, 22, -62);
  const cableEnd = new THREE.Vector3(-84, 88, -245);
  {
    // Continuous snowy Alpine valley basin replacing the outer ocean blue completely!
    buildOuterLandFrame(zermattGroup, 174, 580, 0.35, 0xeef6ff, 0xdbeafe);

    const rockMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const darkRockMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const peakSnowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
    const glacierMat = new THREE.MeshLambertMaterial({ color: 0xdbeafe });

    // --- Hero Matterhorn (마터호른) soaring behind the Northern skyline ---
    {
      const matterhorn = new THREE.Group();
      matterhorn.position.set(28, -1, -295);
      const mhBase = new THREE.Mesh(new THREE.ConeGeometry(118, 112, 5), rockMat);
      mhBase.position.y = 56;
      mhBase.rotation.y = 0.35;
      matterhorn.add(mhBase);
      // Iconic crooked rocky pyramid horn
      const mhHorn = new THREE.Mesh(new THREE.ConeGeometry(54, 134, 4), darkRockMat);
      mhHorn.position.set(10, 122, -6);
      mhHorn.rotation.set(0.06, 0.55, -0.15);
      matterhorn.add(mhHorn);
      // Sunlit white snow face clinging to the Matterhorn
      const mhSnowCap = new THREE.Mesh(new THREE.ConeGeometry(42, 102, 4), peakSnowMat);
      mhSnowCap.position.set(8, 134, 3);
      mhSnowCap.rotation.set(0.05, 0.55, -0.15);
      matterhorn.add(mhSnowCap);
      const mhShoulderL = new THREE.Mesh(new THREE.ConeGeometry(74, 92, 5), glacierMat);
      mhShoulderL.position.set(-66, 46, 22);
      matterhorn.add(mhShoulderL);
      const mhShoulderR = new THREE.Mesh(new THREE.ConeGeometry(68, 84, 5), peakSnowMat);
      mhShoulderR.position.set(74, 42, 24);
      matterhorn.add(mhShoulderR);
      zermattGroup.add(matterhorn);
    }

    // --- Full 360-degree Layered Swiss Alps Mountain Ring (26 overlapping peaks!) ---
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const dist = 315 + (i % 3) * 34;
      const mx = Math.cos(ang) * dist;
      const mz = Math.sin(ang) * dist;
      // Leave hero slot clean right in front of Matterhorn
      if (mx > -30 && mx < 95 && mz < -260) continue;

      const rad = 76 + seeded(i * 7 + 1) * 38;
      const ht = 92 + seeded(i * 7 + 2) * 62;
      const sides = i % 2 === 0 ? 5 : 6;
      const mg = new THREE.Group();
      mg.position.set(mx, -2, mz);

      const rock = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, sides), i % 2 === 0 ? rockMat : darkRockMat);
      rock.position.y = ht * 0.5;
      rock.rotation.y = seeded(i * 11) * Math.PI;
      mg.add(rock);

      const snow = new THREE.Mesh(
        new THREE.ConeGeometry(rad * 0.64, ht * 0.6, sides),
        i % 3 === 0 ? glacierMat : peakSnowMat
      );
      snow.position.y = ht * 0.72;
      snow.rotation.y = rock.rotation.y;
      mg.add(snow);
      zermattGroup.add(mg);
    }

    // --- Cozy Hillside Swiss Chalet Cabins Ringing the Valley Foothills ---
    const chaletMat = new THREE.MeshLambertMaterial({ map: zermattChaletTex });
    const chaletRoofMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
    const chaletCount = 64;
    const cabinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), chaletMat, chaletCount);
    const cabinRoofInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.84, 0.65, 4), chaletRoofMat, chaletCount);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < chaletCount; i++) {
      const ang = (i / chaletCount) * Math.PI * 2 + 0.04;
      const r = 204 + seeded(i * 13 + 3) * 62;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const sq = 1 / Math.max(Math.abs(cosA), Math.abs(sinA), 0.72);
      const x = cosA * THREE.MathUtils.lerp(r, r * Math.min(sq, 1.3), 0.5);
      const z = sinA * THREE.MathUtils.lerp(r, r * Math.min(sq, 1.3), 0.5);
      const w = 11 + seeded(i * 5 + 1) * 7;
      const h = 8 + seeded(i * 5 + 2) * 7;
      const ry = Math.atan2(-x, -z);

      dummy.position.set(x, 0.35 + h * 0.5, z);
      dummy.scale.set(w, h, w * 0.85);
      dummy.rotation.set(0, ry, 0);
      dummy.updateMatrix();
      cabinInst.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, 0.35 + h + h * 0.32, z);
      dummy.scale.set(w * 1.15, h * 0.95, w * 1.0);
      dummy.rotation.set(0, ry + Math.PI / 4, 0);
      dummy.updateMatrix();
      cabinRoofInst.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    cabinInst.computeBoundingSphere();
    cabinRoofInst.computeBoundingSphere();
    zermattGroup.add(cabinInst, cabinRoofInst);

    // --- Dense Snow-Capped Alpine Pine Forest covering the outer slopes ---
    const pineCount = 160;
    const outerPineBase = new THREE.InstancedMesh(
      new THREE.ConeGeometry(4.2, 11, 7),
      new THREE.MeshLambertMaterial({ color: 0x1d4d3a }),
      pineCount
    );
    const outerPineSnow = new THREE.InstancedMesh(
      new THREE.ConeGeometry(3.2, 6.5, 7),
      new THREE.MeshLambertMaterial({ color: 0xf8fbff }),
      pineCount
    );
    for (let i = 0; i < pineCount; i++) {
      const ang = (i / pineCount) * Math.PI * 2 + seeded(i * 3) * 0.1;
      const r = 186 + seeded(i * 9 + 4) * 105;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const sq = 1 / Math.max(Math.abs(cosA), Math.abs(sinA), 0.72);
      const x = cosA * THREE.MathUtils.lerp(r, r * Math.min(sq, 1.32), 0.52);
      const z = sinA * THREE.MathUtils.lerp(r, r * Math.min(sq, 1.32), 0.52);
      const sc = 0.85 + seeded(i * 9 + 5) * 0.85;

      dummy.rotation.set(0, seeded(i * 11) * Math.PI, 0);
      dummy.position.set(x, 5.5 * sc, z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      outerPineBase.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 9.2 * sc, z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      outerPineSnow.setMatrixAt(i, dummy.matrix);
    }
    outerPineBase.computeBoundingSphere();
    outerPineSnow.computeBoundingSphere();
    zermattGroup.add(outerPineBase, outerPineSnow);

    // --- Animated Matterhorn Express Alpine Cable Car Line (North-West Slope) ---
    {
      const steelMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
      const cableLineGeo = new THREE.BufferGeometry().setFromPoints([cableStart, cableEnd]);
      const cableLine = new THREE.Line(cableLineGeo, new THREE.LineBasicMaterial({ color: 0x1e293b }));
      zermattGroup.add(cableLine);

      // Steel support towers along the cable span
      [0.08, 0.5, 0.92].forEach((t) => {
        const pt = new THREE.Vector3().lerpVectors(cableStart, cableEnd, t);
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, pt.y, 6), steelMat);
        pylon.position.set(pt.x, pt.y * 0.5, pt.z);
        zermattGroup.add(pylon);
        const crossBar = new THREE.Mesh(new THREE.BoxGeometry(9, 1.1, 1.4), steelMat);
        crossBar.position.set(pt.x, pt.y, pt.z);
        zermattGroup.add(crossBar);
      });

      // 3 Red Swiss Cable Car Gondolas gliding continuously up/down the mountain
      const redMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffe082 });
      [0.15, 0.5, 0.82].forEach((offset) => {
        const g = new THREE.Group();
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4.2, 6), steelMat);
        arm.position.y = -2.1;
        g.add(arm);
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.2, 3.8), redMat);
        cabin.position.y = -5.6;
        g.add(cabin);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.8, 3.2), winMat);
        glass.position.y = -5.1;
        g.add(glass);
        zermattGroup.add(g);
        cableGondolas.push({ mesh: g, offset });
        dynamicRoots.push(g);
      });
    }

    // --- Glacier Express Red Swiss Alpine Train on Stone Arch Viaduct (South Rim) ---
    {
      const viad = new THREE.Group();
      viad.position.set(0, 0.35, 212);
      const stoneMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const snowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });
      const redTrain = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const trainWin = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });

      const deck = new THREE.Mesh(new THREE.BoxGeometry(142, 2.8, 7.5), stoneMat);
      deck.position.y = 14;
      viad.add(deck);
      const deckSnow = new THREE.Mesh(new THREE.BoxGeometry(142, 0.7, 7.8), snowMat);
      deckSnow.position.y = 15.6;
      viad.add(deckSnow);
      for (let px = -60; px <= 60; px += 20) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 14, 6.8), stoneMat);
        pillar.position.set(px, 7, 0);
        viad.add(pillar);
      }
      // 4 iconic red Glacier Express panorama train coaches
      for (let c = 0; c < 4; c++) {
        const cx = -34 + c * 22;
        const car = new THREE.Mesh(new THREE.BoxGeometry(19.5, 4.8, 4.4), redTrain);
        car.position.set(cx, 18.2, 0);
        viad.add(car);
        const win = new THREE.Mesh(new THREE.BoxGeometry(18.2, 1.9, 4.6), trainWin);
        win.position.set(cx, 19.0, 0);
        viad.add(win);
        const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.65, 4.5), snowMat);
        roofSnow.position.set(cx, 20.9, 0);
        viad.add(roofSnow);
      }
      zermattGroup.add(viad);
    }
  }

  const applyTheme = (village: VillageId) => {
    londonGroup.visible = village === 'london';
    seoulGroup.visible = village === 'seoul';
    tokyoGroup.visible = village === 'tokyo';
    zermattGroup.visible = village === 'zermatt';
  };

  const update = (elapsedSec: number, dt: number) => {
    if (londonGroup.visible && londonEyeWheel) {
      londonEyeWheel.rotation.z -= dt * 0.08;
    }
    if (tokyoGroup.visible && tokyoWheel) {
      tokyoWheel.rotation.z += dt * 0.12;
    }
    if (zermattGroup.visible) {
      for (let i = 0; i < cableGondolas.length; i++) {
        const g = cableGondolas[i];
        const phase = (elapsedSec * 0.038 + g.offset) % 2;
        const t = phase <= 1 ? phase : 2 - phase;
        g.mesh.position.lerpVectors(cableStart, cableEnd, 0.1 + t * 0.8);
      }
    }
  };

  return {
    root,
    dynamicRoots,
    applyTheme,
    update,
  };
}
