import * as THREE from 'three';

const patCache: Record<string, THREE.CanvasTexture> = {};

export function createFloorTex(
  type:
    | 'ac_grass'
    | 'ac_cobble'
    | 'seoul_grass'
    | 'seoul_cobble'
    | 'tokyo_grass'
    | 'tokyo_cobble'
    | 'zermatt_snow'
    | 'zermatt_cobble'
    | 'club_wood'
    | 'club_terrazzo'
    | 'garage'
    | 'shop',
  rep = 20,
  maxAniso = 8
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  if (type === 'ac_grass') {
    // Iconic Animal Crossing lush emerald meadow grass with vivid rounded triangles & daisy specks
    ctx.fillStyle = '#4ec946';
    ctx.fillRect(0, 0, 512, 512);
    const triCols = ['#3db536', '#65e04f', '#36a832'];
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * 64 + ((r % 2) * 32) + 16;
        const cy = r * 64 + 28;
        ctx.fillStyle = triCols[(r * 3 + col * 5) % triCols.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 16);
        ctx.quadraticCurveTo(cx + 18, cy + 12, cx + 14, cy + 16);
        ctx.quadraticCurveTo(cx, cy + 20, cx - 14, cy + 16);
        ctx.quadraticCurveTo(cx - 18, cy + 12, cx, cy - 16);
        ctx.fill();
      }
    }
    // Crisp bright clover / daisy dots
    ctx.fillStyle = 'rgba(255, 254, 210, 0.58)';
    for (let i = 0; i < 20; i++) {
      const x = (i * 97 + 23) % 500 + 6;
      const y = (i * 139 + 41) % 500 + 6;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'seoul_grass') {
    // Crisp Namsan & Hangang Park spring grass dusted with fallen pink cherry blossom petals!
    ctx.fillStyle = '#5ac96a';
    ctx.fillRect(0, 0, 512, 512);
    const triCols = ['#48b85a', '#6ed67c', '#43a856'];
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * 64 + ((r % 2) * 32) + 16;
        const cy = r * 64 + 28;
        ctx.fillStyle = triCols[(r * 3 + col * 5) % triCols.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 15);
        ctx.quadraticCurveTo(cx + 17, cy + 11, cx + 13, cy + 15);
        ctx.quadraticCurveTo(cx, cy + 19, cx - 13, cy + 15);
        ctx.quadraticCurveTo(cx - 17, cy + 11, cx, cy - 15);
        ctx.fill();
      }
    }
    // Soft scattered cherry blossom petals
    const petals = ['rgba(255, 182, 206, 0.85)', 'rgba(255, 218, 232, 0.9)', 'rgba(255, 240, 175, 0.65)'];
    for (let i = 0; i < 34; i++) {
      const x = (i * 89 + 19) % 496 + 8;
      const y = (i * 131 + 37) % 496 + 8;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((i * 1.1) % Math.PI);
      ctx.fillStyle = petals[i % petals.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (type === 'ac_cobble') {
    // Sunny golden-terracotta rounded Animal Crossing town plaza bricks
    ctx.fillStyle = '#d4a159';
    ctx.fillRect(0, 0, 512, 512);
    const stones = ['#ffeaad', '#ffd782', '#ffe099', '#f7c56e', '#fff0bf'];
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const x = col * 64 + off + 4;
        const y = r * 64 + 4;
        ctx.fillStyle = stones[(r * 7 + col * 11 + 20) % stones.length];
        ctx.beginPath();
        ctx.roundRect(x, y, 56, 56, 14);
        ctx.fill();
        ctx.strokeStyle = 'rgba(153, 98, 42, 0.36)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  } else if (type === 'seoul_cobble') {
    // Elegant Gwanghwamun / Cheonggyecheon warm silver-cream Korean granite flagstone paving
    ctx.fillStyle = '#b9c0c9';
    ctx.fillRect(0, 0, 512, 512);
    const granite = ['#eceff2', '#e2e7ed', '#f3f1eb', '#d9dfe7', '#eae6dc'];
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 48;
      for (let col = -1; col < 6; col++) {
        const x = col * 96 + off + 4;
        const y = r * 64 + 4;
        ctx.fillStyle = granite[(r * 5 + col * 7 + 30) % granite.length];
        ctx.beginPath();
        ctx.roundRect(x, y, 88, 56, 8);
        ctx.fill();
        ctx.strokeStyle = 'rgba(84, 96, 112, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // Subtle granite mineral specks
    ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
    for (let i = 0; i < 90; i++) {
      ctx.fillRect((i * 73) % 508, (i * 113) % 508, 2.5, 2.5);
    }
  } else if (type === 'tokyo_grass') {
    // Serene Tokyo Yoyogi / Ueno Park moss-green turf dusted with vivid sakura petals & autumn momiji flecks
    ctx.fillStyle = '#47b068';
    ctx.fillRect(0, 0, 512, 512);
    const triCols = ['#3c9b5b', '#5cc47b', '#358d52'];
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * 64 + ((r % 2) * 32) + 16;
        const cy = r * 64 + 28;
        ctx.fillStyle = triCols[(r * 3 + col * 5) % triCols.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 15);
        ctx.quadraticCurveTo(cx + 16, cy + 11, cx + 12, cy + 15);
        ctx.quadraticCurveTo(cx, cy + 19, cx - 12, cy + 15);
        ctx.quadraticCurveTo(cx - 16, cy + 11, cx, cy - 15);
        ctx.fill();
      }
    }
    const petals = ['rgba(255, 192, 214, 0.92)', 'rgba(255, 224, 236, 0.92)', 'rgba(239, 68, 68, 0.62)'];
    for (let i = 0; i < 42; i++) {
      const x = (i * 83 + 15) % 496 + 8;
      const y = (i * 127 + 29) % 496 + 8;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((i * 0.95) % Math.PI);
      ctx.fillStyle = petals[i % petals.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.4, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (type === 'tokyo_cobble') {
    // Sleek Tokyo Asakusa / Shibuya modern slate-and-sandstone pedestrian walkway tiles
    ctx.fillStyle = '#9aa3b0';
    ctx.fillRect(0, 0, 512, 512);
    const tiles = ['#e5e7eb', '#d6dae2', '#eceae4', '#cfd5df', '#f1ece5'];
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const x = col * 64 + off + 3;
        const y = r * 64 + 3;
        ctx.fillStyle = tiles[(r * 7 + col * 5 + 24) % tiles.length];
        ctx.beginPath();
        ctx.roundRect(x, y, 58, 58, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.34)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // Subtle crimson-gold accent strip along one band for urban Tokyo plaza feel
    ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
    ctx.fillRect(0, 248, 512, 16);
  } else if (type === 'zermatt_snow') {
    // Soft sunlit Swiss Alps powder snowfield with glacier-blue drift contours and sparkling snow crystals
    ctx.fillStyle = '#eff6ff';
    ctx.fillRect(0, 0, 512, 512);
    const driftCols = ['#e2eefb', '#f8fbff', '#d8e8f8'];
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * 64 + ((r % 2) * 32) + 18;
        const cy = r * 64 + 30;
        ctx.fillStyle = driftCols[(r * 3 + col * 5) % driftCols.length];
        ctx.beginPath();
        ctx.ellipse(cx, cy, 28, 13, ((r + col) % 3 - 1) * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Crisp sunlit snow crystal glints
    for (let i = 0; i < 60; i++) {
      const x = (i * 89 + 17) % 500 + 6;
      const y = (i * 137 + 31) % 500 + 6;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.96)' : 'rgba(147, 197, 253, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, i % 4 === 0 ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'zermatt_cobble') {
    // Cozy Swiss Zermatt Bahnhofstrasse alpine stone cobbles dusted with fresh white snow in the seams
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(0, 0, 512, 512);
    const stones = ['#cbd5e1', '#d6dde8', '#bfc9d6', '#e2e8f0', '#c7d2df'];
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const x = col * 64 + off + 5;
        const y = r * 64 + 5;
        ctx.fillStyle = stones[(r * 7 + col * 11 + 18) % stones.length];
        ctx.beginPath();
        ctx.roundRect(x, y, 54, 54, 12);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Snow-dusted top corner highlight on select stones
        if ((r + col) % 3 === 0) {
          ctx.fillStyle = 'rgba(248, 251, 255, 0.65)';
          ctx.beginPath();
          ctx.ellipse(x + 18, y + 14, 14, 7, -0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (type === 'club_wood') {
    // Cozy stylized dark walnut herringbone/plank club floor with warm pastel bounce
    ctx.fillStyle = '#2d2836';
    ctx.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 16; r++) {
      const off = (r % 2) * 64;
      for (let col = -1; col < 5; col++) {
        const v = (r * 13 + col * 7) % 14;
        ctx.fillStyle = `rgb(${46 + v}, ${40 + v}, ${58 + v})`;
        ctx.beginPath();
        ctx.roundRect(col * 128 + off + 3, r * 32 + 3, 122, 26, 6);
        ctx.fill();
      }
    }
  } else if (type === 'club_terrazzo') {
    // Starlight teal terrazzo marble with warm gold & mint flecks
    ctx.fillStyle = '#203338';
    ctx.fillRect(0, 0, 512, 512);
    const flecks = ['#ffd88a', '#7be0c3', '#ff9ec2', '#f7f2e4', '#50727a'];
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = flecks[i % flecks.length];
      ctx.globalAlpha = 0.42;
      const x = (i * 83 + 17) % 512;
      const y = (i * 137 + 29) % 512;
      const r = 5 + (i % 10);
      ctx.beginPath();
      ctx.roundRect(x, y, r * 1.4, r, 4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (type === 'garage') {
    // Playful cream & pastel mint toy-workshop checkered tile
    ctx.fillStyle = '#f3efe4';
    ctx.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#f6f2e7' : '#d6ede3';
        ctx.fillRect(col * 64, r * 64, 64, 64);
      }
    }
  } else {
    // Cozy warm honey hardwood floor for Able-style Style Boutique
    ctx.fillStyle = '#d9b587';
    ctx.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 12; r++) {
      const off = (r % 2) * 84;
      for (let col = -1; col < 4; col++) {
        const shade = ((r * 7 + col * 11) % 3) * 8;
        ctx.fillStyle = `rgb(${216 - shade}, ${178 - shade}, ${130 - shade})`;
        ctx.beginPath();
        ctx.roundRect(col * 170 + off + 3, r * 42 + 3, 164, 36, 6);
        ctx.fill();
      }
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = maxAniso;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function getPatternTex(type: string, maxAniso = 8): THREE.CanvasTexture {
  if (patCache[type]) return patCache[type];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (type === 'leopard') {
    ctx.fillStyle = '#e6b162';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 40; i++) {
      const x = ((i * 59) % 240) + 8;
      const y = ((i * 97) % 240) + 8;
      const r = 9 + (i % 7);
      ctx.fillStyle = '#402614';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c47f35';
      ctx.beginPath();
      ctx.arc(x + 2, y + 1, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'zebra') {
    ctx.fillStyle = '#faf6ee';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#25262e';
    for (let y = 0; y < 256; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(128, y + 18, 256, y);
      ctx.lineTo(256, y + 13);
      ctx.quadraticCurveTo(128, y + 31, 0, y + 13);
      ctx.fill();
    }
  } else if (type === 'galaxy') {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#221c47');
    g.addColorStop(0.5, '#7e4cc9');
    g.addColorStop(1, '#f26ea9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#fff9e6';
    for (let i = 0; i < 65; i++) {
      ctx.beginPath();
      ctx.arc((i * 73) % 256, (i * 131) % 256, (i % 3) + 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'flame') {
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, '#ffe066');
    g.addColorStop(0.4, '#ff6b35');
    g.addColorStop(0.75, '#9d4edd');
    g.addColorStop(1, '#262238');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  } else if (type === 'holo') {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#6ff7df');
    g.addColorStop(0.35, '#b68ef5');
    g.addColorStop(0.7, '#ff94cc');
    g.addColorStop(1, '#ffe878');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  } else if (type === 'neon_camo') {
    ctx.fillStyle = '#2a3444';
    ctx.fillRect(0, 0, 256, 256);
    const cols = ['#5ce1a6', '#ff7aa8', '#69c2ff', '#ffe066'];
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.roundRect((i * 67) % 230, (i * 89) % 230, 34 + (i % 24), 22 + (i % 18), 12);
      ctx.fill();
    }
  } else if (type === 'cyber_grid') {
    ctx.fillStyle = '#1b2234';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#5ef2d6';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.fillStyle = '#ff7eb6';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.arc(((i * 64) % 256) + 16, ((i * 96) % 256) + 16, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'rainbow_wave') {
    const stripes = ['#ff7d99', '#ffb26b', '#ffe678', '#7ce09b', '#76c7ff', '#b28dff'];
    for (let y = 0; y < 256; y += 22) {
      ctx.fillStyle = stripes[(y / 22) % stripes.length];
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + 18, 170, y - 18, 256, y);
      ctx.lineTo(256, y + 26);
      ctx.bezierCurveTo(170, y + 8, 85, y + 44, 0, y + 26);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'gold_baroque') {
    ctx.fillStyle = '#2c2520';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#f5cb6e';
    ctx.lineWidth = 5;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * 64 + 32;
        const cy = r * 64 + 32;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffe599';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.fillStyle = '#f5efe4';
    ctx.fillRect(0, 0, 256, 256);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.colorSpace = THREE.SRGBColorSpace;
  patCache[type] = t;
  return t;
}

export function createSignMesh(
  w: number,
  h: number,
  title: string,
  sub: string,
  acc = '#45b87b',
  bg = '#fff9ec',
  maxAniso = 8
): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 300;
  const ctx = c.getContext('2d')!;
  // Rounded wooden-framed Animal Crossing signboard
  ctx.fillStyle = '#8b6040';
  ctx.beginPath();
  ctx.roundRect(0, 0, 1024, 300, 44);
  ctx.fill();

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(18, 18, 988, 264, 32);
  ctx.fill();

  ctx.strokeStyle = acc;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(30, 30, 964, 240, 24);
  ctx.stroke();

  const isDarkBg = bg.toLowerCase().startsWith('#1') || bg.toLowerCase().startsWith('#0') || bg.toLowerCase().startsWith('#2');
  ctx.fillStyle = isDarkBg ? '#fff9ec' : '#4a3625';
  ctx.font = 'bold 78px "Nunito", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 138);

  ctx.fillStyle = acc;
  ctx.font = 'bold 40px "Nunito", "Noto Sans KR", sans-serif';
  ctx.fillText(sub, 512, 218);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true })
  );
}

let contactShadowTex: THREE.CanvasTexture | null = null;
export function getContactShadowTex(): THREE.CanvasTexture {
  if (contactShadowTex) return contactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(38, 32, 24, 0.42)');
  grad.addColorStop(0.55, 'rgba(38, 32, 24, 0.22)');
  grad.addColorStop(1, 'rgba(38, 32, 24, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  contactShadowTex = t;
  return t;
}
