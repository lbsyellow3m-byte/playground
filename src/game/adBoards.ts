import * as THREE from 'three';
import { FLOOR2_Y, type ColliderShape } from './types';

export type AdDisplayMode = 'text' | 'image' | 'image_with_text';

export interface AdSlideConfig {
  id: string;
  /** Display mode: auto-detected if omitted ('image' if imageUrl without headline, 'image_with_text' if both, else 'text') */
  mode?: AdDisplayMode;
  brand: string;
  headline: string;
  subline?: string;
  tag?: string;
  bgStart?: string;
  bgEnd?: string;
  accent?: string;
  textColor?: string;
  /** Supports local /assets/..., https://... (CORS), or data:image/... URLs for photos, posters, or brand logos */
  imageUrl?: string;
  /** How to fit the advertiser image inside the board without stretching ('cover' fills edge-to-edge, 'contain' shows full poster/logo) */
  imageFit?: 'cover' | 'contain';
  /** Adds a dark gradient scrim over background photos when rendering headline text on top */
  imageOverlay?: boolean;
}

export interface AdSlotMeta {
  slotId: string;
  label: string;
  subLabel: string;
  zone: 'plaza' | 'club_wall' | 'club_rail' | 'club_dj' | 'arena';
  syncedAcrossClubs: boolean;
  isRibbon: boolean;
}

/**
 * Optional rotating campaign templates (used when `updateAdCampaigns` is invoked or as reference).
 */
export const AD_CAMPAIGNS: AdSlideConfig[] = [];

export interface AdSystemHandles {
  dynamicRoots: THREE.Object3D[];
  slots: AdSlotMeta[];
  updateAdBoards: (elapsedSec: number, dt: number) => void;
  updateAdCampaigns: (slides: AdSlideConfig[]) => void;
  /** Assign a dedicated ad to a specific slot ID (club_* slots automatically sync across BOTH Club Pulse & Club Noir) */
  setSlotAd: (slotId: string, slide: AdSlideConfig | null) => void;
}

const WIDE_HD_W = 2048;
const WIDE_HD_H = 768;
const RIBBON_HD_W = 2048;
const RIBBON_HD_H = 256;

function resolveSlideMode(slide: AdSlideConfig, hasImage: boolean): AdDisplayMode {
  if (slide.mode) {
    if ((slide.mode === 'image' || slide.mode === 'image_with_text') && !hasImage) return 'text';
    return slide.mode;
  }
  if (hasImage) {
    return slide.headline && slide.headline.trim().length > 0 ? 'image_with_text' : 'image';
  }
  return 'text';
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  fit: 'cover' | 'contain' = 'cover'
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const srcAspect = iw / ih;
  const dstAspect = dw / dh;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();

  if (fit === 'contain') {
    let rw = dw;
    let rh = dh;
    if (srcAspect > dstAspect) {
      rh = dw / srcAspect;
    } else {
      rw = dh * srcAspect;
    }
    const ox = dx + (dw - rw) * 0.5;
    const oy = dy + (dh - rh) * 0.5;
    ctx.drawImage(img, ox, oy, rw, rh);
  } else {
    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;
    if (srcAspect > dstAspect) {
      sw = ih * dstAspect;
      sx = (iw - sw) * 0.5;
    } else {
      sh = iw / dstAspect;
      sy = (ih - sh) * 0.5;
    }
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

/**
 * Renders a huge, ultra-legible numbered placeholder directly onto the actual ad display area
 * so prospective advertisers can immediately read each slot number from anywhere in the map.
 */
function renderSlotPlaceholderWide(
  canvas: HTMLCanvasElement,
  meta: AdSlotMeta,
  accent: string,
  bgStart: string,
  bgEnd: string,
  highRes: boolean
) {
  const W = highRes ? WIDE_HD_W : 1024;
  const H = highRes ? WIDE_HD_H : 384;
  const s = W / 2048;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(1, bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal stadium sheen
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let x = -240 * s; x < W + 320 * s; x += 260 * s) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 100 * s, 0);
    ctx.lineTo(x - 130 * s, H);
    ctx.lineTo(x - 230 * s, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Crisp outer LED border & top/bottom accent rails
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(6, 16 * s);
  ctx.strokeRect(18 * s, 18 * s, W - 36 * s, H - 36 * s);
  ctx.fillStyle = accent;
  ctx.fillRect(18 * s, 18 * s, W - 36 * s, 20 * s);
  ctx.fillRect(18 * s, H - 38 * s, W - 36 * s, 20 * s);

  // Top category pill band
  const topLabel = meta.syncedAcrossClubs ? 'CLUB PULSE · CLUB NOIR 동시 송출' : 'LONDON VILLAGE AD SPACE';
  ctx.fillStyle = accent;
  ctx.font = `900 ${Math.round(52 * s)}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topLabel, W * 0.5, 132 * s, W - 180 * s);

  // Giant, unmistakable board number right in the center of the actual ad screen
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 22 * s;
  ctx.shadowOffsetY = 6 * s;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(230 * s)}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.label, W * 0.5, 396 * s, W - 160 * s);
  ctx.restore();

  // Bottom sub-label (location + inquiry)
  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.font = `800 ${Math.round(58 * s)}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.subLabel, W * 0.5, 624 * s, W - 180 * s);
}

function renderSlotPlaceholderRibbon(
  canvas: HTMLCanvasElement,
  meta: AdSlotMeta,
  accent: string,
  bgStart: string,
  bgEnd: string
) {
  const W = 1280;
  const H = 160;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(0.5, bgEnd);
  grad.addColorStop(1, bgStart);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Top & bottom glowing LED rails
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 10);
  ctx.fillRect(0, H - 10, W, 10);

  // Giant bold slot label directly on the ribbon screen
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${meta.label}   ·   ${meta.subLabel}`, W * 0.5, H * 0.52, W - 80);
  ctx.restore();
}

function renderWideAdCanvas(canvas: HTMLCanvasElement, slide: AdSlideConfig, loadedImg?: HTMLImageElement | null) {
  canvas.width = WIDE_HD_W;
  canvas.height = WIDE_HD_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bgStart = slide.bgStart || '#0f172a';
  const bgEnd = slide.bgEnd || '#1e293b';
  const accent = slide.accent || '#f5b82e';
  const textColor = slide.textColor || '#ffffff';
  const tag = slide.tag || 'PARTNER';
  const mode = resolveSlideMode(slide, Boolean(loadedImg));

  const grad = ctx.createLinearGradient(0, 0, WIDE_HD_W, WIDE_HD_H);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(1, bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDE_HD_W, WIDE_HD_H);

  if (mode === 'image' && loadedImg) {
    drawFittedImage(ctx, loadedImg, 16, 16, WIDE_HD_W - 32, WIDE_HD_H - 32, slide.imageFit || 'cover');
    ctx.strokeStyle = accent;
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, WIDE_HD_W - 20, WIDE_HD_H - 20);
    return;
  }

  if (mode === 'image_with_text' && loadedImg) {
    drawFittedImage(ctx, loadedImg, 16, 16, WIDE_HD_W - 32, WIDE_HD_H - 32, slide.imageFit || 'cover');
    if (slide.imageOverlay !== false) {
      const scrim = ctx.createLinearGradient(0, 0, WIDE_HD_W * 0.85, 0);
      scrim.addColorStop(0, 'rgba(7, 12, 24, 0.88)');
      scrim.addColorStop(0.58, 'rgba(7, 12, 24, 0.62)');
      scrim.addColorStop(1, 'rgba(7, 12, 24, 0.12)');
      ctx.fillStyle = scrim;
      ctx.fillRect(16, 16, WIDE_HD_W - 32, WIDE_HD_H - 32);
    }
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let x = -240; x < WIDE_HD_W + 320; x += 260) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 104, 0);
      ctx.lineTo(x - 136, WIDE_HD_H);
      ctx.lineTo(x - 240, WIDE_HD_H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, WIDE_HD_W - 40, WIDE_HD_H - 40);
  ctx.fillStyle = accent;
  ctx.fillRect(20, 20, WIDE_HD_W - 40, 18);
  ctx.fillRect(20, WIDE_HD_H - 38, WIDE_HD_W - 40, 18);

  ctx.fillStyle = accent;
  ctx.fillRect(92, 86, 470, 74);
  ctx.fillStyle = '#09101d';
  ctx.font = '900 38px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, 92 + 235, 124);

  ctx.fillStyle = accent;
  ctx.font = '900 62px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(slide.brand, 600, 125);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = textColor;
  ctx.font = '900 112px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(slide.headline, 92, 354, WIDE_HD_W - 184);
  ctx.restore();

  if (slide.subline) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.font = '700 54px "Noto Sans KR", sans-serif';
    ctx.fillText(slide.subline, 92, 508, WIDE_HD_W - 184);
  }
}

function renderRibbonAdCanvas(canvas: HTMLCanvasElement, slide: AdSlideConfig, loadedImg?: HTMLImageElement | null) {
  canvas.width = RIBBON_HD_W;
  canvas.height = RIBBON_HD_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bgStart = slide.bgStart || '#0f172a';
  const bgEnd = slide.bgEnd || '#1e293b';
  const accent = slide.accent || '#f5b82e';
  const textColor = slide.textColor || '#ffffff';
  const tag = slide.tag || 'PARTNER';
  const mode = resolveSlideMode(slide, Boolean(loadedImg));

  const grad = ctx.createLinearGradient(0, 0, RIBBON_HD_W, 0);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(0.5, bgEnd);
  grad.addColorStop(1, bgStart);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, RIBBON_HD_W, RIBBON_HD_H);

  if (mode === 'image' && loadedImg) {
    drawFittedImage(ctx, loadedImg, 0, 14, RIBBON_HD_W, RIBBON_HD_H - 28, slide.imageFit || 'cover');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, RIBBON_HD_W, 14);
    ctx.fillRect(0, RIBBON_HD_H - 14, RIBBON_HD_W, 14);
    return;
  }

  if (mode === 'image_with_text' && loadedImg) {
    drawFittedImage(ctx, loadedImg, 0, 14, RIBBON_HD_W, RIBBON_HD_H - 28, slide.imageFit || 'cover');
    if (slide.imageOverlay !== false) {
      ctx.fillStyle = 'rgba(7, 12, 24, 0.7)';
      ctx.fillRect(0, 14, RIBBON_HD_W, RIBBON_HD_H - 28);
    }
  }

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, RIBBON_HD_W, 14);
  ctx.fillRect(0, RIBBON_HD_H - 14, RIBBON_HD_W, 14);

  ctx.fillStyle = accent;
  ctx.fillRect(36, 44, 464, 168);
  ctx.fillStyle = '#09101d';
  ctx.font = '900 46px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(slide.brand.slice(0, 18), 36 + 232, 130, 430);

  ctx.fillStyle = textColor;
  ctx.font = '900 68px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(slide.headline, 548, 130, 1140);

  ctx.fillStyle = accent;
  ctx.font = '900 44px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(tag, RIBBON_HD_W - 52, 130);
}

function configureSharpTexture(tex: THREE.CanvasTexture, maxAniso: number) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
}

interface InternalSlotState {
  meta: AdSlotMeta;
  accentHex: string;
  bgStart: string;
  bgEnd: string;
  highRes: boolean;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  mat: THREE.MeshBasicMaterial;
  customSlide: AdSlideConfig | null;
}

export function buildAllAdBoards(
  params: {
    plazaGroup: THREE.Group;
    plazaColliders: ColliderShape[];
    slapGroup: THREE.Group;
    club1Group: THREE.Group;
    club2Group: THREE.Group;
  },
  maxAniso: number
): AdSystemHandles {
  const { plazaGroup, plazaColliders, slapGroup, club1Group, club2Group } = params;
  const dynamicRoots: THREE.Object3D[] = [];

  // Per-slot registry:
  // - Plaza (`plaza_1..5`) & Slap Arena (`arena_1..14`) are independent slots.
  // - Club slots (`club_wall_1..12`, `club_rail_1..8`, `club_dj_1..3`) are SHARED across BOTH Club Pulse & Club Noir!
  const slotRegistry = new Map<string, InternalSlotState>();
  const slotsList: AdSlotMeta[] = [];

  function paintSlotPlaceholder(entry: InternalSlotState) {
    if (entry.meta.isRibbon) {
      renderSlotPlaceholderRibbon(entry.canvas, entry.meta, entry.accentHex, entry.bgStart, entry.bgEnd);
    } else {
      renderSlotPlaceholderWide(entry.canvas, entry.meta, entry.accentHex, entry.bgStart, entry.bgEnd, entry.highRes);
    }
    entry.texture.needsUpdate = true;
  }

  function getOrCreateSlot(
    meta: AdSlotMeta,
    accentHex: string,
    bgStart: string,
    bgEnd: string,
    highRes = false
  ): InternalSlotState {
    const existing = slotRegistry.get(meta.slotId);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    const texture = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      fog: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const entry: InternalSlotState = {
      meta,
      accentHex,
      bgStart,
      bgEnd,
      highRes,
      canvas,
      texture,
      mat,
      customSlide: null,
    };
    paintSlotPlaceholder(entry);
    configureSharpTexture(texture, maxAniso);
    slotRegistry.set(meta.slotId, entry);
    slotsList.push(meta);
    return entry;
  }

  // Shared architectural frame / truss materials
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1b2434, roughness: 0.42, metalness: 0.68 });
  const trussSteelMat = new THREE.MeshStandardMaterial({ color: 0x2a364a, roughness: 0.48, metalness: 0.62 });
  const concretePlinthMat = new THREE.MeshStandardMaterial({ color: 0x9aa5b4, roughness: 0.85, metalness: 0.05 });
  const lampHoodMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.72 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfff4cc, fog: false, toneMapped: false });
  const accentGoldMat = new THREE.MeshBasicMaterial({ color: 0xf5b82e, fog: false, toneMapped: false });
  const accentCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false, toneMapped: false });
  const accentRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444, fog: false, toneMapped: false });
  const accentMintMat = new THREE.MeshBasicMaterial({ color: 0x34d399, fog: false, toneMapped: false });

  // Helper: Clean framed LED board (NO extra tiny number plate — big bold number is directly on the screen!)
  function createFramedBoard(cfg: {
    w: number;
    h: number;
    slotMeta: AdSlotMeta;
    accentMat: THREE.Material;
    accentHex: string;
    bgStart: string;
    bgEnd: string;
    depth?: number;
  }): THREE.Group {
    const { w, h, slotMeta, accentMat, accentHex, bgStart, bgEnd, depth = 0.24 } = cfg;
    const slot = getOrCreateSlot(slotMeta, accentHex, bgStart, bgEnd, false);
    const g = new THREE.Group();

    const housing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, h + 0.28, depth), darkSteelMat);
    housing.position.z = -depth * 0.5;
    g.add(housing);

    const trimGeo = new THREE.BoxGeometry(w + 0.36, 0.08, depth + 0.05);
    const topTrim = new THREE.Mesh(trimGeo, accentMat);
    topTrim.position.set(0, h * 0.5 + 0.14, -depth * 0.42);
    const botTrim = new THREE.Mesh(trimGeo, accentMat);
    botTrim.position.set(0, -h * 0.5 - 0.14, -depth * 0.42);
    g.add(topTrim, botTrim);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), slot.mat);
    screen.position.z = 0.025;
    g.add(screen);
    return g;
  }

  // =========================================================================
  // LOCATION 1: PLAZA OUTFIELD STADIUM SKY SCOREBOARDS (광고판 1번 ~ 5번)
  // =========================================================================
  function createStadiumSkyTower(cfg: {
    slotNum: number;
    x: number;
    z: number;
    ry: number;
    screenW: number;
    screenH: number;
    screenCenterY: number;
    subLabel: string;
    accentHex: string;
    bgStart: string;
    bgEnd: string;
    accentMat: THREE.Material;
    isHero?: boolean;
  }) {
    const { slotNum, x, z, ry, screenW, screenH, screenCenterY, subLabel, accentHex, bgStart, bgEnd, accentMat, isHero } = cfg;
    const label = `광고판 ${slotNum}번`;
    const slot = getOrCreateSlot(
      {
        slotId: `plaza_${slotNum}`,
        label,
        subLabel,
        zone: 'plaza',
        syncedAcrossClubs: false,
        isRibbon: false,
      },
      accentHex,
      bgStart,
      bgEnd,
      true // Full 2K HD resolution for Plaza skyline scoreboards
    );

    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;

    const legSpan = screenW * 0.62;
    const screenBottomY = screenCenterY - screenH * 0.5;
    const screenTopY = screenCenterY + screenH * 0.5;

    // 1) Grounded concrete base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(legSpan + 3.2, 1.3, 3.6), concretePlinthMat);
    plinth.position.y = 0.65;
    g.add(plinth);

    // 2) Twin heavy steel pylon legs rising cleanly to support the underside of the double-sided cabinet
    const pylonH = Math.max(4, screenBottomY - 0.55);
    const legGeo = new THREE.BoxGeometry(isHero ? 1.25 : 1.0, pylonH, isHero ? 1.35 : 1.1);
    [-legSpan * 0.5, legSpan * 0.5].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, trussSteelMat);
      leg.position.set(lx, 0.6 + pylonH * 0.5, 0);
      g.add(leg);
    });

    // 3) Structural truss cross-beams + X-bracing below the double-sided cabinet
    const crossCount = 4;
    for (let i = 0; i < crossCount; i++) {
      const cy = 4.2 + (i / crossCount) * Math.max(6, screenBottomY - 4.8);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(legSpan, 0.44, 0.52), trussSteelMat);
      beam.position.set(0, cy, 0);
      g.add(beam);
    }
    const braceHeight = Math.max(6, screenBottomY - 5.0);
    const diagLen = Math.hypot(legSpan, braceHeight);
    const diagAngle = Math.atan2(braceHeight, legSpan);
    [-1, 1].forEach((dir) => {
      const diag = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.25, 0.25), trussSteelMat);
      diag.position.set(0, 3.0 + braceHeight * 0.5, 0);
      diag.rotation.z = dir * diagAngle;
      g.add(diag);
    });

    // 4) Central steel cabinet housing + front & back service catwalk ledges
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.2, screenH + 1.1, 1.45), darkSteelMat);
    cabinet.position.set(0, screenCenterY, 0);
    g.add(cabinet);

    [-0.74, 0.74].forEach((cz) => {
      const catwalk = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.6, 0.24, 1.15), trussSteelMat);
      catwalk.position.set(0, screenBottomY - 0.65, cz);
      g.add(catwalk);
    });

    // 5) Full 2K glowing stadium LED screens on BOTH front (+Z) and back (-Z) sharing the exact same slot material
    const screenGeo = new THREE.PlaneGeometry(screenW, screenH);
    const frontScreen = new THREE.Mesh(screenGeo, slot.mat);
    frontScreen.position.set(0, screenCenterY, 0.76);
    g.add(frontScreen);

    const backScreen = new THREE.Mesh(screenGeo, slot.mat);
    backScreen.position.set(0, screenCenterY, -0.76);
    backScreen.rotation.y = Math.PI;
    g.add(backScreen);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.35, 0.28, 1.64), accentMat);
    topBar.position.set(0, screenTopY + 0.62, 0);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(screenW + 1.35, 0.24, 1.64), accentMat);
    botBar.position.set(0, screenBottomY - 0.55, 0);
    g.add(topBar, botBar);

    // 6) Overhead stadium floodlight banks on BOTH front and back
    const lampCount = isHero ? 6 : 4;
    const hoodGeo = new THREE.BoxGeometry(0.95, 0.48, 0.62);
    const bulbGeo = new THREE.PlaneGeometry(0.76, 0.34);
    for (let i = 0; i < lampCount; i++) {
      const t = i / (lampCount - 1) - 0.5;
      const lx = t * (screenW - 2.4);
      [-1, 1].forEach((side) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.45), trussSteelMat);
        arm.position.set(lx, screenTopY + 0.72, side * 1.18);
        g.add(arm);
        const hood = new THREE.Mesh(hoodGeo, lampHoodMat);
        hood.position.set(lx, screenTopY + 0.65, side * 1.82);
        hood.rotation.x = side * 0.42;
        g.add(hood);
        const bulb = new THREE.Mesh(bulbGeo, lampBulbMat);
        bulb.position.set(lx, screenTopY + 0.55, side * 2.02);
        bulb.rotation.y = side < 0 ? Math.PI : 0;
        bulb.rotation.x = side * 0.42;
        g.add(bulb);
      });
    }

    plazaGroup.add(g);

    const halfW = (legSpan + 3.4) * 0.5;
    plazaColliders.push({
      kind: 'box',
      minX: x - halfW,
      maxX: x + halfW,
      minZ: z - 2.2,
      maxZ: z + 2.2,
      tag: `ad-tower:${label}`,
    });
  }

  // Plaza Main Scoreboards: 광고판 1번 ~ 광고판 5번 (Left -> Right)
  createStadiumSkyTower({
    slotNum: 1,
    x: -61,
    z: -47,
    ry: 0.22,
    screenW: 18.0,
    screenH: 7.4,
    screenCenterY: 24.4,
    subLabel: '광장 대형 전광판  ·  WEST 구좌',
    accentHex: '#38bdf8',
    bgStart: '#0b1526',
    bgEnd: '#13344f',
    accentMat: accentCyanMat,
  });
  createStadiumSkyTower({
    slotNum: 2,
    x: -34,
    z: -49,
    ry: 0.11,
    screenW: 20.0,
    screenH: 8.2,
    screenCenterY: 25.4,
    subLabel: '광장 대형 전광판  ·  MID-WEST 구좌',
    accentHex: '#f5b82e',
    bgStart: '#181628',
    bgEnd: '#2e2442',
    accentMat: accentGoldMat,
  });
  createStadiumSkyTower({
    slotNum: 3,
    x: 0,
    z: -52,
    ry: 0,
    screenW: 26.0,
    screenH: 10.2,
    screenCenterY: 27.4,
    subLabel: '광장 중앙 메인 대형 전광판',
    accentHex: '#f5b82e',
    bgStart: '#0b1b34',
    bgEnd: '#173a66',
    accentMat: accentGoldMat,
    isHero: true,
  });
  createStadiumSkyTower({
    slotNum: 4,
    x: 34,
    z: -49,
    ry: -0.11,
    screenW: 20.0,
    screenH: 8.2,
    screenCenterY: 25.4,
    subLabel: '광장 대형 전광판  ·  MID-EAST 구좌',
    accentHex: '#34d399',
    bgStart: '#0c1f24',
    bgEnd: '#143c3d',
    accentMat: accentMintMat,
  });
  createStadiumSkyTower({
    slotNum: 5,
    x: 62,
    z: -44,
    ry: -0.24,
    screenW: 18.0,
    screenH: 7.4,
    screenCenterY: 24.4,
    subLabel: '광장 대형 전광판  ·  EAST 구좌',
    accentHex: '#ef4444',
    bgStart: '#230d15',
    bgEnd: '#491625',
    accentMat: accentRedMat,
  });

  // =========================================================================
  // LOCATION 2: SLAP ARENA INTERIOR (아레나 광고판 1번 ~ 14번 · 단독 진행)
  // =========================================================================
  [-12.4, -4.15, 4.15, 12.4].forEach((bx, idx) => {
    const num = idx + 1;
    const isEven = idx % 2 === 0;
    const b = createFramedBoard({
      w: 7.5,
      h: 2.35,
      slotMeta: {
        slotId: `arena_${num}`,
        label: `아레나 광고판 ${num}번`,
        subLabel: '슬랩 아레나 정면 하단 · 단독 구좌',
        zone: 'arena',
        syncedAcrossClubs: false,
        isRibbon: false,
      },
      accentMat: isEven ? accentRedMat : accentCyanMat,
      accentHex: isEven ? '#ef4444' : '#38bdf8',
      bgStart: '#140c18',
      bgEnd: '#281529',
      depth: 0.22,
    });
    b.position.set(bx, 2.55, -17.36);
    slapGroup.add(b);
  });

  [-13.3, 13.3].forEach((bx, idx) => {
    const num = 5 + idx;
    const b = createFramedBoard({
      w: 6.4,
      h: 3.2,
      slotMeta: {
        slotId: `arena_${num}`,
        label: `아레나 광고판 ${num}번`,
        subLabel: '슬랩 아레나 정면 상단 · 단독 구좌',
        zone: 'arena',
        syncedAcrossClubs: false,
        isRibbon: false,
      },
      accentMat: idx === 0 ? accentGoldMat : accentRedMat,
      accentHex: idx === 0 ? '#f5b82e' : '#ef4444',
      bgStart: '#121828',
      bgEnd: '#251a30',
      depth: 0.22,
    });
    b.position.set(bx, 6.8, -17.36);
    slapGroup.add(b);
  });

  [-10.8, 0, 10.8].forEach((bz, idx) => {
    const leftNum = 7 + idx;
    const leftB = createFramedBoard({
      w: 8.8,
      h: 2.85,
      slotMeta: {
        slotId: `arena_${leftNum}`,
        label: `아레나 광고판 ${leftNum}번`,
        subLabel: '슬랩 아레나 좌측 벽면 · 단독 구좌',
        zone: 'arena',
        syncedAcrossClubs: false,
        isRibbon: false,
      },
      accentMat: idx % 2 === 0 ? accentCyanMat : accentRedMat,
      accentHex: idx % 2 === 0 ? '#38bdf8' : '#ef4444',
      bgStart: '#0e172a',
      bgEnd: '#1e2942',
      depth: 0.22,
    });
    leftB.position.set(-17.38, 6.85, bz);
    leftB.rotation.y = Math.PI / 2;
    slapGroup.add(leftB);

    const rightNum = 10 + idx;
    const rightB = createFramedBoard({
      w: 8.8,
      h: 2.85,
      slotMeta: {
        slotId: `arena_${rightNum}`,
        label: `아레나 광고판 ${rightNum}번`,
        subLabel: '슬랩 아레나 우측 벽면 · 단독 구좌',
        zone: 'arena',
        syncedAcrossClubs: false,
        isRibbon: false,
      },
      accentMat: idx % 2 === 0 ? accentRedMat : accentCyanMat,
      accentHex: idx % 2 === 0 ? '#ef4444' : '#38bdf8',
      bgStart: '#1c1020',
      bgEnd: '#2e1830',
      depth: 0.22,
    });
    rightB.position.set(17.38, 6.85, bz);
    rightB.rotation.y = -Math.PI / 2;
    slapGroup.add(rightB);
  });

  // 아레나 13번: Championship Stage Front Apron Sponsor Strip
  const arenaStageSlot = getOrCreateSlot(
    {
      slotId: 'arena_13',
      label: '아레나 광고판 13번',
      subLabel: '무대 전면 띠배너',
      zone: 'arena',
      syncedAcrossClubs: false,
      isRibbon: true,
    },
    '#38bdf8',
    '#0f172a',
    '#1e3a5f',
    false
  );
  const stageApron = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.46), arenaStageSlot.mat);
  stageApron.position.set(0, 0.31, 0.74);
  slapGroup.add(stageApron);

  [-5.24, 5.24].forEach((sx) => {
    const sideApron = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.44), arenaStageSlot.mat);
    sideApron.position.set(sx, 0.31, -2.5);
    sideApron.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    slapGroup.add(sideApron);
  });

  // 아레나 14번: Center Slap Podium Front Sponsor Plate
  const arenaPodiumSlot = getOrCreateSlot(
    {
      slotId: 'arena_14',
      label: '아레나 14번',
      subLabel: '경기 테이블 전면',
      zone: 'arena',
      syncedAcrossClubs: false,
      isRibbon: false,
    },
    '#ef4444',
    '#220c14',
    '#4a1626',
    false
  );
  const podiumPlateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.76, 0.06), darkSteelMat);
  podiumPlateFrame.position.set(0, 1.08, -2.5 + 0.96);
  slapGroup.add(podiumPlateFrame);
  const podiumPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.66), arenaPodiumSlot.mat);
  podiumPlate.position.set(0, 1.08, -2.5 + 1.005);
  slapGroup.add(podiumPlate);

  // =========================================================================
  // LOCATION 3: CLUB PULSE & CLUB NOIR (2개 클럽 동시 송출 · 번호별 1:1 연동!)
  //   - 클럽 2층 벽면 1번 ~ 12번 (`club_wall_1` .. `club_wall_12`)
  //   - 클럽 2층 난간 1번 ~ 8번  (`club_rail_1` .. `club_rail_8`)
  //   - 클럽 DJ 메인 1번 ~ 3번   (`club_dj_1` .. `club_dj_3`)
  // =========================================================================
  const makeClubWallMeta = (num: number): AdSlotMeta => ({
    slotId: `club_wall_${num}`,
    label: `클럽 2층 벽면 ${num}번`,
    subLabel: '클럽 펄스 · 누아르 2개 클럽 동시 송출',
    zone: 'club_wall',
    syncedAcrossClubs: true,
    isRibbon: false,
  });

  const makeClubRailMeta = (num: number): AdSlotMeta => ({
    slotId: `club_rail_${num}`,
    label: `클럽 2층 난간 ${num}번`,
    subLabel: '양 클럽 동시 송출',
    zone: 'club_rail',
    syncedAcrossClubs: true,
    isRibbon: true,
  });

  const makeClubDjMeta = (num: number): AdSlotMeta => ({
    slotId: `club_dj_${num}`,
    label: `클럽 DJ 메인 ${num}번`,
    subLabel: '양 클럽 동시 송출',
    zone: 'club_dj',
    syncedAcrossClubs: true,
    isRibbon: num === 2,
  });

  // --- CLUB 1 (CLUB PULSE) ---
  const pulseRailConfigs: Array<{ num: number; w: number; x: number; z: number; ry: number; accentMat: THREE.Material; accentHex: string }> = [
    { num: 1, w: 10.6, x: -20.92, z: -12, ry: Math.PI / 2, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 2, w: 10.6, x: -20.92, z: 0, ry: Math.PI / 2, accentMat: accentCyanMat, accentHex: '#38bdf8' },
    { num: 3, w: 10.6, x: -20.92, z: 12, ry: Math.PI / 2, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 4, w: 14.0, x: -8.6, z: 21.92, ry: Math.PI, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 5, w: 14.0, x: 8.6, z: 21.92, ry: Math.PI, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 6, w: 10.6, x: 20.92, z: 12, ry: -Math.PI / 2, accentMat: accentCyanMat, accentHex: '#38bdf8' },
    { num: 7, w: 10.6, x: 20.92, z: 0, ry: -Math.PI / 2, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 8, w: 10.6, x: 20.92, z: -12, ry: -Math.PI / 2, accentMat: accentCyanMat, accentHex: '#38bdf8' },
  ];
  pulseRailConfigs.forEach((rc) => {
    const rb = createFramedBoard({
      w: rc.w,
      h: 0.78,
      slotMeta: makeClubRailMeta(rc.num),
      accentMat: rc.accentMat,
      accentHex: rc.accentHex,
      bgStart: '#121029',
      bgEnd: '#1f254a',
      depth: 0.16,
    });
    rb.position.set(rc.x, FLOOR2_Y - 0.1, rc.z);
    rb.rotation.y = rc.ry;
    club1Group.add(rb);
  });

  const pulseWallConfigs: Array<{ num: number; w: number; x: number; z: number; ry: number }> = [
    { num: 1, w: 8.2, x: -35.38, z: -15, ry: Math.PI / 2 },
    { num: 2, w: 8.2, x: -35.38, z: -3, ry: Math.PI / 2 },
    { num: 3, w: 8.2, x: -35.38, z: 9, ry: Math.PI / 2 },
    { num: 4, w: 8.2, x: -35.38, z: 21, ry: Math.PI / 2 },
    { num: 5, w: 8.6, x: -21, z: 35.38, ry: Math.PI },
    { num: 6, w: 8.6, x: -7, z: 35.38, ry: Math.PI },
    { num: 7, w: 8.6, x: 7, z: 35.38, ry: Math.PI },
    { num: 8, w: 8.6, x: 21, z: 35.38, ry: Math.PI },
    { num: 9, w: 8.2, x: 35.38, z: 21, ry: -Math.PI / 2 },
    { num: 10, w: 8.2, x: 35.38, z: 9, ry: -Math.PI / 2 },
    { num: 11, w: 8.2, x: 35.38, z: -3, ry: -Math.PI / 2 },
    { num: 12, w: 8.2, x: 35.38, z: -15, ry: -Math.PI / 2 },
  ];
  pulseWallConfigs.forEach((wc) => {
    const isEven = wc.num % 2 === 0;
    const wb = createFramedBoard({
      w: wc.w,
      h: 2.85,
      slotMeta: makeClubWallMeta(wc.num),
      accentMat: isEven ? accentCyanMat : accentMintMat,
      accentHex: isEven ? '#38bdf8' : '#34d399',
      bgStart: '#14122b',
      bgEnd: '#231e46',
      depth: 0.22,
    });
    wb.position.set(wc.x, 9.6, wc.z);
    wb.rotation.y = wc.ry;
    club1Group.add(wb);
  });

  const djWingLeft = createFramedBoard({
    w: 11.4,
    h: 3.7,
    slotMeta: makeClubDjMeta(1),
    accentMat: accentCyanMat,
    accentHex: '#38bdf8',
    bgStart: '#101830',
    bgEnd: '#1c2c54',
    depth: 0.24,
  });
  djWingLeft.position.set(-23.5, 9.4, -35.35);
  club1Group.add(djWingLeft);

  const djTopPulse = createFramedBoard({
    w: 22.0,
    h: 2.2,
    slotMeta: makeClubDjMeta(2),
    accentMat: accentMintMat,
    accentHex: '#34d399',
    bgStart: '#0f1f2c',
    bgEnd: '#193b47',
    depth: 0.24,
  });
  djTopPulse.position.set(0, 14.3, -35.35);
  club1Group.add(djTopPulse);

  const djWingRight = createFramedBoard({
    w: 11.4,
    h: 3.7,
    slotMeta: makeClubDjMeta(3),
    accentMat: accentGoldMat,
    accentHex: '#f5b82e',
    bgStart: '#1f1826',
    bgEnd: '#382542',
    depth: 0.24,
  });
  djWingRight.position.set(23.5, 9.4, -35.35);
  club1Group.add(djWingRight);

  // --- CLUB 2 (CLUB NOIR · 360° LOUNGE) ---
  // Uses the EXACT SAME `club_rail_1..8`, `club_wall_1..12`, `club_dj_1..3` slotIds -> automatic 2-club simultaneous sync!
  const noirRailConfigs: Array<{ num: number; w: number; x: number; z: number; ry: number; accentMat: THREE.Material; accentHex: string }> = [
    { num: 1, w: 12.4, x: -21.92, z: -12.2, ry: Math.PI / 2, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 2, w: 12.4, x: -21.92, z: 12.2, ry: Math.PI / 2, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 3, w: 14.5, x: -10.5, z: 21.92, ry: Math.PI, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 4, w: 14.5, x: 10.5, z: 21.92, ry: Math.PI, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 5, w: 12.4, x: 21.92, z: 12.2, ry: -Math.PI / 2, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 6, w: 12.4, x: 21.92, z: -12.2, ry: -Math.PI / 2, accentMat: accentMintMat, accentHex: '#34d399' },
    { num: 7, w: 14.5, x: 10.5, z: -21.92, ry: 0, accentMat: accentGoldMat, accentHex: '#f5b82e' },
    { num: 8, w: 14.5, x: -10.5, z: -21.92, ry: 0, accentMat: accentMintMat, accentHex: '#34d399' },
  ];
  noirRailConfigs.forEach((rc) => {
    const rb = createFramedBoard({
      w: rc.w,
      h: 0.78,
      slotMeta: makeClubRailMeta(rc.num),
      accentMat: rc.accentMat,
      accentHex: rc.accentHex,
      bgStart: '#121029',
      bgEnd: '#1f254a',
      depth: 0.16,
    });
    rb.position.set(rc.x, FLOOR2_Y - 0.1, rc.z);
    rb.rotation.y = rc.ry;
    club2Group.add(rb);
  });

  const noirWallConfigs: Array<{ num: number; x: number; z: number; ry: number }> = [
    { num: 1, x: -35.38, z: -20, ry: Math.PI / 2 },
    { num: 2, x: -35.38, z: 0, ry: Math.PI / 2 },
    { num: 3, x: -35.38, z: 20, ry: Math.PI / 2 },
    { num: 4, x: -20, z: 35.38, ry: Math.PI },
    { num: 5, x: 0, z: 35.38, ry: Math.PI },
    { num: 6, x: 20, z: 35.38, ry: Math.PI },
    { num: 7, x: 35.38, z: 20, ry: -Math.PI / 2 },
    { num: 8, x: 35.38, z: 0, ry: -Math.PI / 2 },
    { num: 9, x: 35.38, z: -20, ry: -Math.PI / 2 },
    { num: 10, x: 20, z: -35.38, ry: 0 },
    { num: 11, x: 0, z: -35.38, ry: 0 },
    { num: 12, x: -20, z: -35.38, ry: 0 },
  ];
  noirWallConfigs.forEach((wc) => {
    const isEven = wc.num % 2 === 0;
    const wb = createFramedBoard({
      w: 10.4,
      h: 2.9,
      slotMeta: makeClubWallMeta(wc.num),
      accentMat: isEven ? accentMintMat : accentGoldMat,
      accentHex: isEven ? '#34d399' : '#f5b82e',
      bgStart: '#14122b',
      bgEnd: '#231e46',
      depth: 0.22,
    });
    wb.position.set(wc.x, 9.6, wc.z);
    wb.rotation.y = wc.ry;
    club2Group.add(wb);
  });

  const djCrown2 = new THREE.Group();
  djCrown2.position.set(0, 13.75, 0);
  const crownSides: Array<{ cx: number; cz: number; ry: number; djNum: number }> = [
    { cx: 0, cz: 6.25, ry: 0, djNum: 2 },
    { cx: 0, cz: -6.25, ry: Math.PI, djNum: 2 },
    { cx: 6.25, cz: 0, ry: Math.PI / 2, djNum: 3 },
    { cx: -6.25, cz: 0, ry: -Math.PI / 2, djNum: 1 },
  ];
  crownSides.forEach(({ cx, cz, ry, djNum }) => {
    const face = createFramedBoard({
      w: 12.2,
      h: 1.55,
      slotMeta: makeClubDjMeta(djNum),
      accentMat: accentGoldMat,
      accentHex: '#f5b82e',
      bgStart: '#0f1f2c',
      bgEnd: '#193b47',
      depth: 0.16,
    });
    face.position.set(cx, 0, cz);
    face.rotation.y = ry;
    djCrown2.add(face);
  });
  club2Group.add(djCrown2);
  dynamicRoots.push(djCrown2);

  // Assign a real advertiser creative (text, photo, poster, or photo+text) to a specific slot ID
  // Passing `null` restores the giant numbered placeholder on that board.
  const setSlotAd = (slotId: string, slide: AdSlideConfig | null) => {
    const entry = slotRegistry.get(slotId);
    if (!entry) return;

    if (!slide) {
      entry.customSlide = null;
      paintSlotPlaceholder(entry);
      return;
    }

    const nextSlide = { ...slide };
    entry.customSlide = nextSlide;

    const paintCustom = (img: HTMLImageElement | null) => {
      if (entry.meta.isRibbon) {
        renderRibbonAdCanvas(entry.canvas, nextSlide, img);
      } else {
        renderWideAdCanvas(entry.canvas, nextSlide, img);
      }
      entry.texture.needsUpdate = true;
    };

    paintCustom(null);
    if (nextSlide.imageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (entry.customSlide?.id !== nextSlide.id || entry.customSlide?.imageUrl !== nextSlide.imageUrl) return;
        paintCustom(img);
      };
      img.src = nextSlide.imageUrl;
    }
  };

  // Batch update all slots if needed later
  const updateAdCampaigns = (slides: AdSlideConfig[]) => {
    if (!Array.isArray(slides) || slides.length === 0) return;
    let idx = 0;
    for (const slotId of slotRegistry.keys()) {
      setSlotAd(slotId, slides[idx % slides.length]);
      idx++;
    }
  };

  const updateAdBoards = (_elapsedSec: number, dt: number) => {
    djCrown2.rotation.y -= dt * 0.28;
  };

  return {
    dynamicRoots,
    slots: slotsList,
    updateAdBoards,
    updateAdCampaigns,
    setSlotAd,
  };
}
