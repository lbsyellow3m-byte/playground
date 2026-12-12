import * as THREE from 'three';
import { getContactShadowTex, getPatternTex } from './textures';
import type { VehicleInfo } from './types';

function addVehicleShadow(g: THREE.Group, sx: number, sz: number) {
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  s.rotation.x = -Math.PI / 2;
  s.position.y = 0.03;
  g.add(s);
}

function makeChunkyWheel(radius: number, width: number, rimColor = 0xf5f0e2): THREE.Group {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 20),
    new THREE.MeshStandardMaterial({ color: 0x262830, roughness: 0.82 })
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wg.add(tire);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 16),
    new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.35, metalness: 0.35 })
  );
  hub.rotation.z = Math.PI / 2;
  wg.add(hub);

  const nut = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 10),
    new THREE.MeshStandardMaterial({ color: 0x555b66, metalness: 0.6, roughness: 0.3 })
  );
  nut.rotation.z = Math.PI / 2;
  wg.add(nut);
  return wg;
}

export function createBasicVehicle(
  type: 'kickboard' | 'bike',
  name: string,
  x: number,
  z: number,
  col: number,
  ownerId = 'npc_resident',
  ownerName = '빌리지 주민'
): VehicleInfo {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const wheels: THREE.Object3D[] = [];
  const bodyMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.38, metalness: 0.15 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc9965f, roughness: 0.72 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6eaf0, metalness: 0.7, roughness: 0.25 });

  [-0.68, 0.68].forEach((dz) => {
    const w = makeChunkyWheel(0.32, 0.14);
    w.position.set(0, 0.32, dz);
    g.add(w);
    wheels.push(w);
  });

  if (type === 'kickboard') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 1.32), woodMat);
    deck.position.y = 0.24;
    deck.castShadow = true;
    g.add(deck);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 1.36), bodyMat);
    trim.position.y = 0.21;
    g.add(trim);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.15, 12), bodyMat);
    stem.position.set(0, 0.82, 0.56);
    g.add(stem);

    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 12), chromeMat);
    hb.rotation.z = Math.PI / 2;
    hb.position.set(0, 1.38, 0.56);
    g.add(hb);
  } else {
    // Cozy Animal Crossing pastel basket bicycle!
    const frame = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 1.18, 8, 12), bodyMat);
    frame.rotation.x = Math.PI / 2;
    frame.position.y = 0.58;
    g.add(frame);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.72, 12), bodyMat);
    post.position.set(0, 0.76, 0.58);
    g.add(post);

    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 12), chromeMat);
    hb.rotation.z = Math.PI / 2;
    hb.position.set(0, 1.12, 0.58);
    g.add(hb);

    // Wicker front basket + cute round headlight
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.34), woodMat);
    basket.position.set(0, 0.94, 0.82);
    basket.castShadow = true;
    g.add(basket);

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.36), new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.7 }));
    saddle.position.set(0, 0.86, -0.18);
    g.add(saddle);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
    lamp.position.set(0, 0.96, 1.0);
    g.add(lamp);
  }

  addVehicleShadow(g, 1.3, 2.2);
  return {
    id: `veh_${type}_${ownerId}`,
    type,
    name,
    ownerId,
    ownerName,
    passengerId: null,
    group: g,
    wheels,
    speed: type === 'bike' ? 23 : 20,
    twoSeater: false,
    driverOff: new THREE.Vector3(0, type === 'bike' ? 0.32 : 0.22, 0),
  };
}

export function buildPremiumVehicle(
  type: string,
  colorHex: string,
  wrapId: string,
  maxAniso = 8,
  ownerMeta?: { id?: string; ownerId?: string; ownerName?: string; isNpcDemo?: boolean }
): VehicleInfo {
  const vehId = ownerMeta?.id || `veh_${type}_${Date.now()}`;
  const ownerId = ownerMeta?.ownerId || 'local';
  const ownerName = ownerMeta?.ownerName || '나';
  const isNpcDemo = Boolean(ownerMeta?.isNpcDemo);
  const g = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const hoverGlow: THREE.Mesh[] = [];

  const bodyMat =
    wrapId !== 'none'
      ? new THREE.MeshStandardMaterial({ map: getPatternTex(wrapId, maxAniso), metalness: 0.28, roughness: 0.32 })
      : new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.22, roughness: 0.32 });
  const creamSeatMat = new THREE.MeshStandardMaterial({ color: 0xf7ecd8, roughness: 0.68 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.55, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xedf2f7, metalness: 0.82, roughness: 0.2 });
  const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff7cc });
  const tailLampMat = new THREE.MeshBasicMaterial({ color: 0xff6b7a });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xd9f2ff, transparent: true, opacity: 0.52, roughness: 0.12 });

  if (type === 'moto') {
    // Cozy retro-cute 2-seater Vespa-Sport Bike
    [-1.12, 1.12].forEach((dz) => {
      const w = makeChunkyWheel(0.46, 0.3);
      w.position.set(0, 0.46, dz);
      g.add(w);
      wheels.push(w);
    });
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1.45, 10, 18), bodyMat);
    hull.rotation.x = Math.PI / 2;
    hull.position.set(0, 0.78, -0.05);
    hull.castShadow = true;
    g.add(hull);

    const frontShield = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.92, 18), bodyMat);
    frontShield.position.set(0, 0.98, 0.82);
    frontShield.rotation.x = 0.22;
    g.add(frontShield);

    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), headLampMat);
    hl.position.set(0, 1.24, 1.15);
    g.add(hl);

    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.96, 12), chromeMat);
    hb.rotation.z = Math.PI / 2;
    hb.position.set(0, 1.38, 0.82);
    g.add(hb);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 1.46), creamSeatMat);
    seat.position.set(0, 1.14, -0.35);
    g.add(seat);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 12), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.42, 0.46, -0.95);
    g.add(exhaust);

    addVehicleShadow(g, 1.6, 3.2);
    return {
      id: vehId,
      type,
      name: '2인승 슈퍼바이크',
      ownerId,
      ownerName,
      passengerId: null,
      isNpcDemo,
      group: g,
      wheels,
      speed: 32,
      twoSeater: true,
      driverOff: new THREE.Vector3(0, 0.45, 0.05),
      passOff: new THREE.Vector3(0, 0.52, -0.78),
    };
  }

  if (type === 'convertible') {
    // Adorable Animal Crossing 2-seater Open-Top Roadster
    [
      [-1.18, 1.42],
      [1.18, 1.42],
      [-1.18, -1.42],
      [1.18, -1.42],
    ].forEach(([wx, wz]) => {
      const w = makeChunkyWheel(0.44, 0.34);
      w.position.set(wx, 0.44, wz);
      g.add(w);
      wheels.push(w);
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.68, 4.45), bodyMat);
    chassis.position.y = 0.72;
    chassis.castShadow = true;
    g.add(chassis);

    const cabinCut = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 1.75), creamSeatMat);
    cabinCut.position.set(0, 0.98, -0.2);
    g.add(cabinCut);

    // Cute rounded raked windshield + chrome rollbars
    const ws = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.54, 0.09), glassMat);
    ws.position.set(0, 1.28, 0.66);
    ws.rotation.x = -0.52;
    g.add(ws);

    [-0.52, 0.52].forEach((rx) => {
      const bar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 10, 18, Math.PI), chromeMat);
      bar.position.set(rx, 1.12, -1.06);
      g.add(bar);
    });

    // Round retro headlights & chrome bumper
    [-0.82, 0.82].forEach((hx) => {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), headLampMat);
      h.position.set(hx, 0.82, 2.22);
      g.add(h);
      const t = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), tailLampMat);
      t.position.set(hx, 0.82, -2.22);
      g.add(t);
    });
    const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 2.1, 8, 12), chromeMat);
    bumper.rotation.z = Math.PI / 2;
    bumper.position.set(0, 0.46, 2.28);
    g.add(bumper);

    addVehicleShadow(g, 3.1, 5.1);
    return {
      id: vehId,
      type,
      name: '2인승 오픈카 로드스터',
      ownerId,
      ownerName,
      passengerId: null,
      isNpcDemo,
      group: g,
      wheels,
      speed: 35,
      twoSeater: true,
      driverOff: new THREE.Vector3(-0.5, 0.18, -0.15),
      passOff: new THREE.Vector3(0.5, 0.18, -0.15),
    };
  }

  if (type === 'suv') {
    // Cute boxy-rounded 2-seater Luxury Mini G-SUV with roof rack & rear spare wheel!
    [
      [-1.26, 1.48],
      [1.26, 1.48],
      [-1.26, -1.48],
      [1.26, -1.48],
    ].forEach(([wx, wz]) => {
      const w = makeChunkyWheel(0.54, 0.38);
      w.position.set(wx, 0.54, wz);
      g.add(w);
      wheels.push(w);
    });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.86, 4.55), bodyMat);
    lower.position.y = 0.94;
    lower.castShadow = true;
    g.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.82, 2.75), bodyMat);
    upper.position.set(0, 1.72, -0.42);
    upper.castShadow = true;
    g.add(upper);

    const winF = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.58, 2.8), glassMat);
    winF.position.set(0, 1.72, -0.42);
    g.add(winF);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 2.3), darkMat);
    rack.position.set(0, 2.18, -0.42);
    g.add(rack);

    // Rear spare tire
    const spare = makeChunkyWheel(0.44, 0.24);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.16, -2.35);
    g.add(spare);

    [-0.86, 0.86].forEach((hx) => {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16), headLampMat);
      h.rotation.x = Math.PI / 2;
      h.position.set(hx, 1.0, 2.28);
      g.add(h);
    });

    addVehicleShadow(g, 3.3, 5.2);
    return {
      id: vehId,
      type,
      name: '2인승 럭셔리 G-SUV',
      ownerId,
      ownerName,
      passengerId: null,
      isNpcDemo,
      group: g,
      wheels,
      speed: 33,
      twoSeater: true,
      driverOff: new THREE.Vector3(-0.52, 0.44, -0.15),
      passOff: new THREE.Vector3(0.52, 0.44, -0.15),
    };
  }

  if (type === 'hoverbike') {
    // Sleek rounded Animal Crossing × Star-Cruiser 2-Seater Neon Hoverbike!
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.56, 2.35, 12, 22), bodyMat);
    hull.rotation.x = Math.PI / 2;
    hull.scale.set(1.18, 1.0, 0.72);
    hull.position.set(0, 0.95, 0);
    hull.castShadow = true;
    g.add(hull);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), glassMat);
    canopy.scale.set(1.0, 0.85, 1.35);
    canopy.position.set(0, 1.15, 0.85);
    g.add(canopy);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.22, 1.75), creamSeatMat);
    seat.position.set(0, 1.24, -0.3);
    g.add(seat);

    // Glowing hover antigrav rings underneath
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x5ef2d6 });
    [-1.1, 1.1].forEach((rz) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.42, 0.22, 20), darkMat);
      pod.position.set(0, 0.48, rz);
      g.add(pod);

      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 10, 24), ringMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(0, 0.35, rz);
      g.add(glow);
      hoverGlow.push(glow);
    });

    // Side wing fins
    [-0.86, 0.86].forEach((wx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 1.35), bodyMat);
      fin.position.set(wx, 0.92, -0.35);
      fin.rotation.z = wx < 0 ? 0.22 : -0.22;
      g.add(fin);
    });

    addVehicleShadow(g, 2.2, 4.2);
    return {
      id: vehId,
      type,
      name: '2인승 네온 호버바이크',
      ownerId,
      ownerName,
      passengerId: null,
      isNpcDemo,
      group: g,
      wheels,
      speed: 39,
      twoSeater: true,
      driverOff: new THREE.Vector3(0, 0.62, 0.12),
      passOff: new THREE.Vector3(0, 0.68, -0.78),
      hoverGlow,
    };
  }

  // Default: Chunky Stylized 2-Seater Toy Supercar
  [
    [-1.18, 1.5],
    [1.18, 1.5],
    [-1.18, -1.5],
    [1.18, -1.5],
  ].forEach(([wx, wz]) => {
    const w = makeChunkyWheel(0.46, 0.34);
    w.position.set(wx, 0.46, wz);
    g.add(w);
    wheels.push(w);
  });

  const ch = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.64, 4.6), bodyMat);
  ch.position.y = 0.68;
  ch.castShadow = true;
  g.add(ch);

  const hd = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.3, 1.55), bodyMat);
  hd.position.set(0, 1.04, 1.25);
  hd.rotation.x = 0.14;
  g.add(hd);

  const ws = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.54, 0.1), glassMat);
  ws.position.set(0, 1.26, 0.56);
  ws.rotation.x = -0.66;
  g.add(ws);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 1.3), creamSeatMat);
  seat.position.set(0, 0.96, -0.25);
  g.add(seat);

  const sp = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.12, 0.44), darkMat);
  sp.position.set(0, 1.28, -2.12);
  g.add(sp);

  [-0.82, 0.82].forEach((hx) => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), headLampMat);
    h.position.set(hx, 0.78, 2.3);
    g.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.1), tailLampMat);
    t.position.set(hx, 0.78, -2.32);
    g.add(t);
  });

  addVehicleShadow(g, 3.1, 5.2);
  return {
    id: vehId,
    type: 'supercar',
    name: '2인승 슈퍼카',
    ownerId,
    ownerName,
    passengerId: null,
    isNpcDemo,
    group: g,
    wheels,
    speed: 36,
    twoSeater: true,
    driverOff: new THREE.Vector3(-0.5, 0.14, -0.15),
    passOff: new THREE.Vector3(0.5, 0.14, -0.15),
  };
}
