import * as THREE from 'three';
import {
  AccessoryId,
  CapeId,
  DyeColors,
  HairId,
  MaskId,
  OutfitId,
} from '../types/wardrobe';
import {
  CapeShaderUniforms,
  createCapeMaterial,
  createGlowMaterial,
  createSkyMaterial,
} from '../shaders/skyShaders';

export interface CapeBuildResult {
  group: THREE.Group;
  uniformsList: CapeShaderUniforms[];
}

export interface OutfitBuildResult {
  torsoGroup: THREE.Group;
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
}

/**
 * Generates a contoured, draped low-poly cape mesh with collar at y = 0 and hem near y = -length.
 * Leaves a clean V-shaped front opening so the character's chest heart-light & tunic remain visible.
 */
function createDrapeCapeGeometry(opts: {
  length: number;
  topRadius: number;
  bottomRadius: number;
  frontGapRad: number;
  hemProfile?: (u: number) => number; // u in [0, 1] across cape span (0.5 = center back)
  backExtend?: number;
  flarePower?: number;
}): THREE.BufferGeometry {
  const segX = 32;
  const segY = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const startAngle = opts.frontGapRad * 0.5;
  const spanAngle = Math.PI * 2 - opts.frontGapRad;
  const flarePow = opts.flarePower ?? 0.85;
  const backExtend = opts.backExtend ?? 0.12;

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = collar, 1 = hem
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0 = front-right, 0.5 = center back, 1 = front-left
      // Front edge curves slightly open as it drapes down
      const vFrontOpen = v * 0.18;
      const angle = startAngle + vFrontOpen + u * (spanAngle - vFrontOpen * 2);

      // Center back is at u = 0.5 (cos = -1, sin = 0 when angle = PI)
      const backWeight = Math.sin(u * Math.PI); // 1 at back, 0 at front edges
      const hemMod = opts.hemProfile ? opts.hemProfile(u) : 0;

      // Smooth shoulder curve then flared drape
      const shoulderCurve = Math.pow(v, flarePow);
      const radius =
        THREE.MathUtils.lerp(opts.topRadius, opts.bottomRadius, shoulderCurve) +
        backWeight * v * 0.08 +
        Math.sin(u * Math.PI * 6) * 0.014 * v; // gentle cloth pleats

      const localLength = opts.length * (0.86 + backWeight * backExtend) + hemMod;
      const y = -v * localLength;

      // angle = 0 -> +Z (front), angle = PI -> -Z (back)
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius - backWeight * v * 0.06;

      positions.push(x, y, z);
      uvs.push(u, 1 - v);
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the glowing 4-point diamond star Winged Light emblem contoured precisely onto the back of any cape.
 */
function createWingStarEmblem(
  opts: {
    length: number;
    topRadius: number;
    bottomRadius: number;
    backExtend?: number;
    flarePower?: number;
  },
  glowColor: string
): THREE.Group {
  const group = new THREE.Group();
  const glowMat = createGlowMaterial(glowColor, 1.9);

  const flarePow = opts.flarePower ?? 0.85;
  const backExtend = opts.backExtend ?? 0.12;
  const backLen = opts.length * (0.86 + backExtend);

  // Sample exact back-center surface point at normalized height v in [0, 1]
  const surfaceAt = (v: number) => {
    const r = THREE.MathUtils.lerp(opts.topRadius, opts.bottomRadius, Math.pow(v, flarePow)) + v * 0.08;
    const y = -v * backLen;
    const z = -(r + v * 0.06) - 0.024; // sit cleanly outside cape surface
    return { y, z };
  };

  // Compute slope angle so flat stars sit flush against the draped cape back
  const pTop = surfaceAt(0.35);
  const pBot = surfaceAt(0.75);
  const slopeAngle = Math.atan2(pBot.z - pTop.z, pTop.y - pBot.y);

  const makeStar = (size: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, size);
    shape.lineTo(size * 0.28, size * 0.28);
    shape.lineTo(size, 0);
    shape.lineTo(size * 0.28, -size * 0.28);
    shape.lineTo(0, -size);
    shape.lineTo(-size * 0.28, -size * 0.28);
    shape.lineTo(-size, 0);
    shape.lineTo(-size * 0.28, size * 0.28);
    shape.closePath();
    return new THREE.Mesh(new THREE.ShapeGeometry(shape), glowMat);
  };

  // Central Winged Light star + ascending/descending tier pips along the back spine
  const placements: [number, number, number][] = [
    [0, 0.52, 0.095],      // Central main star
    [0, 0.36, 0.036],      // Upper pip
    [0, 0.67, 0.042],      // Lower pip 1
    [0, 0.77, 0.028],      // Lower pip 2
    [-0.105, 0.52, 0.028], // Left wing pip
    [0.105, 0.52, 0.028],  // Right wing pip
  ];

  for (const [x, v, size] of placements) {
    const { y, z } = surfaceAt(v);
    const star = makeStar(size);
    star.position.set(x, y, z + Math.abs(x) * 0.14);
    star.rotation.y = Math.PI;
    star.rotation.x = -slopeAngle;
    group.add(star);
  }

  return group;
}

/**
 * Creates a glowing trim ribbon tracing the lower hem of a cape.
 */
function createCapeTrimRibbon(
  opts: {
    length: number;
    topRadius: number;
    bottomRadius: number;
    frontGapRad: number;
    hemProfile?: (u: number) => number;
    backExtend?: number;
  },
  trimColor: string
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  const segX = 36;
  const startAngle = opts.frontGapRad * 0.5 + 0.18;
  const spanAngle = Math.PI * 2 - opts.frontGapRad - 0.36;
  const backExtend = opts.backExtend ?? 0.12;

  for (let i = 0; i <= segX; i++) {
    const u = i / segX;
    const angle = startAngle + u * spanAngle;
    const backWeight = Math.sin(u * Math.PI);
    const hemMod = opts.hemProfile ? opts.hemProfile(u) : 0;
    const radius = opts.bottomRadius + backWeight * 0.08 + Math.sin(u * Math.PI * 6) * 0.014;
    const localLength = opts.length * (0.86 + backWeight * backExtend) + hemMod;
    pts.push(
      new THREE.Vector3(
        Math.sin(angle) * radius,
        -localLength,
        Math.cos(angle) * radius - backWeight * 0.06
      )
    );
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, 48, 0.013, 6, false);
  const trimMat = createGlowMaterial(trimColor, 1.35);
  return new THREE.Mesh(tubeGeo, trimMat);
}

// ═══════════════════════════════════════════════════════════════
// CAPES (6 Iconic Sky Styles)
// ═══════════════════════════════════════════════════════════════

export function buildCape(id: CapeId, dyes: DyeColors): CapeBuildResult {
  const group = new THREE.Group();
  const uniformsList: CapeShaderUniforms[] = [];

  if (id === 'none') {
    return { group, uniformsList };
  }

  const isStarry = id === 'starlight';
  const mainMat = createCapeMaterial({
    color: dyes.capePrimary,
    rimColor: dyes.capeTrim,
    trimColor: dyes.capeTrim,
    transparent: isStarry,
    opacity: isStarry ? 0.82 : 1.0,
    starry: isStarry,
    windStrength: id === 'butterfly' || id === 'starlight' ? 1.3 : 1.0,
  });
  uniformsList.push(mainMat.userData.capeUniforms as CapeShaderUniforms);

  const collarMat = createSkyMaterial({
    color: dyes.capePrimary,
    rimColor: dyes.capeTrim,
    rimStrength: 0.55,
    roughness: 0.55,
  });
  const trimGlowMat = createGlowMaterial(dyes.capeTrim, 1.45);

  // Sculpted shoulder collar
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.195, 0.048, 12, 28, Math.PI * 1.65),
    collarMat
  );
  collar.rotation.x = Math.PI * 0.5;
  collar.rotation.z = -Math.PI * 0.325;
  collar.position.set(0, -0.02, 0.01);
  collar.castShadow = true;
  group.add(collar);

  // Front golden clasp gem
  const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), trimGlowMat);
  clasp.position.set(0, -0.05, 0.19);
  clasp.scale.set(0.85, 1.25, 0.5);
  group.add(clasp);

  let capeOpts: Parameters<typeof createDrapeCapeGeometry>[0];

  switch (id) {
    case 'classic':
      capeOpts = {
        length: 0.82,
        topRadius: 0.21,
        bottomRadius: 0.54,
        frontGapRad: 0.82,
        backExtend: 0.14,
      };
      break;

    case 'white-gold':
      capeOpts = {
        length: 0.90,
        topRadius: 0.22,
        bottomRadius: 0.62,
        frontGapRad: 0.72,
        backExtend: 0.18,
        hemProfile: (u) => Math.sin(u * Math.PI * 10) * 0.035,
      };
      break;

    case 'butterfly':
      capeOpts = {
        length: 0.84,
        topRadius: 0.20,
        bottomRadius: 0.66,
        frontGapRad: 0.95,
        backExtend: 0.04,
        hemProfile: (u) => {
          // Deep cleft at center back (u=0.5), sweeping wingtips at u=0.28 and u=0.72
          const distCenter = Math.abs(u - 0.5);
          const cleft = -Math.exp(-Math.pow(distCenter / 0.09, 2)) * 0.24;
          const wingPeak =
            Math.exp(-Math.pow((distCenter - 0.22) / 0.12, 2)) * 0.14;
          return cleft + wingPeak;
        },
      };
      break;

    case 'bat':
      capeOpts = {
        length: 0.88,
        topRadius: 0.21,
        bottomRadius: 0.64,
        frontGapRad: 0.88,
        backExtend: 0.16,
        hemProfile: (u) => {
          // Sharp gothic bat-wing scallops
          const teeth = Math.abs(((u * 6) % 1) - 0.5) * 2;
          return (1 - teeth) * 0.14 - 0.05;
        },
      };
      break;

    case 'sakura':
      capeOpts = {
        length: 0.78,
        topRadius: 0.21,
        bottomRadius: 0.58,
        frontGapRad: 0.78,
        backExtend: 0.10,
        hemProfile: (u) => Math.sin(u * Math.PI * 7) * 0.055,
      };
      break;

    case 'starlight':
      capeOpts = {
        length: 0.96,
        topRadius: 0.21,
        bottomRadius: 0.65,
        frontGapRad: 0.75,
        backExtend: 0.24,
        hemProfile: (u) => Math.sin(u * Math.PI * 5) * 0.03,
      };
      break;
  }

  const mainMesh = new THREE.Mesh(createDrapeCapeGeometry(capeOpts), mainMat);
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  // Decorative hem trim ribbon
  const trimRibbon = createCapeTrimRibbon(capeOpts, dyes.capeTrim);
  group.add(trimRibbon);

  // Extra layered details for signature capes
  if (id === 'sakura' || id === 'white-gold') {
    const upperLayerMat = createCapeMaterial({
      color: id === 'sakura' ? '#ffdbe6' : dyes.capePrimary,
      rimColor: dyes.capeTrim,
      trimColor: dyes.capeTrim,
      windStrength: 0.75,
    });
    uniformsList.push(upperLayerMat.userData.capeUniforms as CapeShaderUniforms);
    const upperLayer = new THREE.Mesh(
      createDrapeCapeGeometry({
        length: 0.36,
        topRadius: 0.22,
        bottomRadius: 0.44,
        frontGapRad: 0.88,
        backExtend: 0.12,
        hemProfile: (u) => Math.sin(u * Math.PI * 8) * 0.04,
      }),
      upperLayerMat
    );
    upperLayer.position.y = 0.01;
    group.add(upperLayer);
  }

  if (id === 'bat') {
    // High dramatic standing collar angled cleanly behind the neck without clipping hair/mask
    const highCollarGeo = new THREE.CylinderGeometry(0.30, 0.22, 0.20, 16, 1, true, Math.PI * 0.42, Math.PI * 1.16);
    const highCollar = new THREE.Mesh(highCollarGeo, collarMat);
    highCollar.position.set(0, 0.07, -0.06);
    highCollar.rotation.y = Math.PI;
    highCollar.rotation.x = -0.18;
    group.add(highCollar);
  }

  if (id === 'butterfly') {
    // Upper small translucent butterfly wing accents
    const accentWingMat = createSkyMaterial({
      color: dyes.capeTrim,
      rimColor: '#ffffff',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    for (const dir of [-1, 1]) {
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.bezierCurveTo(dir * 0.25, 0.18, dir * 0.48, 0.02, dir * 0.36, -0.25);
      wingShape.bezierCurveTo(dir * 0.22, -0.34, dir * 0.06, -0.18, 0, -0.12);
      const wing = new THREE.Mesh(new THREE.ShapeGeometry(wingShape), accentWingMat);
      wing.position.set(dir * 0.06, -0.12, -0.26);
      wing.rotation.y = -dir * 0.42;
      wing.rotation.x = 0.12;
      group.add(wing);
    }
  }

  // Winged Light star emblem contoured onto the outer back of the cape
  group.add(createWingStarEmblem(capeOpts, dyes.capeTrim));

  return { group, uniformsList };
}

// ═══════════════════════════════════════════════════════════════
// HAIRSTYLES (7 Iconic Sky Styles)
// ═══════════════════════════════════════════════════════════════

export function buildHair(id: HairId, dyes: DyeColors): THREE.Group {
  const group = new THREE.Group();
  const hairMat = createSkyMaterial({
    color: '#f2eee7',
    rimColor: dyes.lightAccent,
    rimStrength: 0.35,
    roughness: 0.72,
  });
  const darkTieMat = createSkyMaterial({
    color: dyes.capeTrim,
    rimColor: '#ffffff',
    roughness: 0.4,
    metalness: 0.25,
  });

  // Sculpted hair cap tilted backward so the front face stays 100% unobstructed for masks
  // while the back of the head is fully covered down to the nape.
  const addBaseCap = (scaleY = 1.0, colorMat = hairMat) => {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.218, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.72),
      colorMat
    );
    cap.position.set(0, 0.015, -0.032);
    cap.rotation.x = -0.44;
    cap.scale.set(1.03, scaleY, 1.04);
    cap.castShadow = true;
    group.add(cap);
  };

  switch (id) {
    case 'mushroom': {
      // Classic Sky "平菇头" plush rounded bob (tilted slightly back to frame the mask cleanly)
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.246, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.68),
        hairMat
      );
      dome.position.set(0, 0.03, -0.03);
      dome.rotation.x = -0.32;
      dome.scale.set(1.04, 0.96, 1.05);
      dome.castShadow = true;
      group.add(dome);

      // Soft lower bob volume rim framing back & sides
      const bobRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.21, 0.048, 12, 26, Math.PI * 1.45),
        hairMat
      );
      bobRing.rotation.x = Math.PI * 0.5;
      bobRing.rotation.z = Math.PI * 0.78;
      bobRing.position.set(0, -0.025, -0.025);
      group.add(bobRing);

      // Front parted fringe tuft high on forehead
      for (const side of [-1, 1]) {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.13, 10), hairMat);
        bang.position.set(side * 0.072, 0.13, 0.175);
        bang.rotation.z = side * 0.38;
        bang.rotation.x = 0.25;
        group.add(bang);
      }
      break;
    }

    case 'white-bird': {
      // Iconic "白鸟" swept twin wing-plume hairstyle
      addBaseCap(1.02);

      // Swept side wings
      for (const side of [-1, 1]) {
        const wing1 = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.34, 12), hairMat);
        wing1.position.set(side * 0.25, 0.09, -0.04);
        wing1.rotation.z = -side * 1.15;
        wing1.rotation.y = side * 0.35;
        wing1.scale.set(0.65, 1, 1.15);
        wing1.castShadow = true;
        group.add(wing1);

        const wing2 = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.26, 10), hairMat);
        wing2.position.set(side * 0.23, 0.01, -0.09);
        wing2.rotation.z = -side * 1.38;
        wing2.rotation.y = side * 0.45;
        wing2.scale.set(0.6, 1, 1.0);
        group.add(wing2);

        // Soft cheek framing strand
        const strand = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.18, 8), hairMat);
        strand.position.set(side * 0.165, -0.03, 0.105);
        strand.rotation.z = side * 0.22;
        strand.rotation.x = 0.12;
        group.add(strand);
      }

      // Swept back feather crest (tucked gracefully downward)
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 10), hairMat);
      crest.position.set(0, 0.06, -0.20);
      crest.rotation.x = -2.25;
      crest.scale.set(1.15, 1.0, 0.65);
      group.add(crest);

      // Forehead center lock
      const centerBang = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.11, 8), hairMat);
      centerBang.position.set(0, 0.135, 0.19);
      centerBang.rotation.x = 0.35;
      group.add(centerBang);
      break;
    }

    case 'dragon-bone': {
      // Iconic "龙骨" sharp high swept ponytail
      addBaseCap(0.98);

      // Sleek headband
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.018, 8, 28), darkTieMat);
      band.rotation.x = Math.PI * 0.44;
      band.position.set(0, 0.095, 0.01);
      group.add(band);

      // High ponytail tie
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 16), darkTieMat);
      tie.position.set(0, 0.22, -0.15);
      tie.rotation.x = 0.7;
      group.add(tie);

      // Dramatic multi-spike flowing high ponytail
      const mainTail = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.62, 12), hairMat);
      mainTail.position.set(0, 0.06, -0.34);
      mainTail.rotation.x = -2.35;
      mainTail.scale.set(0.85, 1.0, 0.72);
      mainTail.castShadow = true;
      group.add(mainTail);

      for (const side of [-1, 1]) {
        const subTail = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.44, 10), hairMat);
        subTail.position.set(side * 0.085, 0.13, -0.30);
        subTail.rotation.x = -2.18;
        subTail.rotation.z = side * 0.28;
        group.add(subTail);

        // Cool angled side bangs (staying clear of tall collars)
        const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 8), hairMat);
        sideLock.position.set(side * 0.175, 0.04, 0.09);
        sideLock.rotation.z = side * 0.18;
        sideLock.rotation.x = 0.08;
        group.add(sideLock);
      }

      // Sharp swept top crest
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.20, 8), hairMat);
      spike.position.set(0.03, 0.17, 0.14);
      spike.rotation.x = 0.85;
      spike.rotation.z = -0.35;
      group.add(spike);
      break;
    }

    case 'twin-buns': {
      // Cute symmetrical twin buns
      addBaseCap(1.0);
      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 16), hairMat);
        bun.position.set(side * 0.215, 0.185, -0.03);
        bun.castShadow = true;
        group.add(bun);

        const bunRing = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.015, 8, 18), darkTieMat);
        bunRing.position.set(side * 0.17, 0.155, -0.02);
        bunRing.rotation.y = side * 0.85;
        bunRing.rotation.x = 0.45;
        group.add(bunRing);

        // Cute ribbon streamers hanging from buns
        const ribbon = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.16, 6), darkTieMat);
        ribbon.position.set(side * 0.22, 0.05, -0.07);
        ribbon.rotation.z = side * 0.18;
        ribbon.rotation.x = -0.15;
        group.add(ribbon);
      }

      // Soft airy bangs
      for (let i = -2; i <= 2; i++) {
        const b = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.11, 8), hairMat);
        b.position.set(i * 0.048, 0.09, 0.195 - Math.abs(i) * 0.018);
        b.rotation.x = 0.25;
        b.rotation.z = -i * 0.12;
        group.add(b);
      }
      break;
    }

    case 'bamboo-hat': {
      // Classic Sky "隐士斗笠" (Ruoli woven bamboo hat)
      addBaseCap(0.95);
      const hatMat = createSkyMaterial({
        color: '#d4b483',
        rimColor: '#ffe7b3',
        rimStrength: 0.35,
        roughness: 0.78,
        flatShading: true,
      });
      const hatRimMat = createSkyMaterial({
        color: '#7d5a38',
        rimColor: '#ffd999',
        roughness: 0.7,
      });

      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.27, 22, 1, true), hatMat);
      cone.material.side = THREE.DoubleSide;
      cone.position.set(0, 0.23, -0.01);
      cone.castShadow = true;
      group.add(cone);

      const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), hatRimMat);
      topCap.position.set(0, 0.35, -0.01);
      topCap.scale.set(1, 0.55, 1);
      group.add(topCap);

      const brimRing = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.016, 8, 32), hatRimMat);
      brimRing.rotation.x = Math.PI * 0.5;
      brimRing.position.set(0, 0.098, -0.01);
      group.add(brimRing);

      // Trailing slim back silk ribbons
      const ribbonMat = createSkyMaterial({
        color: dyes.capeTrim,
        rimColor: '#ffffff',
        side: THREE.DoubleSide,
      });
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.36), ribbonMat);
        rib.position.set(side * 0.12, -0.10, -0.24);
        rib.rotation.x = 0.22;
        rib.rotation.z = side * 0.16;
        group.add(rib);
      }
      break;
    }

    case 'long-flow': {
      // Graceful shoulder-and-back flowing hair
      addBaseCap(1.02);

      // Sweeping back sheet of hair
      const backHair = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.28, 0.54, 16, 4, true, Math.PI * 0.3, Math.PI * 1.4),
        hairMat
      );
      backHair.material.side = THREE.DoubleSide;
      backHair.position.set(0, -0.22, -0.05);
      backHair.rotation.y = Math.PI;
      backHair.rotation.x = 0.14;
      backHair.castShadow = true;
      group.add(backHair);

      // Side locks framing face
      for (const side of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.36, 10), hairMat);
        lock.position.set(side * 0.185, -0.12, 0.08);
        lock.rotation.x = Math.PI;
        lock.rotation.z = side * 0.12;
        group.add(lock);
      }

      // Soft parted bangs
      for (const side of [-1, 1]) {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.15, 8), hairMat);
        bang.position.set(side * 0.075, 0.09, 0.19);
        bang.rotation.z = side * 0.45;
        bang.rotation.x = 0.25;
        group.add(bang);
      }
      break;
    }

    case 'fluffy-hood': {
      // Cozy winter hood with cute little ears & pom-poms
      const hoodMat = createSkyMaterial({
        color: '#ebe4db',
        rimColor: dyes.lightAccent,
        rimStrength: 0.42,
        roughness: 0.85,
      });
      const furMat = createSkyMaterial({
        color: '#ffffff',
        rimColor: '#fff5e6',
        roughness: 0.92,
      });

      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.265, 22, 18), hoodMat);
      hood.position.set(0, 0.02, -0.03);
      hood.scale.set(1.04, 1.04, 1.02);
      hood.castShadow = true;
      group.add(hood);

      // Fluffy face-framing fur trim ring
      const furTrim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.048, 12, 24), furMat);
      furTrim.position.set(0, 0.0, 0.11);
      group.add(furTrim);

      // Cute rounded ears & pom-poms
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 10), hoodMat);
        ear.position.set(side * 0.16, 0.26, -0.02);
        ear.rotation.z = -side * 0.36;
        group.add(ear);

        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), furMat);
        pom.position.set(side * 0.17, -0.22, 0.13);
        group.add(pom);
      }
      break;
    }
  }

  return group;
}

// ═══════════════════════════════════════════════════════════════
// MASKS (6 Iconic Sky Styles)
// ═══════════════════════════════════════════════════════════════

export function buildMask(id: MaskId, dyes: DyeColors, fittedFace = false): THREE.Group {
  const group = new THREE.Group();
  const eyeGlowMat = createGlowMaterial(dyes.lightAccent, 2.0);

  // Helper for curved faceplate shell hugging the front of the head cleanly in front of the hair cap
  const createFaceShell = (mat: THREE.Material, radius = 0.216, scaleY = 1.0) => {
    const geo = new THREE.SphereGeometry(
      radius,
      24,
      18,
      -Math.PI * 0.36,
      Math.PI * 0.72,
      Math.PI * 0.22,
      Math.PI * 0.58
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = Math.PI * 0.5;
    mesh.position.set(0, 0, 0.012);
    mesh.scale.set(0.96, scaleY, 0.96);
    return mesh;
  };

  // Helper for signature Sky luminous eyes
  const addEyes = (sizeX = 0.032, sizeY = 0.022, y = 0.012, spread = 0.072, z = 0.212) => {
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), eyeGlowMat);
      eye.scale.set(sizeX, sizeY, 0.012);
      eye.position.set(side * spread, y, z);
      eye.rotation.y = side * 0.28;
      group.add(eye);
    }
  };

  switch (id) {
    case 'classic-white': {
      const mat = createSkyMaterial({
        color: '#f2ede4',
        rimColor: '#fff6de',
        roughness: 0.45,
      });
      group.add(createFaceShell(mat));
      addEyes(0.034, 0.021, 0.015, 0.072, 0.214);
      break;
    }

    case 'black-face': {
      const mat = createSkyMaterial({
        color: '#171822',
        rimColor: dyes.lightAccent,
        rimStrength: 0.22,
        roughness: 0.52,
      });
      group.add(createFaceShell(mat, 0.218));
      addEyes(0.036, 0.022, 0.015, 0.074, 0.216);
      break;
    }

    case 'fox': {
      const whiteMat = createSkyMaterial({
        color: '#f7f2ea',
        rimColor: '#ffd6cc',
        roughness: 0.42,
      });
      const redMat = createSkyMaterial({
        color: '#d94c4c',
        rimColor: '#ffaaaa',
        roughness: 0.45,
      });

      // Slightly elongated fox faceplate
      if (!fittedFace) group.add(createFaceShell(whiteMat, 0.218, 1.03));

      // Pointed fox snout
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.14, 6), whiteMat);
      snout.rotation.x = Math.PI * 0.52;
      snout.position.set(0, -0.055, 0.235);
      group.add(snout);

      // Cute dark nose tip
      const nose = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 8, 8),
        createSkyMaterial({ color: '#2b2226' })
      );
      nose.position.set(0, -0.06, 0.305);
      group.add(nose);

      // Painted crimson cheek marks & forehead diamond
      for (const side of [-1, 1]) {
        const mark = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.016, 0.015), redMat);
        mark.position.set(side * 0.10, -0.025, 0.185);
        mark.rotation.y = side * 0.45;
        mark.rotation.z = side * 0.25;
        group.add(mark);

        // Pointed fox ears on top of mask
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.15, 4), whiteMat);
        ear.position.set(side * 0.12, 0.20, 0.08);
        ear.rotation.z = -side * 0.28;
        ear.rotation.x = 0.15;
        group.add(ear);

        const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.095, 4), redMat);
        innerEar.position.set(side * 0.12, 0.195, 0.105);
        innerEar.rotation.z = -side * 0.28;
        innerEar.rotation.x = 0.15;
        group.add(innerEar);
      }

      const browMark = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), redMat);
      browMark.position.set(0, 0.095, 0.205);
      browMark.scale.set(0.8, 1.3, 0.3);
      group.add(browMark);

      addEyes(0.036, 0.016, 0.018, 0.074, 0.218);
      break;
    }

    case 'chibi': {
      const mat = createSkyMaterial({
        color: '#f5efe6',
        rimColor: '#ffdce6',
        roughness: 0.48,
      });
      const blushMat = createSkyMaterial({
        color: '#f495aa',
        rimColor: '#ffc8d6',
        roughness: 0.6,
      });
      if (!fittedFace) group.add(createFaceShell(mat, 0.218, 0.98));

      // Big sparkling chibi eyes
      addEyes(0.038, 0.036, 0.01, 0.072, 0.218);

      // Cute rosy cheeks
      for (const side of [-1, 1]) {
        const blush = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), blushMat);
        blush.scale.set(1.2, 0.72, 0.35);
        blush.position.set(side * 0.108, -0.038, 0.196);
        blush.rotation.y = side * 0.42;
        group.add(blush);
      }
      break;
    }

    case 'ancient-gold': {
      const mat = createSkyMaterial({
        color: '#e8e0d2',
        rimColor: '#ffe49e',
        roughness: 0.42,
      });
      const goldMat = createSkyMaterial({
        color: '#f2c15a',
        rimColor: '#fff4cc',
        metalness: 0.55,
        roughness: 0.28,
      });
      const goldGlow = createGlowMaterial(dyes.capeTrim, 1.65);

      if (!fittedFace) group.add(createFaceShell(mat, 0.216, 1.02));

      // Golden forehead diamond crest & vertical ceremonial stripe
      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.034, 0), goldGlow);
      crest.position.set(0, 0.095, 0.222);
      crest.scale.set(0.85, 1.35, 0.35);
      group.add(crest);

      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.11, 0.014), goldMat);
      bridge.position.set(0, -0.01, 0.224);
      group.add(bridge);

      const haloRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.008, 8, 24, Math.PI * 0.9),
        goldMat
      );
      haloRim.position.set(0, 0.04, 0.188);
      haloRim.rotation.z = Math.PI * 0.05;
      group.add(haloRim);

      addEyes(0.038, 0.018, 0.016, 0.075, 0.218);
      break;
    }

    case 'butterfly': {
      // Delicate masquerade butterfly eye-mask over natural silhouette
      const wingMat = createSkyMaterial({
        color: '#343a63',
        rimColor: dyes.lightAccent,
        rimStrength: 0.65,
        metalness: 0.22,
        roughness: 0.35,
      });
      const trimMat = createGlowMaterial(dyes.lightAccent, 1.5);

      for (const side of [-1, 1]) {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.bezierCurveTo(side * 0.06, 0.08, side * 0.16, 0.09, side * 0.15, 0.01);
        shape.bezierCurveTo(side * 0.14, -0.05, side * 0.08, -0.06, 0, -0.02);
        const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }), wingMat);
        wing.position.set(0, 0.015, fittedFace ? 0.23 : 0.202);
        wing.rotation.y = side * 0.32;
        group.add(wing);
      }

      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), trimMat);
      gem.position.set(0, 0.025, fittedFace ? 0.246 : 0.218);
      group.add(gem);

      addEyes(0.032, 0.02, 0.016, 0.07, fittedFace ? 0.227 : 0.212);
      break;
    }
  }

  return group;
}

// ═══════════════════════════════════════════════════════════════
// OUTFITS / PANTS (5 Iconic Sky Styles)
// ═══════════════════════════════════════════════════════════════

export function buildOutfit(id: OutfitId, dyes: DyeColors): OutfitBuildResult {
  const torsoGroup = new THREE.Group();
  const leftLegGroup = new THREE.Group();
  const rightLegGroup = new THREE.Group();

  const primaryMat = createSkyMaterial({
    color: dyes.outfitPrimary,
    rimColor: dyes.lightAccent,
    rimStrength: 0.32,
    roughness: 0.72,
  });

  const accentMat = createSkyMaterial({
    color: '#e8dfd0',
    rimColor: '#fff6e0',
    roughness: 0.62,
  });

  const trimMat = createSkyMaterial({
    color: dyes.capeTrim,
    rimColor: '#ffffff',
    metalness: 0.25,
    roughness: 0.42,
  });

  const bootMat = createSkyMaterial({
    color: '#282b38',
    rimColor: dyes.lightAccent,
    roughness: 0.55,
  });

  // Base fitted tunic + seamless hip bridge over pelvis so legs never show gaps in any stance
  const addBaseTunic = (mat = primaryMat, topR = 0.155, botR = 0.185) => {
    const tunic = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, 0.50, 18), mat);
    tunic.position.set(0, 0.25, 0);
    tunic.scale.set(1.0, 1.0, 0.82);
    tunic.castShadow = true;
    tunic.receiveShadow = true;
    torsoGroup.add(tunic);

    const hipBridge = new THREE.Mesh(new THREE.SphereGeometry(botR * 0.96, 16, 12), mat);
    hipBridge.position.set(0, -0.02, 0);
    hipBridge.scale.set(1.02, 0.68, 0.84);
    torsoGroup.add(hipBridge);
  };

  switch (id) {
    case 'traveler': {
      addBaseTunic(primaryMat, 0.155, 0.182);

      // Waist sash belt
      const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.195, 0.085, 18), accentMat);
      sash.position.set(0, 0.06, 0);
      sash.scale.set(1.0, 1.0, 0.84);
      torsoGroup.add(sash);

      // Short flared tunic hem
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.235, 0.16, 18), primaryMat);
      skirt.position.set(0, -0.05, 0);
      skirt.scale.set(1.0, 1.0, 0.86);
      torsoGroup.add(skirt);

      // Sleek tapered leggings on each leg
      for (const legGroup of [leftLegGroup, rightLegGroup]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.044, 0.66, 12), primaryMat);
        leg.position.set(0, -0.34, 0);
        leg.castShadow = true;
        legGroup.add(leg);

        const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.15, 10), accentMat);
        wrap.position.set(0, -0.58, 0);
        legGroup.add(wrap);
      }
      break;
    }

    case 'knight-pants': {
      // Iconic "音韵武士裤" (puffy lantern pants + crisp sash + shin wraps)
      addBaseTunic(primaryMat, 0.158, 0.18);

      // Cross-belt & crisp sash
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.026, 10, 22), trimMat);
      belt.rotation.x = Math.PI * 0.5;
      belt.position.set(0, 0.04, 0);
      belt.scale.set(1.04, 0.86, 1.0);
      torsoGroup.add(belt);

      const frontTabard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.022), accentMat);
      frontTabard.position.set(0, -0.08, 0.145);
      torsoGroup.add(frontTabard);

      for (const legGroup of [leftLegGroup, rightLegGroup]) {
        // Fluffy upper lantern thigh
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), primaryMat);
        puff.scale.set(0.95, 1.85, 0.98);
        puff.position.set(0, -0.22, 0);
        puff.castShadow = true;
        legGroup.add(puff);

        // Tight banded calf / knight shin guard
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.046, 0.28, 12), accentMat);
        cuff.position.set(0, -0.52, 0);
        cuff.castShadow = true;
        legGroup.add(cuff);

        const goldBand = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.012, 8, 16), trimMat);
        goldBand.rotation.x = Math.PI * 0.5;
        goldBand.position.set(0, -0.39, 0);
        legGroup.add(goldBand);
      }
      break;
    }

    case 'overalls': {
      // Cute "筑巢背带裤" (layered shirt + suspender overalls + brass buttons)
      addBaseTunic(accentMat, 0.155, 0.175);

      // Overalls bib & waist
      const shortsBase = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.205, 0.22, 18), primaryMat);
      shortsBase.position.set(0, 0.04, 0);
      shortsBase.scale.set(1.0, 1.0, 0.86);
      torsoGroup.add(shortsBase);

      const bib = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.04), primaryMat);
      bib.position.set(0, 0.23, 0.135);
      torsoGroup.add(bib);

      // Straps & brass buttons
      for (const side of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.24, 0.025), primaryMat);
        strap.position.set(side * 0.085, 0.36, 0.125);
        strap.rotation.x = -0.18;
        torsoGroup.add(strap);

        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), trimMat);
        btn.position.set(side * 0.082, 0.29, 0.158);
        torsoGroup.add(btn);
      }

      for (const legGroup of [leftLegGroup, rightLegGroup]) {
        const pant = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.44, 12), primaryMat);
        pant.position.set(0, -0.24, 0);
        pant.castShadow = true;
        legGroup.add(pant);

        const cuffed = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.016, 8, 14), accentMat);
        cuffed.rotation.x = Math.PI * 0.5;
        cuffed.position.set(0, -0.45, 0);
        legGroup.add(cuffed);

        const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.20, 10), bootMat);
        boot.position.set(0, -0.58, 0);
        legGroup.add(boot);
      }
      break;
    }

    case 'star-robe': {
      // Ceremonial flowing starlight robe
      addBaseTunic(primaryMat, 0.158, 0.188);

      const longSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.34, 0.66, 22), primaryMat);
      longSkirt.position.set(0, -0.30, 0);
      longSkirt.scale.set(1.0, 1.0, 0.9);
      longSkirt.castShadow = true;
      longSkirt.receiveShadow = true;
      torsoGroup.add(longSkirt);

      // Glowing golden hem ring
      const glowHem = new THREE.Mesh(
        new THREE.TorusGeometry(0.325, 0.012, 8, 32),
        createGlowMaterial(dyes.capeTrim, 1.55)
      );
      glowHem.rotation.x = Math.PI * 0.5;
      glowHem.scale.set(1.0, 0.9, 1.0);
      glowHem.position.set(0, -0.61, 0);
      torsoGroup.add(glowHem);

      // Waist ceremonial sash
      const waist = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.025, 10, 24), trimMat);
      waist.rotation.x = Math.PI * 0.5;
      waist.scale.set(1.0, 0.85, 1.0);
      waist.position.set(0, 0.04, 0);
      torsoGroup.add(waist);
      break;
    }

    case 'winter-boots': {
      // Cozy winter padded tunic with fluffy white fur trim & boots
      const furMat = createSkyMaterial({
        color: '#f7f4ee',
        rimColor: '#ffffff',
        roughness: 0.9,
      });
      addBaseTunic(primaryMat, 0.165, 0.21);

      const coatHem = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.26, 0.22, 18), primaryMat);
      coatHem.position.set(0, -0.07, 0);
      coatHem.scale.set(1.0, 1.0, 0.88);
      torsoGroup.add(coatHem);

      const furHem = new THREE.Mesh(new THREE.TorusGeometry(0.242, 0.036, 10, 24), furMat);
      furHem.rotation.x = Math.PI * 0.5;
      furHem.scale.set(1.0, 0.88, 1.0);
      furHem.position.set(0, -0.17, 0);
      torsoGroup.add(furHem);

      const furCollar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.042, 10, 22), furMat);
      furCollar.rotation.x = Math.PI * 0.5;
      furCollar.position.set(0, 0.45, 0);
      torsoGroup.add(furCollar);

      for (const legGroup of [leftLegGroup, rightLegGroup]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.056, 0.44, 10), bootMat);
        leg.position.set(0, -0.26, 0);
        legGroup.add(leg);

        const furTop = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.028, 10, 16), furMat);
        furTop.rotation.x = Math.PI * 0.5;
        furTop.position.set(0, -0.44, 0);
        legGroup.add(furTop);

        const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.22, 12), primaryMat);
        boot.position.set(0, -0.57, 0);
        boot.castShadow = true;
        legGroup.add(boot);
      }
      break;
    }
  }

  return { torsoGroup, leftLegGroup, rightLegGroup };
}

// ═══════════════════════════════════════════════════════════════
// ACCESSORIES & BACK PROPS (6 Iconic Sky Styles)
// ═══════════════════════════════════════════════════════════════

export interface AccessoryBuildResult {
  headGroup: THREE.Group;
  neckGroup: THREE.Group;
  backGroup: THREE.Group;
  animatedParts?: THREE.Object3D[];
}

export function buildAccessory(id: AccessoryId, dyes: DyeColors): AccessoryBuildResult {
  const headGroup = new THREE.Group();
  const neckGroup = new THREE.Group();
  const backGroup = new THREE.Group();
  const animatedParts: THREE.Object3D[] = [];

  switch (id) {
    case 'none':
      break;

    case 'antlers': {
      // Luminous crystalline Sky deer antlers!
      const antlerMat = createGlowMaterial(dyes.lightAccent, 1.55);
      for (const side of [-1, 1]) {
        const branchGroup = new THREE.Group();
        branchGroup.position.set(side * 0.13, 0.04, 0.0);
        branchGroup.rotation.z = -side * 0.36;
        branchGroup.rotation.x = -0.12;

        const mainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.34, 8), antlerMat);
        mainStem.position.set(0, 0.15, 0);
        branchGroup.add(mainStem);

        const tine1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.16, 6), antlerMat);
        tine1.position.set(side * 0.055, 0.18, 0.03);
        tine1.rotation.z = -side * 0.65;
        tine1.rotation.x = 0.25;
        branchGroup.add(tine1);

        const tine2 = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.013, 0.14, 6), antlerMat);
        tine2.position.set(-side * 0.04, 0.27, -0.02);
        tine2.rotation.z = side * 0.55;
        branchGroup.add(tine2);

        const tipStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), createGlowMaterial('#ffffff', 2.0));
        tipStar.position.set(0, 0.33, 0);
        branchGroup.add(tipStar);

        headGroup.add(branchGroup);
      }
      break;
    }

    case 'flower-crown': {
      // Delicate pastel blossom crown with glowing buds
      const vineMat = createSkyMaterial({ color: '#6b9e78', roughness: 0.7 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.014, 8, 28), vineMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, -0.04, 0);
      headGroup.add(ring);

      const petalColors = ['#ffb3c6', '#ffe3a3', '#ffd6e5', '#b8f0dc'];
      const flowerCount = 10;
      for (let i = 0; i < flowerCount; i++) {
        const ang = (i / flowerCount) * Math.PI * 2;
        const flower = new THREE.Group();
        flower.position.set(Math.cos(ang) * 0.228, -0.03 + Math.sin(i * 2) * 0.012, Math.sin(ang) * 0.228);
        flower.lookAt(Math.cos(ang) * 0.5, 0.1, Math.sin(ang) * 0.5);

        const pMat = createSkyMaterial({
          color: petalColors[i % petalColors.length],
          rimColor: '#ffffff',
          roughness: 0.5,
        });
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), pMat);
          petal.scale.set(1, 1, 0.45);
          petal.position.set(Math.cos(pa) * 0.025, Math.sin(pa) * 0.025, 0);
          flower.add(petal);
        }
        const bud = new THREE.Mesh(
          new THREE.SphereGeometry(0.016, 8, 8),
          createGlowMaterial(dyes.lightAccent, 1.7)
        );
        bud.position.z = 0.012;
        flower.add(bud);
        headGroup.add(flower);
      }
      break;
    }

    case 'scarf': {
      // Cozy flowing golden-trimmed scarf around neck + fluttering tail
      const scarfMat = createSkyMaterial({
        color: dyes.capeTrim,
        rimColor: '#ffffff',
        roughness: 0.65,
      });
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 12, 24), scarfMat);
      wrap.rotation.x = Math.PI * 0.5;
      wrap.position.set(0, -0.02, 0.02);
      neckGroup.add(wrap);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.024), scarfMat);
      tail.position.set(0.14, -0.22, 0.14);
      tail.rotation.z = 0.18;
      tail.rotation.x = -0.22;
      neckGroup.add(tail);
      animatedParts.push(tail);
      break;
    }

    case 'harp': {
      // Ornate Sky golden crescent harp worn on back
      const goldMat = createSkyMaterial({
        color: '#f0c45e',
        rimColor: '#fff6d1',
        metalness: 0.55,
        roughness: 0.28,
      });
      const stringMat = createGlowMaterial(dyes.lightAccent, 1.75);

      const harp = new THREE.Group();
      harp.position.set(0.02, 0.06, -0.18);
      harp.rotation.z = -0.35;
      harp.rotation.y = 0.1;

      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 10, 28, Math.PI * 1.25), goldMat);
      arc.rotation.z = -Math.PI * 0.15;
      harp.add(arc);

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.46, 8), goldMat);
      pillar.position.set(-0.16, 0.02, 0);
      pillar.rotation.z = 0.25;
      harp.add(pillar);

      for (let s = 0; s < 5; s++) {
        const len = 0.26 + s * 0.036;
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, len, 6), stringMat);
        str.position.set(-0.09 + s * 0.055, 0.01, 0);
        harp.add(str);
      }

      backGroup.add(harp);
      break;
    }

    case 'lantern-staff': {
      // Angled wooden staff with a gently swaying glowing paper lantern!
      const woodMat = createSkyMaterial({ color: '#6b4932', rimColor: '#ffd6a1', roughness: 0.78 });
      const goldMat = createSkyMaterial({ color: '#f0c45e', metalness: 0.45, roughness: 0.35 });

      const staffGroup = new THREE.Group();
      staffGroup.position.set(-0.08, 0.10, -0.22);
      staffGroup.rotation.z = 0.36;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 1.42, 8), woodMat);
      pole.castShadow = true;
      staffGroup.add(pole);

      // Curved hook arching gracefully outward to the left of the character
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 8, 16, Math.PI), goldMat);
      hook.position.set(-0.075, 0.70, 0);
      staffGroup.add(hook);

      // Hanging glowing paper lantern (sways gently)
      const lanternPivot = new THREE.Group();
      lanternPivot.position.set(-0.155, 0.68, 0);
      lanternPivot.rotation.z = -0.36; // hang vertically!

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6), goldMat);
      cord.position.y = -0.07;
      lanternPivot.add(cord);

      const lanternBody = new THREE.Mesh(
        new THREE.SphereGeometry(0.095, 14, 12),
        createGlowMaterial(dyes.lightAccent, 1.75)
      );
      lanternBody.scale.set(0.95, 1.25, 0.95);
      lanternBody.position.y = -0.22;
      lanternPivot.add(lanternBody);

      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.025, 10), woodMat);
      capTop.position.y = -0.11;
      lanternPivot.add(capTop);

      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.025, 10), woodMat);
      capBot.position.y = -0.33;
      lanternPivot.add(capBot);

      // Subtle warm point light on the lantern
      const lanternLight = new THREE.PointLight(dyes.lightAccent, 1.1, 3.2, 1.8);
      lanternLight.position.y = -0.22;
      lanternPivot.add(lanternLight);

      staffGroup.add(lanternPivot);
      backGroup.add(staffGroup);
      animatedParts.push(lanternPivot);
      break;
    }
  }

  return { headGroup, neckGroup, backGroup, animatedParts };
}
