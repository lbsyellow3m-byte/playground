import * as THREE from 'three';
import { createFloorTex, createSignMesh } from './textures';
import { type ColliderShape, type VillageId } from './types';

export interface ArmArenaRig {
  dynamicRoots: THREE.Object3D[];
  spotLeft: THREE.PointLight;
  spotRight: THREE.PointLight;
  applyTheme: (village: VillageId) => void;
  setArmState: (balance: number, tension01: number, active: boolean, dt: number) => void;
  triggerPowerBurst: (dirX: number, intensity?: number) => void;
  updateSparks: (dt: number) => void;
}

interface ArmSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function addArenaRing(parent: THREE.Group, x: number, z: number, colHex: number) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.85, 30),
    new THREE.MeshBasicMaterial({ color: colHex, side: THREE.DoubleSide, transparent: true, opacity: 0.94 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.08, z);
  parent.add(m);
}

export function buildArmArenaInterior(
  armGroup: THREE.Group,
  armWalkables: THREE.Object3D[],
  armColliders: ColliderShape[],
  maxAniso: number,
  exitSignUpdaters: Array<(villageName: string) => void>
): ArmArenaRig {
  // 1. Floor (38x38 Championship Hall)
  const floorTex = createFloorTex('club_wood', 10, maxAniso);
  const armFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 38),
    new THREE.MeshLambertMaterial({ map: floorTex, color: 0x3b3342 })
  );
  armFloor.rotation.x = -Math.PI / 2;
  armGroup.add(armFloor);
  armWalkables.push(armFloor);

  // Subtle decorative championship carpet aisle from door to table
  const aisle = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 16),
    new THREE.MeshLambertMaterial({ color: 0x92400e })
  );
  aisle.rotation.x = -Math.PI / 2;
  aisle.position.set(0, 0.02, 8.5);
  armGroup.add(aisle);

  // 2. Arena Walls + Upper Golden Trim Band
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x161b29 });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const wallSpecs: Array<[number, number, number, number, number, number]> = [
    [38, 12, 0.8, 0, 6, -19],
    [38, 12, 0.8, 0, 6, 19],
    [0.8, 12, 38, -19, 6, 0],
    [0.8, 12, 38, 19, 6, 0],
  ];
  wallSpecs.forEach(([w, h, d, x, y, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    armGroup.add(m);
  });
  [
    [37.2, 0.28, 0.14, 0, 9.2, -18.5],
    [37.2, 0.28, 0.14, 0, 9.2, 18.5],
    [0.14, 0.28, 37.2, -18.5, 9.2, 0],
    [0.14, 0.28, 37.2, 18.5, 9.2, 0],
  ].forEach(([w, h, d, x, y, z]) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
    strip.position.set(x, y, z);
    armGroup.add(strip);
  });

  // 3. Back Wall Main Banner (London / Seoul dual theme!)
  const bannerLondon = createSignMesh(
    15.5,
    3.6,
    'ARM WRESTLING ARENA',
    '팔씨름 챔피언십 · SPACE 연타 + SHIFT 파워 버스트',
    '#f59e0b',
    '#141b2d',
    maxAniso
  );
  bannerLondon.position.set(0, 7.6, -18.45);
  const bannerSeoul = createSignMesh(
    15.5,
    3.6,
    'SEOUL ARM WRESTLING',
    '서울 팔씨름 챔피언십 · SPACE 연타 + SHIFT 파워 버스트',
    '#fb7185',
    '#1b1830',
    maxAniso
  );
  bannerSeoul.position.set(0, 7.6, -18.45);
  bannerSeoul.visible = false;
  armGroup.add(bannerLondon, bannerSeoul);

  // Side Spectator Bleachers
  const benchMat = new THREE.MeshLambertMaterial({ color: 0x262f45 });
  const benchTopMat = new THREE.MeshLambertMaterial({ color: 0xb45309 });
  [-13.5, 13.5].forEach((bx) => {
    for (let tier = 0; tier < 2; tier++) {
      const offX = bx > 0 ? bx + tier * 1.9 : bx - tier * 1.9;
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65 + tier * 0.55, 16), benchMat);
      b.position.set(offX, (0.65 + tier * 0.55) / 2, -2.5);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 16.1), benchTopMat);
      seat.position.set(offX, 0.65 + tier * 0.55, -2.5);
      armGroup.add(b, seat);
    }
  });

  // 4. Center Elevated Championship Stage (z = -2.5)
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, 0, -2.5);
  armGroup.add(stageGroup);

  const stageBase = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 6.3, 0.72, 8),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  stageBase.position.y = 0.36;
  stageGroup.add(stageBase);

  const stageMatTop = new THREE.Mesh(
    new THREE.CylinderGeometry(5.55, 5.55, 0.1, 8),
    new THREE.MeshLambertMaterial({ color: 0x2a364d })
  );
  stageMatTop.position.y = 0.74;
  stageGroup.add(stageMatTop);

  const stageRim = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.12, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  stageRim.rotation.x = Math.PI / 2;
  stageRim.position.y = 0.79;
  stageGroup.add(stageRim);

  // Corner Floor Fighter Markers (Blue Left vs Red Right)
  const leftMark = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 24),
    new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.78 })
  );
  leftMark.rotation.x = -Math.PI / 2;
  leftMark.position.set(-1.35, 0.81, 0);
  const rightMark = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 24),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.78 })
  );
  rightMark.rotation.x = -Math.PI / 2;
  rightMark.position.set(1.35, 0.81, 0);
  stageGroup.add(leftMark, rightMark);

  // 5. Authentic Arm-Wrestling Championship Table right at stage center!
  const tableGroup = new THREE.Group();
  tableGroup.position.set(0, 0.78, 0);
  stageGroup.add(tableGroup);

  const steelMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
  const deckMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const elbowBlueMat = new THREE.MeshLambertMaterial({ color: 0x2563eb });
  const elbowRedMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });

  // Sturdy steel base frame & 4 legs
  const tableFoot = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 1.35), steelMat);
  tableFoot.position.y = 0.06;
  tableGroup.add(tableFoot);
  [
    [-0.58, -0.52],
    [0.58, -0.52],
    [-0.58, 0.52],
    [0.58, 0.52],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.05, 8), steelMat);
    leg.position.set(lx, 0.58, lz);
    tableGroup.add(leg);
  });

  // Tabletop pad with gold edge trim
  const tableDeck = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.38), deckMat);
  tableDeck.position.y = 1.12;
  tableGroup.add(tableDeck);
  const tableTrim = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.44), goldMat);
  tableTrim.position.y = 1.09;
  tableGroup.add(tableTrim);

  // Elbow pads (blue for left fighter, red for right fighter)
  const leftElbowPad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.34), elbowBlueMat);
  leftElbowPad.position.set(-0.34, 1.23, 0.04);
  const rightElbowPad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.34), elbowRedMat);
  rightElbowPad.position.set(0.34, 1.23, -0.04);
  tableGroup.add(leftElbowPad, rightElbowPad);

  // Pin pads (glow dynamically as arm nears pin!)
  const leftPinMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  const rightPinMat = new THREE.MeshBasicMaterial({ color: 0x1e3a8a });
  const leftPinPad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.44), leftPinMat);
  leftPinPad.position.set(-0.62, 1.25, 0);
  const rightPinPad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.44), rightPinMat);
  rightPinPad.position.set(0.62, 1.25, 0);
  tableGroup.add(leftPinPad, rightPinPad);

  // Brass hand-grip pegs at front & back edges of the table
  [-0.58, 0.58].forEach((gz) => {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), goldMat);
    peg.position.set(0, 1.28, gz);
    tableGroup.add(peg);
  });

  // 6. Dynamic 3D Clasped Forearms & Hands Rig (tilts dynamically from -76° to +76°!)
  const armRigRoot = new THREE.Group();
  armRigRoot.position.set(0, 1.26, 0);
  tableGroup.add(armRigRoot);

  const skinLeftMat = new THREE.MeshLambertMaterial({ color: 0xf4c7a8 });
  const skinRightMat = new THREE.MeshLambertMaterial({ color: 0xe8b594 });
  const cuffBlueMat = new THREE.MeshLambertMaterial({ color: 0x3b82f6 });
  const cuffRedMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });

  // Pivoting locked forearms group centered right between the two elbows
  const armLever = new THREE.Group();
  armRigRoot.add(armLever);

  // Left fighter forearm rising to clasped hands
  const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 6, 10), skinLeftMat);
  leftForearm.position.set(-0.08, 0.24, 0.03);
  leftForearm.rotation.z = -0.18;
  const leftBand = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), cuffBlueMat);
  leftBand.position.set(-0.11, 0.1, 0.03);
  armLever.add(leftForearm, leftBand);

  // Right fighter forearm rising to clasped hands
  const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 6, 10), skinRightMat);
  rightForearm.position.set(0.08, 0.24, -0.03);
  rightForearm.rotation.z = 0.18;
  const rightBand = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), cuffRedMat);
  rightBand.position.set(0.11, 0.1, -0.03);
  armLever.add(rightForearm, rightBand);

  // Clasped locked hands knot at the apex
  const handKnot = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinLeftMat);
  handKnot.scale.set(1.2, 0.95, 1.1);
  handKnot.position.set(0, 0.48, 0);
  armLever.add(handKnot);

  // Energy aura ring around clasped hands (pulses during active tug-of-war)
  const tensionHaloMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const tensionHalo = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.26, 20), tensionHaloMat);
  tensionHalo.position.set(0, 0.48, 0.02);
  armLever.add(tensionHalo);

  // Overhead Lighting Truss + Left/Right Championship Spotlights
  const trussBar = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 0.34, 0.34),
    new THREE.MeshLambertMaterial({ color: 0x334155 })
  );
  trussBar.position.set(0, 9.2, -2.5);
  armGroup.add(trussBar);

  [-3.8, 3.8].forEach((sx, idx) => {
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.46, 0.65, 12),
      new THREE.MeshLambertMaterial({ color: 0x0f172a })
    );
    housing.position.set(sx, 8.85, -2.5);
    housing.rotation.z = idx === 0 ? 0.32 : -0.32;
    armGroup.add(housing);
  });

  const spotLeft = new THREE.PointLight(0x60a5fa, 220, 26);
  spotLeft.position.set(-4.0, 8.3, -1.6);
  const spotRight = new THREE.PointLight(0xfbbf24, 220, 26);
  spotRight.position.set(4.0, 8.3, -1.6);
  armGroup.add(spotLeft, spotRight);

  // 7. Entry Ring & Exit Door (matching SLAP ARENA interior ergonomics)
  addArenaRing(armGroup, 0, 3.6, 0xf59e0b);

  const exitDoor = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 4.6, 0.4),
    new THREE.MeshLambertMaterial({ color: 0x45b87b })
  );
  exitDoor.position.set(0, 2.3, 18.6);
  armGroup.add(exitDoor);
  addArenaRing(armGroup, 0, 16.5, 0x00e676);

  let exitSignMesh: THREE.Mesh | null = null;
  const rebuildExitSign = (villageName: string) => {
    if (exitSignMesh) {
      armGroup.remove(exitSignMesh);
      exitSignMesh.geometry.dispose();
      const mat = exitSignMesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    exitSignMesh = createSignMesh(5.8, 1.5, 'EXIT · 나가기', `${villageName} 광장으로`, '#00b86b', '#fff9ec', maxAniso);
    exitSignMesh.position.set(0, 5.4, 18.3);
    exitSignMesh.rotation.y = Math.PI;
    armGroup.add(exitSignMesh);
  };
  rebuildExitSign('런던 빌리지');
  exitSignUpdaters.push(rebuildExitSign);

  // 8. Arena Colliders (Center stage + perimeter walls + bleachers)
  armColliders.push(
    { kind: 'circle', x: 0, z: -2.5, r: 6.1, tag: 'arm-stage' },
    { kind: 'box', minX: -18.5, maxX: 18.5, minZ: -18.5, maxZ: -17.3, tag: 'arm-wall' },
    { kind: 'box', minX: -18.5, maxX: 18.5, minZ: 17.3, maxZ: 18.5, tag: 'arm-wall' },
    { kind: 'box', minX: -18.5, maxX: -11.8, minZ: -11, maxZ: 6, tag: 'arm-bleacher-l' },
    { kind: 'box', minX: 11.8, maxX: 18.5, minZ: -11, maxZ: 6, tag: 'arm-bleacher-r' },
    { kind: 'box', minX: -18.5, maxX: -17.3, minZ: -18.5, maxZ: 18.5, tag: 'arm-wall' },
    { kind: 'box', minX: 17.3, maxX: 18.5, minZ: -18.5, maxZ: 18.5, tag: 'arm-wall' }
  );

  // 9. Power Burst Spark Particle Pool (zero runtime allocation!)
  const sparkGroup = new THREE.Group();
  const sparkPool: ArmSpark[] = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(
      sparkGeo,
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfacc15 : 0x38bdf8, transparent: true, opacity: 0.92 })
    );
    m.visible = false;
    sparkGroup.add(m);
    sparkPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.65 });
  }
  armGroup.add(sparkGroup);

  const triggerPowerBurst = (dirX: number, intensity = 1) => {
    const p = Math.max(0.4, Math.min(1.5, intensity));
    for (let i = 0; i < sparkPool.length; i++) {
      const sp = sparkPool[i];
      sp.mesh.visible = true;
      sp.mesh.position.set(
        (Math.random() - 0.5) * 0.25,
        2.52 + (Math.random() - 0.5) * 0.18,
        -2.5 + (Math.random() - 0.5) * 0.25
      );
      const speed = (2.2 + Math.random() * 4.4) * p;
      sp.vx = dirX * speed * 0.65 + (Math.random() - 0.5) * speed;
      sp.vy = 1.4 + Math.random() * 3.2 * p;
      sp.vz = (Math.random() - 0.5) * speed;
      sp.maxLife = 0.42 + Math.random() * 0.35;
      sp.life = sp.maxLife;
      const mat = sp.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(i % 3 === 0 ? 0xfde047 : dirX > 0 ? 0x60a5fa : 0xf87171);
      mat.opacity = 0.95;
    }
  };

  let smoothAngle = 0;
  let tremorT = 0;

  const setArmState = (balance: number, tension01: number, active: boolean, dt: number) => {
    // balance: -100 (Right wins, pins Left on left pad -> +Z angle) .. +100 (Left wins, pins Right on right pad -> -Z angle)
    const clamped = Math.max(-100, Math.min(100, balance));
    const targetRad = (-clamped / 100) * 1.32; // up to ~75.6 deg
    smoothAngle += (targetRad - smoothAngle) * Math.min(1, dt * 15);
    tremorT += dt * (28 + tension01 * 24);
    const jitter = active ? Math.sin(tremorT) * (0.025 + tension01 * 0.055) : 0;

    armRigRoot.visible = true;
    armLever.rotation.z = smoothAngle + jitter;
    armLever.position.x = (clamped / 100) * 0.12;

    if (active) {
      tensionHaloMat.opacity = 0.28 + tension01 * 0.52;
      const sc = 0.85 + Math.sin(tremorT * 0.6) * 0.18 + tension01 * 0.35;
      tensionHalo.scale.setScalar(sc);
      tensionHaloMat.color.setHex(clamped > 25 ? 0x60a5fa : clamped < -25 ? 0xf87171 : 0xfacc15);
    } else {
      tensionHaloMat.opacity = 0;
    }

    // Light up pin pad as hand approaches it!
    rightPinMat.color.setHex(clamped > 55 ? 0x38bdf8 : 0x1e3a8a);
    leftPinMat.color.setHex(clamped < -55 ? 0xf87171 : 0x7f1d1d);
  };

  const updateSparks = (dt: number) => {
    for (let i = 0; i < sparkPool.length; i++) {
      const sp = sparkPool[i];
      if (sp.life <= 0) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 9.5 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.rotation.x += 7 * dt;
      sp.mesh.rotation.y += 9 * dt;
      const mat = sp.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, sp.life / sp.maxLife);
    }
  };

  const applyTheme = (village: VillageId) => {
    const isSeoul = village === 'seoul';
    const isTokyo = village === 'tokyo';
    const isZermatt = village === 'zermatt';
    bannerLondon.visible = !isSeoul && !isTokyo;
    bannerSeoul.visible = isSeoul || isTokyo;
    trimMat.color.setHex(isZermatt ? 0x38bdf8 : isTokyo ? 0xef4444 : isSeoul ? 0xfb7185 : 0xf59e0b);
  };

  return {
    dynamicRoots: [armRigRoot, sparkGroup, spotLeft, spotRight],
    spotLeft,
    spotRight,
    applyTheme,
    setArmState,
    triggerPowerBurst,
    updateSparks,
  };
}
