import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneObstacle, SceneSeat } from './StoneFurniture';
import { createGlowMaterial, enhanceGlbSkyMaterial } from '../shaders/skyShaders';
import { FURNITURE_CATALOG, instantiateFurnitureMesh } from '../nest/FurnitureCatalog';
import { getNestTextures, type TexturePair } from '../nest/NestTextures';
import { createHearthFire, createStylizedFlame, type FlameAnimator } from '../nest/FlameEffect';

export type BackpackModelId =
  | 'brick'
  | 'cube'
  | 'cylinder'
  | 'sphere'
  | 'sandcastle'
  | 'bonfire'
  | 'brazier'
  | 'torch'
  | 'jar_round'
  | 'jar_tall'
  | 'vase'
  | 'tent'
  | 'screen_divider'
  | 'tree_perch'
  | 'hammock'
  | 'ladder'
  | 'hoop'
  | 'fountain'
  | 'carousel'
  | 'cauldron'
  | 'bubble_machine'
  | 'snow_globe'
  | 'flag'
  | 'party_flags'
  | 'pinwheel'
  | 'light_fence'
  | 'cannon'
  | 'balloon'
  | 'balloon_arch'
  | 'flower_arch'
  | 'swing'
  | 'seesaw'
  | 'boat'
  | 'tea_table'
  | 'picnic_blanket'
  | 'plush'
  | 'bathtub'
  | 'piano'
  | 'pumpkin'
  | 'cake'
  | 'book_stand'
  | 'surfboard'
  | 'nest_bed'
  | 'nest_daybed'
  | 'nest_sofa'
  | 'nest_armchair'
  | 'nest_cushion'
  | 'nest_bookshelf'
  | 'nest_desk'
  | 'nest_coffee_table'
  | 'nest_floor_lamp'
  | 'nest_fireplace'
  | 'nest_candle_cluster'
  | 'nest_round_rug'
  | 'nest_rect_rug'
  | 'nest_plant'
  | 'nest_painting';

export interface DeployedModelContext {
  itemName: string;
  label: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  propYaw: number;
  tint?: { main: string; accent?: string };
  loader: GLTFLoader;
}

export interface DeployedModelResult {
  obstacles: SceneObstacle[];
  seats: SceneSeat[];
  update?: (elapsed: number, delta: number) => void;
}

const NEST_ID_MAP: Partial<Record<BackpackModelId, string>> = {
  nest_bed: 'cozy_bed',
  nest_daybed: 'star_daybed',
  nest_sofa: 'plush_sofa',
  nest_armchair: 'armchair',
  nest_cushion: 'floor_cushion',
  nest_bookshelf: 'bookshelf',
  nest_desk: 'study_desk',
  nest_coffee_table: 'coffee_table',
  nest_floor_lamp: 'floor_lamp',
  nest_fireplace: 'hearth_fireplace',
  nest_candle_cluster: 'candle_cluster',
  nest_round_rug: 'round_rug',
  nest_rect_rug: 'rect_rug',
  nest_plant: 'potted_plant',
  nest_painting: 'wall_painting',
};

function markOwned(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.userData.ownedGeometry = true;
      child.userData.ownedMaterial = true;
    }
  });
}

function collectFlames(root: THREE.Object3D): FlameAnimator[] {
  const animators: FlameAnimator[] = [];
  root.traverse((obj) => {
    const anim = obj.userData?.flameAnimator as FlameAnimator | undefined;
    if (anim) animators.push(anim);
  });
  return animators;
}

/** Builds a textured, Sky rim-lit PBR material using our NestTextures library so nothing looks like a flat white clay model. */
function makeTexturedMat(
  color: string,
  opts: {
    pair?: TexturePair;
    map?: THREE.Texture | null;
    roughness?: number;
    metalness?: number;
    bumpScale?: number;
    rim?: string;
    side?: THREE.Side;
    transparent?: boolean;
    opacity?: number;
  } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    map: opts.pair?.map ?? opts.map ?? null,
    bumpMap: opts.pair?.bumpMap ?? null,
    bumpScale: opts.bumpScale ?? 0.018,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.04,
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  enhanceGlbSkyMaterial(mat, opts.rim ?? '#ffe2b8');
  return mat;
}

/** Animated shimmering water surface shader for bathtubs & tea baths. */
function createTubWaterMaterial(waterHex: string, foamHex: string): {
  material: THREE.ShaderMaterial;
  uniforms: { uTime: { value: number } };
} {
  const uniforms = {
    uTime: { value: 0 },
    uWaterColor: { value: new THREE.Color(waterHex) },
    uFoamColor: { value: new THREE.Color(foamHex) },
  };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uFoamColor;
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        float ang = atan(vPos.y, vPos.x);
        float w1 = sin(r * 24.0 - uTime * 2.6 + sin(ang * 4.0 + uTime * 0.7) * 0.9) * 0.5 + 0.5;
        float w2 = sin(r * 16.0 + uTime * 1.8 - cos(ang * 5.0 - uTime * 0.6) * 0.8) * 0.5 + 0.5;
        float caustic = pow(w1 * 0.55 + w2 * 0.45, 2.0);
        float edgeFoam = smoothstep(0.56, 0.68, r) * 0.65;
        float centerShimmer = smoothstep(0.32, 0.0, r) * 0.25;
        vec3 col = mix(uWaterColor * 0.82, uFoamColor, clamp(caustic * 0.55 + edgeFoam + centerShimmer, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.15, mix(0.84, 0.95, edgeFoam));
      }
    `,
  });
  return { material, uniforms };
}

/** Builds a sculpted multi-petal blooming lotus flower for LotusBathtub / FlowerArch / TeaTable. */
function buildLotusFlower(petalColor = '#ffb3cc', innerColor = '#fff0f5', scale = 1): THREE.Group {
  const g = new THREE.Group();
  const outerMat = makeTexturedMat(petalColor, { roughness: 0.45, rim: '#fff4fa', side: THREE.DoubleSide });
  const innerMat = makeTexturedMat(innerColor, { roughness: 0.4, rim: '#ffffff', side: THREE.DoubleSide });
  const coreMat = createGlowMaterial('#ffe27a', 1.5);

  const petalGeo = new THREE.SphereGeometry(0.08, 10, 8);
  petalGeo.scale(0.55, 0.16, 1.35);

  // Outer ring of 8 open lotus petals
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new THREE.Mesh(petalGeo, outerMat);
    p.position.set(Math.cos(a) * 0.09, 0.025, Math.sin(a) * 0.09);
    p.rotation.y = -a + Math.PI * 0.5;
    p.rotation.x = -0.35;
    g.add(p);
  }
  // Inner ring of 6 cupped petals
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const p = new THREE.Mesh(petalGeo, innerMat);
    p.scale.setScalar(0.75);
    p.position.set(Math.cos(a) * 0.055, 0.05, Math.sin(a) * 0.055);
    p.rotation.y = -a + Math.PI * 0.5;
    p.rotation.x = -0.78;
    g.add(p);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), coreMat);
  core.position.y = 0.055;
  g.add(core);
  g.scale.setScalar(scale);
  return g;
}

/**
 * Unpacks a backpack-stored or icon-deployed prop into a richly textured full-size 3D Sky object
 * on the ground (lotus bathtub with water, flower arch, swing, seesaw, boat, tea table, picnic, etc.).
 */
export async function buildBackpackPropModel(
  modelId: BackpackModelId,
  holder: THREE.Group,
  ctx: DeployedModelContext
): Promise<DeployedModelResult> {
  const obstacles: SceneObstacle[] = [];
  const seats: SceneSeat[] = [];

  // 1. Reuse high-craft textured furniture from Nest catalog when matched
  const nestAssetId = NEST_ID_MAP[modelId];
  if (nestAssetId) {
    const def = FURNITURE_CATALOG.find((d) => d.id === nestAssetId);
    if (def) {
      const tex = getNestTextures();
      const meshGroup = await instantiateFurnitureMesh(def, ctx.loader, ctx.tint?.main ?? def.defaultTint);
      if (modelId === 'nest_painting') {
        const easelMat = makeTexturedMat('#8f6c52', { pair: tex?.wood, roughness: 0.75 });
        const legGeo = new THREE.BoxGeometry(0.055, 1.45, 0.055);
        for (const sx of [-0.42, 0.42]) {
          const leg = new THREE.Mesh(legGeo, easelMat);
          leg.position.set(sx, 0.7, 0);
          leg.rotation.z = sx > 0 ? 0.14 : -0.14;
          leg.castShadow = true;
          holder.add(leg);
        }
        const backLeg = new THREE.Mesh(legGeo, easelMat);
        backLeg.position.set(0, 0.66, -0.34);
        backLeg.rotation.x = 0.34;
        holder.add(backLeg);
        meshGroup.position.set(0, 0.96, 0.04);
        meshGroup.rotation.x = -0.12;
      }
      holder.add(meshGroup);
      markOwned(holder);

      if (!def.walkThrough && def.radius > 0) {
        obstacles.push({
          x: ctx.worldX,
          z: ctx.worldZ,
          radius: def.radius,
          halfW: def.halfW,
          halfD: def.halfD,
          rotY: ctx.propYaw,
          topY: def.topY !== undefined ? ctx.worldY + def.topY : undefined,
        });
      }

      if (def.seats?.length) {
        const cos = Math.cos(ctx.propYaw);
        const sin = Math.sin(ctx.propYaw);
        for (const s of def.seats) {
          const wx = ctx.worldX + s.localX * cos + s.localZ * sin;
          const wz = ctx.worldZ - s.localX * sin + s.localZ * cos;
          seats.push({
            label: ctx.label,
            x: wx,
            y: ctx.worldY + s.localY,
            z: wz,
            facingYaw: ctx.propYaw + s.localYaw,
            seatOffsetForward: s.offsetForward,
            interactRadius: s.interactRadius,
            posture: s.posture,
          });
        }
      }

      const flames = collectFlames(holder);
      let light: THREE.PointLight | undefined;
      if (def.light) {
        light = new THREE.PointLight(def.light.color, def.light.intensity, def.light.distance, 1.7);
        light.position.set(0, def.light.localY, def.light.localZ ?? 0);
        holder.add(light);
      }

      if (flames.length || (light && def.light?.flicker)) {
        const baseInt = def.light?.intensity ?? 1.2;
        return {
          obstacles,
          seats,
          update: (elapsed, delta) => {
            for (const f of flames) f.update(elapsed, delta);
            if (light && def.light?.flicker) {
              light.intensity = baseInt + Math.sin(elapsed * 5.2) * 0.18;
            }
          },
        };
      }
      return { obstacles, seats };
    }
  }

  // 2. Shared textured PBR materials (NEVER flat untextured white clay!)
  const tex = getNestTextures();
  const isIce = /Ice/i.test(ctx.itemName);
  const stoneColor = isIce ? '#bfe6ff' : (ctx.tint?.main ?? '#bfb8c9');
  const rimColor = isIce ? '#e8faff' : (ctx.tint?.accent ?? '#ffe2b0');
  const stoneMat = makeTexturedMat(stoneColor, {
    pair: isIce ? undefined : tex?.stoneBlock,
    roughness: isIce ? 0.2 : 0.78,
    metalness: isIce ? 0.1 : 0.04,
    bumpScale: 0.022,
    rim: rimColor,
    transparent: isIce,
    opacity: isIce ? 0.86 : 1,
  });
  const carvedStoneMat = makeTexturedMat(stoneColor, {
    pair: isIce ? undefined : tex?.stone,
    roughness: isIce ? 0.22 : 0.76,
    bumpScale: 0.02,
    rim: rimColor,
  });
  const woodMat = makeTexturedMat(ctx.tint?.main ?? '#a88160', {
    pair: tex?.wood,
    roughness: 0.74,
    bumpScale: 0.02,
    rim: rimColor,
  });
  const darkWoodMat = makeTexturedMat('#5c4438', {
    pair: tex?.wood,
    roughness: 0.68,
    bumpScale: 0.018,
    rim: '#ffd9a8',
  });
  const fabricMat = makeTexturedMat(ctx.tint?.main ?? '#e5cdb0', {
    pair: tex?.fabric,
    roughness: 0.86,
    bumpScale: 0.016,
    rim: '#fff0d0',
    side: THREE.DoubleSide,
  });
  const terracottaMat = makeTexturedMat(ctx.tint?.main ?? '#cf8663', {
    pair: tex?.terracotta,
    roughness: 0.76,
    bumpScale: 0.022,
    rim: '#ffe0b3',
  });
  const porcelainMat = makeTexturedMat('#f8f5ef', {
    map: tex?.porcelain,
    roughness: 0.3,
    rim: '#fff9eb',
  });
  const leafMat = makeTexturedMat('#7cc79b', {
    map: tex?.leaf,
    roughness: 0.65,
    rim: '#d6ffe6',
    side: THREE.DoubleSide,
  });
  const goldMat = createGlowMaterial(ctx.tint?.accent ?? '#ffe39a', 1.15);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    holder.add(m);
    return m;
  };

  let updater: ((elapsed: number, delta: number) => void) | undefined;

  switch (modelId) {
    // ── 莲花浴盆 / 石浴缸（真正中空雕石盆 + 动态水波 + 睡莲荷花！） ──
    case 'bathtub': {
      const isLotus = /Lotus|TeaBath/i.test(ctx.itemName);
      // Hollow carved stone tub built via LatheGeometry (outer wall -> rounded rim -> inner cavity floor at y=0.14)
      const tubProfile = [
        new THREE.Vector2(0.01, 0.0),
        new THREE.Vector2(0.68, 0.0),
        new THREE.Vector2(0.84, 0.16),
        new THREE.Vector2(0.86, 0.48),
        new THREE.Vector2(0.82, 0.55),
        new THREE.Vector2(0.73, 0.56),
        new THREE.Vector2(0.69, 0.51),
        new THREE.Vector2(0.67, 0.16),
        new THREE.Vector2(0.01, 0.14),
      ];
      const tubGeo = new THREE.LatheGeometry(tubProfile, 32);
      const tubColor = isLotus ? '#cfc3d6' : isIce ? '#bfe6ff' : '#bab4c4';
      const tubMat = makeTexturedMat(tubColor, {
        pair: isIce ? undefined : tex?.stone,
        roughness: isIce ? 0.22 : 0.72,
        bumpScale: 0.022,
        rim: isLotus ? '#ffd6e8' : '#ffe2b0',
        transparent: isIce,
        opacity: isIce ? 0.85 : 1,
      });
      add(tubGeo, tubMat, 0, 0, 0);
      add(new THREE.TorusGeometry(0.77, 0.022, 10, 36), goldMat, 0, 0.555, 0, false).rotation.x = Math.PI * 0.5;

      // Shimmering animated water sitting clearly visible inside the hollow cavity at y = 0.46!
      const waterHex = /TeaBath/i.test(ctx.itemName) ? '#72c9a6' : isLotus ? '#74d4f7' : '#7ecfff';
      const foamHex = isLotus ? '#fff2f8' : '#f2fcff';
      const tubWater = createTubWaterMaterial(waterHex, foamHex);
      const waterDisk = add(new THREE.CircleGeometry(0.68, 32), tubWater.material, 0, 0.46, 0, false);
      waterDisk.rotation.x = -Math.PI * 0.5;
      waterDisk.renderOrder = 2;

      // Floating lily pads & sculpted blooming lotus flower(s) for LotusBathtub / TeaBath!
      const floatingItems: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
      if (isLotus) {
        const padGeo = new THREE.CircleGeometry(0.18, 20, 0.28, Math.PI * 2 - 0.56);
        const padSpots: [number, number, number, number][] = [
          [-0.3, -0.22, 0.8, 1.05],
          [0.34, -0.18, 2.4, 0.92],
          [0.24, 0.3, 4.1, 0.82],
        ];
        for (let i = 0; i < padSpots.length; i++) {
          const [px, pz, rot, sc] = padSpots[i];
          const pad = new THREE.Mesh(padGeo, leafMat);
          pad.rotation.x = -Math.PI * 0.5;
          pad.rotation.z = rot;
          pad.scale.setScalar(sc);
          pad.position.set(px, 0.468, pz);
          pad.renderOrder = 3;
          holder.add(pad);
          floatingItems.push({ obj: pad, baseY: 0.468, phase: i * 1.4 });
        }

        // Main blooming pink lotus + two smaller floating lotus buds
        const mainLotus = buildLotusFlower('#ff9fc0', '#fff2f7', 1.35);
        mainLotus.position.set(-0.28, 0.47, -0.2);
        holder.add(mainLotus);
        floatingItems.push({ obj: mainLotus, baseY: 0.47, phase: 0.4 });

        const sideLotus = buildLotusFlower('#ffb7d0', '#ffffff', 0.95);
        sideLotus.position.set(0.32, 0.47, -0.15);
        holder.add(sideLotus);
        floatingItems.push({ obj: sideLotus, baseY: 0.47, phase: 2.2 });

        // Warm starlight pool glow
        const poolLight = new THREE.PointLight('#ffd8ec', 1.15, 3.8, 1.8);
        poolLight.position.set(0, 0.85, 0);
        holder.add(poolLight);
      }

      updater = (elapsed) => {
        tubWater.uniforms.uTime.value = elapsed;
        for (const f of floatingItems) {
          f.obj.position.y = f.baseY + Math.sin(elapsed * 2.1 + f.phase) * 0.008;
          f.obj.rotation.y += 0.0012;
        }
      };

      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.86, topY: ctx.worldY + 0.55 });
      seats.push({
        label: ctx.label,
        x: ctx.worldX,
        y: ctx.worldY + 0.36,
        z: ctx.worldZ,
        facingYaw: ctx.propYaw,
        seatOffsetForward: 0.06,
        interactRadius: 1.5,
      });
      break;
    }

    // ── 繁花拱门（高 2.55m 真实鲜花雕石拱门，可穿过拍照！） ──
    case 'flower_arch': {
      const pillarH = 1.65;
      const span = 0.95;
      // Left & right carved stone pillars + plinths
      for (const sx of [-span, span]) {
        add(new THREE.CylinderGeometry(0.18, 0.22, 0.24, 14), stoneMat, sx, 0.12, 0);
        add(new THREE.CylinderGeometry(0.12, 0.14, pillarH, 14), carvedStoneMat, sx, 0.24 + pillarH * 0.5, 0);
        // Trailing leafy vine wraps climbing each pillar
        for (let i = 0; i < 6; i++) {
          const vy = 0.42 + i * 0.24;
          const a = i * 1.15 + (sx > 0 ? 0 : Math.PI);
          const leaf = add(new THREE.SphereGeometry(0.11, 8, 6), leafMat, sx + Math.cos(a) * 0.13, vy, Math.sin(a) * 0.13);
          leaf.scale.set(1.2, 0.6, 0.9);
        }
      }
      // Graceful semicircular overhead arch (top reaches y ≈ 2.85m!)
      const archCurve = new THREE.CatmullRomCurve3(
        Array.from({ length: 13 }, (_, i) => {
          const t = (i / 12) * Math.PI;
          return new THREE.Vector3(-Math.cos(t) * span, 0.24 + pillarH + Math.sin(t) * 0.92, 0);
        })
      );
      add(new THREE.TubeGeometry(archCurve, 28, 0.11, 12, false), carvedStoneMat, 0, 0, 0);

      // Lush floral garland of blossoms & leaves along the entire arch
      const blossomColors = ['#ff9ebb', '#ffd1e0', '#fff4d6', '#ff85a8'];
      for (let i = 0; i <= 14; i++) {
        const pt = archCurve.getPoint(i / 14);
        const leaf = add(new THREE.SphereGeometry(0.13, 8, 6), leafMat, pt.x, pt.y + 0.02, (i % 2 ? 0.1 : -0.1));
        leaf.scale.set(1.3, 0.7, 1.0);
        const flower = buildLotusFlower(blossomColors[i % blossomColors.length], '#fff9fc', 0.72);
        flower.position.set(pt.x, pt.y + 0.08, i % 2 ? 0.12 : -0.12);
        flower.rotation.x = i % 2 ? 0.9 : -0.9;
        holder.add(flower);
      }

      // Glowing golden heart charm suspended from the arch crown
      const charm = add(new THREE.OctahedronGeometry(0.12, 0), createGlowMaterial('#ffd98a', 1.6), 0, 0.24 + pillarH + 0.62, 0, false);
      const archLight = new THREE.PointLight('#ffd8e6', 1.1, 4.2, 1.8);
      archLight.position.set(0, 2.35, 0);
      holder.add(archLight);
      updater = (elapsed) => {
        charm.rotation.y = elapsed * 1.1;
        charm.position.y = 0.24 + pillarH + 0.62 + Math.sin(elapsed * 2.2) * 0.04;
      };
      // Pillar colliders only -> players walk freely right through the arch!
      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const sx of [-span, span]) {
        obstacles.push({ x: ctx.worldX + sx * cos, z: ctx.worldZ - sx * sin, radius: 0.24 });
      }
      break;
    }

    // ── 情人秋千（真实木架双人秋千 + 轻摆动效 + 双座可坐！） ──
    case 'swing': {
      const frameH = 2.15;
      const halfW = 1.02;
      // Left & right A-frame wooden legs
      for (const sx of [-halfW, halfW]) {
        for (const sz of [-1, 1]) {
          const leg = add(new THREE.CylinderGeometry(0.055, 0.068, frameH + 0.12, 10), woodMat, sx, frameH * 0.5, sz * 0.34);
          leg.rotation.x = sz * 0.28;
        }
      }
      // Top crossbar + floral accents
      const bar = add(new THREE.CylinderGeometry(0.062, 0.062, halfW * 2 + 0.35, 12), woodMat, 0, frameH, 0);
      bar.rotation.z = Math.PI * 0.5;
      for (const bx of [-0.65, 0, 0.65]) {
        const fl = buildLotusFlower('#ff9ebb', '#fff4f8', 0.85);
        fl.position.set(bx, frameH + 0.06, 0);
        holder.add(fl);
      }

      // Pivoting swing seat & twin ropes
      const swingPivot = new THREE.Group();
      swingPivot.position.set(0, frameH, 0);
      holder.add(swingPivot);
      const ropeMat = makeTexturedMat('#d9c4a3', { pair: tex?.linen, roughness: 0.9 });
      const ropeLen = frameH - 0.56;
      for (const rx of [-0.62, 0.62]) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, ropeLen, 8), ropeMat);
        rope.position.set(rx, -ropeLen * 0.5, 0);
        swingPivot.add(rope);
      }
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.44), darkWoodMat);
      plank.position.set(0, -ropeLen, 0);
      plank.castShadow = true;
      swingPivot.add(plank);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(1.24, 0.06, 0.38),
        makeTexturedMat('#f0a8be', { pair: tex?.fabric, roughness: 0.85 })
      );
      pad.position.set(0, -ropeLen + 0.06, 0);
      swingPivot.add(pad);

      updater = (elapsed) => {
        swingPivot.rotation.x = Math.sin(elapsed * 1.4) * 0.08;
      };

      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const sx of [-halfW, halfW]) {
        obstacles.push({ x: ctx.worldX + sx * cos, z: ctx.worldZ - sx * sin, radius: 0.24 });
      }
      for (const lx of [-0.34, 0.34]) {
        seats.push({
          label: `${ctx.label}·秋千座`,
          x: ctx.worldX + lx * cos,
          y: ctx.worldY + 0.6,
          z: ctx.worldZ - lx * sin,
          facingYaw: ctx.propYaw,
          seatOffsetForward: 0.1,
          interactRadius: 1.45,
        });
      }
      break;
    }

    // ── 情人跷跷板（中轴石座 + 翘板 + 双端可坐！） ──
    case 'seesaw': {
      add(new THREE.CylinderGeometry(0.22, 0.3, 0.44, 14), stoneMat, 0, 0.22, 0);
      const heartGem = add(new THREE.OctahedronGeometry(0.12, 0), createGlowMaterial('#ff9ebb', 1.45), 0, 0.56, 0, false);
      const beamGroup = new THREE.Group();
      beamGroup.position.set(0, 0.46, 0);
      holder.add(beamGroup);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.08, 0.34), woodMat);
      plank.castShadow = true;
      beamGroup.add(plank);
      const seatPadMat = makeTexturedMat('#f2a7be', { pair: tex?.cushionTop, roughness: 0.8 });
      for (const sx of [-0.9, 0.9]) {
        const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.36), seatPadMat);
        seatPad.position.set(sx, 0.06, 0);
        beamGroup.add(seatPad);
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 16, Math.PI), goldMat);
        handle.position.set(sx > 0 ? sx - 0.24 : sx + 0.24, 0.1, 0);
        handle.rotation.y = Math.PI * 0.5;
        beamGroup.add(handle);
      }
      updater = (elapsed) => {
        beamGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.07;
        heartGem.rotation.y = elapsed * 0.9;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.45, topY: ctx.worldY + 0.48 });
      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const sx of [-0.9, 0.9]) {
        const wx = ctx.worldX + sx * cos;
        const wz = ctx.worldZ - sx * sin;
        seats.push({
          label: `${ctx.label}·座椅`,
          x: wx,
          y: ctx.worldY + 0.52,
          z: wz,
          facingYaw: Math.atan2(ctx.worldX - wx, ctx.worldZ - wz),
          seatOffsetForward: 0.08,
          interactRadius: 1.25,
        });
      }
      break;
    }

    // ── 情人小船（弧形木舟 + 船头灯笼 + 船舱双座可坐！） ──
    case 'boat': {
      const boatGroup = new THREE.Group();
      holder.add(boatGroup);
      // Curved canoe hull
      const hullMat = makeTexturedMat('#8c6248', { pair: tex?.wood, roughness: 0.68, rim: '#ffd9a8' });
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.42, 2.25, 16, 1, false, 0, Math.PI), hullMat);
      hull.rotation.z = Math.PI * 0.5;
      hull.rotation.x = Math.PI * 0.5;
      hull.position.set(0, 0.44, 0);
      hull.castShadow = true;
      boatGroup.add(hull);
      // Raised prow & stern curves
      for (const sx of [-1.14, 1.14]) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.58, 10), hullMat);
        tip.position.set(sx, 0.48, 0);
        tip.rotation.z = sx > 0 ? -0.95 : 0.95;
        boatGroup.add(tip);
      }
      // Cozy seats inside the boat
      const benchMat = makeTexturedMat('#f0c2cf', { pair: tex?.fabric, roughness: 0.82 });
      for (const sx of [-0.46, 0.46]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.72), benchMat);
        seat.position.set(sx, 0.34, 0);
        boatGroup.add(seat);
      }
      // Prow lantern
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.62, 8), darkWoodMat);
      mast.position.set(1.18, 0.85, 0);
      boatGroup.add(mast);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), createGlowMaterial('#ffd788', 1.75));
      lamp.position.set(1.18, 1.16, 0);
      boatGroup.add(lamp);
      const boatLight = new THREE.PointLight('#ffd27d', 1.4, 4.5, 1.8);
      boatLight.position.set(1.18, 1.18, 0);
      boatGroup.add(boatLight);
      updater = (elapsed) => {
        boatGroup.rotation.z = Math.sin(elapsed * 1.5) * 0.025;
        boatGroup.position.y = Math.sin(elapsed * 2.0) * 0.015;
      };

      obstacles.push({
        x: ctx.worldX,
        z: ctx.worldZ,
        radius: 0.95,
        halfW: 1.1,
        halfD: 0.52,
        rotY: ctx.propYaw,
        topY: ctx.worldY + 0.42,
      });
      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const sx of [-0.46, 0.46]) {
        const wx = ctx.worldX + sx * cos;
        const wz = ctx.worldZ - sx * sin;
        seats.push({
          label: `${ctx.label}·船座`,
          x: wx,
          y: ctx.worldY + 0.38,
          z: wz,
          facingYaw: Math.atan2(ctx.worldX - wx, ctx.worldZ - wz),
          seatOffsetForward: 0.06,
          interactRadius: 1.35,
        });
      }
      break;
    }

    // ── 花憩茶桌 / 优雅小憩茶桌 / 紫藤茶桌（带纹理茶桌 + 瓷茶壶茶杯 + 花枝 + 双凳可坐！） ──
    case 'tea_table': {
      const isWisteria = /Wisteria|Blossom/i.test(ctx.itemName);
      const tableWood = makeTexturedMat(ctx.tint?.main ?? (isWisteria ? '#b99fc9' : '#b88f6a'), {
        pair: tex?.wood,
        roughness: 0.7,
        bumpScale: 0.02,
      });
      // Round carved tabletop + central pedestal + base
      add(new THREE.CylinderGeometry(0.68, 0.64, 0.09, 24), tableWood, 0, 0.72, 0);
      add(new THREE.CylinderGeometry(0.14, 0.2, 0.64, 16), tableWood, 0, 0.36, 0);
      add(new THREE.CylinderGeometry(0.36, 0.42, 0.08, 20), carvedStoneMat, 0, 0.04, 0);
      add(new THREE.TorusGeometry(0.66, 0.02, 8, 32), goldMat, 0, 0.72, 0, false).rotation.x = Math.PI * 0.5;

      // Porcelain teapot + 2 teacups + blossom centerpiece right on the table!
      add(new THREE.CylinderGeometry(0.24, 0.25, 0.02, 20), darkWoodMat, 0, 0.775, 0);
      add(new THREE.SphereGeometry(0.095, 14, 12), porcelainMat, -0.06, 0.86, -0.02);
      add(new THREE.CylinderGeometry(0.042, 0.045, 0.04, 12), goldMat, -0.06, 0.955, -0.02, false);
      for (const [cx, cz] of [[0.14, 0.08], [0.1, -0.14]] as const) {
        add(new THREE.CylinderGeometry(0.04, 0.03, 0.06, 12), porcelainMat, cx, 0.815, cz);
      }
      const centerFlower = buildLotusFlower(isWisteria ? '#c8a6ff' : '#ffa8c4', '#fff8fb', 0.95);
      centerFlower.position.set(-0.34, 0.78, 0.16);
      holder.add(centerFlower);

      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.68, topY: ctx.worldY + 0.765 });

      // Two matching textured stools on opposite sides (both jumpable & sittable!)
      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      const cushionMat = makeTexturedMat(isWisteria ? '#dcc4f0' : '#f0d4b8', { pair: tex?.cushionTop, roughness: 0.82 });
      for (const side of [-1, 1]) {
        const dist = 1.05;
        add(new THREE.CylinderGeometry(0.26, 0.22, 0.4, 16), tableWood, side * dist, 0.2, 0);
        add(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 18), cushionMat, side * dist, 0.43, 0);
        const sx = ctx.worldX + side * dist * cos;
        const sz = ctx.worldZ - side * dist * sin;
        obstacles.push({ x: sx, z: sz, radius: 0.3, topY: ctx.worldY + 0.465 });
        seats.push({
          label: `${ctx.label}·茶座`,
          x: sx,
          y: ctx.worldY + 0.465,
          z: sz,
          facingYaw: Math.atan2(ctx.worldX - sx, ctx.worldZ - sz),
          seatOffsetForward: 0.12,
          interactRadius: 1.2,
        });
      }
      break;
    }

    // ── 野餐垫（编织格子野餐毯 + 提篮 + 茶点 + 双坐席！） ──
    case 'picnic_blanket': {
      const blanketMat = makeTexturedMat('#e8c2a8', { pair: tex?.blanket, roughness: 0.9, bumpScale: 0.02 });
      const matMesh = add(new THREE.BoxGeometry(2.05, 0.025, 1.55), blanketMat, 0, 0.0125, 0, false);
      matMesh.receiveShadow = true;
      // Woven picnic basket + porcelain tea & pastry plate
      const basketMat = makeTexturedMat('#c4986c', { pair: tex?.terracotta, roughness: 0.86 });
      add(new THREE.BoxGeometry(0.46, 0.28, 0.34), basketMat, -0.52, 0.16, -0.34);
      const handle = add(new THREE.TorusGeometry(0.18, 0.022, 8, 18, Math.PI), darkWoodMat, -0.52, 0.3, -0.34);
      handle.rotation.y = Math.PI * 0.5;
      add(new THREE.CylinderGeometry(0.18, 0.19, 0.02, 18), porcelainMat, 0.12, 0.04, 0.05);
      add(new THREE.SphereGeometry(0.075, 12, 10), porcelainMat, 0.08, 0.11, 0.04);
      add(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 12), porcelainMat, 0.22, 0.075, 0.1);

      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const lx of [-0.42, 0.46]) {
        const wx = ctx.worldX + lx * cos + 0.28 * sin;
        const wz = ctx.worldZ - lx * sin + 0.28 * cos;
        seats.push({
          label: `${ctx.label}·野餐位`,
          x: wx,
          y: ctx.worldY + 0.12,
          z: wz,
          facingYaw: Math.atan2(ctx.worldX - wx, ctx.worldZ - wz),
          seatOffsetForward: 0.04,
          interactRadius: 1.25,
        });
      }
      break;
    }

    // ── 风车（木杆 + 旋转四叶彩翼风车！） ──
    case 'pinwheel': {
      add(new THREE.CylinderGeometry(0.028, 0.036, 1.48, 10), woodMat, 0, 0.74, 0);
      const rotor = new THREE.Group();
      rotor.position.set(0, 1.46, 0.05);
      holder.add(rotor);
      const bladeCols = ['#ff9ebb', '#ffe07d', '#7cd8ff', '#a9f0c4'];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.16, 0.42, 3),
          makeTexturedMat(bladeCols[i], { pair: tex?.linen, roughness: 0.65, side: THREE.DoubleSide })
        );
        blade.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0);
        blade.rotation.z = a - Math.PI * 0.5;
        blade.rotation.x = 0.28;
        rotor.add(blade);
      }
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), goldMat));
      updater = (elapsed) => {
        rotor.rotation.z = -elapsed * 2.4;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.18 });
      break;
    }

    // ── 生日彩旗 / 凯旋挂旗（双木桩 + 弧形彩色三角彩旗串！） ──
    case 'party_flags': {
      const span = 1.08;
      for (const sx of [-span, span]) {
        add(new THREE.CylinderGeometry(0.035, 0.044, 1.92, 10), woodMat, sx, 0.96, 0);
        add(new THREE.SphereGeometry(0.065, 10, 8), goldMat, sx, 1.94, 0, false);
      }
      const ropeCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-span, 1.84, 0),
        new THREE.Vector3(0, 1.42, 0),
        new THREE.Vector3(span, 1.84, 0)
      );
      add(new THREE.TubeGeometry(ropeCurve, 20, 0.012, 6, false), darkWoodMat, 0, 0, 0, false);
      const flagCols = ['#ff8fb1', '#ffd978', '#78d2ff', '#a8e6b8', '#c6a2ff'];
      const pennants: THREE.Mesh[] = [];
      for (let i = 1; i <= 7; i++) {
        const pt = ropeCurve.getPoint(i / 8);
        const tri = add(
          new THREE.ConeGeometry(0.11, 0.24, 3),
          makeTexturedMat(flagCols[i % flagCols.length], { pair: tex?.fabric, roughness: 0.72, side: THREE.DoubleSide }),
          pt.x,
          pt.y - 0.12,
          0
        );
        tri.rotation.x = Math.PI;
        pennants.push(tri);
      }
      updater = (elapsed) => {
        pennants.forEach((p, idx) => {
          p.rotation.z = Math.sin(elapsed * 2.8 + idx * 0.6) * 0.16;
        });
      };
      break;
    }

    // ── 派对围栏灯（弧形木桩 + 7 颗暖光串灯！） ──
    case 'light_fence': {
      const span = 1.05;
      for (const sx of [-span, span]) {
        add(new THREE.CylinderGeometry(0.05, 0.06, 0.95, 10), woodMat, sx, 0.475, 0);
      }
      const archCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-span, 0.9, 0),
        new THREE.Vector3(0, 1.62, 0),
        new THREE.Vector3(span, 0.9, 0)
      );
      add(new THREE.TubeGeometry(archCurve, 22, 0.022, 8, false), darkWoodMat, 0, 0, 0);
      const bulbMat = createGlowMaterial('#ffe399', 1.85);
      for (let i = 1; i <= 7; i++) {
        const pt = archCurve.getPoint(i / 8);
        add(new THREE.SphereGeometry(0.068, 10, 8), bulbMat, pt.x, pt.y - 0.06, 0, false);
      }
      const light = new THREE.PointLight('#ffd88a', 1.65, 5.2, 1.7);
      light.position.set(0, 1.45, 0);
      holder.add(light);
      updater = (elapsed) => {
        light.intensity = 1.55 + Math.sin(elapsed * 3.4) * 0.18;
      };
      break;
    }

    // ── 派对礼炮 / 徽章礼炮（带双轮木架礼炮 + 星光礼花粒子！） ──
    case 'cannon': {
      const barrelMat = makeTexturedMat('#4f556e', { pair: tex?.stone, roughness: 0.42, metalness: 0.45, rim: '#ffe0a3' });
      const barrel = add(new THREE.CylinderGeometry(0.18, 0.13, 0.76, 16), barrelMat, 0, 0.46, 0);
      barrel.rotation.x = 0.72;
      const rim = add(new THREE.TorusGeometry(0.18, 0.028, 8, 20), goldMat, 0, 0.74, 0.25, false);
      rim.rotation.x = 0.72 + Math.PI * 0.5;
      // Wooden carriage & twin wheels
      for (const sx of [-0.24, 0.24]) {
        const wheel = add(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16), woodMat, sx, 0.22, -0.04);
        wheel.rotation.z = Math.PI * 0.5;
      }
      const sparkMat = createGlowMaterial('#ffe28a', 1.7);
      const sparks: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        sparks.push(add(new THREE.OctahedronGeometry(0.04, 0), sparkMat, 0, 0.85, 0.35, false));
      }
      updater = (elapsed) => {
        sparks.forEach((s, i) => {
          const t = (elapsed * 0.9 + i / 6) % 1;
          const a = i * 1.1;
          s.position.set(Math.cos(a) * t * 0.35, 0.78 + t * 0.75 - t * t * 0.35, 0.3 + t * 0.55);
          s.scale.setScalar(Math.sin(t * Math.PI) * 1.1);
        });
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.38, topY: ctx.worldY + 0.65 });
      break;
    }

    // ── 气球拱门（2.5m 彩色拱形气球门！） ──
    case 'balloon_arch': {
      const cols = ['#ff9ebb', '#ffe07d', '#86dcff', '#b5f0c0', '#d0a8ff'];
      const archCurve = new THREE.CatmullRomCurve3(
        Array.from({ length: 15 }, (_, i) => {
          const t = (i / 14) * Math.PI;
          return new THREE.Vector3(-Math.cos(t) * 1.15, 0.25 + Math.sin(t) * 2.15, 0);
        })
      );
      for (let i = 0; i < 15; i++) {
        const pt = archCurve.getPoint(i / 14);
        const b = add(
          new THREE.SphereGeometry(0.22, 14, 12),
          makeTexturedMat(cols[i % cols.length], { pair: tex?.linen, roughness: 0.32, rim: '#ffffff' }),
          pt.x,
          pt.y,
          (i % 2 ? 0.06 : -0.06)
        );
        b.scale.set(0.95, 1.12, 0.95);
      }
      break;
    }

    case 'brick': {
      const isVertical = /Vertical/i.test(ctx.itemName);
      const w = isVertical ? 0.56 : 1.12;
      const h = isVertical ? 1.04 : 0.44;
      const d = 0.56;
      add(new THREE.BoxGeometry(w, h, d), stoneMat, 0, h * 0.5, 0);
      add(new THREE.BoxGeometry(w * 0.94, 0.045, d * 0.94), goldMat, 0, h * 0.5, 0, false);
      add(new THREE.BoxGeometry(w * 1.03, 0.06, d * 1.03), carvedStoneMat, 0, 0.03, 0);
      obstacles.push({
        x: ctx.worldX,
        z: ctx.worldZ,
        radius: Math.hypot(w, d) * 0.5,
        halfW: w * 0.5,
        halfD: d * 0.5,
        rotY: ctx.propYaw,
        topY: ctx.worldY + h,
      });
      break;
    }

    case 'cube': {
      const isTall = /Tall|Podium/i.test(ctx.itemName);
      const isSmall = /Small/i.test(ctx.itemName);
      const isChest = /Chest|Box/i.test(ctx.itemName);
      const w = isSmall ? 0.56 : 0.84;
      const h = isTall ? 1.1 : isSmall ? 0.56 : isChest ? 0.62 : 0.84;
      const d = isSmall ? 0.56 : isChest ? 0.66 : 0.84;
      add(new THREE.BoxGeometry(w, h, d), isChest ? woodMat : stoneMat, 0, h * 0.5, 0);
      add(new THREE.BoxGeometry(w + 0.04, 0.06, d + 0.04), goldMat, 0, h - 0.06, 0, false);
      obstacles.push({
        x: ctx.worldX,
        z: ctx.worldZ,
        radius: Math.hypot(w, d) * 0.5,
        halfW: w * 0.5,
        halfD: d * 0.5,
        rotY: ctx.propYaw,
        topY: ctx.worldY + h,
      });
      break;
    }

    case 'cylinder': {
      const isBounce = /BouncePad/i.test(ctx.itemName);
      const r = isBounce ? 0.62 : 0.44;
      const h = isBounce ? 0.24 : 0.88;
      add(new THREE.CylinderGeometry(r, r * 1.05, h, 24), carvedStoneMat, 0, h * 0.5, 0);
      add(new THREE.TorusGeometry(r * 0.88, 0.035, 10, 32), goldMat, 0, h + 0.01, 0, false).rotation.x = Math.PI * 0.5;
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: r, topY: ctx.worldY + h });
      break;
    }

    case 'sphere': {
      const isSnow = /Snowman/i.test(ctx.itemName);
      const isBall = /BeachBall/i.test(ctx.itemName);
      const isHeart = /MeteorHeart/i.test(ctx.itemName);
      const r = isSnow ? 0.44 : 0.42;
      const sphereMat = isSnow
        ? makeTexturedMat('#f3f7ff', { pair: tex?.plaster, roughness: 0.62, rim: '#cde8ff' })
        : isBall
          ? makeTexturedMat('#ff8a6b', { pair: tex?.linen, roughness: 0.35, rim: '#fff0a8' })
          : isHeart
            ? createGlowMaterial('#ff8db8', 1.45)
            : carvedStoneMat;
      add(new THREE.SphereGeometry(r, 24, 18), sphereMat, 0, r, 0);
      if (isSnow) {
        add(new THREE.SphereGeometry(0.27, 20, 14), sphereMat, 0, r * 2 + 0.16, 0);
        const nose = add(
          new THREE.ConeGeometry(0.05, 0.22, 10),
          makeTexturedMat('#ff8c42', { pair: tex?.terracotta, roughness: 0.6 }),
          0,
          r * 2 + 0.16,
          0.28
        );
        nose.rotation.x = Math.PI * 0.5;
      }
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: r, topY: ctx.worldY + r * 1.85 });
      break;
    }

    case 'sandcastle': {
      const sandMat = makeTexturedMat('#e6cfa3', { pair: tex?.plaster, roughness: 0.9, bumpScale: 0.024 });
      add(new THREE.BoxGeometry(0.92, 0.44, 0.92), sandMat, 0, 0.22, 0);
      for (const sx of [-0.42, 0.42]) {
        for (const sz of [-0.42, 0.42]) {
          add(new THREE.CylinderGeometry(0.16, 0.19, 0.68, 12), sandMat, sx, 0.34, sz);
          add(new THREE.ConeGeometry(0.19, 0.28, 12), terracottaMat, sx, 0.82, sz);
        }
      }
      add(new THREE.CylinderGeometry(0.22, 0.25, 0.86, 14), sandMat, 0, 0.43, 0);
      add(new THREE.ConeGeometry(0.26, 0.36, 14), makeTexturedMat('#6ba8d6', { pair: tex?.fabric, roughness: 0.68 }), 0, 1.04, 0);
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.64, topY: ctx.worldY + 0.5 });
      break;
    }

    case 'bonfire':
    case 'brazier': {
      const isBonfire = modelId === 'bonfire';
      const darkMetal = makeTexturedMat('#4a4458', { pair: tex?.stone, roughness: 0.55, metalness: 0.32, rim: '#ffba73' });
      if (isBonfire) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          add(new THREE.DodecahedronGeometry(0.18, 0), carvedStoneMat, Math.cos(a) * 0.54, 0.12, Math.sin(a) * 0.54);
        }
        for (let i = 0; i < 3; i++) {
          const log = add(new THREE.CylinderGeometry(0.06, 0.075, 0.85, 8), darkWoodMat, 0, 0.16, 0);
          log.rotation.set(0.42, (i * Math.PI) / 3, 0.35);
        }
      } else {
        add(new THREE.CylinderGeometry(0.28, 0.36, 0.42, 14), carvedStoneMat, 0, 0.21, 0);
        add(new THREE.CylinderGeometry(0.46, 0.26, 0.24, 16), darkMetal, 0, 0.5, 0);
        add(new THREE.TorusGeometry(0.44, 0.032, 8, 24), goldMat, 0, 0.61, 0, false).rotation.x = Math.PI * 0.5;
      }
      const fire = createHearthFire(isBonfire ? 1.7 : 3.4);
      fire.position.set(0, isBonfire ? 0.06 : 0.44, 0);
      fire.scale.setScalar(isBonfire ? 1.12 : 0.86);
      holder.add(fire);
      const fireLight = new THREE.PointLight('#ffac57', isBonfire ? 2.4 : 1.9, 6.8, 1.7);
      fireLight.position.set(0, isBonfire ? 0.72 : 1.0, 0);
      holder.add(fireLight);
      const flames = collectFlames(holder);
      updater = (elapsed, delta) => {
        for (const f of flames) f.update(elapsed, delta);
        fireLight.intensity = (isBonfire ? 2.25 : 1.85) + Math.sin(elapsed * 5.8) * 0.24;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: isBonfire ? 0.68 : 0.48 });
      break;
    }

    case 'torch': {
      add(new THREE.CylinderGeometry(0.045, 0.06, 1.42, 10), woodMat, 0, 0.71, 0);
      add(new THREE.CylinderGeometry(0.12, 0.06, 0.2, 10), makeTexturedMat('#4c4659', { pair: tex?.stone, roughness: 0.55 }), 0, 1.44, 0);
      const flame = createStylizedFlame({ height: 0.34, radius: 0.11, turbulence: 1.15, sparkCount: 8, sparkRise: 0.65, sparkSpread: 0.14, haloScale: 2.5, seed: 2.3 });
      flame.position.set(0, 1.52, 0);
      holder.add(flame);
      const light = new THREE.PointLight('#ffb75e', 1.95, 6.2, 1.7);
      light.position.set(0, 1.72, 0);
      holder.add(light);
      const flames = collectFlames(holder);
      updater = (elapsed, delta) => {
        for (const f of flames) f.update(elapsed, delta);
        light.intensity = 1.85 + Math.sin(elapsed * 5.1) * 0.22;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.22 });
      break;
    }

    case 'jar_round':
    case 'jar_tall': {
      const isTall = modelId === 'jar_tall';
      const isCrystal = /Crystal|Rose/i.test(ctx.itemName);
      const jarMat = isCrystal
        ? new THREE.MeshStandardMaterial({ color: '#a8dcff', emissive: '#6cb8ff', emissiveIntensity: 0.45, transparent: true, opacity: 0.72, roughness: 0.15 })
        : terracottaMat;
      const pts = isTall
        ? [
            new THREE.Vector2(0.01, 0),
            new THREE.Vector2(0.2, 0),
            new THREE.Vector2(0.32, 0.32),
            new THREE.Vector2(0.28, 0.64),
            new THREE.Vector2(0.15, 0.84),
            new THREE.Vector2(0.2, 0.94),
          ]
        : [
            new THREE.Vector2(0.01, 0),
            new THREE.Vector2(0.22, 0),
            new THREE.Vector2(0.38, 0.28),
            new THREE.Vector2(0.34, 0.52),
            new THREE.Vector2(0.18, 0.66),
            new THREE.Vector2(0.22, 0.72),
          ];
      add(new THREE.LatheGeometry(pts, 22), jarMat, 0, 0, 0);
      if (isCrystal) {
        add(new THREE.OctahedronGeometry(0.12, 0), createGlowMaterial('#ffe2a8', 1.6), 0, 0.4, 0, false);
      }
      const h = isTall ? 0.94 : 0.72;
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.36, topY: ctx.worldY + h });
      break;
    }

    case 'vase': {
      const isSunflower = /Sunflower/i.test(ctx.itemName);
      const isRose = /Rose/i.test(ctx.itemName);
      const pts = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.14, 0),
        new THREE.Vector2(0.22, 0.2),
        new THREE.Vector2(0.11, 0.42),
        new THREE.Vector2(0.15, 0.5),
      ];
      add(new THREE.LatheGeometry(pts, 18), porcelainMat, 0, 0, 0);
      const flowerCol = isSunflower ? '#ffd24d' : isRose ? '#ff6f8e' : '#b794ff';
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const stem = add(new THREE.CylinderGeometry(0.014, 0.016, 0.36, 6), leafMat, Math.cos(a) * 0.05, 0.62, Math.sin(a) * 0.05);
        stem.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
        const fl = buildLotusFlower(flowerCol, '#fffbe8', 0.72);
        fl.position.set(Math.cos(a) * 0.11, 0.78 + (i % 2) * 0.05, Math.sin(a) * 0.11);
        holder.add(fl);
      }
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.24, topY: ctx.worldY + 0.5 });
      break;
    }

    // ── 栖木 / 枯树（真实分叉大树 + 可落座栖息枝干！） ──
    case 'tree_perch': {
      const isSpooky = /Mischief|Dark/i.test(ctx.itemName);
      const barkMat = makeTexturedMat(isSpooky ? '#4c3e4c' : '#80624d', {
        pair: tex?.wood,
        roughness: 0.86,
        bumpScale: 0.026,
        rim: isSpooky ? '#d49eff' : '#ffe2b8',
      });
      // Main curved trunk rising from flared roots to forked limbs
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-0.08, 0.55, 0.04),
        new THREE.Vector3(0.06, 1.15, -0.02),
        new THREE.Vector3(0.16, 1.72, 0.05),
      ]);
      add(new THREE.TubeGeometry(trunkCurve, 18, 0.14, 10, false), barkMat, 0, 0, 0);
      // Flared base roots
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const root = add(new THREE.CylinderGeometry(0.06, 0.11, 0.42, 8), barkMat, Math.cos(a) * 0.14, 0.12, Math.sin(a) * 0.14);
        root.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
      }
      // Horizontal left perch branch (sittable at y ≈ 0.88!) + upper right canopy branch
      const perchBranch = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.02, 0.82, 0.02),
        new THREE.Vector3(-0.56, 0.9, 0.04),
        new THREE.Vector3(-1.05, 1.02, -0.04),
      ]);
      add(new THREE.TubeGeometry(perchBranch, 14, 0.085, 8, false), barkMat, 0, 0, 0);

      const upperBranch = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.08, 1.38, 0),
        new THREE.Vector3(0.62, 1.66, -0.06),
        new THREE.Vector3(1.02, 1.88, 0.04),
      ]);
      add(new THREE.TubeGeometry(upperBranch, 12, 0.068, 8, false), barkMat, 0, 0, 0);

      const twigBranch = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14, 1.66, 0.04),
        new THREE.Vector3(-0.28, 2.02, 0.08),
        new THREE.Vector3(-0.62, 2.18, 0.02),
      ]);
      add(new THREE.TubeGeometry(twigBranch, 10, 0.052, 8, false), barkMat, 0, 0, 0);

      // Foliage tufts & blossoms (or glowing autumn/mischief leaves + hanging lantern)
      const foliageMat = isSpooky
        ? makeTexturedMat('#b86842', { map: tex?.leaf, roughness: 0.72, rim: '#ffb870', side: THREE.DoubleSide })
        : leafMat;
      const canopySpots: [number, number, number, number][] = [
        [0.18, 1.88, 0.05, 0.34],
        [0.95, 1.92, 0.04, 0.28],
        [-0.58, 2.18, 0.02, 0.28],
        [-1.02, 1.08, -0.04, 0.22],
      ];
      for (const [cx, cy, cz, cr] of canopySpots) {
        const puff = add(new THREE.DodecahedronGeometry(cr, 1), foliageMat, cx, cy, cz);
        puff.scale.set(1.25, 0.78, 1.15);
        if (!isSpooky) {
          const fl = buildLotusFlower('#ffb7cf', '#fff5f8', 0.65);
          fl.position.set(cx + 0.08, cy + cr * 0.5, cz + 0.08);
          holder.add(fl);
        }
      }
      if (isSpooky) {
        const lamp = add(new THREE.SphereGeometry(0.09, 10, 8), createGlowMaterial('#ffb75e', 1.7), 0.78, 1.48, -0.04, false);
        const light = new THREE.PointLight('#ffaa4f', 1.4, 4.5, 1.8);
        light.position.copy(lamp.position);
        holder.add(light);
      }

      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.28 });
      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      // Sit right on the inviting lower perch branch!
      const px = ctx.worldX + -0.56 * cos;
      const pz = ctx.worldZ - -0.56 * sin;
      seats.push({
        label: `${ctx.label}·树枝`,
        x: px,
        y: ctx.worldY + 0.96,
        z: pz,
        facingYaw: ctx.propYaw,
        seatOffsetForward: 0.08,
        interactRadius: 1.55,
      });
      break;
    }

    // ── 吊床（双木架 + 弧形编织吊床布 + 靠枕 + 轻摇 + 按 E 可躺！） ──
    case 'hammock': {
      const halfSpan = 1.18;
      // Sturdy slanted wooden stand posts + cross base feet
      for (const sx of [-halfSpan, halfSpan]) {
        const post = add(new THREE.CylinderGeometry(0.055, 0.068, 1.38, 10), woodMat, sx, 0.64, 0);
        post.rotation.z = sx > 0 ? -0.24 : 0.24;
        const foot = add(new THREE.BoxGeometry(0.24, 0.07, 0.68), darkWoodMat, sx * 0.92, 0.035, 0);
        foot.receiveShadow = true;
      }
      // Swaying hammock sling group suspended between the two post tops
      const slingGroup = new THREE.Group();
      slingGroup.position.set(0, 1.22, 0);
      holder.add(slingGroup);

      const ropeMat = makeTexturedMat('#dcc6a3', { pair: tex?.linen, roughness: 0.9 });
      for (const sx of [-1, 1]) {
        for (const sz of [-0.22, 0.22]) {
          const ropeCurve = new THREE.LineCurve3(
            new THREE.Vector3(sx * (halfSpan + 0.12), 0, 0),
            new THREE.Vector3(sx * 0.82, -0.42, sz)
          );
          const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 6, 0.015, 6, false), ropeMat);
          slingGroup.add(rope);
        }
      }

      // Curved woven hammock fabric bed (sagging smoothly to y = 0.62 in world space!)
      const bedGeo = new THREE.PlaneGeometry(1.74, 0.78, 18, 6);
      const posAttr = bedGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i); // becomes Z after -PI/2 X rotation
        const nx = x / 0.87;
        const ny = y / 0.39;
        // Deep gentle catenary sag along length + slight cradle curve across width
        const sag = -0.62 + nx * nx * 0.22 + ny * ny * 0.1;
        posAttr.setZ(i, sag);
      }
      bedGeo.computeVertexNormals();
      const bedMat = makeTexturedMat('#e6b78a', { pair: tex?.blanket, roughness: 0.86, side: THREE.DoubleSide });
      const bedMesh = new THREE.Mesh(bedGeo, bedMat);
      bedMesh.rotation.x = -Math.PI * 0.5;
      bedMesh.castShadow = true;
      bedMesh.receiveShadow = true;
      slingGroup.add(bedMesh);

      // Soft pillow at the head end of the hammock
      const pillow = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.12, 0.44),
        makeTexturedMat('#fff2dc', { pair: tex?.cushionTop, roughness: 0.85 })
      );
      pillow.position.set(-0.56, -0.5, 0);
      pillow.rotation.z = -0.22;
      slingGroup.add(pillow);

      updater = (elapsed) => {
        slingGroup.rotation.x = Math.sin(elapsed * 1.35) * 0.055;
      };

      const cos = Math.cos(ctx.propYaw);
      const sin = Math.sin(ctx.propYaw);
      for (const sx of [-halfSpan, halfSpan]) {
        obstacles.push({ x: ctx.worldX + sx * cos, z: ctx.worldZ - sx * sin, radius: 0.24 });
      }
      seats.push({
        label: ctx.label,
        x: ctx.worldX,
        y: ctx.worldY + 0.64,
        z: ctx.worldZ,
        facingYaw: ctx.propYaw + Math.PI * 0.5,
        seatOffsetForward: 0,
        interactRadius: 1.55,
        posture: 'lie',
      });
      break;
    }

    // ── 屏风 / 舞台帷幕（三折木框织布屏风，按颜色区分蓝/黄/绿/红！） ──
    case 'screen_divider': {
      const screenCol = /Blue/i.test(ctx.itemName) ? '#5a82c4'
        : /Yellow/i.test(ctx.itemName) ? '#e8c468'
        : /Green/i.test(ctx.itemName) ? '#63a88a'
        : /Red/i.test(ctx.itemName) ? '#c96862'
        : /Curtain/i.test(ctx.itemName) ? '#8a526e'
        : '#d6c4ae';
      const panelFabric = makeTexturedMat(screenCol, { pair: tex?.fabric, roughness: 0.84, side: THREE.DoubleSide });
      const panelW = 0.72;
      const panelH = 1.72;
      const configs: [number, number, number][] = [
        [-0.68, 0.14, 0.36],
        [0, 0, 0],
        [0.68, 0.14, -0.36],
      ];
      for (const [px, pz, ry] of configs) {
        const panel = new THREE.Group();
        panel.position.set(px, panelH * 0.5, pz);
        panel.rotation.y = ry;
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(panelW - 0.08, panelH - 0.14, 0.025), panelFabric);
        cloth.castShadow = true;
        cloth.receiveShadow = true;
        panel.add(cloth);
        for (const sx of [-panelW * 0.5, panelW * 0.5]) {
          const stile = new THREE.Mesh(new THREE.BoxGeometry(0.055, panelH, 0.055), woodMat);
          stile.position.x = sx;
          panel.add(stile);
        }
        for (const sy of [-panelH * 0.5 + 0.04, panelH * 0.5 - 0.04]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(panelW + 0.04, 0.055, 0.055), woodMat);
          rail.position.y = sy;
          panel.add(rail);
        }
        holder.add(panel);
      }
      obstacles.push({
        x: ctx.worldX,
        z: ctx.worldZ,
        radius: 0.95,
        halfW: 1.0,
        halfD: 0.22,
        rotY: ctx.propYaw,
      });
      break;
    }

    // ── 向日葵缀边木梯（真实双立柱木梯 + 6 级横档 + 向日葵花朵！） ──
    case 'ladder': {
      const h = 2.05;
      const w = 0.56;
      const ladderGroup = new THREE.Group();
      ladderGroup.rotation.x = -0.18;
      holder.add(ladderGroup);
      for (const sx of [-w * 0.5, w * 0.5]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, h, 10), woodMat);
        rail.position.set(sx, h * 0.5, 0);
        rail.castShadow = true;
        ladderGroup.add(rail);
      }
      for (let i = 0; i < 6; i++) {
        const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, w, 8), darkWoodMat);
        rung.position.set(0, 0.28 + i * 0.3, 0);
        rung.rotation.z = Math.PI * 0.5;
        ladderGroup.add(rung);
      }
      if (/Sunflower/i.test(ctx.itemName)) {
        const fl = buildLotusFlower('#ffd24d', '#ff9d2e', 0.9);
        fl.position.set(w * 0.5, h - 0.18, 0.06);
        fl.rotation.x = Math.PI * 0.5;
        ladderGroup.add(fl);
      }
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.38 });
      break;
    }

    // ── 吊环（雕石底座 + 高悬金色星光飞环！） ──
    case 'hoop': {
      add(new THREE.CylinderGeometry(0.28, 0.34, 0.14, 16), carvedStoneMat, 0, 0.07, 0);
      add(new THREE.CylinderGeometry(0.045, 0.055, 1.15, 10), woodMat, 0, 0.64, 0);
      const ring = add(new THREE.TorusGeometry(0.72, 0.045, 12, 36), goldMat, 0, 1.88, 0, false);
      const light = new THREE.PointLight('#ffe499', 1.25, 4.4, 1.8);
      light.position.set(0, 1.88, 0);
      holder.add(light);
      updater = (elapsed) => {
        ring.rotation.y = Math.sin(elapsed * 0.8) * 0.12;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.32 });
      break;
    }

    // ── 蝴蝶喷泉（雕石双层水池 + 动态水波 + 盘旋发光金蝶！） ──
    case 'fountain': {
      const basinProfile = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.55, 0),
        new THREE.Vector2(0.72, 0.14),
        new THREE.Vector2(0.74, 0.44),
        new THREE.Vector2(0.64, 0.46),
        new THREE.Vector2(0.6, 0.14),
        new THREE.Vector2(0.01, 0.12),
      ];
      add(new THREE.LatheGeometry(basinProfile, 28), carvedStoneMat, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.14, 0.18, 0.72, 14), carvedStoneMat, 0, 0.36, 0);
      add(new THREE.CylinderGeometry(0.32, 0.16, 0.16, 18), carvedStoneMat, 0, 0.72, 0);
      const water = createTubWaterMaterial('#78dcff', '#fff9eb');
      const disk = add(new THREE.CircleGeometry(0.61, 24), water.material, 0, 0.38, 0, false);
      disk.rotation.x = -Math.PI * 0.5;
      // Orbiting glowing golden butterflies
      const bMat = createGlowMaterial('#ffe082', 1.75);
      const butterflies: THREE.Group[] = [];
      for (let i = 0; i < 5; i++) {
        const bf = new THREE.Group();
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.08), bMat);
          wing.position.x = side * 0.055;
          bf.add(wing);
        }
        holder.add(bf);
        butterflies.push(bf);
      }
      updater = (elapsed) => {
        water.uniforms.uTime.value = elapsed;
        butterflies.forEach((bf, i) => {
          const a = elapsed * (0.9 + i * 0.15) + i * 1.25;
          const r = 0.45 + Math.sin(elapsed * 1.4 + i) * 0.14;
          bf.position.set(Math.cos(a) * r, 0.95 + Math.sin(elapsed * 2.2 + i * 1.7) * 0.22, Math.sin(a) * r);
          bf.rotation.y = -a;
          const flap = Math.sin(elapsed * 11 + i * 2) * 0.65;
          bf.children[0].rotation.y = flap;
          bf.children[1].rotation.y = -flap;
        });
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.74, topY: ctx.worldY + 0.45 });
      break;
    }

    // ── 旋转木马（红金庆典华盖 + 缓缓旋转星光木马！） ──
    case 'carousel': {
      add(new THREE.CylinderGeometry(0.86, 0.92, 0.16, 24), woodMat, 0, 0.08, 0);
      add(new THREE.CylinderGeometry(0.12, 0.16, 1.85, 14), goldMat, 0, 0.98, 0, false);
      const spinGroup = new THREE.Group();
      holder.add(spinGroup);
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(0.98, 0.48, 12),
        makeTexturedMat('#d45d5d', { pair: tex?.fabric, roughness: 0.68, rim: '#ffe29c' })
      );
      canopy.position.y = 1.98;
      spinGroup.add(canopy);
      const horseMat = makeTexturedMat('#fff2dd', { map: tex?.porcelain, roughness: 0.42 });
      const horses: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const rx = Math.cos(a) * 0.6;
        const rz = Math.sin(a) * 0.6;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.65, 8), goldMat);
        rod.position.set(rx, 0.98, rz);
        spinGroup.add(rod);
        const horse = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.22, 6, 10), horseMat);
        horse.position.set(rx, 0.72, rz);
        horse.rotation.z = Math.PI * 0.5;
        horse.rotation.y = -a;
        spinGroup.add(horse);
        horses.push(horse);
      }
      const light = new THREE.PointLight('#ffd685', 1.4, 4.8, 1.8);
      light.position.set(0, 1.65, 0);
      holder.add(light);
      updater = (elapsed) => {
        spinGroup.rotation.y = elapsed * 0.55;
        horses.forEach((h, i) => {
          h.position.y = 0.72 + Math.sin(elapsed * 2.4 + i * Math.PI * 0.5) * 0.1;
        });
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.92, topY: ctx.worldY + 0.18 });
      break;
    }

    // ── 魔法坩埚（黑铁圆釜 + 荧光翠绿魔药 + 底部柴火！） ──
    case 'cauldron': {
      const ironMat = makeTexturedMat('#302d3d', { pair: tex?.stone, roughness: 0.48, metalness: 0.45, rim: '#7effb2' });
      const potProfile = [
        new THREE.Vector2(0.01, 0.16),
        new THREE.Vector2(0.36, 0.18),
        new THREE.Vector2(0.56, 0.44),
        new THREE.Vector2(0.52, 0.76),
        new THREE.Vector2(0.56, 0.84),
        new THREE.Vector2(0.45, 0.84),
        new THREE.Vector2(0.44, 0.56),
        new THREE.Vector2(0.01, 0.54),
      ];
      add(new THREE.LatheGeometry(potProfile, 24), ironMat, 0, 0, 0);
      const brew = createTubWaterMaterial('#49e89b', '#d9ffea');
      const brewDisk = add(new THREE.CircleGeometry(0.45, 22), brew.material, 0, 0.76, 0, false);
      brewDisk.rotation.x = -Math.PI * 0.5;
      const fire = createHearthFire(6.2);
      fire.scale.setScalar(0.68);
      holder.add(fire);
      const glow = new THREE.PointLight('#66ffaa', 1.65, 4.8, 1.8);
      glow.position.set(0, 1.05, 0);
      holder.add(glow);
      const flames = collectFlames(holder);
      updater = (elapsed, delta) => {
        brew.uniforms.uTime.value = elapsed * 1.4;
        for (const f of flames) f.update(elapsed, delta);
        glow.intensity = 1.55 + Math.sin(elapsed * 4.2) * 0.25;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.58, topY: ctx.worldY + 0.84 });
      break;
    }

    // ── 彩虹泡泡机（雕花铜壶 + 漂浮上升彩虹泡泡！） ──
    case 'bubble_machine': {
      add(new THREE.CylinderGeometry(0.28, 0.34, 0.42, 18), terracottaMat, 0, 0.21, 0);
      add(new THREE.TorusGeometry(0.22, 0.03, 10, 20), goldMat, 0, 0.52, 0, false);
      const bubbleMat = new THREE.MeshStandardMaterial({
        color: '#d6f4ff',
        emissive: '#b89cff',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.55,
        roughness: 0.08,
        metalness: 0.2,
      });
      const bubbles: THREE.Mesh[] = [];
      for (let i = 0; i < 8; i++) {
        bubbles.push(add(new THREE.SphereGeometry(0.08 + (i % 3) * 0.03, 12, 10), bubbleMat, 0, 0.6, 0, false));
      }
      updater = (elapsed) => {
        bubbles.forEach((b, i) => {
          const t = (elapsed * 0.38 + i / 8) % 1;
          const a = i * 1.3 + elapsed * 0.6;
          b.position.set(Math.cos(a) * t * 0.55, 0.56 + t * 1.85, Math.sin(a) * t * 0.55);
          b.scale.setScalar(Math.sin(t * Math.PI) * 1.15);
        });
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.36, topY: ctx.worldY + 0.44 });
      break;
    }

    // ── 雪花水晶球（木雕底座 + 透明水晶球 + 飘雪微景！） ──
    case 'snow_globe': {
      add(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 20), darkWoodMat, 0, 0.11, 0);
      add(new THREE.TorusGeometry(0.32, 0.025, 8, 24), goldMat, 0, 0.22, 0, false).rotation.x = Math.PI * 0.5;
      add(new THREE.ConeGeometry(0.14, 0.32, 8), leafMat, 0, 0.42, 0);
      const glass = new THREE.MeshStandardMaterial({
        color: '#dff4ff',
        emissive: '#8fd2ff',
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.38,
        roughness: 0.08,
      });
      add(new THREE.SphereGeometry(0.38, 22, 16), glass, 0, 0.56, 0, false);
      const flakes: THREE.Mesh[] = [];
      const flakeMat = createGlowMaterial('#ffffff', 1.4);
      for (let i = 0; i < 10; i++) {
        flakes.push(add(new THREE.OctahedronGeometry(0.022, 0), flakeMat, 0, 0.56, 0, false));
      }
      updater = (elapsed) => {
        flakes.forEach((f, i) => {
          const t = (elapsed * 0.45 + i * 0.13) % 1;
          const a = i * 2.1 + elapsed * 0.9;
          const r = 0.08 + (i % 3) * 0.07;
          f.position.set(Math.cos(a) * r, 0.84 - t * 0.54, Math.sin(a) * r);
        });
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.38, topY: ctx.worldY + 0.92 });
      break;
    }

    // ── 敞口三角帆布帐篷（真正可看到内部暖灯与坐垫的 A 字帐篷！） ──
    case 'tent': {
      const isUmbrella = /Umbrella/i.test(ctx.itemName);
      if (isUmbrella) {
        add(new THREE.CylinderGeometry(0.04, 0.045, 2.05, 10), woodMat, 0, 1.02, 0);
        add(new THREE.ConeGeometry(1.32, 0.44, 10, 1, true), fabricMat, 0, 2.04, 0);
        add(new THREE.CylinderGeometry(0.22, 0.28, 0.08, 16), carvedStoneMat, 0, 0.04, 0);
      } else {
        // True open-front A-frame triangular prism tent: left wall + right wall + back triangle + ridge pole + front X-poles!
        const tentH = 1.62;
        const halfW = 1.08;
        const depth = 1.78;
        const slopeLen = Math.hypot(halfW, tentH);
        const slopeAngle = Math.atan2(halfW, tentH);

        for (const side of [-1, 1]) {
          const wall = add(new THREE.PlaneGeometry(slopeLen, depth), fabricMat, side * halfW * 0.5, tentH * 0.5, 0);
          wall.rotation.x = -Math.PI * 0.5;
          wall.rotation.y = side * (Math.PI * 0.5 - slopeAngle);
        }
        // Back triangular canvas wall closing z = -depth/2
        const backShape = new THREE.Shape();
        backShape.moveTo(-halfW, 0);
        backShape.lineTo(halfW, 0);
        backShape.lineTo(0, tentH);
        backShape.closePath();
        add(new THREE.ShapeGeometry(backShape), fabricMat, 0, 0, -depth * 0.5);

        // Wooden ridge pole + front & back X-poles
        const ridge = add(new THREE.CylinderGeometry(0.032, 0.032, depth + 0.32, 8), woodMat, 0, tentH, 0);
        ridge.rotation.x = Math.PI * 0.5;
        for (const fz of [-depth * 0.5, depth * 0.5]) {
          for (const side of [-1, 1]) {
            const pole = add(new THREE.CylinderGeometry(0.028, 0.034, slopeLen + 0.16, 8), woodMat, side * halfW * 0.5, tentH * 0.5, fz);
            pole.rotation.z = side * slopeAngle;
          }
        }
        // Cozy woven rug + floor cushion + warm glowing hanging lantern right inside the open doorway!
        add(new THREE.BoxGeometry(1.56, 0.025, 1.48), makeTexturedMat('#e0c2a2', { pair: tex?.blanket, roughness: 0.9 }), 0, 0.012, 0, false);
        add(new THREE.CylinderGeometry(0.38, 0.42, 0.14, 18), makeTexturedMat('#d9a87c', { pair: tex?.cushionTop, roughness: 0.86 }), 0, 0.08, -0.08);
        add(new THREE.SphereGeometry(0.085, 10, 8), createGlowMaterial('#ffdf94', 1.75), 0, tentH - 0.24, 0.25, false);
        const lampLight = new THREE.PointLight('#ffd48c', 1.45, 4.6, 1.8);
        lampLight.position.set(0, tentH - 0.3, 0.2);
        holder.add(lampLight);

        seats.push({
          label: `${ctx.label}·账内坐垫`,
          x: ctx.worldX,
          y: ctx.worldY + 0.16,
          z: ctx.worldZ,
          facingYaw: ctx.propYaw,
          seatOffsetForward: 0.06,
          interactRadius: 1.65,
        });
      }
      break;
    }

    case 'flag': {
      add(new THREE.CylinderGeometry(0.032, 0.04, 2.15, 10), woodMat, 0, 1.075, 0);
      add(new THREE.SphereGeometry(0.07, 10, 8), goldMat, 0, 2.18, 0, false);
      const bannerColor = /Sunset|Red/i.test(ctx.itemName) ? '#f08a6c'
        : /Rain|Blue|Water/i.test(ctx.itemName) ? '#6eb8e8'
        : /Prairie|Yellow|Gold/i.test(ctx.itemName) ? '#f7d56e'
        : '#a98be6';
      const bannerMat = makeTexturedMat(bannerColor, { pair: tex?.fabric, roughness: 0.72, side: THREE.DoubleSide });
      const banner = add(new THREE.PlaneGeometry(0.86, 0.56, 6, 1), bannerMat, 0.45, 1.8, 0);
      updater = (elapsed) => {
        banner.rotation.y = Math.sin(elapsed * 2.6) * 0.18;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.2 });
      break;
    }

    case 'balloon': {
      const colors = ['#ff9ebb', '#ffe082', '#8ce0ff'];
      const groupTop = new THREE.Group();
      holder.add(groupTop);
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 0.24;
        const oy = 1.45 + (i === 1 ? 0.22 : 0);
        const oz = (i % 2) * 0.12 - 0.06;
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 16, 14),
          makeTexturedMat(colors[i], { pair: tex?.linen, roughness: 0.3, rim: '#ffffff' })
        );
        b.position.set(ox, oy, oz);
        b.scale.set(0.92, 1.12, 0.92);
        groupTop.add(b);
        const str = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.008, oy, 6),
          new THREE.MeshBasicMaterial({ color: '#f5efe6' })
        );
        str.position.set(ox * 0.5, oy * 0.5, oz * 0.5);
        groupTop.add(str);
      }
      add(new THREE.CylinderGeometry(0.12, 0.15, 0.08, 14), carvedStoneMat, 0, 0.04, 0);
      updater = (elapsed) => {
        groupTop.rotation.z = Math.sin(elapsed * 1.8) * 0.07;
        groupTop.position.y = Math.sin(elapsed * 2.2) * 0.05;
      };
      break;
    }

    case 'plush': {
      const isManta = /Manta/i.test(ctx.itemName);
      const isFox = /Fox/i.test(ctx.itemName);
      const isCrab = /Crab/i.test(ctx.itemName);
      const bodyCol = isManta ? '#f4f8ff' : isFox ? '#e88b58' : isCrab ? '#58627a' : '#e6d6c3';
      const bodyMat = makeTexturedMat(bodyCol, { pair: tex?.fabric, roughness: 0.85, rim: '#ffe7bd' });
      if (isManta) {
        const body = add(new THREE.SphereGeometry(0.42, 18, 12), bodyMat, 0, 0.24, 0);
        body.scale.set(1.45, 0.45, 1.05);
        add(new THREE.ConeGeometry(0.14, 0.58, 10), bodyMat, 0, 0.2, -0.58).rotation.x = -Math.PI * 0.5;
        seats.push({
          label: ctx.label,
          x: ctx.worldX,
          y: ctx.worldY + 0.36,
          z: ctx.worldZ,
          facingYaw: ctx.propYaw,
          seatOffsetForward: 0.08,
          interactRadius: 1.25,
        });
        obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.55, topY: ctx.worldY + 0.36 });
      } else {
        add(new THREE.SphereGeometry(0.24, 16, 12), bodyMat, 0, 0.24, 0);
        add(new THREE.SphereGeometry(0.19, 16, 12), bodyMat, 0, 0.5, 0.03);
        for (const sx of [-0.11, 0.11]) {
          add(new THREE.ConeGeometry(0.06, 0.16, 8), bodyMat, sx, 0.7, 0.02);
        }
        const eyeMat = createGlowMaterial('#fff8d6', 1.4);
        add(new THREE.SphereGeometry(0.025, 8, 8), eyeMat, -0.065, 0.52, 0.2, false);
        add(new THREE.SphereGeometry(0.025, 8, 8), eyeMat, 0.065, 0.52, 0.2, false);
        obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.28, topY: ctx.worldY + 0.45 });
      }
      break;
    }

    case 'piano': {
      add(new THREE.BoxGeometry(1.18, 0.96, 0.52), darkWoodMat, 0, 0.48, 0);
      add(new THREE.BoxGeometry(1.12, 0.14, 0.32), porcelainMat, 0, 0.62, 0.24);
      // Black piano keys accents
      const keyMat = makeTexturedMat('#221f2c', { roughness: 0.4 });
      for (let i = -4; i <= 4; i++) {
        if (i === 0) continue;
        add(new THREE.BoxGeometry(0.045, 0.04, 0.16), keyMat, i * 0.11, 0.7, 0.22);
      }
      add(new THREE.BoxGeometry(1.22, 0.06, 0.56), goldMat, 0, 0.98, 0, false);
      obstacles.push({
        x: ctx.worldX,
        z: ctx.worldZ,
        radius: 0.66,
        halfW: 0.6,
        halfD: 0.32,
        rotY: ctx.propYaw,
        topY: ctx.worldY + 0.98,
      });
      break;
    }

    case 'pumpkin': {
      const pumpMat = makeTexturedMat('#eb7d2d', { pair: tex?.terracotta, roughness: 0.65, rim: '#ffd478' });
      const body = add(new THREE.SphereGeometry(0.36, 16, 12), pumpMat, 0, 0.3, 0);
      body.scale.set(1.15, 0.84, 1.15);
      add(new THREE.CylinderGeometry(0.035, 0.055, 0.16, 8), leafMat, 0, 0.62, 0);
      const glow = createGlowMaterial('#ffdf78', 1.8);
      add(new THREE.SphereGeometry(0.05, 8, 8), glow, -0.11, 0.35, 0.36, false);
      add(new THREE.SphereGeometry(0.05, 8, 8), glow, 0.11, 0.35, 0.36, false);
      const light = new THREE.PointLight('#ffaa45', 1.65, 5.2, 1.7);
      light.position.set(0, 0.48, 0.25);
      holder.add(light);
      updater = (elapsed) => {
        light.intensity = 1.55 + Math.sin(elapsed * 4.7) * 0.22;
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.4, topY: ctx.worldY + 0.58 });
      break;
    }

    case 'cake': {
      const cream = makeTexturedMat('#fff4e3', { pair: tex?.plaster, roughness: 0.58, rim: '#ffd2df' });
      const berry = makeTexturedMat('#f28aa8', { pair: tex?.fabric, roughness: 0.55, rim: '#fff2d8' });
      add(new THREE.CylinderGeometry(0.56, 0.58, 0.34, 24), cream, 0, 0.17, 0);
      add(new THREE.CylinderGeometry(0.38, 0.4, 0.28, 22), berry, 0, 0.48, 0);
      add(new THREE.CylinderGeometry(0.22, 0.24, 0.22, 18), cream, 0, 0.73, 0);
      const candleFlame = createStylizedFlame({ height: 0.18, radius: 0.05, turbulence: 0.85, sparkCount: 5, sparkRise: 0.35, sparkSpread: 0.08, haloScale: 2.5, seed: 5.1 });
      candleFlame.position.set(0, 0.94, 0);
      holder.add(candleFlame);
      add(new THREE.CylinderGeometry(0.025, 0.028, 0.14, 8), terracottaMat, 0, 0.89, 0);
      const flames = collectFlames(holder);
      updater = (elapsed, delta) => {
        for (const f of flames) f.update(elapsed, delta);
      };
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.58, topY: ctx.worldY + 0.84 });
      break;
    }

    case 'book_stand': {
      add(new THREE.CylinderGeometry(0.18, 0.28, 0.82, 14), carvedStoneMat, 0, 0.41, 0);
      const book = add(
        new THREE.BoxGeometry(0.46, 0.07, 0.34),
        makeTexturedMat('#3f4f85', { map: tex?.bookSpine, roughness: 0.55, rim: '#ffe49e' }),
        0,
        0.86,
        0.02
      );
      book.rotation.x = 0.28;
      const pages = add(new THREE.BoxGeometry(0.42, 0.04, 0.3), makeTexturedMat('#fff7e2', { map: tex?.journal, roughness: 0.6 }), 0, 0.89, 0.03, false);
      pages.rotation.x = 0.28;
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.32, topY: ctx.worldY + 0.88 });
      break;
    }

    case 'surfboard': {
      const boardMat = makeTexturedMat('#6ec7e8', { pair: tex?.wood, roughness: 0.35, rim: '#ffe5a3' });
      const board = add(new THREE.CapsuleGeometry(0.24, 1.25, 8, 14), boardMat, 0, 0.88, 0);
      board.scale.set(1.15, 1, 0.22);
      board.rotation.x = -0.14;
      add(new THREE.BoxGeometry(0.12, 1.35, 0.06), goldMat, 0, 0.88, 0.05, false).rotation.x = -0.14;
      obstacles.push({ x: ctx.worldX, z: ctx.worldZ, radius: 0.3 });
      break;
    }
  }

  markOwned(holder);
  return { obstacles, seats, update: updater };
}
