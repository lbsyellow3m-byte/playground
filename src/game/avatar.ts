import * as THREE from 'three';
import { getContactShadowTex, getPatternTex } from './textures';
import {
  ADDRESS_LIST,
  BOT_OPT,
  C_COLS,
  H_COLS,
  HAIR_OPT,
  IDEAL_LIST,
  INTEREST_LIST,
  MBTI_LIST,
  ONELINER_LIST,
  S_COLS,
  SKIN_COLS,
  STATUS_LIST,
  TOP_OPT,
  genUid,
  type PlayerStyle,
  type UserProfile,
} from './types';

export interface AvatarInstance {
  isMe: boolean;
  id: string;
  name: string;
  profile: UserProfile | null;
  nickSprite: THREE.Sprite;
  group: THREE.Group;
  rig: THREE.Group;
  aura: THREE.Mesh;
  contactShadow: THREE.Mesh;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  ears: THREE.Mesh[];
  skinMeshes: THREE.Mesh[];
  faceGroup: THREE.Group;
  hairGroup: THREE.Group;
  outfitAccGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftArmMesh: THREE.Mesh;
  rightArmMesh: THREE.Mesh;
  leftHand: THREE.Mesh;
  rightHand: THREE.Mesh;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftLegMesh: THREE.Mesh;
  rightLegMesh: THREE.Mesh;
  leftShoe: THREE.Mesh;
  rightShoe: THREE.Mesh;
  shoeAccL: THREE.Group;
  shoeAccR: THREE.Group;
  action: string;
  baseY: number;
  phaseOffset: number;
}

// Shared geometry & material pools so 100+ concurrent avatars stay smooth with minimal GPU memory
const SHARED_FACE_MAT = {
  darkInk: new THREE.MeshLambertMaterial({ color: 0x1e1820 }),
  browMat: new THREE.MeshLambertMaterial({ color: 0x3b2c25 }),
  wht: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  sparkleMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  bls: new THREE.MeshBasicMaterial({ color: 0xff7da8, transparent: true, opacity: 0.56 }),
  mouthLine: new THREE.MeshLambertMaterial({ color: 0x5c2f36 }),
  tongueMat: new THREE.MeshLambertMaterial({ color: 0xff7b9c }),
  noseMat: new THREE.MeshLambertMaterial({ color: 0xe8a490 }),
  irisFem: new THREE.MeshBasicMaterial({ color: 0x6b4c7a }),
  irisMale: new THREE.MeshBasicMaterial({ color: 0x4b5c78 }),
  heartMat: new THREE.MeshBasicMaterial({ color: 0xff4081 }),
  glassesMat: new THREE.MeshLambertMaterial({ color: 0x221d24 }),
};

const SHARED_FACE_GEO = {
  sclera: new THREE.SphereGeometry(0.086, 12, 10),
  pupil: new THREE.SphereGeometry(0.066, 12, 10),
  irisGlow: new THREE.SphereGeometry(0.036, 8, 8),
  bigGlint: new THREE.SphereGeometry(0.023, 8, 8),
  miniGlint: new THREE.SphereGeometry(0.011, 6, 6),
  nose: new THREE.SphereGeometry(0.02, 8, 8),
  blush: new THREE.SphereGeometry(0.056, 10, 8),
  winkArc: new THREE.TorusGeometry(0.062, 0.016, 8, 14, Math.PI),
  browM: new THREE.CapsuleGeometry(0.014, 0.074, 4, 8),
  browF: new THREE.CapsuleGeometry(0.011, 0.064, 4, 8),
};

const SHARED_AV_GEO = {
  leg: new THREE.CapsuleGeometry(0.125, 0.4, 8, 10),
  shoe: new THREE.BoxGeometry(0.26, 0.16, 0.4),
  toe: new THREE.SphereGeometry(0.132, 10, 8),
  sole: new THREE.BoxGeometry(0.28, 0.06, 0.44),
  torso: new THREE.CylinderGeometry(0.28, 0.36, 0.64, 14),
  neck: new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10),
  head: new THREE.SphereGeometry(0.45, 20, 16),
  ear: new THREE.SphereGeometry(0.145, 12, 10),
  arm: new THREE.CapsuleGeometry(0.115, 0.32, 6, 10),
  hand: new THREE.SphereGeometry(0.122, 12, 10),
  aura: new THREE.TorusGeometry(0.75, 0.045, 8, 24),
  contactShadow: new THREE.PlaneGeometry(1.45, 1.45),
};

const SHARED_AV_MAT = {
  toeWhite: new THREE.MeshLambertMaterial({ color: 0xffffff }),
  soleCream: new THREE.MeshLambertMaterial({ color: 0xfefcf6 }),
  aura: new THREE.MeshBasicMaterial({ color: 0x5ef2d6 }),
  contactShadow: new THREE.MeshBasicMaterial({
    map: getContactShadowTex(),
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  }),
};

const SHARED_GEO_SET = new Set<THREE.BufferGeometry>([
  ...Object.values(SHARED_FACE_GEO),
  ...Object.values(SHARED_AV_GEO),
]);
const SHARED_MAT_SET = new Set<THREE.Material>([
  ...Object.values(SHARED_FACE_MAT),
  ...Object.values(SHARED_AV_MAT),
]);

function disposeGroupDeep(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj === group) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !SHARED_GEO_SET.has(mesh.geometry)) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        if (m && !SHARED_MAT_SET.has(m)) m.dispose();
      });
    } else if (mat && !SHARED_MAT_SET.has(mat)) {
      mat.dispose();
    }
  });
  group.clear();
}

// Active nickname sprites re-render cleanly once webfont finishes loading
const activeNickRedraws = new Set<() => void>();
let fontsReadyHooked = false;
function ensureFontsReadyHook() {
  if (fontsReadyHooked || typeof document === 'undefined' || !('fonts' in document)) return;
  fontsReadyHooked = true;
  document.fonts.ready
    .then(() => {
      activeNickRedraws.forEach((fn) => fn());
    })
    .catch(() => {
      /* ignore */
    });
}

function buildFace(fg: THREE.Group, type: string, gender: 'male' | 'female') {
  disposeGroupDeep(fg);
  const { darkInk, browMat, wht, sparkleMat, bls, mouthLine, tongueMat, noseMat } = SHARED_FACE_MAT;

  // Bigger, sparkling, super cute vinyl-doll × Animal Crossing eyes!
  const eyeZ = 0.396;
  const eyeY = 2.025;
  const eyeSpacing = 0.132;
  const isFem = gender === 'female';

  const makeEye = (sx: number, mode: 'normal' | 'wink' | 'happy' | 'heart' | 'chic') => {
    const g = new THREE.Group();
    const ex = sx * eyeSpacing;

    if (mode === 'heart') {
      const pk = SHARED_FACE_MAT.heartMat;
      const heartG = new THREE.Group();
      heartG.position.set(ex, eyeY, eyeZ + 0.024);
      heartG.rotation.y = sx * 0.16;
      [-0.026, 0.026].forEach((hx) => {
        const lobe = new THREE.Mesh(SHARED_FACE_GEO.irisGlow, pk);
        lobe.scale.set(1, 1, 0.55);
        lobe.position.set(hx, 0.018, 0);
        heartG.add(lobe);
      });
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.072, 10), pk);
      tip.scale.set(1, 1, 0.52);
      tip.rotation.x = Math.PI;
      tip.position.set(0, -0.022, 0);
      heartG.add(tip);
      const gl = new THREE.Mesh(SHARED_FACE_GEO.miniGlint, sparkleMat);
      gl.position.set(-0.022, 0.032, 0.022);
      heartG.add(gl);
      g.add(heartG);
      return g;
    }

    if (mode === 'wink' || mode === 'happy') {
      const arc = new THREE.Mesh(SHARED_FACE_GEO.winkArc, darkInk);
      arc.position.set(ex, eyeY - 0.015, eyeZ + 0.022);
      arc.rotation.y = sx * 0.16;
      g.add(arc);
      if (isFem) {
        const lash = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.028, 4, 6), darkInk);
        lash.position.set(ex + sx * 0.062, eyeY + 0.006, eyeZ + 0.018);
        lash.rotation.z = sx * -0.55;
        g.add(lash);
      }
      return g;
    }

    const eyeWrap = new THREE.Group();
    eyeWrap.position.set(ex, eyeY, eyeZ);
    eyeWrap.rotation.y = sx * 0.17;

    // Big glossy white sclera oval
    const sclera = new THREE.Mesh(SHARED_FACE_GEO.sclera, wht);
    sclera.scale.set(0.94, isFem ? 1.14 : 1.06, 0.34);
    eyeWrap.add(sclera);

    // Big glossy expressive iris/pupil filling most of the eye for maximum cuteness
    const pupil = new THREE.Mesh(SHARED_FACE_GEO.pupil, darkInk);
    pupil.scale.set(0.96, isFem ? 1.1 : 1.04, 0.45);
    pupil.position.set(-sx * 0.006, mode === 'chic' ? -0.01 : -0.004, 0.016);
    eyeWrap.add(pupil);

    // Warm subtle lower iris sheen (gives adorable doll-like depth!)
    const irisGlow = new THREE.Mesh(
      SHARED_FACE_GEO.irisGlow,
      isFem ? SHARED_FACE_MAT.irisFem : SHARED_FACE_MAT.irisMale
    );
    irisGlow.scale.set(1.15, 0.55, 0.3);
    irisGlow.position.set(-sx * 0.005, -0.034, 0.037);
    eyeWrap.add(irisGlow);

    // Twin sparkling anime/vinyl catchlights (big top sparkle + small lower twinkle)
    const bigGlint = new THREE.Mesh(SHARED_FACE_GEO.bigGlint, sparkleMat);
    bigGlint.scale.set(1.0, 1.08, 0.45);
    bigGlint.position.set(-0.022, 0.028, 0.042);
    eyeWrap.add(bigGlint);

    const miniGlint = new THREE.Mesh(SHARED_FACE_GEO.miniGlint, sparkleMat);
    miniGlint.position.set(0.022, -0.024, 0.041);
    eyeWrap.add(miniGlint);

    // Upper eyelid arch & sweet eyelashes
    const lidArc = new THREE.Mesh(new THREE.TorusGeometry(0.082, isFem ? 0.013 : 0.01, 6, 14, Math.PI * 0.86), darkInk);
    lidArc.position.set(0, isFem ? 0.018 : 0.014, 0.022);
    lidArc.rotation.z = Math.PI * 0.07;
    eyeWrap.add(lidArc);

    if (mode === 'chic') {
      // Relaxed cute half-lidded upper shade
      const chicLid = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.125, 6, 10), darkInk);
      chicLid.rotation.z = Math.PI / 2 - sx * 0.08;
      chicLid.position.set(0, 0.044, 0.036);
      eyeWrap.add(chicLid);
    }

    if (isFem) {
      // Delicate dual curved eyelashes on outer corner
      const lash1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.032, 4, 8), darkInk);
      lash1.position.set(sx * 0.078, 0.044, 0.018);
      lash1.rotation.z = sx * -0.58;
      eyeWrap.add(lash1);
      const lash2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.024, 4, 8), darkInk);
      lash2.position.set(sx * 0.082, 0.018, 0.016);
      lash2.rotation.z = sx * -0.95;
      eyeWrap.add(lash2);
    }

    g.add(eyeWrap);
    return g;
  };

  const leftMode = type === 'heart_eyes' ? 'heart' : type === 'laugh' ? 'happy' : type === 'chic' ? 'chic' : 'normal';
  const rightMode =
    type === 'heart_eyes' ? 'heart' : type === 'wink' ? 'wink' : type === 'laugh' ? 'happy' : type === 'chic' ? 'chic' : 'normal';

  fg.add(makeEye(-1, leftMode));
  fg.add(makeEye(1, rightMode));

  // Soft cute curved eyebrows sitting cleanly above the big eyes
  const browTilt = type === 'chic' ? 0.12 : type === 'smirk' ? -0.1 : -0.14;
  [-1, 1].forEach((sx) => {
    const b = new THREE.Mesh(isFem ? SHARED_FACE_GEO.browF : SHARED_FACE_GEO.browM, browMat);
    b.rotation.z = Math.PI / 2 + (sx < 0 ? -browTilt : type === 'smirk' ? 0.2 : browTilt);
    b.rotation.y = sx * 0.16;
    b.position.set(sx * 0.135, 2.155, eyeZ - 0.014);
    fg.add(b);
  });

  // Cute tiny rounded button nose (subtle Animal Crossing charm)
  const nose = new THREE.Mesh(SHARED_FACE_GEO.nose, noseMat);
  nose.scale.set(1.15, 0.8, 0.65);
  nose.position.set(0, 1.965, 0.432);
  fg.add(nose);

  // Soft rosy glowing cheek blushes right under the big eyes
  [-0.225, 0.225].forEach((x) => {
    const b = new THREE.Mesh(SHARED_FACE_GEO.blush, bls);
    b.scale.set(1.38, 0.72, 0.18);
    b.position.set(x, 1.928, 0.362);
    b.rotation.y = x < 0 ? -0.35 : 0.35;
    fg.add(b);
  });

  // Adorable expressive mouths
  if (type === 'chic') {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.044, 6, 8), mouthLine);
    m.rotation.z = Math.PI / 2;
    m.position.set(0, 1.885, 0.415);
    fg.add(m);
  } else if (type === 'laugh') {
    const om = new THREE.Mesh(new THREE.CircleGeometry(0.068, 20, Math.PI, Math.PI), mouthLine);
    om.position.set(0, 1.912, 0.422);
    fg.add(om);
    const tg = new THREE.Mesh(new THREE.CircleGeometry(0.042, 16, Math.PI, Math.PI), tongueMat);
    tg.position.set(0, 1.888, 0.425);
    fg.add(tg);
  } else if (type === 'smirk') {
    const sm = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 8, 18, Math.PI * 0.68), mouthLine);
    sm.rotation.z = Math.PI * 1.18;
    sm.position.set(0.01, 1.908, 0.416);
    fg.add(sm);
    // Stylish cute round-square glasses scaled around the big eyes
    const gMat = SHARED_FACE_MAT.glassesMat;
    [-0.132, 0.132].forEach((gx) => {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.015, 8, 18), gMat);
      frame.position.set(gx, eyeY, eyeZ + 0.056);
      frame.rotation.y = gx < 0 ? -0.14 : 0.14;
      fg.add(frame);
    });
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.052, 4, 6), gMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, eyeY + 0.012, eyeZ + 0.064);
    fg.add(bridge);
  } else if (type === 'wink') {
    const sm = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.012, 8, 16, Math.PI * 0.82), mouthLine);
    sm.rotation.z = Math.PI * 1.09;
    sm.position.set(0, 1.915, 0.416);
    fg.add(sm);
  } else {
    // Sweet gentle smile arc (super cute default expression for both male & female!)
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.0115, 8, 16, Math.PI * 0.78), mouthLine);
    smile.rotation.z = Math.PI * 1.11;
    smile.position.set(0, 1.914, 0.416);
    fg.add(smile);
  }

  // Eyewear overlays (fast Lambert shading!)
  if (type === 'sunglasses') {
    const gm = new THREE.MeshLambertMaterial({ color: 0x16171d });
    [-0.132, 0.132].forEach((x) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.032, 16), gm);
      l.rotation.x = Math.PI / 2;
      l.rotation.z = x < 0 ? 0.06 : -0.06;
      l.scale.set(1.16, 1.0, 0.84);
      l.position.set(x, eyeY + 0.004, eyeZ + 0.062);
      fg.add(l);
    });
    const br = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.065, 4, 6), gm);
    br.rotation.z = Math.PI / 2;
    br.position.set(0, eyeY + 0.014, eyeZ + 0.068);
    fg.add(br);
  } else if (type === 'star_shades') {
    const gd = new THREE.MeshLambertMaterial({ color: 0xffd166 });
    [-0.138, 0.138].forEach((x) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.034, 5), gd);
      st.rotation.x = Math.PI / 2;
      st.position.set(x, eyeY + 0.005, eyeZ + 0.066);
      fg.add(st);
    });
    const br = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.08, 4, 6), gd);
    br.rotation.z = Math.PI / 2;
    br.position.set(0, eyeY + 0.016, eyeZ + 0.07);
    fg.add(br);
  } else if (type === 'cyber_mask') {
    const m = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.095, 0.22, 6, 10),
      new THREE.MeshLambertMaterial({ color: 0x1c202a })
    );
    m.rotation.z = Math.PI / 2;
    m.scale.set(1, 1, 0.72);
    m.position.set(0, 1.88, eyeZ + 0.032);
    fg.add(m);
    const l = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.014, 0.18, 4, 6),
      new THREE.MeshBasicMaterial({ color: 0x5ef2d6 })
    );
    l.rotation.z = Math.PI / 2;
    l.position.set(0, 1.88, eyeZ + 0.095);
    fg.add(l);
  }
}

export function mkNick(text: string, isMe = false, gender: string | null = null, maxAniso = 8): THREE.Sprite {
  ensureFontsReadyHook();
  const W = 640;
  const H = 160;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;

  let curText = text;
  let curGender = gender;

  const draw = (t: string = curText, g: string | null = curGender) => {
    curText = t;
    curGender = g;
    ctx.clearRect(0, 0, W, H);

    // Warm Animal Crossing cream nameplate pill
    ctx.fillStyle = isMe ? 'rgba(255, 251, 240, 0.98)' : 'rgba(255, 251, 240, 0.92)';
    ctx.beginPath();
    ctx.roundRect(24, 24, W - 48, H - 48, 56);
    ctx.fill();
    ctx.strokeStyle = g === '여성' ? '#ff4d94' : g === '남성' ? '#2575fc' : isMe ? '#00b86b' : '#d8c5a0';
    ctx.lineWidth = isMe ? 9 : 7;
    ctx.stroke();

    // Auto-fit crisp Korean-first font so long nicknames never break, clip, or blur
    const safeLabel = (t || '여행자').trim();
    const fontFamily = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", "Nunito", sans-serif';
    let fontSize = 48;
    ctx.font = `800 ${fontSize}px ${fontFamily}`;
    while (fontSize > 28 && ctx.measureText(safeLabel).width > W - 110) {
      fontSize -= 2;
      ctx.font = `800 ${fontSize}px ${fontFamily}`;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeText(safeLabel, W / 2, H / 2 + 2);
    ctx.fillStyle = g === '여성' ? '#c2185b' : g === '남성' ? '#1554b3' : '#3a2818';
    ctx.fillText(safeLabel, W / 2, H / 2 + 2);
    tex.needsUpdate = true;
  };
  draw(text, gender);

  const redrawSelf = () => draw(curText, curGender);
  activeNickRedraws.add(redrawSelf);

  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  s.scale.set(2.4, 0.6, 1);
  s.position.y = 3.05;
  s.userData.updateNick = draw;
  s.userData.cleanupNick = () => activeNickRedraws.delete(redrawSelf);
  return s;
}

export function buildAppearance(av: AvatarInstance, st: PlayerStyle, fpSleeveMat?: THREE.MeshLambertMaterial, maxAniso = 8) {
  disposeGroupDeep(av.hairGroup);
  disposeGroupDeep(av.outfitAccGroup);
  disposeGroupDeep(av.shoeAccL);
  disposeGroupDeep(av.shoeAccR);

  const topCol = new THREE.Color(st.topColor);
  const botCol = new THREE.Color(st.bottomColor);
  const hairCol = new THREE.Color(st.hairColor);
  const shoeCol = new THREE.Color(st.shoeColor || '#fffaf0');
  const skinCol = new THREE.Color(st.skinTone || '#f2c8b8');
  const isFem = st.gender === 'female';

  const creamCol = new THREE.Color(0xfffaf0);
  const accentPink = new THREE.Color(0xff8fab);
  const accentGold = new THREE.Color(0xffd166);

  // Choose a harmonious contrasting ribbon/accent color based on the main garment color
  const pickCuteAccent = (base: THREE.Color) => {
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    if (hsl.l > 0.78) return accentPink.clone();
    if (hsl.h > 0.85 || hsl.h < 0.08) return creamCol.clone();
    return isFem ? accentPink.clone() : accentGold.clone();
  };

  // Reusable adorable 3D ribbon bow builder (loops + knot + trailing tails)
  const addRibbonBow = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    scale = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, rz);
    g.scale.setScalar(scale);
    const mat = new THREE.MeshLambertMaterial({ color });
    [-1, 1].forEach((sx) => {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), mat);
      loop.scale.set(1.22, 0.86, 0.48);
      loop.position.set(sx * 0.064, 0.008, 0);
      loop.rotation.z = sx * -0.18;
      g.add(loop);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.018), mat);
      tail.position.set(sx * 0.036, -0.068, -0.006);
      tail.rotation.z = sx * 0.34;
      g.add(tail);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), mat);
    knot.scale.set(1.05, 0.95, 0.85);
    g.add(knot);
    parent.add(g);
  };

  av.skinMeshes.forEach((m) => {
    (m.material as THREE.MeshLambertMaterial).color.copy(skinCol);
  });

  const isCrop =
    st.top === 'croptop' ||
    (isFem && (st.top === 'galaxy_sparkle' || st.top === 'cyber_grid' || st.top === 'leopard_fur'));
  av.torso.scale.set(isFem ? 0.92 : 1.03, isCrop ? 0.82 : 1.0, 0.98);
  av.torso.position.y = isCrop ? 1.28 : 1.19;

  const topPat =
    ({
      leopard_fur: 'leopard',
      galaxy_sparkle: 'galaxy',
      flame_street: 'flame',
      neon_camo: 'neon_camo',
      cyber_grid: 'cyber_grid',
      rainbow_wave: 'rainbow_wave',
      gold_baroque: 'gold_baroque',
    } as Record<string, string>)[st.top] || null;

  const torsoMat = av.torso.material as THREE.MeshLambertMaterial;
  const laMat = av.leftArmMesh.material as THREE.MeshLambertMaterial;
  const raMat = av.rightArmMesh.material as THREE.MeshLambertMaterial;

  if (topPat) {
    const tex = getPatternTex(topPat, maxAniso);
    torsoMat.map = tex;
    torsoMat.color.setHex(0xffffff);
    const useCreamSleeves = st.top === 'flame_street';
    if (useCreamSleeves) {
      laMat.map = raMat.map = null;
      laMat.color.copy(creamCol);
      raMat.color.copy(creamCol);
    } else {
      laMat.map = raMat.map = tex;
      laMat.color.setHex(0xffffff);
      raMat.color.setHex(0xffffff);
    }

    // Distinct cute & luxury 3D silhouette accessories for EVERY paid top!
    if (st.top === 'leopard_fur') {
      const furMat = new THREE.MeshLambertMaterial({ map: tex });
      const plushCollar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.115, 10, 18), furMat);
      plushCollar.rotation.x = Math.PI / 2;
      plushCollar.position.set(0, 1.52, -0.02);
      av.outfitAccGroup.add(plushCollar);

      const hemFur = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.068, 8, 18), furMat);
      hemFur.rotation.x = Math.PI / 2;
      hemFur.position.set(0, isCrop ? 1.01 : 0.88, 0);
      av.outfitAccGroup.add(hemFur);
    } else if (st.top === 'galaxy_sparkle') {
      // Flowing starlight mini-cape + golden star brooch
      const capeMat = new THREE.MeshLambertMaterial({ color: 0x261d4a, side: THREE.DoubleSide });
      const cape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.56, 0.72, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
        capeMat
      );
      cape.position.set(0, 1.14, -0.05);
      av.outfitAccGroup.add(cape);

      const neckBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.25, 0.042, 8, 16),
        new THREE.MeshLambertMaterial({ color: 0xffd166 })
      );
      neckBand.rotation.x = Math.PI / 2;
      neckBand.position.set(0, 1.49, 0);
      av.outfitAccGroup.add(neckBand);

      const starBrooch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.082, 0.032, 5),
        new THREE.MeshBasicMaterial({ color: 0xffe47a })
      );
      starBrooch.rotation.x = Math.PI / 2;
      starBrooch.position.set(0, 1.42, 0.31);
      av.outfitAccGroup.add(starBrooch);
    } else if (st.top === 'flame_street') {
      // Sporty varsity/flame bomber collar + racing stripes + chest emblem
      const ribMat = new THREE.MeshLambertMaterial({ color: 0x1e2028 });
      const neonMat = new THREE.MeshBasicMaterial({ color: 0xff7b39 });
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.058, 8, 16), ribMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.5;
      av.outfitAccGroup.add(collar);
      const collarStripe = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.02, 6, 16), neonMat);
      collarStripe.rotation.x = Math.PI / 2;
      collarStripe.position.y = 1.5;
      av.outfitAccGroup.add(collarStripe);

      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.052, 8, 16), ribMat);
      hem.rotation.x = Math.PI / 2;
      hem.position.y = 0.89;
      av.outfitAccGroup.add(hem);

      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.028, 6), neonMat);
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0.14, 1.32, 0.31);
      av.outfitAccGroup.add(badge);
    } else if (st.top === 'neon_camo') {
      // Tactical pocket utility vest + neon buckle straps
      const vestMat = new THREE.MeshLambertMaterial({ color: 0x20262b });
      const neonLime = new THREE.MeshBasicMaterial({ color: 0x7ef249 });
      [-0.14, 0.14].forEach((px) => {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.56, 0.38), vestMat);
        strap.position.set(px, 1.24, 0.02);
        av.outfitAccGroup.add(strap);

        const pkt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.08), vestMat);
        pkt.position.set(px, 1.08, 0.32);
        av.outfitAccGroup.add(pkt);

        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.024, 0.086), neonLime);
        trim.position.set(px, 1.13, 0.325);
        av.outfitAccGroup.add(trim);
      });
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.06), neonLime);
      buckle.position.set(0, 1.23, 0.32);
      av.outfitAccGroup.add(buckle);
    } else if (st.top === 'cyber_grid') {
      // Glowing cyan cyber neck halo + shoulder winglet pads + chest core gem
      const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x5ef2d6 });
      const armorMat = new THREE.MeshLambertMaterial({ color: 0x1a2233 });
      const haloCollar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 18), cyanGlow);
      haloCollar.rotation.x = Math.PI / 2;
      haloCollar.position.y = 1.52;
      av.outfitAccGroup.add(haloCollar);

      [-0.4, 0.4].forEach((sx) => {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.24), armorMat);
        pad.position.set(sx, 1.49, 0);
        pad.rotation.z = sx < 0 ? 0.26 : -0.26;
        av.outfitAccGroup.add(pad);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.024, 0.25), cyanGlow);
        edge.position.set(sx, 1.53, 0);
        edge.rotation.z = sx < 0 ? 0.26 : -0.26;
        av.outfitAccGroup.add(edge);
      });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), cyanGlow);
      core.scale.set(1, 1.15, 0.45);
      core.position.set(0, 1.29, 0.32);
      av.outfitAccGroup.add(core);
    } else if (st.top === 'rainbow_wave') {
      // Adorable fluffy marshmallow cloud collar + pastel star buttons
      const cloudMat = new THREE.MeshLambertMaterial({ color: 0xfffdf7 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), cloudMat);
        puff.position.set(Math.cos(a) * 0.27, 1.49, Math.sin(a) * 0.25);
        av.outfitAccGroup.add(puff);
      }
      const btnCols = [0xff8fab, 0xffe066, 0x7cc6fe];
      btnCols.forEach((bc, idx) => {
        const stBtn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.044, 0.026, 5),
          new THREE.MeshLambertMaterial({ color: bc })
        );
        stBtn.rotation.x = Math.PI / 2;
        stBtn.position.set(0, 1.32 - idx * 0.14, 0.32);
        av.outfitAccGroup.add(stBtn);
      });
    } else if (st.top === 'gold_baroque') {
      // Royal golden epaulettes + double-breasted buttons + mini regal cape
      const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });
      const velvetMat = new THREE.MeshLambertMaterial({ color: 0x5c1a33, side: THREE.DoubleSide });
      const cape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.54, 0.72, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
        velvetMat
      );
      cape.position.set(0, 1.14, -0.05);
      av.outfitAccGroup.add(cape);

      [-0.38, 0.38].forEach((sx) => {
        const ep = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.13, 6, 8), goldMat);
        ep.rotation.z = Math.PI / 2 + (sx < 0 ? 0.22 : -0.22);
        ep.position.set(sx, 1.5, 0);
        av.outfitAccGroup.add(ep);
      });
      [-0.1, 0.1].forEach((bx) => {
        [1.33, 1.19, 1.05].forEach((by) => {
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), goldMat);
          btn.position.set(bx, by, 0.32);
          av.outfitAccGroup.add(btn);
        });
      });
    }
  } else {
    torsoMat.map = laMat.map = raMat.map = null;
    torsoMat.color.copy(topCol);
    const shortSleeve = st.top === 'croptop' || st.top === 'techwear';
    const varsitySleeves = st.top === 'y2k';
    if (shortSleeve) {
      laMat.color.copy(skinCol);
      raMat.color.copy(skinCol);
    } else if (varsitySleeves) {
      laMat.color.copy(creamCol);
      raMat.color.copy(creamCol);
    } else {
      laMat.color.copy(topCol);
      raMat.color.copy(topCol);
    }

    if (st.top === 'hoodie') {
      // Adorable Bear-Ear (male) or Bunny-Ear (female) Cozy Oversized Hoodie!
      const hoodMat = new THREE.MeshLambertMaterial({ color: topCol.clone().multiplyScalar(0.95) });
      const ribMat = new THREE.MeshLambertMaterial({ color: topCol.clone().multiplyScalar(0.84) });
      const cordMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });

      const hoodRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.105, 10, 18), hoodMat);
      hoodRing.rotation.x = Math.PI / 2.25;
      hoodRing.position.set(0, 1.51, -0.09);
      av.outfitAccGroup.add(hoodRing);

      const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), hoodMat);
      hoodBack.scale.set(1.08, 0.72, 0.85);
      hoodBack.position.set(0, 1.48, -0.24);
      av.outfitAccGroup.add(hoodBack);

      // Cute animal ears perched on the hoodie hood!
      if (isFem) {
        const innerPink = new THREE.MeshLambertMaterial({ color: 0xffb3c6 });
        [-0.17, 0.17].forEach((ex) => {
          const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.18, 6, 8), hoodMat);
          ear.position.set(ex, 1.58, -0.34);
          ear.rotation.set(-0.55, 0, ex < 0 ? 0.32 : -0.32);
          av.outfitAccGroup.add(ear);
          const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 5, 6), innerPink);
          inner.position.set(ex, 1.58, -0.31);
          inner.rotation.set(-0.55, 0, ex < 0 ? 0.32 : -0.32);
          av.outfitAccGroup.add(inner);
        });
      } else {
        const innerCream = new THREE.MeshLambertMaterial({ color: 0xffe8c8 });
        [-0.2, 0.2].forEach((ex) => {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), hoodMat);
          ear.scale.set(1, 1, 0.65);
          ear.position.set(ex, 1.62, -0.28);
          av.outfitAccGroup.add(ear);
          const inner = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), innerCream);
          inner.scale.set(1, 1, 0.5);
          inner.position.set(ex, 1.62, -0.245);
          av.outfitAccGroup.add(inner);
        });
      }

      // Cozy front kangaroo pocket
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.12), ribMat);
      pocket.position.set(0, 1.03, 0.28);
      av.outfitAccGroup.add(pocket);

      // Cream drawstrings with cute little pom-pom tips
      [-0.085, 0.085].forEach((cx) => {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6), cordMat);
        cord.position.set(cx, 1.36, 0.315);
        av.outfitAccGroup.add(cord);
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), cordMat);
        pom.position.set(cx, 1.24, 0.325);
        av.outfitAccGroup.add(pom);
      });

      // Cozy ribbed bottom waist hem
      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.052, 8, 18), ribMat);
      hem.rotation.x = Math.PI / 2;
      hem.position.y = 0.89;
      av.outfitAccGroup.add(hem);
    } else if (st.top === 'leather') {
      // Crisp Biker Rider Jacket with cream inner tee, wide lapels, diagonal zipper & gold waist belt!
      const tee = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.14), new THREE.MeshLambertMaterial({ color: 0xfffaf0 }));
      tee.position.set(0, 1.19, 0.26);
      av.outfitAccGroup.add(tee);

      const lapelMat = new THREE.MeshLambertMaterial({ color: topCol.clone().multiplyScalar(0.8) });
      const silverMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
      const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });

      [-0.145, 0.145].forEach((cx) => {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.22, 0.09), lapelMat);
        lapel.position.set(cx, 1.38, 0.27);
        lapel.rotation.z = cx < 0 ? 0.34 : -0.34;
        av.outfitAccGroup.add(lapel);

        const stud = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), silverMat);
        stud.position.set(cx * 1.15, 1.43, 0.32);
        av.outfitAccGroup.add(stud);
      });

      // Diagonal metallic zipper & chest zip pocket
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.48, 0.03), silverMat);
      zip.position.set(0.08, 1.17, 0.33);
      zip.rotation.z = 0.12;
      av.outfitAccGroup.add(zip);

      const chestZip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.03), silverMat);
      chestZip.position.set(-0.15, 1.24, 0.32);
      chestZip.rotation.z = 0.14;
      av.outfitAccGroup.add(chestZip);

      // Rider waist belt with shiny gold buckle
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.375, 0.085, 16), new THREE.MeshLambertMaterial({ color: 0x1e2028 }));
      belt.position.y = 0.91;
      av.outfitAccGroup.add(belt);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.055), goldMat);
      buckle.position.set(0, 0.91, 0.37);
      av.outfitAccGroup.add(buckle);
    } else if (st.top === 'techwear') {
      // Cute Street Short-Sleeve Ringer Tee + Adorable Diagonal Crossbody Mini Sling Bag!
      const sleeveMat = new THREE.MeshLambertMaterial({ color: topCol });
      const ringerMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
      [-0.44, 0.44].forEach((ax) => {
        const slv = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.142, 0.24, 12), sleeveMat);
        slv.position.set(ax, 1.37, 0);
        slv.rotation.z = ax < 0 ? 0.12 : -0.12;
        av.outfitAccGroup.add(slv);
        const trim = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.022, 6, 12), ringerMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.set(ax * 1.02, 1.26, 0);
        av.outfitAccGroup.add(trim);
      });

      const neckTrim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.034, 8, 16), ringerMat);
      neckTrim.rotation.x = Math.PI / 2;
      neckTrim.position.y = 1.5;
      av.outfitAccGroup.add(neckTrim);

      // Diagonal crossbody sling bag!
      const strapMat = new THREE.MeshLambertMaterial({ color: 0x262934 });
      const bagMat = new THREE.MeshLambertMaterial({ color: 0xfff6e5 });
      const clipMat = new THREE.MeshLambertMaterial({ color: 0xff8fab });
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 6, 20), strapMat);
      strap.scale.set(0.95, 1.08, 0.95);
      strap.position.set(0, 1.21, 0);
      strap.rotation.set(0.22, 0.35, -0.68);
      av.outfitAccGroup.add(strap);

      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.17, 0.11), bagMat);
      pouch.position.set(0.17, 1.08, 0.32);
      pouch.rotation.y = 0.34;
      av.outfitAccGroup.add(pouch);

      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.068, 0.118), strapMat);
      flap.position.set(0.17, 1.135, 0.325);
      flap.rotation.y = 0.34;
      av.outfitAccGroup.add(flap);

      const clip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), clipMat);
      clip.position.set(0.19, 1.105, 0.385);
      av.outfitAccGroup.add(clip);
    } else if (st.top === 'shirt') {
      // Cute Preppy Collared Shirt + Contrasting Necktie + Crisp Collar Flaps!
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfffdf9 });
      const tieCol = pickCuteAccent(topCol);
      const tieMat = new THREE.MeshLambertMaterial({ color: tieCol });

      // White inner shirt V-bib
      const bib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.12), whiteMat);
      bib.position.set(0, 1.34, 0.27);
      av.outfitAccGroup.add(bib);

      // Cute crisp white folded shirt collar flaps
      [-0.12, 0.12].forEach((cx) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.08), whiteMat);
        col.position.set(cx, 1.49, 0.27);
        col.rotation.z = cx < 0 ? 0.36 : -0.36;
        av.outfitAccGroup.add(col);
      });

      // Adorable preppy necktie
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), tieMat);
      knot.position.set(0, 1.45, 0.33);
      av.outfitAccGroup.add(knot);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.34, 0.028), tieMat);
      blade.position.set(0, 1.25, 0.34);
      av.outfitAccGroup.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.08, 4), tieMat);
      tip.rotation.x = Math.PI;
      tip.rotation.y = Math.PI / 4;
      tip.position.set(0, 1.045, 0.34);
      av.outfitAccGroup.add(tip);

      // Pocket badge on left chest
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.03), whiteMat);
      pocket.position.set(0.15, 1.26, 0.31);
      av.outfitAccGroup.add(pocket);
    } else if (st.top === 'croptop') {
      // Adorable Puff-Sleeve Pearl Crop Knit + Peter Pan Scalloped Collar!
      const knitMat = new THREE.MeshLambertMaterial({ color: topCol });
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfffdf9 });
      const pearlMat = new THREE.MeshLambertMaterial({ color: 0xfff4d8 });

      // Cute rounded puff sleeves
      [-0.43, 0.43].forEach((ax) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), knitMat);
        puff.scale.set(0.98, 1.05, 0.98);
        puff.position.set(ax, 1.38, 0);
        av.outfitAccGroup.add(puff);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.026, 6, 12), whiteMat);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.set(ax, 1.25, 0);
        av.outfitAccGroup.add(cuff);
      });

      // Crisp white Peter Pan collar
      [-0.13, 0.13].forEach((cx) => {
        const flap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), whiteMat);
        flap.scale.set(1.12, 0.28, 0.95);
        flap.position.set(cx, 1.495, 0.22);
        flap.rotation.y = cx < 0 ? -0.25 : 0.25;
        av.outfitAccGroup.add(flap);
      });
      const backCol = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 16), whiteMat);
      backCol.rotation.x = Math.PI / 2;
      backCol.position.y = 1.495;
      av.outfitAccGroup.add(backCol);

      // Cute mini ribbon at collar + 3 pearl buttons
      addRibbonBow(av.outfitAccGroup, 0, 1.45, 0.315, pickCuteAccent(topCol), 0.72);
      [1.33, 1.21, 1.09].forEach((by) => {
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), pearlMat);
        pearl.position.set(0, by, 0.315);
        av.outfitAccGroup.add(pearl);
      });
      const cropHem = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.04, 8, 16), whiteMat);
      cropHem.rotation.x = Math.PI / 2;
      cropHem.position.y = 1.02;
      av.outfitAccGroup.add(cropHem);
    } else if (st.top === 'y2k') {
      // Adorable Stadium Varsity Bomber Jacket (cream sleeves + striped ribs + star chest patch!)
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
      const stripeMat = new THREE.MeshLambertMaterial({ color: topCol.clone().multiplyScalar(0.75) });
      const badgeMat = new THREE.MeshLambertMaterial({ color: 0xffe066 });

      // Striped varsity collar & waist rib
      const col1 = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.055, 8, 16), stripeMat);
      col1.rotation.x = Math.PI / 2;
      col1.position.y = 1.5;
      av.outfitAccGroup.add(col1);
      const col2 = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.022, 6, 16), whiteMat);
      col2.rotation.x = Math.PI / 2;
      col2.position.y = 1.5;
      av.outfitAccGroup.add(col2);

      const hem1 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.052, 8, 16), stripeMat);
      hem1.rotation.x = Math.PI / 2;
      hem1.position.y = 0.89;
      av.outfitAccGroup.add(hem1);
      const hem2 = new THREE.Mesh(new THREE.TorusGeometry(0.358, 0.02, 6, 16), whiteMat);
      hem2.rotation.x = Math.PI / 2;
      hem2.position.y = 0.89;
      av.outfitAccGroup.add(hem2);

      // Center cream snap-button placket
      const placket = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.56, 0.05), whiteMat);
      placket.position.set(0, 1.19, 0.31);
      av.outfitAccGroup.add(placket);
      [1.36, 1.23, 1.1, 0.97].forEach((by) => {
        const snap = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), stripeMat);
        snap.position.set(0, by, 0.338);
        av.outfitAccGroup.add(snap);
      });

      // Cute varsity star patch on chest
      const patch = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.025, 5), badgeMat);
      patch.rotation.x = Math.PI / 2;
      patch.position.set(0.15, 1.31, 0.305);
      av.outfitAccGroup.add(patch);
    } else if (st.top === 'blazer') {
      // Super Cute Sailor Cardigan / Preppy Ribbon Blazer!
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfffdf9 });
      const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });
      const ribCol = pickCuteAccent(topCol);

      // Crisp white inner blouse V-front
      const blouse = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.44, 0.12), whiteMat);
      blouse.position.set(0, 1.28, 0.25);
      av.outfitAccGroup.add(blouse);

      // Wide sailor collar draping cleanly over back & shoulders
      const sailorBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.08), whiteMat);
      sailorBack.position.set(0, 1.43, -0.25);
      sailorBack.rotation.x = 0.24;
      av.outfitAccGroup.add(sailorBack);

      const sailorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.026, 0.088), new THREE.MeshLambertMaterial({ color: ribCol }));
      sailorTrim.position.set(0, 1.35, -0.27);
      sailorTrim.rotation.x = 0.24;
      av.outfitAccGroup.add(sailorTrim);

      [-0.14, 0.14].forEach((cx) => {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.08), whiteMat);
        lapel.position.set(cx, 1.41, 0.25);
        lapel.rotation.z = cx < 0 ? 0.36 : -0.36;
        av.outfitAccGroup.add(lapel);

        const pkt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.04), new THREE.MeshLambertMaterial({ color: topCol.clone().multiplyScalar(0.86) }));
        pkt.position.set(cx * 1.1, 1.03, 0.31);
        av.outfitAccGroup.add(pkt);

        const gBtn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), goldMat);
        gBtn.position.set(cx * 1.1, 1.05, 0.335);
        av.outfitAccGroup.add(gBtn);
      });

      // Oversized adorable chest ribbon bow!
      addRibbonBow(av.outfitAccGroup, 0, 1.36, 0.33, ribCol, 1.18);
    }
  }
  torsoMat.needsUpdate = laMat.needsUpdate = raMat.needsUpdate = true;

  // ===================== BOTTOMS & LEG ACCESSORIES =====================
  const botPat =
    ({
      zebra_pants: 'zebra',
      holo_cyber: 'holo',
      neon_camo_b: 'neon_camo',
      cyber_grid_b: 'cyber_grid',
      rainbow_wave_b: 'rainbow_wave',
      gold_baroque_b: 'gold_baroque',
    } as Record<string, string>)[st.bottom] || null;
  const isSk =
    st.bottom === 'skirt' ||
    ((st.bottom === 'holo_cyber' || st.bottom === 'rainbow_wave_b' || st.bottom === 'gold_baroque_b') && isFem);
  const bare = isSk || st.bottom === 'shorts';
  const isCargo = st.bottom === 'cargo' || st.bottom === 'zebra_pants' || st.bottom === 'neon_camo_b';
  const isJogger = st.bottom === 'jogger' || st.bottom === 'cyber_grid_b';
  const lx = isCargo ? 1.38 : isJogger ? 1.2 : st.bottom === 'slim' ? 1.05 : 1.08;
  av.leftLegMesh.scale.set(lx, 1, lx);
  av.rightLegMesh.scale.set(lx, 1, lx);

  const llMat = av.leftLegMesh.material as THREE.MeshLambertMaterial;
  const rlMat = av.rightLegMesh.material as THREE.MeshLambertMaterial;

  if (botPat && !bare) {
    const tex = getPatternTex(botPat, maxAniso);
    llMat.map = rlMat.map = tex;
    llMat.color.setHex(0xffffff);
    rlMat.color.setHex(0xffffff);
  } else {
    llMat.map = rlMat.map = null;
    llMat.color.copy(bare ? skinCol : botCol);
    rlMat.color.copy(bare ? skinCol : botCol);
  }
  llMat.needsUpdate = rlMat.needsUpdate = true;

  const legGroups: [THREE.Group, number][] = [
    [av.shoeAccL, -1],
    [av.shoeAccR, 1],
  ];

  if (isSk) {
    // Adorable pleated flared skirt + crisp hem band + waist ribbon bow + knee-high striped socks!
    const skMat = botPat
      ? new THREE.MeshLambertMaterial({ map: getPatternTex(botPat, maxAniso) })
      : new THREE.MeshLambertMaterial({ color: botCol });
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.54, 0.44, 18), skMat);
    sk.position.y = 0.75;
    av.outfitAccGroup.add(sk);

    // Sculpted vertical pleat ridges for genuine pleated skirt silhouette
    const pleatMat = botPat
      ? skMat
      : new THREE.MeshLambertMaterial({ color: botCol.clone().multiplyScalar(0.88) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, 0.06), pleatMat);
      fin.position.set(Math.sin(a) * 0.43, 0.74, Math.cos(a) * 0.43);
      fin.rotation.y = a;
      fin.rotation.x = -0.34;
      av.outfitAccGroup.add(fin);
    }

    // Crisp white/pastel bottom hem trim
    const hemTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.525, 0.024, 6, 20),
      new THREE.MeshLambertMaterial({ color: 0xfffaf0 })
    );
    hemTrim.rotation.x = Math.PI / 2;
    hemTrim.position.y = 0.55;
    av.outfitAccGroup.add(hemTrim);

    // Waistband + cute side ribbon bow
    const waist = new THREE.Mesh(
      new THREE.CylinderGeometry(0.335, 0.34, 0.075, 16),
      new THREE.MeshLambertMaterial({ color: botPat ? 0xfffaf0 : botCol.clone().multiplyScalar(0.8) })
    );
    waist.position.y = 0.94;
    av.outfitAccGroup.add(waist);
    addRibbonBow(av.outfitAccGroup, 0.24, 0.93, 0.25, pickCuteAccent(botCol), 0.92, 0, 0.72, 0);

    // Adorable white knee-high socks with twin pastel stripes on both legs!
    const sockMat = new THREE.MeshLambertMaterial({ color: 0xfffdf9 });
    const stripeMat = new THREE.MeshLambertMaterial({ color: botPat ? 0xff8fab : pickCuteAccent(botCol) });
    legGroups.forEach(([sg]) => {
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.136, 0.34, 12), sockMat);
      sock.position.y = -0.46;
      sg.add(sock);
      [-0.31, -0.36].forEach((sy) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.141, 0.015, 6, 12), stripeMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = sy;
        sg.add(ring);
      });
    });
  } else if (st.bottom === 'shorts') {
    // Cute Bermuda / Half Shorts with cuffs, waist belt/bow, and crisp white ankle socks!
    const shMat = new THREE.MeshLambertMaterial({ color: botCol });
    const cuffMat = new THREE.MeshLambertMaterial({ color: botCol.clone().multiplyScalar(0.84) });
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.24, 16), shMat);
    sh.position.y = 0.84;
    av.outfitAccGroup.add(sh);

    const waistBelt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.355, 0.355, 0.07, 16),
      new THREE.MeshLambertMaterial({ color: isFem ? 0xfffaf0 : 0x3b2c25 })
    );
    waistBelt.position.y = 0.93;
    av.outfitAccGroup.add(waistBelt);
    if (isFem) {
      addRibbonBow(av.outfitAccGroup, 0, 0.93, 0.36, pickCuteAccent(botCol), 0.86);
    } else {
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.08, 0.045), new THREE.MeshLambertMaterial({ color: 0xffd166 }));
      bk.position.set(0, 0.93, 0.36);
      av.outfitAccGroup.add(bk);
    }

    const sockMat = new THREE.MeshLambertMaterial({ color: 0xfffdf9 });
    const sockStripe = new THREE.MeshLambertMaterial({ color: pickCuteAccent(botCol) });
    legGroups.forEach(([sg]) => {
      // Short pant leg sleeve + rolled cuff
      const legShort = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.174, 0.24, 12), shMat);
      legShort.position.y = -0.1;
      sg.add(legShort);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.022, 6, 12), cuffMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.21;
      sg.add(cuff);

      // Cute ankle socks
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.144, 0.138, 0.18, 12), sockMat);
      sock.position.y = -0.54;
      sg.add(sock);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.143, 0.015, 6, 12), sockStripe);
      stripe.rotation.x = Math.PI / 2;
      stripe.position.y = -0.47;
      sg.add(stripe);
    });
  } else if (isCargo) {
    // Wide Cargo Pants with 3D outer thigh pockets, flaps & utility belt!
    const pMat = botPat
      ? new THREE.MeshLambertMaterial({ map: getPatternTex(botPat, maxAniso) })
      : new THREE.MeshLambertMaterial({ color: botCol.clone().multiplyScalar(0.86) });
    const flapMat = new THREE.MeshLambertMaterial({
      color: st.bottom === 'neon_camo_b' ? 0x7ef249 : botCol.clone().multiplyScalar(0.72),
    });

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.365, 0.075, 16), new THREE.MeshLambertMaterial({ color: 0x22252d }));
    belt.position.y = 0.91;
    av.outfitAccGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.08, 0.05), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    buckle.position.set(0, 0.91, 0.365);
    av.outfitAccGroup.add(buckle);

    legGroups.forEach(([sg, side]) => {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.18, 0.17), pMat);
      pocket.position.set(side * 0.175, -0.25, 0.01);
      sg.add(pocket);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.045, 0.18), flapMat);
      flap.position.set(side * 0.178, -0.16, 0.01);
      sg.add(flap);
    });
  } else if (st.bottom === 'slim') {
    // Crisp Rolled-Up Cuff Denim Pants + Leather Waist Belt!
    const cuffMat = new THREE.MeshLambertMaterial({ color: 0xf4ece0 });
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.36, 0.07, 16), new THREE.MeshLambertMaterial({ color: 0x5c3d2e }));
    belt.position.y = 0.91;
    av.outfitAccGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.045), new THREE.MeshLambertMaterial({ color: 0xffd166 }));
    buckle.position.set(0, 0.91, 0.36);
    av.outfitAccGroup.add(buckle);

    legGroups.forEach(([sg]) => {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.105, 12), cuffMat);
      roll.position.y = -0.53;
      sg.add(roll);
    });
  } else if (isJogger) {
    // Sporty Side-Stripe Jogger Pants with twin vertical stripes & snug elastic ankle cuffs!
    const stripeMat =
      st.bottom === 'cyber_grid_b'
        ? new THREE.MeshBasicMaterial({ color: 0x5ef2d6 })
        : new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
    const cuffMat = new THREE.MeshLambertMaterial({
      color: st.bottom === 'cyber_grid_b' ? 0x1a2233 : botCol.clone().multiplyScalar(0.75),
    });

    legGroups.forEach(([sg, side]) => {
      [-0.032, 0.032].forEach((zOff) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.48, 0.022), stripeMat);
        stripe.position.set(side * 0.152, -0.28, zOff);
        sg.add(stripe);
      });
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.132, 0.095, 12), cuffMat);
      cuff.position.y = -0.55;
      sg.add(cuff);
    });
  } else {
    // Paid luxury pants (holo_cyber / rainbow_wave_b / gold_baroque_b male): belt + side pocket chain!
    const chainMat = new THREE.MeshLambertMaterial({ color: st.bottom === 'gold_baroque_b' ? 0xffd166 : 0xe2e8f0 });
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.365, 0.075, 16), new THREE.MeshLambertMaterial({ color: 0x22252d }));
    belt.position.y = 0.91;
    av.outfitAccGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), chainMat);
    buckle.position.set(0, 0.91, 0.365);
    av.outfitAccGroup.add(buckle);

    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.016, 6, 14, Math.PI), chainMat);
    chain.position.set(0.34, 0.86, 0.14);
    chain.rotation.set(0.15, 0.6, Math.PI);
    av.outfitAccGroup.add(chain);
  }

  // ===================== SHOES (CUTE LACES / LED / ANGEL WINGS) =====================
  (av.leftShoe.material as THREE.MeshLambertMaterial).color.copy(
    st.shoe === 'gold_wing' ? new THREE.Color(0xf7c954) : shoeCol
  );
  (av.rightShoe.material as THREE.MeshLambertMaterial).color.copy(
    st.shoe === 'gold_wing' ? new THREE.Color(0xf7c954) : shoeCol
  );

  // Cute crisp white shoelaces on all sneakers!
  const laceMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  legGroups.forEach(([sg]) => {
    [0.05, 0.11, 0.17].forEach((lz) => {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.026), laceMat);
      lace.position.set(0, -0.605, lz);
      sg.add(lace);
    });
  });

  if (st.shoe === 'led_neon') {
    const neonMat = new THREE.MeshBasicMaterial({ color: 0x5ef2d6 });
    legGroups.forEach(([sg]) => {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.06, 0.46), neonMat);
      sl.position.set(0, -0.78, 0.07);
      sg.add(sl);
      const ankleRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 14), neonMat);
      ankleRing.rotation.x = Math.PI / 2;
      ankleRing.position.set(0, -0.59, 0.02);
      sg.add(ankleRing);
    });
  } else if (st.shoe === 'gold_wing') {
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    legGroups.forEach(([sg, side]) => {
      // Sculpted 3-feather cute angel wing flaring from outer heel!
      [
        [0.04, -0.61, -0.05, 0.24, 0.42],
        [0.02, -0.66, -0.08, 0.2, 0.24],
        [0.0, -0.71, -0.1, 0.15, 0.08],
      ].forEach(([dx, wy, wz, len, tilt]) => {
        const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, len, 4, 6), wingMat);
        feather.position.set(side * (0.165 + dx), wy, wz);
        feather.rotation.set(Math.PI / 2 - tilt, 0, side * -0.24);
        sg.add(feather);
      });
    });
  }

  // ===================== FACE =====================
  buildFace(av.faceGroup, st.face, st.gender);

  // ===================== ADORABLE DISTINCT HAIR & HEADWEAR =====================
  const hMat = new THREE.MeshLambertMaterial({
    color: hairCol,
    side: THREE.DoubleSide,
  });

  const isHatHair =
    (!isFem && (st.hair === 'dandy' || st.hair === 'wolf' || st.hair === 'beanie')) ||
    (isFem && st.hair === 'medium');

  // Sleek inner hair cap (slightly tucked for hat styles so zero hair clips out of caps/beanies!)
  const baseCap = new THREE.Mesh(
    new THREE.SphereGeometry(isHatHair ? 0.456 : 0.478, 18, 14, 0, Math.PI * 2, 0, Math.PI * (isHatHair ? 0.36 : 0.45)),
    hMat
  );
  baseCap.scale.set(1.05, 0.96, 0.98);
  baseCap.position.y = isHatHair ? 2.11 : 2.12;
  av.hairGroup.add(baseCap);

  const backSkull = new THREE.Mesh(new THREE.SphereGeometry(0.462, 16, 12), hMat);
  backSkull.scale.set(1.03, 0.95, 0.76);
  backSkull.position.set(0, 2.04, -0.15);
  av.hairGroup.add(backSkull);

  const addSoftBangs = (mat: THREE.Material, parted = false) => {
    const tufts: [number, number, number, number, number, number][] = parted
      ? [
          [-0.23, 2.31, 0.3, 0.085, 0.19, 0.58],
          [-0.11, 2.36, 0.35, 0.072, 0.14, 0.36],
          [0.11, 2.36, 0.35, 0.072, 0.14, -0.36],
          [0.23, 2.31, 0.3, 0.085, 0.19, -0.58],
        ]
      : [
          [-0.22, 2.31, 0.31, 0.08, 0.16, 0.32],
          [-0.08, 2.34, 0.36, 0.086, 0.15, 0.1],
          [0.08, 2.34, 0.36, 0.086, 0.15, -0.1],
          [0.22, 2.31, 0.31, 0.08, 0.16, -0.32],
        ];
    tufts.forEach(([x, y, z, r, len, rz]) => {
      const t = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 8), mat);
      t.scale.set(1.04, 0.88, 0.66);
      t.position.set(x, y, z);
      t.rotation.set(0.24, 0, rz);
      av.hairGroup.add(t);
    });
  };

  const addFlowingTresses = (mat: THREE.Material, length: number, spreadY: number, waveOut = 0.12) => {
    const strandCount = 5;
    for (let i = 0; i < strandCount; i++) {
      const u = i / (strandCount - 1);
      const ang = Math.PI * 0.72 + u * Math.PI * 0.56;
      const rad = 0.415;
      const sx = Math.cos(ang) * rad * 1.05;
      const sz = Math.sin(ang) * rad * 0.82 - 0.12;
      const centerBoost = Math.sin(u * Math.PI);
      const len = length * (0.88 + centerBoost * 0.22);
      const r = 0.152 + centerBoost * 0.03;

      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 10), mat);
      strand.position.set(sx, spreadY - centerBoost * 0.05, sz);
      strand.rotation.x = waveOut + centerBoost * 0.06;
      strand.rotation.z = -Math.cos(ang) * 0.14;
      av.hairGroup.add(strand);
    }
  };

  if (!isFem) {
    if (st.hair === 'short') {
      // 폭신 쉼표컷: Fluffy Korean comma-bangs + layered crown + cute bouncy ahoge sprout!
      addSoftBangs(hMat, true);
      const comma = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.042, 8, 14, Math.PI * 1.1), hMat);
      comma.position.set(-0.04, 2.31, 0.37);
      comma.rotation.set(0.18, 0.1, -0.35);
      av.hairGroup.add(comma);

      const crownPuffs: [number, number, number, number, number, number][] = [
        [0, 2.48, 0.04, 0.27, 0.16, 0.25],
        [-0.2, 2.42, 0.12, 0.19, 0.15, 0.19],
        [0.2, 2.42, 0.12, 0.19, 0.15, 0.19],
      ];
      crownPuffs.forEach(([x, y, z, sx, sy, sz]) => {
        const pf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), hMat);
        pf.scale.set(sx, sy, sz);
        pf.position.set(x, y, z);
        av.hairGroup.add(pf);
      });

      // Cute bouncy ahoge hair sprout on top!
      const ahoge = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 6, 12, Math.PI * 1.15), hMat);
      ahoge.position.set(0.02, 2.61, 0.06);
      ahoge.rotation.set(0.2, 0.4, -0.4);
      av.hairGroup.add(ahoge);

      [-0.41, 0.41].forEach((sx) => {
        const sb = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.16, 4, 8), hMat);
        sb.position.set(sx, 2.08, 0.05);
        sb.rotation.z = sx < 0 ? 0.14 : -0.14;
        av.hairGroup.add(sb);
      });
    } else if (st.hair === 'fluffy_perm') {
      // 복슬 곰돌이 펌: Super adorable fluffy plush teddy-bear curly perm!
      const curls: [number, number, number, number][] = [
        [0, 2.52, 0.04, 0.22],
        [-0.22, 2.48, 0.08, 0.19],
        [0.22, 2.48, 0.08, 0.19],
        [-0.14, 2.38, 0.34, 0.155],
        [0.02, 2.4, 0.37, 0.165],
        [0.16, 2.37, 0.33, 0.155],
        [-0.36, 2.33, 0.18, 0.17],
        [0.36, 2.33, 0.18, 0.17],
        [-0.43, 2.14, 0.02, 0.16],
        [0.43, 2.14, 0.02, 0.16],
        [-0.33, 2.4, -0.18, 0.19],
        [0.33, 2.4, -0.18, 0.19],
        [0, 2.45, -0.26, 0.21],
      ];
      curls.forEach(([x, y, z, r]) => {
        const curl = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), hMat);
        curl.position.set(x, y, z);
        av.hairGroup.add(curl);
      });
    } else if (st.hair === 'dandy') {
      // 투톤 볼캡 스냅백: Cute bangs + crisp cream/sky two-tone baseball cap with front badge!
      addSoftBangs(hMat, true);
      const capMain = new THREE.MeshLambertMaterial({ color: 0xfffaf0, side: THREE.DoubleSide });
      const capAccent = new THREE.MeshLambertMaterial({ color: 0x3b82f6, side: THREE.DoubleSide });
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.488, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.44), capMain);
      crown.scale.set(1.06, 0.96, 1.0);
      crown.position.y = 2.18;
      av.hairGroup.add(crown);

      const capBack = new THREE.Mesh(
        new THREE.SphereGeometry(0.491, 16, 10, Math.PI * 0.15, Math.PI * 0.7, 0, Math.PI * 0.44),
        capAccent
      );
      capBack.scale.set(1.06, 0.96, 1.0);
      capBack.rotation.y = Math.PI;
      capBack.position.y = 2.18;
      av.hairGroup.add(capBack);

      const brim = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), capAccent);
      brim.scale.set(1.08, 0.13, 0.98);
      brim.position.set(0, 2.31, 0.36);
      brim.rotation.x = 0.05;
      av.hairGroup.add(brim);

      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), capAccent);
      btn.position.set(0, 2.65, 0);
      av.hairGroup.add(btn);

      // Cute star emblem patch on front of cap
      const emblem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.022, 5),
        new THREE.MeshLambertMaterial({ color: 0xffd166 })
      );
      emblem.rotation.x = Math.PI / 2;
      emblem.position.set(0, 2.47, 0.45);
      av.hairGroup.add(emblem);
    } else if (st.hair === 'wolf') {
      // 귀요미 버킷햇 울프컷: Fluffy neck-length wolf locks + cozy stitched bucket hat with contrast band!
      addFlowingTresses(hMat, 0.38, 1.88, 0.22);
      [-0.42, 0.42].forEach((sx) => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 5, 8), hMat);
        lock.position.set(sx, 1.94, 0.02);
        lock.rotation.z = sx < 0 ? 0.15 : -0.15;
        av.hairGroup.add(lock);
      });
      addSoftBangs(hMat, false);

      const hatMat = new THREE.MeshLambertMaterial({ color: 0xf4e8d1, side: THREE.DoubleSide });
      const bandMat = new THREE.MeshLambertMaterial({ color: 0x5c7c66 });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.49, 0.32, 18), hatMat);
      crown.position.y = 2.43;
      av.hairGroup.add(crown);
      const crownTop = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 8), hatMat);
      crownTop.scale.set(1, 0.24, 1);
      crownTop.position.y = 2.58;
      av.hairGroup.add(crownTop);

      const ribbonBand = new THREE.Mesh(new THREE.CylinderGeometry(0.468, 0.492, 0.075, 18), bandMat);
      ribbonBand.position.y = 2.31;
      av.hairGroup.add(ribbonBand);

      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.71, 0.15, 18, 1, true), hatMat);
      brim.position.y = 2.25;
      av.hairGroup.add(brim);
      const brimTrim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.028, 6, 18), hatMat);
      brimTrim.rotation.x = Math.PI / 2;
      brimTrim.position.y = 2.18;
      av.hairGroup.add(brimTrim);
    } else if (st.hair === 'beanie') {
      // 고양이 비니 + 헤드폰: Adorable knit cat-ear beanie + folded cuff + sleek over-ear headphones!
      addSoftBangs(hMat, false);
      const knitMat = new THREE.MeshLambertMaterial({ color: 0x303442, side: THREE.DoubleSide });
      const cuffMat = new THREE.MeshLambertMaterial({ color: 0x454b5e });
      const earInnerMat = new THREE.MeshLambertMaterial({ color: 0xff9eb5 });

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.49, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), knitMat);
      dome.scale.set(1.06, 0.98, 1.0);
      dome.position.y = 2.17;
      av.hairGroup.add(dome);

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.075, 8, 20), cuffMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 2.28;
      av.hairGroup.add(cuff);

      // Cute pointed knit cat ears on top of the beanie!
      [-0.25, 0.25].forEach((ex) => {
        const catEar = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.24, 4), knitMat);
        catEar.position.set(ex, 2.66, 0.02);
        catEar.rotation.set(0, Math.PI / 4, ex < 0 ? 0.22 : -0.22);
        av.hairGroup.add(catEar);

        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.14, 4), earInnerMat);
        inner.position.set(ex * 0.98, 2.64, 0.075);
        inner.rotation.set(0, Math.PI / 4, ex < 0 ? 0.22 : -0.22);
        av.hairGroup.add(inner);
      });

      // Over-ear studio headphones with mint glow accent
      const hpMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
      const padMat = new THREE.MeshLambertMaterial({ color: 0x262934 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x5ef2d6 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.036, 8, 18, Math.PI), hpMat);
      band.position.set(0, 2.09, 0);
      av.hairGroup.add(band);
      [-0.53, 0.53].forEach((hx) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.11, 12), hpMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(hx, 2.0, 0);
        av.hairGroup.add(cup);
        const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.042, 8, 12), padMat);
        cushion.rotation.y = Math.PI / 2;
        cushion.position.set(hx * 0.92, 2.0, 0);
        av.hairGroup.add(cushion);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 6, 12), glowMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(hx * 1.11, 2.0, 0);
        av.hairGroup.add(ring);
      });
    }
  } else {
    if (st.hair === 'bob') {
      // 몽글 똑단발 + 리본핀: Plump rounded C-curl chin bob + wispy bangs + adorable pastel side ribbon clip!
      addFlowingTresses(hMat, 0.34, 1.88, -0.18);
      [-0.41, 0.41].forEach((sx) => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.3, 6, 10), hMat);
        lock.position.set(sx, 1.91, -0.02);
        lock.rotation.z = sx < 0 ? 0.2 : -0.2;
        av.hairGroup.add(lock);
        const curlIn = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), hMat);
        curlIn.position.set(sx * 0.9, 1.74, 0.04);
        av.hairGroup.add(curlIn);
      });
      addSoftBangs(hMat, false);
      // Adorable side ribbon bow hairpin!
      addRibbonBow(av.hairGroup, 0.32, 2.33, 0.31, 0xff7aa8, 0.95, -0.15, 0.65, -0.25);
    } else if (st.hair === 'twintail') {
      // 귀요미 리본 양갈래: Sweet bangs + twin bouncy high pigtails with pastel ribbon bows!
      addSoftBangs(hMat, false);
      [-0.4, 0.4].forEach((sx) => {
        const tendril = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.24, 4, 8), hMat);
        tendril.position.set(sx, 1.93, 0.06);
        tendril.rotation.z = sx < 0 ? 0.16 : -0.16;
        av.hairGroup.add(tendril);
      });
      [-1, 1].forEach((side) => {
        // Bouncy flared high twin-tail
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 6, 10), hMat);
        upper.position.set(side * 0.56, 2.2, -0.08);
        upper.rotation.set(0.12, 0, side * 0.44);
        av.hairGroup.add(upper);

        const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.34, 6, 10), hMat);
        lower.position.set(side * 0.66, 1.86, -0.11);
        lower.rotation.set(0.08, 0, side * 0.14);
        av.hairGroup.add(lower);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), hMat);
        tip.scale.set(1.08, 0.92, 1.0);
        tip.position.set(side * 0.68, 1.66, -0.11);
        av.hairGroup.add(tip);

        // Matching cute pastel ribbon bow on each pigtail!
        addRibbonBow(av.hairGroup, side * 0.45, 2.38, -0.02, 0xff8fab, 1.05, 0, side * 0.45, side * -0.28);
      });
    } else if (st.hair === 'medium') {
      // 프렌치 베레모 웨이브: Soft shoulder waves + adorable tilted French beret with stem & heart pin!
      addFlowingTresses(hMat, 0.54, 1.79, 0.18);
      [-0.42, 0.42].forEach((sx) => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.112, 0.42, 6, 10), hMat);
        lock.position.set(sx, 1.81, -0.04);
        lock.rotation.z = sx < 0 ? 0.08 : -0.08;
        av.hairGroup.add(lock);
      });
      addSoftBangs(hMat, false);

      // Jaunty tilted French Beret!
      const beretGroup = new THREE.Group();
      beretGroup.position.set(-0.04, 2.48, -0.02);
      beretGroup.rotation.set(-0.08, 0, 0.2);

      const beretMat = new THREE.MeshLambertMaterial({ color: 0xe66a88 });
      const beretRimMat = new THREE.MeshLambertMaterial({ color: 0x3b2c35 });
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.54, 18, 12), beretMat);
      puff.scale.set(1.06, 0.42, 1.02);
      beretGroup.add(puff);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.042, 8, 18), beretRimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.14;
      beretGroup.add(rim);

      const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.085, 4, 6), beretMat);
      stem.position.set(0, 0.25, 0);
      stem.rotation.z = -0.2;
      beretGroup.add(stem);

      // Cute golden heart pin on the beret!
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), new THREE.MeshLambertMaterial({ color: 0xffd166 }));
      pin.scale.set(1.1, 1.0, 0.45);
      pin.position.set(0.28, 0.0, 0.44);
      beretGroup.add(pin);

      av.hairGroup.add(beretGroup);
    } else if (st.hair === 'long') {
      // 여신 롱웨이브 + 진주핀: Flowing waist-length sculpted wave hair + pearl hairpin trio + gold hoops!
      addFlowingTresses(hMat, 0.9, 1.61, 0.14);
      [-0.42, 0.42].forEach((sx) => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.108, 0.64, 6, 10), hMat);
        lock.position.set(sx, 1.68, -0.05);
        lock.rotation.z = sx < 0 ? 0.06 : -0.06;
        av.hairGroup.add(lock);
      });
      addSoftBangs(hMat, true);

      // Dainty glossy pearl hairpin trio on side temple
      const pearlMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
      [0, 1, 2].forEach((i) => {
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), pearlMat);
        pearl.position.set(0.25 + i * 0.058, 2.34 - i * 0.028, 0.34 - i * 0.028);
        av.hairGroup.add(pearl);
      });

      const hoopMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });
      [-0.48, 0.48].forEach((ex) => {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 6, 12), hoopMat);
        hoop.position.set(ex, 1.85, 0.02);
        av.hairGroup.add(hoop);
      });
    } else if (st.hair === 'pony') {
      // 빅리본 하이 포니테일: Bouncy high ponytail + face-framing tendrils + oversized pastel silk ribbon bow!
      addSoftBangs(hMat, false);
      [-0.4, 0.4].forEach((sx) => {
        const tendril = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 4, 8), hMat);
        tendril.position.set(sx, 1.94, 0.04);
        tendril.rotation.z = sx < 0 ? 0.16 : -0.16;
        av.hairGroup.add(tendril);
      });
      const ponyMain = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.52, 6, 10), hMat);
      ponyMain.position.set(0, 2.08, -0.56);
      ponyMain.rotation.x = 0.52;
      av.hairGroup.add(ponyMain);

      [-0.12, 0.12].forEach((px) => {
        const sideTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.46, 6, 10), hMat);
        sideTail.position.set(px, 1.96, -0.58);
        sideTail.rotation.set(0.38, 0, px < 0 ? 0.18 : -0.18);
        av.hairGroup.add(sideTail);
      });

      const tipCurl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), hMat);
      tipCurl.scale.set(1.15, 0.9, 1.0);
      tipCurl.position.set(0, 1.7, -0.68);
      av.hairGroup.add(tipCurl);

      // Oversized adorable silk ribbon bow perched visibly at the high ponytail crown!
      addRibbonBow(av.hairGroup, 0, 2.43, -0.34, 0xff6b9d, 1.55, 0.42, Math.PI, 0);
    }
  }

  // ===================== PAID LUXURY HAIRSTYLES =====================
  if (st.hair === 'crown_hair') {
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });
    const gemPink = new THREE.MeshBasicMaterial({ color: 0xff5c97 });
    const gemBlue = new THREE.MeshBasicMaterial({ color: 0x60d8ff });

    if (isFem) {
      const holoHairMat = new THREE.MeshLambertMaterial({
        map: getPatternTex('holo', maxAniso),
        side: THREE.DoubleSide,
      });
      addFlowingTresses(holoHairMat, 0.92, 1.61, 0.18);
      addSoftBangs(holoHairMat, true);

      // Sparkling princess tiara on front crown + pearl drop earrings
      const tiaraArc = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.026, 8, 18, Math.PI), goldMat);
      tiaraArc.rotation.x = Math.PI / 2 - 0.3;
      tiaraArc.position.set(0, 2.52, 0.16);
      av.hairGroup.add(tiaraArc);

      [-0.14, 0, 0.14].forEach((tx, idx) => {
        const h = idx === 1 ? 0.2 : 0.13;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.042, h, 5), goldMat);
        spire.position.set(tx, 2.56 + h * 0.4, 0.34 - Math.abs(tx) * 0.4);
        av.hairGroup.add(spire);
      });
      const heartGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemPink);
      heartGem.position.set(0, 2.62, 0.38);
      av.hairGroup.add(heartGem);

      [-0.47, 0.47].forEach((ex) => {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), new THREE.MeshLambertMaterial({ color: 0xfffaf0 }));
        drop.position.set(ex, 1.85, 0.02);
        av.hairGroup.add(drop);
      });
    } else {
      addSoftBangs(hMat, true);
      const crownGrp = new THREE.Group();
      crownGrp.position.set(0.06, 2.56, 0.02);
      crownGrp.rotation.z = -0.18;

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.036, 8, 16), goldMat);
      band.rotation.x = Math.PI / 2;
      crownGrp.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 6), goldMat);
        spire.position.set(Math.cos(a) * 0.22, 0.11, Math.sin(a) * 0.22);
        crownGrp.add(spire);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), i % 2 === 0 ? gemPink : gemBlue);
        gem.position.set(Math.cos(a) * 0.25, 0.01, Math.sin(a) * 0.25);
        crownGrp.add(gem);
      }
      av.hairGroup.add(crownGrp);
    }
  } else if (st.hair === 'neon_cyber') {
    const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x5ef2d6 });
    const pinkGlow = new THREE.MeshBasicMaterial({ color: 0xff62b0 });

    if (isFem) {
      // Cute double-bun bob + glowing neon cat-ear gaming headset!
      addFlowingTresses(hMat, 0.4, 1.86, 0.12);
      addSoftBangs(hMat, false);

      const hsMat = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.038, 8, 18, Math.PI), hsMat);
      band.position.set(0, 2.09, 0);
      av.hairGroup.add(band);

      [-0.31, 0.31].forEach((ex) => {
        const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.23, 4), hsMat);
        earOuter.position.set(ex, 2.66, 0);
        earOuter.rotation.set(0, Math.PI / 4, ex < 0 ? 0.28 : -0.28);
        av.hairGroup.add(earOuter);
        const earGlow = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.14, 4), pinkGlow);
        earGlow.position.set(ex * 0.98, 2.64, 0.055);
        earGlow.rotation.set(0, Math.PI / 4, ex < 0 ? 0.28 : -0.28);
        av.hairGroup.add(earGlow);
      });

      [-0.51, 0.51].forEach((hx) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.1, 12), hsMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(hx, 2.0, 0);
        av.hairGroup.add(cup);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 6, 12), cyanGlow);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(hx * 1.11, 2.0, 0);
        av.hairGroup.add(ring);
      });
    } else {
      addSoftBangs(hMat, true);
      const hl = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.034, 8, 22), cyanGlow);
      hl.rotation.x = Math.PI / 2.15;
      hl.rotation.y = 0.12;
      hl.position.y = 2.68;
      av.hairGroup.add(hl);

      [-0.47, 0.47].forEach((ex) => {
        const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), cyanGlow);
        pin.position.set(ex, 1.98, 0.05);
        av.hairGroup.add(pin);
      });
    }
  }

  if (av.isMe && fpSleeveMat) {
    fpSleeveMat.color.copy(topPat ? new THREE.Color(0xf2a93b) : topCol);
  }
}

export function createAvatar(
  nick: string,
  st: PlayerStyle,
  isMe = false,
  profile: UserProfile | null = null,
  fpSleeveMat?: THREE.MeshLambertMaterial,
  maxAniso = 8
): AvatarInstance {
  const g = new THREE.Group();
  const rig = new THREE.Group();
  g.add(rig);

  // Soft vinyl matte skin material (fast Lambert shading scales effortlessly to 100 players!)
  const skinMat = new THREE.MeshLambertMaterial({
    color: st.skinTone || '#f2c8b8',
  });
  const skinMeshes: THREE.Mesh[] = [];

  // Legs + Chunky Rounded Sneakers (using pooled geometries!)
  const mkL = (x: number) => {
    const pv = new THREE.Group();
    pv.position.set(x, 0.82, 0);
    const m = new THREE.Mesh(SHARED_AV_GEO.leg, new THREE.MeshLambertMaterial({ color: 0x2c3038 }));
    m.position.y = -0.3;
    pv.add(m);

    // Chunky rounded sneaker upper + thick cream midsole
    const sh = new THREE.Mesh(SHARED_AV_GEO.shoe, new THREE.MeshLambertMaterial({ color: 0xf5f3ec }));
    sh.position.set(0, -0.69, 0.06);
    pv.add(sh);

    const toe = new THREE.Mesh(SHARED_AV_GEO.toe, SHARED_AV_MAT.toeWhite);
    toe.scale.set(1.0, 0.65, 1.0);
    toe.position.set(0, -0.71, 0.22);
    pv.add(toe);

    const sole = new THREE.Mesh(SHARED_AV_GEO.sole, SHARED_AV_MAT.soleCream);
    sole.position.set(0, -0.78, 0.07);
    pv.add(sole);

    const sa = new THREE.Group();
    pv.add(sa);
    rig.add(pv);
    return { pv, m, sh, sa };
  };
  const ll = mkL(-0.17);
  const rl = mkL(0.17);

  // Relaxed boxy vinyl torso
  const torso = new THREE.Mesh(SHARED_AV_GEO.torso, new THREE.MeshLambertMaterial({ color: 0x8ec5f0 }));
  torso.position.y = 1.19;
  rig.add(torso);

  // Rounded neck & shoulder dome
  const neck = new THREE.Mesh(SHARED_AV_GEO.neck, skinMat);
  neck.position.y = 1.56;
  rig.add(neck);
  skinMeshes.push(neck);

  // Iconic round chibi head (Animal Crossing × Nendoroid proportions)
  const head = new THREE.Mesh(SHARED_AV_GEO.head, skinMat);
  head.scale.set(1.04, 0.96, 0.97);
  head.position.y = 2.04;
  rig.add(head);
  skinMeshes.push(head);

  // Cute softly proportioned round ears
  const ears: THREE.Mesh[] = [];
  [-0.445, 0.445].forEach((ex) => {
    const ear = new THREE.Mesh(SHARED_AV_GEO.ear, skinMat);
    ear.scale.set(0.78, 0.84, 0.44);
    ear.position.set(ex, 1.98, -0.02);
    ear.rotation.y = ex < 0 ? 0.25 : -0.25;
    rig.add(ear);
    ears.push(ear);
    skinMeshes.push(ear);
  });

  // Relaxed arms + signature chubby round ball hands
  const mkA = (x: number) => {
    const pv = new THREE.Group();
    pv.position.set(x, 1.44, 0);
    const m = new THREE.Mesh(SHARED_AV_GEO.arm, new THREE.MeshLambertMaterial({ color: 0x8ec5f0 }));
    m.position.y = -0.19;
    pv.add(m);

    const hand = new THREE.Mesh(SHARED_AV_GEO.hand, skinMat);
    hand.position.y = -0.44;
    pv.add(hand);
    skinMeshes.push(hand);

    rig.add(pv);
    return { pv, m, hand };
  };
  const la = mkA(-0.44);
  const ra = mkA(0.44);

  const fg = new THREE.Group();
  const hg = new THREE.Group();
  const og = new THREE.Group();
  rig.add(fg, hg, og);

  const aura = new THREE.Mesh(SHARED_AV_GEO.aura, SHARED_AV_MAT.aura);
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.2;
  aura.visible = false;
  g.add(aura);

  // Shared circular contact shadow directly under feet
  const contactShadow = new THREE.Mesh(SHARED_AV_GEO.contactShadow, SHARED_AV_MAT.contactShadow);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  g.add(contactShadow);

  const nickSprite = mkNick(nick, isMe, profile?.gender || null, maxAniso);
  g.add(nickSprite);

  const av: AvatarInstance = {
    isMe,
    id: `u_${Math.random().toString(36).slice(2, 9)}`,
    name: nick,
    profile,
    nickSprite,
    group: g,
    rig,
    aura,
    contactShadow,
    torso,
    head,
    ears,
    skinMeshes,
    faceGroup: fg,
    hairGroup: hg,
    outfitAccGroup: og,
    leftArm: la.pv,
    rightArm: ra.pv,
    leftArmMesh: la.m,
    rightArmMesh: ra.m,
    leftHand: la.hand,
    rightHand: ra.hand,
    leftLeg: ll.pv,
    rightLeg: rl.pv,
    leftLegMesh: ll.m,
    rightLegMesh: rl.m,
    leftShoe: ll.sh,
    rightShoe: rl.sh,
    shoeAccL: ll.sa,
    shoeAccR: rl.sa,
    action: st.action || 'dance',
    baseY: 0,
    phaseOffset: Math.random() * Math.PI * 2,
  };

  buildAppearance(av, st, fpSleeveMat, maxAniso);
  return av;
}

export function disposeAvatar(av: AvatarInstance) {
  if (typeof av.nickSprite.userData.cleanupNick === 'function') {
    av.nickSprite.userData.cleanupNick();
  }
  const mat = av.nickSprite.material as THREE.SpriteMaterial;
  if (mat.map) mat.map.dispose();
  mat.dispose();
  disposeGroupDeep(av.faceGroup);
  disposeGroupDeep(av.hairGroup);
  disposeGroupDeep(av.outfitAccGroup);
  disposeGroupDeep(av.shoeAccL);
  disposeGroupDeep(av.shoeAccR);
  [av.torso, av.leftArmMesh, av.rightArmMesh, av.leftLegMesh, av.rightLegMesh, av.leftShoe, av.rightShoe].forEach((m) => {
    if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
    else m.material.dispose();
  });
}

export function mkNpcProfile(name: string, gender: 'male' | 'female'): UserProfile {
  return {
    uid: genUid(),
    name,
    age: 22 + Math.floor(Math.random() * 10),
    gender: gender === 'female' ? '여성' : '남성',
    mbti: MBTI_LIST[Math.floor(Math.random() * MBTI_LIST.length)],
    ideal: IDEAL_LIST[Math.floor(Math.random() * IDEAL_LIST.length)],
    interest: INTEREST_LIST[Math.floor(Math.random() * INTEREST_LIST.length)],
    status: STATUS_LIST[Math.floor(Math.random() * STATUS_LIST.length)],
    address: ADDRESS_LIST[Math.floor(Math.random() * ADDRESS_LIST.length)],
    oneLiner: ONELINER_LIST[Math.floor(Math.random() * ONELINER_LIST.length)],
  };
}

export function rndNpcStyle(): PlayerStyle {
  const g: 'male' | 'female' = Math.random() > 0.45 ? 'male' : 'female';
  const faces = ['smile', 'wink', 'laugh', 'chic', 'smirk', 'sunglasses'];
  const freeHairs = HAIR_OPT[g].filter((item) => item.price === 0);
  const freeTops = TOP_OPT[g].filter((item) => item.price === 0);
  const freeBots = BOT_OPT[g].filter((item) => item.price === 0);
  return {
    gender: g,
    skinTone: SKIN_COLS[Math.floor(Math.random() * SKIN_COLS.length)],
    action: 'dance',
    hair: freeHairs[Math.floor(Math.random() * freeHairs.length)].id,
    hairColor: H_COLS[Math.floor(Math.random() * H_COLS.length)],
    top: freeTops[Math.floor(Math.random() * freeTops.length)].id,
    topColor: C_COLS[Math.floor(Math.random() * C_COLS.length)],
    bottom: freeBots[Math.floor(Math.random() * freeBots.length)].id,
    bottomColor: C_COLS[Math.floor(Math.random() * C_COLS.length)],
    shoe: 'basic',
    shoeColor: S_COLS[Math.floor(Math.random() * S_COLS.length)],
    face: faces[Math.floor(Math.random() * faces.length)],
  };
}

export function animAvatar(
  av: AvatarInstance,
  bt: number,
  el: number,
  bY: number,
  alB: boolean,
  seat: boolean,
  walk = false,
  onVeh = false
) {
  // Reset all transforms cleanly so switching actions never leaves leftover tilt/offset
  av.rig.rotation.set(0, 0, 0);
  av.rig.position.set(0, 0, 0);
  av.leftArm.rotation.set(0, 0, 0);
  av.rightArm.rotation.set(0, 0, 0);
  av.leftLeg.rotation.set(0, 0, 0);
  av.rightLeg.rotation.set(0, 0, 0);
  av.aura.visible = false;
  av.contactShadow.visible = !onVeh && !seat;

  if (onVeh) {
    av.group.position.y = bY;
    av.leftLeg.rotation.x = av.rightLeg.rotation.x = -1.1;
    av.leftArm.rotation.set(-0.95, 0, 0.15);
    av.rightArm.rotation.set(-0.95, 0, -0.15);
    return;
  }

  // Natural Animal Crossing × Cityboys walk cycle whenever walking (except while hovering in levitate)
  if (walk && !seat && av.action !== 'levitate') {
    const stride = el * 10.5;
    const sw = Math.sin(stride);
    const bounce = Math.abs(Math.cos(stride)) * 0.1;
    av.group.position.y = bY;
    av.rig.position.y = bounce;
    av.rig.rotation.x = 0.08;
    av.rig.rotation.y = sw * 0.08;
    av.rig.rotation.z = sw * 0.04;
    av.leftLeg.rotation.x = sw * 0.78;
    av.rightLeg.rotation.x = -sw * 0.78;
    av.leftArm.rotation.set(-sw * 0.65, 0, 0.14);
    if (av.action === 'wave') {
      // Keep friendly wave arm raised even while strolling!
      av.rightArm.rotation.set(-0.32, 0, -2.5 + Math.sin(el * 11) * 0.42);
    } else {
      av.rightArm.rotation.set(sw * 0.65, 0, -0.14);
    }
    return;
  }

  // 5. 덤블링 (Compact realistic low acrobatic backflip without flying into the sky!)
  if (!seat && av.action === 'backflip') {
    const c = (el * 1.05) % 1;
    if (c < 0.22) {
      const p = c / 0.22;
      const dip = Math.sin(p * Math.PI) * 0.22;
      av.group.position.y = bY;
      av.rig.position.y = -dip;
      av.rig.rotation.x = dip * 0.85;
      av.leftArm.rotation.set(1.05 * p, 0, 0.22);
      av.rightArm.rotation.set(1.05 * p, 0, -0.22);
      av.leftLeg.rotation.x = av.rightLeg.rotation.x = -dip * 2.1;
    } else if (c < 0.8) {
      const p = (c - 0.22) / 0.58;
      const ang = -p * Math.PI * 2;
      av.group.position.y = bY + Math.sin(p * Math.PI) * 0.72;
      av.rig.rotation.x = ang;
      av.rig.position.y = 1.02 * (1 - Math.cos(ang));
      av.rig.position.z = -1.02 * Math.sin(ang);
      av.leftArm.rotation.set(-1.15, 0, 1.9);
      av.rightArm.rotation.set(-1.15, 0, -1.9);
      av.leftLeg.rotation.x = av.rightLeg.rotation.x = -1.25;
    } else {
      const p = (c - 0.8) / 0.2;
      const dip = Math.sin(p * Math.PI) * 0.16;
      av.group.position.y = bY;
      av.rig.position.y = -dip;
      av.leftArm.rotation.set(-0.25, 0, 1.75 * (1 - p * 0.55));
      av.rightArm.rotation.set(-0.25, 0, -1.75 * (1 - p * 0.55));
      av.leftLeg.rotation.x = av.rightLeg.rotation.x = -dip * 1.6;
    }
    return;
  }

  // 6. 브레이크댄스 (Inverted b-boy headspin + scissoring windmill kicks + aura!)
  if (!seat && av.action === 'breakdance') {
    av.aura.visible = true;
    av.aura.rotation.z = -el * 6;
    av.group.position.y = bY + 0.14;
    av.rig.rotation.z = Math.PI;
    av.rig.position.y = 2.48;
    av.rig.rotation.y = el * 10.5;
    av.rig.rotation.x = Math.sin(el * 5) * 0.14;
    const kick = Math.sin(el * 11);
    av.leftLeg.rotation.set(kick * 0.55, 0, 0.58 + kick * 0.28);
    av.rightLeg.rotation.set(-kick * 0.55, 0, -0.58 + kick * 0.28);
    av.leftArm.rotation.set(-0.4, 0, 2.05 + Math.cos(el * 8) * 0.25);
    av.rightArm.rotation.set(0.4, 0, -2.05 - Math.cos(el * 8) * 0.25);
    return;
  }

  // 7. 공중부양 (Serene floating lotus meditation; faces forward cleanly when moving!)
  if (!seat && av.action === 'levitate') {
    av.aura.visible = true;
    av.aura.rotation.z = el * 3.2;
    av.group.position.y = bY + 1.05 + Math.sin(el * 3.2) * 0.22;
    av.rig.rotation.y = walk ? 0 : el * 1.1;
    av.rig.rotation.x = walk ? 0.12 : Math.sin(el * 2.2) * 0.08;
    av.leftArm.rotation.set(-0.25 + Math.sin(el * 3.2) * 0.18, 0, 1.35 + Math.cos(el * 3.2) * 0.15);
    av.rightArm.rotation.set(-0.25 + Math.sin(el * 3.2) * 0.18, 0, -1.35 - Math.cos(el * 3.2) * 0.15);
    av.leftLeg.rotation.set(-0.95, 0.35, 0.45);
    av.rightLeg.rotation.set(-0.95, -0.35, -0.45);
    return;
  }

  // Apply seated dip on inner rig only so group.position.y never drifts/accumulates downward
  const baseSeatDip = seat ? -0.14 : 0;
  if (seat) {
    av.leftLeg.rotation.x = av.rightLeg.rotation.x = -1.45;
  }

  // 기본 (Calm relaxed standing when still — zero restless dancing!)
  if (av.action === 'idle') {
    const breath = Math.sin(el * 2.4 + av.phaseOffset) * 0.016;
    av.group.position.y = bY;
    av.rig.position.y = baseSeatDip + breath;
    av.leftArm.rotation.set(0, 0, 0.12 + breath * 1.2);
    av.rightArm.rotation.set(0, 0, -0.12 - breath * 1.2);
    return;
  }

  const ph = bt + av.phaseOffset;

  // 기본 댄스 (Rhythmic 2-step side-to-side hip sway, alternating groove arms & bouncy steps!)
  if (av.action === 'dance') {
    const sway = Math.sin(ph);
    const bounce = Math.abs(Math.sin(ph * 2)) * (seat ? 0.06 : 0.18);
    av.group.position.y = bY;
    av.rig.position.y = baseSeatDip + bounce;
    if (!seat) {
      av.rig.position.x = sway * 0.18;
      av.rig.rotation.z = sway * 0.13;
      av.rig.rotation.y = Math.sin(ph * 0.5) * 0.32;
      av.leftLeg.rotation.set(Math.max(0, sway) * 0.42, 0, sway * 0.12);
      av.rightLeg.rotation.set(Math.max(0, -sway) * 0.42, 0, sway * 0.12);
    } else {
      av.rig.rotation.z = sway * 0.1;
    }
    // Alternating club groove arms pumping on opposite beats
    av.leftArm.rotation.set(-0.55 - sway * 0.55, 0, 0.72 + sway * 0.45);
    av.rightArm.rotation.set(-0.55 + sway * 0.55, 0, -0.72 + sway * 0.45);
    return;
  }

  // 핸즈업 (High energetic overhead dual-arm festival pump + joyful vertical jump bounce!)
  if (av.action === 'handsup') {
    const pump = Math.sin(ph * 2);
    const jump = Math.abs(pump) * (seat ? 0.1 : 0.32);
    av.group.position.y = bY;
    av.rig.position.y = baseSeatDip + jump;
    av.rig.rotation.x = -0.06 - Math.abs(pump) * 0.06;
    av.leftArm.rotation.set(-0.28 + pump * 0.22, 0, 2.75 + pump * 0.18);
    av.rightArm.rotation.set(-0.28 + pump * 0.22, 0, -2.75 - pump * 0.18);
    if (!seat) {
      av.leftLeg.rotation.x = Math.sin(ph * 2) * 0.24;
      av.rightLeg.rotation.x = -Math.sin(ph * 2) * 0.24;
    }
    return;
  }

  // 인사하기 (Warm welcoming side-to-side right-hand wave + friendly body lean!)
  const wv = Math.sin(el * 11 + av.phaseOffset);
  av.group.position.y = bY;
  av.rig.position.y = baseSeatDip + (alB && !seat ? Math.abs(Math.sin(ph)) * 0.06 : Math.sin(el * 2.5) * 0.02);
  av.rig.rotation.z = -0.08 + Math.sin(el * 5.5) * 0.04;
  av.leftArm.rotation.set(0.1, 0, 0.22);
  av.rightArm.rotation.set(-0.36, 0, -2.55 + wv * 0.48);
}
