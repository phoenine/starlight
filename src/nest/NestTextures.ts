import * as THREE from 'three';

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface NestTextureLibrary {
  wood: TexturePair;
  stone: TexturePair;
  stoneBlock: TexturePair;
  plaster: TexturePair;
  fabric: TexturePair;
  linen: TexturePair;
  blanket: TexturePair;
  roundRug: TexturePair;
  rectRug: TexturePair;
  cushionTop: TexturePair;
  terracotta: TexturePair;
  lantern: THREE.CanvasTexture;
  leaf: THREE.CanvasTexture;
  porcelain: THREE.CanvasTexture;
  bookSpine: THREE.CanvasTexture;
  journal: THREE.CanvasTexture;
  painting: THREE.CanvasTexture;
  woodFloor: TexturePair;
}

/** Deterministic PRNG so procedural textures look identical across reloads. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  { repeatX = 1, repeatY = 1, srgb = true }: { repeatX?: number; repeatY?: number; srgb?: boolean } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-key neutral wood grain so multiplying by material.color gives warm oak or dark walnut. */
function buildWoodPair(): TexturePair {
  const rand = mulberry32(101);
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#ede8e0';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Broad warm tonal bands
  for (let i = 0; i < 42; i++) {
    const y = rand() * 512;
    const h = 6 + rand() * 24;
    const shade = Math.round(218 + rand() * 32);
    ctx.fillStyle = `rgb(${shade},${shade - 3},${shade - 7})`;
    ctx.fillRect(0, y, 512, h);
  }

  // Flowing wood fibers + matching bump grooves
  for (let i = 0; i < 180; i++) {
    const y = (i / 180) * 512 + (rand() - 0.5) * 3;
    const amp = 2 + rand() * 7;
    const freq = 0.012 + rand() * 0.014;
    const phase = rand() * Math.PI * 2;
    const dark = Math.round(165 + rand() * 55);
    const bump = Math.round(92 + rand() * 56);

    ctx.strokeStyle = `rgba(${dark},${dark - 6},${dark - 12},0.34)`;
    ctx.lineWidth = 0.8 + rand() * 1.6;
    bctx.strokeStyle = `rgba(${bump},${bump},${bump},0.45)`;
    bctx.lineWidth = ctx.lineWidth;

    ctx.beginPath();
    bctx.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const py = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) {
        ctx.moveTo(x, py);
        bctx.moveTo(x, py);
      } else {
        ctx.lineTo(x, py);
        bctx.lineTo(x, py);
      }
    }
    ctx.stroke();
    bctx.stroke();
  }

  // Two subtle wood knots
  for (let k = 0; k < 2; k++) {
    const kx = 90 + rand() * 330;
    const ky = 90 + rand() * 330;
    for (let r = 24; r >= 4; r -= 4) {
      ctx.strokeStyle = `rgba(145,132,118,${0.12 + (24 - r) * 0.012})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 1.8, r * 0.65, 0.05, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Fine speckled Sky sandstone/limestone grain (no block seams — ideal for tabletops & stone furniture). */
function buildStonePair(): TexturePair {
  const rand = mulberry32(202);
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#ece9e3';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, 512, 512);

  // Soft cloudy mineral mottling
  for (let i = 0; i < 140; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 52;
    const v = Math.round(215 + rand() * 34);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${v},${v - 2},${v - 5},0.22)`);
    g.addColorStop(1, 'rgba(235,232,226,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const bv = Math.round(105 + rand() * 48);
    const bg = bctx.createRadialGradient(x, y, 2, x, y, r);
    bg.addColorStop(0, `rgba(${bv},${bv},${bv},0.28)`);
    bg.addColorStop(1, 'rgba(130,130,130,0)');
    bctx.fillStyle = bg;
    bctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral flecks & shallow stone pores
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 2.4;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(155,148,140,0.22)' : 'rgba(255,253,248,0.28)';
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = dark ? 'rgba(85,85,85,0.38)' : 'rgba(170,170,170,0.32)';
    bctx.fillRect(x, y, s, s);
  }

  return {
    map: finishTexture(c, { repeatX: 2, repeatY: 2, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 2, repeatY: 2, srgb: false }),
  };
}

/** Carved sandstone masonry blocks for fireplace surround, wainscoting, and plinth. */
function buildStoneBlockPair(): TexturePair {
  const rand = mulberry32(303);
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#e7e2da';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, 512, 512);

  const rows = 4;
  const cols = 2;
  const rowH = 512 / rows;
  const colW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset;
      const y = r * rowH;
      const v = Math.round(224 + rand() * 22);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
      ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Subtle stone highlight on upper bevel
      ctx.fillStyle = 'rgba(255,252,246,0.35)';
      ctx.fillRect(x + 4, y + 4, colW - 8, 4);

      // Mortar seam
      ctx.strokeStyle = 'rgba(135,126,116,0.48)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);

      bctx.strokeStyle = 'rgba(42,42,42,0.85)';
      bctx.lineWidth = 5;
      bctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
  }

  // Subtle surface speckles
  for (let i = 0; i < 1200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(155,146,136,0.18)' : 'rgba(255,254,250,0.22)';
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = rand() > 0.5 ? 'rgba(95,95,95,0.32)' : 'rgba(165,165,165,0.26)';
    bctx.fillRect(x, y, 2, 2);
  }

  return {
    map: finishTexture(c, { repeatX: 2, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 2, repeatY: 1, srgb: false }),
  };
}

/** Soft warm hand-troweled lime plaster for Nest interior walls. */
function buildPlasterPair(): TexturePair {
  const rand = mulberry32(404);
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#f3eee6';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 26 + rand() * 68;
    const ry = 14 + rand() * 34;
    const rot = (rand() - 0.5) * 0.6;
    const v = Math.round(230 + rand() * 20);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.18)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const bv = Math.round(112 + rand() * 36);
    bctx.save();
    bctx.translate(x, y);
    bctx.rotate(rot);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bctx.beginPath();
    bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }

  return {
    map: finishTexture(c, { repeatX: 2.5, repeatY: 1.5, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 2.5, repeatY: 1.5, srgb: false }),
  };
}

/** Cozy cross-woven bouclé / upholstery textile (neutral-bright so any tint multiplies cleanly). */
function buildFabricPair(): TexturePair {
  const rand = mulberry32(505);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#ededeb';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7e7e7e';
  bctx.fillRect(0, 0, 256, 256);

  // Interlaced warp & weft yarn threads
  const step = 4;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const alt = ((x / step) + (y / step)) % 2 === 0;
      const jitter = Math.round((rand() - 0.5) * 14);
      const v = (alt ? 242 : 216) + jitter;
      ctx.fillStyle = `rgb(${v},${v},${v - 2})`;
      ctx.fillRect(x, y, step - 1, step - 1);

      const bv = (alt ? 162 : 98) + jitter;
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, step - 1, step - 1);
    }
  }

  return {
    map: finishTexture(c, { repeatX: 4, repeatY: 4, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 4, repeatY: 4, srgb: false }),
  };
}

/** Quilted soft cream linen for mattresses and pillows. */
function buildLinenPair(): TexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#f5f1ea';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, 256, 256);

  // Subtle woven lines
  ctx.strokeStyle = 'rgba(205,196,184,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  // Delicate diamond quilting stitch
  const d = 32;
  ctx.strokeStyle = 'rgba(182,172,158,0.34)';
  ctx.lineWidth = 1.5;
  bctx.strokeStyle = 'rgba(58,58,58,0.6)';
  bctx.lineWidth = 2;
  for (let x = -256; x <= 512; x += d) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 256, 256);
    ctx.moveTo(x + 256, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x + 256, 256);
    bctx.moveTo(x + 256, 0);
    bctx.lineTo(x, 256);
    bctx.stroke();
  }

  return {
    map: finishTexture(c, { repeatX: 2, repeatY: 3, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 2, repeatY: 3, srgb: false }),
  };
}

/** Knitted throw blanket with decorative cream woven stripe bands (tintable). */
function buildBlanketPair(): TexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#e4e2df';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, 256, 256);

  // Subtle knit ribs
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(140,136,132,0.16)';
    ctx.fillRect(0, y, 256, 3);
    bctx.fillStyle = y % 12 === 0 ? '#a8a8a8' : '#646464';
    bctx.fillRect(0, y, 256, 3);
  }

  // Woven decorative hem stripes near foot & top of blanket
  for (const sy of [34, 46, 206, 218]) {
    ctx.fillStyle = 'rgba(255,252,245,0.72)';
    ctx.fillRect(0, sy, 256, 6);
    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(0, sy, 256, 6);
  }
  // Diamond chevron motif between stripes
  ctx.strokeStyle = 'rgba(255,250,240,0.62)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 16) {
    ctx.moveTo(x, 212);
    ctx.lineTo(x + 8, 202);
    ctx.lineTo(x + 16, 212);
  }
  ctx.stroke();

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Ornate radial Sky starlight circular rug tapestry (neutral-bright base so tinting dyes cleanly). */
function buildRoundRugPair(): TexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#dddad5';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Subtle radial weave rings
  for (let r = 248; r > 6; r -= 5) {
    ctx.strokeStyle = r % 10 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(130,126,122,0.16)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    bctx.strokeStyle = r % 10 === 0 ? '#a8a8a8' : '#646464';
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.arc(cx, cy, r, 0, Math.PI * 2);
    bctx.stroke();
  }

  // Outer woven scalloped border band
  ctx.strokeStyle = 'rgba(255,252,242,0.78)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120,115,110,0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0, Math.PI * 2);
  ctx.stroke();

  // Inner bright cream medallion
  ctx.fillStyle = 'rgba(255,252,246,0.52)';
  ctx.beginPath();
  ctx.arc(cx, cy, 152, 0, Math.PI * 2);
  ctx.fill();

  // 12-petal geometric star rosette
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,242,0.85)' : 'rgba(155,150,145,0.34)';
    ctx.beginPath();
    ctx.moveTo(0, -144);
    ctx.lineTo(18, -76);
    ctx.lineTo(0, -34);
    ctx.lineTo(-18, -76);
    ctx.closePath();
    ctx.fill();

    // Small diamond around outer border
    ctx.fillStyle = 'rgba(255,252,242,0.82)';
    ctx.beginPath();
    ctx.moveTo(0, -212);
    ctx.lineTo(9, -198);
    ctx.lineTo(0, -184);
    ctx.lineTo(-9, -198);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Center 4-point Sky star
  ctx.fillStyle = '#fffef8';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rad = i % 2 === 0 ? 48 : 16;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Hand-loomed geometric diamond tapestry for rectangular rugs (tintable). */
function buildRectRugPair(): TexturePair {
  const [c, ctx] = makeCanvas(512, 384);
  const [bc, bctx] = makeCanvas(512, 384);

  ctx.fillStyle = '#dad7d2';
  ctx.fillRect(0, 0, 512, 384);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 384);

  // Horizontal woven loom texture
  for (let y = 0; y < 384; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(130,126,120,0.14)';
    ctx.fillRect(0, y, 512, 2);
    bctx.fillStyle = y % 8 === 0 ? '#a2a2a2' : '#646464';
    bctx.fillRect(0, y, 512, 2);
  }

  // Soft cream inner field
  ctx.fillStyle = 'rgba(255,253,248,0.44)';
  ctx.fillRect(36, 30, 440, 324);

  // Woven end stripes
  for (const sx of [20, 48, 456, 484]) {
    ctx.fillStyle = 'rgba(255,252,244,0.82)';
    ctx.fillRect(sx, 20, 8, 344);
  }

  // Geometric diamond trellis in center
  ctx.strokeStyle = 'rgba(255,252,244,0.76)';
  ctx.lineWidth = 4;
  const cols = 4;
  const rows = 3;
  const cellW = 368 / cols;
  const cellH = 292 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const mx = 72 + col * cellW + cellW * 0.5;
      const my = 46 + r * cellH + cellH * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx, my - cellH * 0.42);
      ctx.lineTo(mx + cellW * 0.42, my);
      ctx.lineTo(mx, my + cellH * 0.42);
      ctx.lineTo(mx - cellW * 0.42, my);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,252,244,0.65)';
      ctx.beginPath();
      ctx.arc(mx, my, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Stitched pleated star pattern for floor cushion top cap (tintable). */
function buildCushionTopPair(): TexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#e5e2dd';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, 256, 256);

  // Radial tuft pleats
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(120,115,108,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 124, cy + Math.sin(a) * 124);
    ctx.stroke();

    bctx.strokeStyle = 'rgba(42,42,42,0.72)';
    bctx.lineWidth = 4;
    bctx.beginPath();
    bctx.moveTo(cx, cy);
    bctx.lineTo(cx + Math.cos(a) * 124, cy + Math.sin(a) * 124);
    bctx.stroke();
  }

  // Embroidered golden-white ring
  ctx.strokeStyle = 'rgba(255,252,242,0.78)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Speckled stoneware / terracotta ceramic glaze for plant pots (tintable). */
function buildTerracottaPair(): TexturePair {
  const rand = mulberry32(606);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#e6e2dc';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, 256, 256);

  // Wheel-thrown horizontal pottery rings
  for (let y = 0; y < 256; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(130,122,114,0.12)';
    ctx.fillRect(0, y, 256, 2);
    bctx.fillStyle = y % 10 === 0 ? '#9c9c9c' : '#6e6e6e';
    bctx.fillRect(0, y, 256, 2);
  }
  // Decorative carved band around upper third
  ctx.strokeStyle = 'rgba(255,252,245,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 16) {
    ctx.moveTo(x, 76);
    ctx.lineTo(x + 8, 66);
    ctx.lineTo(x + 16, 76);
  }
  ctx.stroke();

  for (let i = 0; i < 650; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(125,116,108,0.22)' : 'rgba(255,253,248,0.26)';
    ctx.fillRect(x, y, 2, 2);
  }

  return {
    map: finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/** Warm rice-paper & delicate golden lattice lantern shade texture. */
function buildLanternMap(): THREE.CanvasTexture {
  const rand = mulberry32(707);
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#fff3cf');
  grad.addColorStop(0.5, '#ffe7ad');
  grad.addColorStop(1, '#ffd98d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle paper fibers
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 28, y + (rand() - 0.5) * 28);
    ctx.stroke();
  }

  // Delicate lattice ribs
  ctx.strokeStyle = 'rgba(186,138,76,0.38)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (const y of [48, 128, 208]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Veined botanical leaf texture for potted plants. */
function buildLeafMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#82c79a');
  grad.addColorStop(0.55, '#5ca379');
  grad.addColorStop(1, '#3f7b59');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Center vein & side ribs
  ctx.strokeStyle = 'rgba(218,248,215,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 128);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  for (let y = 16; y < 118; y += 16) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(14, y - 14);
    ctx.moveTo(64, y);
    ctx.lineTo(114, y - 14);
    ctx.stroke();
  }

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Glazed ivory porcelain with golden Sky filigree band for tea sets. */
function buildPorcelainMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f8f4ec';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#e7c375';
  ctx.fillRect(0, 114, 256, 10);
  ctx.fillStyle = '#6e8ec4';
  ctx.fillRect(0, 126, 256, 5);

  for (let x = 16; x < 256; x += 32) {
    ctx.fillStyle = '#e7c375';
    ctx.beginPath();
    ctx.moveTo(x, 88);
    ctx.lineTo(x + 7, 98);
    ctx.lineTo(x, 108);
    ctx.lineTo(x - 7, 98);
    ctx.closePath();
    ctx.fill();
  }

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Gilded leather book spine texture (tintable per book!). */
function buildBookSpineMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#e4e0d8';
  ctx.fillRect(0, 0, 128, 256);

  // Spine shading at edges
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(60,50,40,0.28)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(60,50,40,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Gold stamped bands
  ctx.fillStyle = 'rgba(255,232,168,0.85)';
  ctx.fillRect(8, 38, 112, 8);
  ctx.fillRect(8, 52, 112, 4);
  ctx.fillRect(8, 204, 112, 8);
  ctx.fillRect(8, 192, 112, 4);

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Open traveler journal pages for the study desk. */
function buildJournalMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 192);
  ctx.fillStyle = '#f6eedc';
  ctx.fillRect(0, 0, 256, 192);

  // Center crease shadow
  const crease = ctx.createLinearGradient(116, 0, 140, 0);
  crease.addColorStop(0, 'rgba(130,108,82,0)');
  crease.addColorStop(0.5, 'rgba(110,88,64,0.38)');
  crease.addColorStop(1, 'rgba(130,108,82,0)');
  ctx.fillStyle = crease;
  ctx.fillRect(116, 0, 24, 192);

  // Handwritten lines & star sketch
  ctx.strokeStyle = 'rgba(128,104,78,0.45)';
  ctx.lineWidth = 2;
  for (let y = 30; y < 166; y += 15) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(106, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(186,134,62,0.72)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(190, 96, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(190, 56);
  ctx.lineTo(198, 88);
  ctx.lineTo(230, 96);
  ctx.lineTo(198, 104);
  ctx.lineTo(190, 136);
  ctx.lineTo(182, 104);
  ctx.lineTo(150, 96);
  ctx.lineTo(182, 88);
  ctx.closePath();
  ctx.stroke();

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Rich atmospheric twilight Sky painting for wall_painting. */
function buildPaintingMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(384, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#182454');
  grad.addColorStop(0.46, '#6e4e7c');
  grad.addColorStop(0.8, '#f0a477');
  grad.addColorStop(1, '#2b2546');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 384, 256);

  // Radiant sunset halo & moon/sun
  const halo = ctx.createRadialGradient(258, 92, 10, 258, 92, 92);
  halo.addColorStop(0, 'rgba(255,246,214,0.95)');
  halo.addColorStop(0.35, 'rgba(255,220,160,0.45)');
  halo.addColorStop(1, 'rgba(255,190,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(150, 0, 220, 200);

  ctx.fillStyle = '#fff5d4';
  ctx.beginPath();
  ctx.arc(258, 92, 26, 0, Math.PI * 2);
  ctx.fill();

  // Warm sunset clouds
  ctx.fillStyle = 'rgba(255,228,198,0.44)';
  ctx.beginPath();
  ctx.ellipse(120, 168, 102, 24, 0, 0, Math.PI * 2);
  ctx.ellipse(276, 178, 94, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mountain & floating temple silhouette
  ctx.fillStyle = '#241f3e';
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(0, 208);
  ctx.lineTo(76, 162);
  ctx.lineTo(164, 208);
  ctx.lineTo(254, 166);
  ctx.lineTo(384, 206);
  ctx.lineTo(384, 256);
  ctx.closePath();
  ctx.fill();

  // Stars & golden inner canvas passe-partout frame
  ctx.fillStyle = '#fff9df';
  for (const [sx, sy, r] of [[48, 38, 2.5], [116, 28, 2], [184, 62, 2.8], [328, 36, 2.2], [86, 84, 1.8], [312, 78, 1.8]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,232,175,0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 368, 240);

  return finishTexture(c, { repeatX: 1, repeatY: 1, srgb: true });
}

/** Honey-oak parquet plank floor + matching seam/grain bump map. */
function buildWoodFloorPair(): TexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#c89b6e';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#8a8a8a';
  bctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const tones = ['#c79668', '#bc8a5e', '#d1a276', '#b78559', '#ca996b', '#be8e62'];
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 128;
    for (let col = -1; col < 3; col++) {
      const x = col * 256 + offset;
      ctx.fillStyle = tones[(row * 3 + col + 5) % tones.length];
      ctx.fillRect(x, y, 256, plankH);

      ctx.strokeStyle = 'rgba(92, 58, 34, 0.16)';
      ctx.lineWidth = 1.5;
      bctx.strokeStyle = 'rgba(110, 110, 110, 0.45)';
      bctx.lineWidth = 1.4;
      for (let g = 0; g < 6; g++) {
        const gy = y + 8 + g * 9 + ((col + row) % 3);
        ctx.beginPath();
        ctx.moveTo(x + 4, gy);
        ctx.bezierCurveTo(x + 85, gy + 2.5, x + 170, gy - 2.5, x + 252, gy);
        ctx.stroke();

        bctx.beginPath();
        bctx.moveTo(x + 4, gy);
        bctx.bezierCurveTo(x + 85, gy + 2.5, x + 170, gy - 2.5, x + 252, gy);
        bctx.stroke();
      }

      ctx.strokeStyle = 'rgba(72, 46, 28, 0.36)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, 255, plankH - 1);

      bctx.strokeStyle = '#303030';
      bctx.lineWidth = 2.5;
      bctx.strokeRect(x + 0.5, y + 0.5, 255, plankH - 1);
    }
  }

  return {
    map: finishTexture(c, { repeatX: 4.5, repeatY: 3.6, srgb: true }),
    bumpMap: finishTexture(bc, { repeatX: 4.5, repeatY: 3.6, srgb: false }),
  };
}

let cachedLibrary: NestTextureLibrary | null = null;

export function getNestTextures(): NestTextureLibrary | null {
  if (typeof document === 'undefined') return null;
  if (!cachedLibrary) {
    cachedLibrary = {
      wood: buildWoodPair(),
      stone: buildStonePair(),
      stoneBlock: buildStoneBlockPair(),
      plaster: buildPlasterPair(),
      fabric: buildFabricPair(),
      linen: buildLinenPair(),
      blanket: buildBlanketPair(),
      roundRug: buildRoundRugPair(),
      rectRug: buildRectRugPair(),
      cushionTop: buildCushionTopPair(),
      terracotta: buildTerracottaPair(),
      lantern: buildLanternMap(),
      leaf: buildLeafMap(),
      porcelain: buildPorcelainMap(),
      bookSpine: buildBookSpineMap(),
      journal: buildJournalMap(),
      painting: buildPaintingMap(),
      woodFloor: buildWoodFloorPair(),
    };
  }
  return cachedLibrary;
}
