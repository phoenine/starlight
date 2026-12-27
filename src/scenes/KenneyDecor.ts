import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneId } from '../types/wardrobe';
import { createGlowMaterial, enhanceGlbSkyMaterial } from '../shaders/skyShaders';
import type { SceneObstacle, SceneSeat } from './StoneFurniture';

type DecorAsset =
  | 'ruin_column'
  | 'ruin_ring'
  | 'ruin_obelisk'
  | 'wood_bench'
  | 'wood_stool'
  | 'lantern_post'
  | 'star_basin';

interface DecorPlacement {
  asset: DecorAsset;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  radius?: number;
  topY?: number;
}

interface DecorPalette {
  ruinMain: string;
  ruinDark: string;
  ruinGlow: string;
  ruinGlowStrength: number;
  wood: string;
  lantern: string;
  lanternGlow: string;
  basinStone: string;
  basinWater: string;
  basinGlow: number;
  rim: string;
}

const BASE_URL = '/models/props';
const DEG = Math.PI / 180;

function fromFront(radius: number, degrees: number) {
  const angle = degrees * DEG;
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius, rotationY: angle };
}

function column(radius: number, degrees: number, y = 0, scale = 2.5): DecorPlacement {
  return { asset: 'ruin_column', ...fromFront(radius, degrees), y, scale, radius: scale * 0.19 };
}

/**
 * Fills the enlarged spaces with a restrained number of reusable CC0 props.
 * Columns, obelisks and lanterns mostly sit near the rim; interactive furniture
 * remains inside the arena and contributes round collision footprints.
 */
const DECOR: Record<SceneId, readonly DecorPlacement[]> = {
  home: [
    { asset: 'star_basin', x: 0, y: -0.045, z: -5.8, rotationY: 0, scale: 1.3, radius: 1.36 },
    column(7.6, -42, -0.045, 1.8),
    column(7.6, 42, -0.045, 1.8),
    column(8.2, -138, -0.045, 1.8),
    column(8.2, 138, -0.045, 1.8),
    ...[-145, -90, -35, 35, 90, 145].map((deg): DecorPlacement => ({
      asset: 'lantern_post',
      ...fromFront(19.15, deg),
      y: -0.04,
      scale: 1.55,
    })),
    // Symmetric promenade lanterns framing the central plaza without blocking portal sightlines.
    ...[-152, -90, -45, 45, 90, 152].map((deg): DecorPlacement => ({
      asset: 'lantern_post',
      ...fromFront(8.8, deg),
      y: -0.04,
      scale: 1.35,
      radius: 0.25,
    })),
  ],
  prairie: [
    { asset: 'wood_bench', x: 3.1, y: 0, z: 3.4, rotationY: 215 * DEG, scale: 1.75, radius: 0.88 },
    { asset: 'wood_stool', x: 2.1, y: 0, z: 2.8, rotationY: 0.4, scale: 1.8, radius: 0.48 },
  ],
  forest: [
    { ...column(10.8, 158, -0.065, 2.5), radius: undefined },
    { ...column(10.8, 202, -0.065, 2.5), radius: undefined },
    { asset: 'ruin_ring', x: 0, y: -0.16, z: -11.2, rotationY: 0, scale: 2.4 },
    { asset: 'lantern_post', x: -4.4, y: 0, z: 1.8, rotationY: 0, scale: 1.3, radius: 0.22 },
    { asset: 'lantern_post', x: 4.4, y: 0, z: 1.8, rotationY: 0, scale: 1.3, radius: 0.22 },
  ],
  valley: [
    { asset: 'star_basin', x: 4.2, y: -0.018, z: -2.8, rotationY: -0.35, scale: 1.35, radius: 1.42 },
    column(11.8, 142, -0.018, 2.8),
    column(11.8, 218, -0.018, 2.8),
    { asset: 'lantern_post', x: -2.1, y: -0.018, z: -9.6, rotationY: 0, scale: 1.35, radius: 0.25 },
    { asset: 'lantern_post', x: 2.1, y: -0.018, z: -9.6, rotationY: 0, scale: 1.35, radius: 0.25 },
    { ...column(16.4, 120, -0.02, 2.8), radius: undefined },
    { ...column(16.4, 240, -0.02, 2.8), radius: undefined },
    { asset: 'ruin_obelisk', ...fromFront(16.8, 150), y: -0.02, scale: 2.8 },
    { asset: 'ruin_obelisk', ...fromFront(16.8, 210), y: -0.02, scale: 2.8 },
  ],
  vault: [
    column(8.2, 45, 0.008, 3.1),
    column(8.2, 135, 0.008, 3.1),
    column(8.2, 225, 0.008, 3.1),
    column(8.2, 315, 0.008, 3.1),
    { asset: 'star_basin', x: 3.4, y: 0.008, z: -1.2, rotationY: -0.25, scale: 1.25, radius: 1.28 },
    { asset: 'ruin_ring', ...fromFront(7.8, 98), rotationY: 278 * DEG, y: 0.008, scale: 2.45, radius: 0.68 },
    { asset: 'ruin_ring', ...fromFront(7.8, 262), rotationY: 82 * DEG, y: 0.008, scale: 2.45, radius: 0.68 },
    { asset: 'lantern_post', x: -1.85, y: 0.008, z: -4.2, rotationY: 0, scale: 1.35, radius: 0.26 },
    { asset: 'lantern_post', x: 1.85, y: 0.008, z: -4.2, rotationY: 0, scale: 1.35, radius: 0.26 },
  ],
  nest: [],
};

const PALETTES: Record<SceneId, DecorPalette> = {
  home: {
    ruinMain: '#bbb3d2', ruinDark: '#8b83a9', ruinGlow: '#ffe1a6', ruinGlowStrength: 0.62,
    wood: '#ecd1b0', lantern: '#fff0d6', lanternGlow: '#ffc15f',
    basinStone: '#ffdcb8', basinWater: '#7edbff', basinGlow: 1.12, rim: '#ffd8b3',
  },
  prairie: {
    ruinMain: '#bfc0a5', ruinDark: '#858c7d', ruinGlow: '#ffedb1', ruinGlowStrength: 0.5,
    wood: '#efd3af', lantern: '#fff0d6', lanternGlow: '#ffd079',
    basinStone: '#f2e7ce', basinWater: '#a9e6ec', basinGlow: 0.8, rim: '#fff0c8',
  },
  forest: {
    ruinMain: '#6b9a96', ruinDark: '#4b7778', ruinGlow: '#84ffe2', ruinGlowStrength: 1.0,
    wood: '#d3d0bd', lantern: '#dcfff4', lanternGlow: '#48f7d2',
    basinStone: '#9bc7c1', basinWater: '#7bffe3', basinGlow: 1.1, rim: '#75e4d9',
  },
  valley: {
    ruinMain: '#98a0c2', ruinDark: '#68749d', ruinGlow: '#c5e9ff', ruinGlowStrength: 0.68,
    wood: '#ead5c3', lantern: '#f3f1ff', lanternGlow: '#8bd7ff',
    basinStone: '#e8dcff', basinWater: '#5bc8ff', basinGlow: 1.0, rim: '#ffe0b3',
  },
  vault: {
    ruinMain: '#8492cd', ruinDark: '#5b66a3', ruinGlow: '#ffe597', ruinGlowStrength: 1.15,
    wood: '#d5c9dd', lantern: '#f3ebff', lanternGlow: '#ffc85e',
    basinStone: '#d5dcff', basinWater: '#59b6ff', basinGlow: 1.15, rim: '#a9bdff',
  },
  nest: {
    ruinMain: '#c5bcb2', ruinDark: '#958c82', ruinGlow: '#ffe2a6', ruinGlowStrength: 0.6,
    wood: '#e8caa3', lantern: '#fff2d8', lanternGlow: '#ffc46b',
    basinStone: '#e9dcc8', basinWater: '#8adfff', basinGlow: 0.9, rim: '#ffe0b8',
  },
};

const STANDABLE_ASSET_MAX_Y: Partial<Record<DecorAsset, number>> = {
  wood_bench: 0.226,
  wood_stool: 0.226,
  star_basin: 0.48,
};

export function getKenneyDecorObstacles(realm: SceneId): SceneObstacle[] {
  return DECOR[realm]
    .filter((placement): placement is DecorPlacement & { radius: number } => placement.radius !== undefined)
    .map(({ asset, x, y, z, scale, radius, topY }) => {
      const maxLocalY = STANDABLE_ASSET_MAX_Y[asset];
      return {
        x,
        z,
        radius,
        topY: topY ?? (maxLocalY !== undefined ? y + maxLocalY * scale : undefined),
      };
    });
}

export function getKenneyDecorSeats(realm: SceneId): SceneSeat[] {
  const seats: SceneSeat[] = [];
  const woodBench = DECOR[realm].find((d) => d.asset === 'wood_bench');
  const woodStool = DECOR[realm].find((d) => d.asset === 'wood_stool');
  for (const d of DECOR[realm]) {
    if (d.asset === 'wood_bench') {
      const yawA = d.rotationY + Math.PI * 0.5;
      const yawB = d.rotationY - Math.PI * 0.5;
      const tx = woodStool ? woodStool.x - d.x : -d.x;
      const tz = woodStool ? woodStool.z - d.z : -d.z;
      const dotA = Math.sin(yawA) * tx + Math.cos(yawA) * tz;
      seats.push({
        label: '木长椅',
        x: d.x,
        y: d.y + 0.226 * d.scale,
        z: d.z,
        facingYaw: dotA >= 0 ? yawA : yawB,
        seatOffsetForward: 0.08,
        interactRadius: (d.radius ?? 0.88) + 0.85,
      });
    } else if (d.asset === 'wood_stool') {
      const tx = woodBench ? woodBench.x - d.x : -d.x;
      const tz = woodBench ? woodBench.z - d.z : -d.z;
      seats.push({
        label: '木圆凳',
        x: d.x,
        y: d.y + 0.226 * d.scale,
        z: d.z,
        facingYaw: Math.atan2(tx, tz),
        seatOffsetForward: 0.08,
        interactRadius: (d.radius ?? 0.48) + 0.85,
      });
    }
  }
  return seats;
}

function restyleMaterial(
  original: THREE.Material,
  asset: DecorAsset,
  realm: SceneId
): THREE.Material {
  const palette = PALETTES[realm];

  if (asset === 'ruin_column' || asset === 'ruin_ring' || asset === 'ruin_obelisk') {
    // Nature Kit ships these as KHR_materials_unlit flat colours. Convert them
    // to matte PBR so the scene lights, fog and tone mapping can integrate them.
    const name = original.name ?? '';
    const converted = new THREE.MeshStandardMaterial({
      name: `Ruins_${name}`,
      color: name === 'stoneDark' ? palette.ruinDark : name === '_defaultMat' ? palette.ruinGlow : palette.ruinMain,
      roughness: name === '_defaultMat' ? 0.4 : 0.84,
      metalness: name === '_defaultMat' ? 0.14 : 0.02,
    });
    if (name === '_defaultMat') {
      converted.emissive.set(palette.ruinGlow);
      converted.emissiveIntensity = palette.ruinGlowStrength;
    } else {
      // A faint self-fill keeps carved stone readable in the dim realms.
      converted.emissive.set(palette.rim);
      converted.emissiveIntensity = 0.12;
    }
    enhanceGlbSkyMaterial(converted, palette.rim);
    original.dispose();
    return converted;
  }

  if (!(original instanceof THREE.MeshStandardMaterial)) return original;

  if (asset === 'star_basin') {
    original.color.set(palette.basinStone);
    original.roughness = 0.66;
    original.metalness = 0.08;
    // Use the restored CC0 atlas for detail, then add a gentle themed self-fill
    // so the carved rim reads in the dark Vault and against the bright ice.
    original.emissiveMap = original.map;
    original.emissive.set(palette.basinStone);
    original.emissiveIntensity = 0.18;
    enhanceGlbSkyMaterial(original, palette.rim);
  } else if (asset === 'wood_bench' || asset === 'wood_stool') {
    original.color.set(palette.wood);
    original.roughness = 0.82;
    original.metalness = 0;
    original.emissiveMap = original.map;
    original.emissive.set(palette.rim);
    original.emissiveIntensity = 0.12;
    enhanceGlbSkyMaterial(original, palette.rim);
  } else if (asset === 'lantern_post') {
    original.color.set(palette.lantern);
    original.roughness = 0.56;
    original.metalness = 0.18;
    // The source atlas is copper/orange. Keep it vivid and feed its surface
    // detail into the emissive channel; the bright glass core is added below.
    original.emissiveMap = original.map;
    original.emissive.set(palette.lanternGlow);
    original.emissiveIntensity = 0.46;
    enhanceGlbSkyMaterial(original, palette.rim);
  }
  original.needsUpdate = true;
  return original;
}

const haloMaterials = new Map<string, THREE.SpriteMaterial>();
const realmUpdaters = new Map<SceneId, Array<(elapsed: number) => void>>();

/** Advance animated decor (such as star-basin fountains) for the active realm. */
export function updateKenneyDecor(realm: SceneId, elapsed: number): void {
  const updaters = realmUpdaters.get(realm);
  if (!updaters) return;
  for (const tick of updaters) tick(elapsed);
}

/** Animated shimmering water surface shader for the two-tier star_basin pools. */
function createBasinWaterMaterial(waterHex: string, rimHex: string, glow: number): {
  material: THREE.ShaderMaterial;
  uniforms: { uTime: { value: number } };
} {
  const uniforms = {
    uTime: { value: 0 },
    uWaterColor: { value: new THREE.Color(waterHex) },
    uFoamColor: { value: new THREE.Color('#f4fcff').lerp(new THREE.Color(rimHex), 0.28) },
    uGlow: { value: glow },
  };
  const material = new THREE.ShaderMaterial({
    name: 'BasinAnimatedWater',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uFoamColor;
      uniform float uGlow;
      varying vec3 vLocalPos;

      void main() {
        float r = length(vLocalPos.xz);
        float ang = atan(vLocalPos.z, vLocalPos.x);
        float isUpper = step(0.12, vLocalPos.y);

        // Outward traveling ripples + gentle swirling caustics
        float ripple1 = sin(r * 34.0 - uTime * 4.2) * 0.5 + 0.5;
        float ripple2 = sin(r * 22.0 - uTime * 2.9 + sin(ang * 6.0 + uTime * 0.9) * 1.1) * 0.5 + 0.5;
        float caustic = pow(ripple1 * 0.55 + ripple2 * 0.45, 2.2);

        // Soft foam rings around the central jet (upper pool) & splash zone (lower pool)
        float upperFoam = smoothstep(0.16, 0.02, r) * 0.72 + smoothstep(0.21, 0.285, r) * 0.45;
        float splashRing = exp(-pow((r - 0.54) / 0.065, 2.0)) * (0.55 + 0.35 * sin(ang * 6.0 + uTime * 3.5));
        float innerWallFoam = smoothstep(0.42, 0.35, r) * 0.5;
        float outerEdgeFoam = smoothstep(0.64, 0.70, r) * 0.38;
        float foam = clamp(mix(splashRing + innerWallFoam + outerEdgeFoam, upperFoam, isUpper), 0.0, 1.0);

        vec3 deepCol = uWaterColor * (0.62 + 0.32 * uGlow);
        vec3 brightCol = mix(uWaterColor * 1.25, uFoamColor, 0.72);
        vec3 col = mix(deepCol, brightCol, clamp(caustic * 0.62 + foam * 0.78, 0.0, 1.0));
        col *= 0.85 + 0.35 * uGlow;

        float alpha = mix(0.84, 0.95, foam);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return { material, uniforms };
}

/** Flowing translucent water stream shader for the center jet and parabolic fountain arcs. */
function createWaterStreamMaterial(waterHex: string, rimHex: string, speed: number, streakScale: number): {
  material: THREE.ShaderMaterial;
  uniforms: { uTime: { value: number } };
} {
  const uniforms = {
    uTime: { value: 0 },
    uWaterColor: { value: new THREE.Color(waterHex) },
    uFoamColor: { value: new THREE.Color('#ffffff').lerp(new THREE.Color(rimHex), 0.2) },
    uSpeed: { value: speed },
    uScale: { value: streakScale },
  };
  const material = new THREE.ShaderMaterial({
    name: 'BasinWaterStream',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uFoamColor;
      uniform float uSpeed;
      uniform float uScale;
      varying vec2 vUv;

      void main() {
        // vUv.x runs along tube length (or vUv.y for cylinder), normalize using both
        float flowA = sin(vUv.x * uScale * 6.2831 - uTime * uSpeed + sin(vUv.y * 12.566) * 0.7) * 0.5 + 0.5;
        float flowB = sin(vUv.x * uScale * 11.0 - uTime * uSpeed * 1.45 + vUv.y * 6.2831) * 0.5 + 0.5;
        float streak = smoothstep(0.2, 0.92, flowA * 0.6 + flowB * 0.4);

        // Soft fade at start/end so streams blend cleanly into the pools
        float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float tipFoam = smoothstep(0.74, 0.98, vUv.x) * 0.55 + smoothstep(0.22, 0.0, vUv.x) * 0.35;

        vec3 col = mix(uWaterColor * 1.15, uFoamColor, clamp(streak * 0.75 + tipFoam, 0.0, 1.0));
        float alpha = endFade * (0.34 + 0.52 * streak + 0.2 * tipFoam);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
  return { material, uniforms };
}

/** Soft additive bloom halo; the texture is a tiny 128² grayscale radial ramp. */
function getHaloMaterial(colorHex: string): THREE.SpriteMaterial {
  const cached = haloMaterials.get(colorHex);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.2, 'rgba(255,255,255,0.52)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    color: new THREE.Color(colorHex).multiplyScalar(1.38),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    opacity: 0.82,
  });
  haloMaterials.set(colorHex, material);
  return material;
}

/** Loads the selected CC0 kit pieces into an optional, failure-tolerant layer. */
export function mountKenneyDecor(
  realmGroup: THREE.Group,
  realm: SceneId,
  loader: GLTFLoader
): Promise<boolean> {
  const layer = new THREE.Group();
  layer.name = `KenneyDecor_${realm}`;
  realmGroup.add(layer);

  const updaters: Array<(elapsed: number) => void> = [];
  realmUpdaters.set(realm, updaters);

  const templates = new Map<DecorAsset, Promise<THREE.Group | null>>();
  const palette = PALETTES[realm];
  const lanternCoreGeometry = new THREE.SphereGeometry(0.13, 14, 10);
  const lanternCoreMaterial = createGlowMaterial(palette.lanternGlow, 1.95);
  const basinPoolShader = createBasinWaterMaterial(palette.basinWater, palette.rim, palette.basinGlow);
  let basinShaderRegistered = false;

  const decorateLantern = (model: THREE.Group, placement: DecorPlacement) => {
    const core = new THREE.Mesh(lanternCoreGeometry, lanternCoreMaterial);
    core.name = 'LanternGlass';
    core.position.y = 1.33;
    core.renderOrder = 2;
    model.add(core);
    const halo = new THREE.Sprite(getHaloMaterial(palette.lanternGlow));
    halo.name = 'LanternHalo';
    halo.position.y = 1.33;
    halo.scale.set(1.36, 1.36, 1);
    halo.renderOrder = 3;
    model.add(halo);
    // Rim lamps stay cheap emissive beacons; interior lamps also cast real
    // warm/cool pools on nearby furniture and the floor.
    if (placement.radius !== undefined) {
      const light = new THREE.PointLight(palette.lanternGlow, 1.8, 4.4, 1.8);
      light.name = 'LanternPool';
      light.position.y = 1.36;
      model.add(light);
    }
  };

  const decorateBasin = (model: THREE.Group) => {
    if (!basinShaderRegistered) {
      basinShaderRegistered = true;
      updaters.push((elapsed) => {
        basinPoolShader.uniforms.uTime.value = elapsed;
      });
    }

    const fountainFx = new THREE.Group();
    fountainFx.name = 'BasinFountainWaterFx';
    model.add(fountainFx);

    // 1. Central rising fountain jet from the upper bowl (y = 0.38 -> 0.92)
    const jetCurve = new THREE.LineCurve3(new THREE.Vector3(0, 0.37, 0), new THREE.Vector3(0, 0.9, 0));
    const jetGeo = new THREE.TubeGeometry(jetCurve, 18, 0.048, 12, false);
    const jetStream = createWaterStreamMaterial(palette.basinWater, palette.rim, 7.2, 2.8);
    const jetMesh = new THREE.Mesh(jetGeo, jetStream.material);
    jetMesh.name = 'BasinCenterJet';
    jetMesh.renderOrder = 2;
    fountainFx.add(jetMesh);

    // Soft frothy crown dome at the jet apex
    const crownMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#eefaff').lerp(new THREE.Color(palette.basinWater), 0.35),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const crownMesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), crownMat);
    crownMesh.position.set(0, 0.9, 0);
    crownMesh.scale.set(1.15, 0.75, 1.15);
    crownMesh.name = 'BasinJetCrown';
    crownMesh.renderOrder = 3;
    fountainFx.add(crownMesh);

    // 2. Six graceful parabolic water arcs cascading from the crown into the lower pool (r = 0.54, y = 0.14)
    const arcStream = createWaterStreamMaterial(palette.basinWater, palette.rim, 6.2, 3.2);
    const arcCount = 6;
    for (let i = 0; i < arcCount; i++) {
      const angle = (i / arcCount) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(cos * 0.04, 0.89, sin * 0.04),
        new THREE.Vector3(cos * 0.34, 1.03, sin * 0.34),
        new THREE.Vector3(cos * 0.55, 0.14, sin * 0.55)
      );
      const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.019, 8, false), arcStream.material);
      arcMesh.name = `BasinWaterArc_${i}`;
      arcMesh.renderOrder = 2;
      fountainFx.add(arcMesh);
    }

    // 3. Four gentle overflow ribbons spilling over the upper bowl rim into the lower basin
    const spillStream = createWaterStreamMaterial(palette.basinWater, palette.rim, 4.6, 2.4);
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(cos * 0.27, 0.44, sin * 0.27),
        new THREE.Vector3(cos * 0.4, 0.48, sin * 0.4),
        new THREE.Vector3(cos * 0.44, 0.14, sin * 0.44)
      );
      const spillMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.022, 8, false), spillStream.material);
      spillMesh.name = `BasinSpill_${i}`;
      spillMesh.renderOrder = 2;
      fountainFx.add(spillMesh);
    }

    // 4. Expanding concentric water ripples right on the lower & upper pool surfaces
    const rippleRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; minR: number; maxR: number }[] = [];
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    const ringConfigs = [
      { y: 0.146, minR: 0.38, maxR: 0.67, phase: 0.0 },
      { y: 0.147, minR: 0.38, maxR: 0.67, phase: 0.33 },
      { y: 0.148, minR: 0.38, maxR: 0.67, phase: 0.66 },
      { y: 0.386, minR: 0.06, maxR: 0.26, phase: 0.15 },
      { y: 0.387, minR: 0.06, maxR: 0.26, phase: 0.65 },
    ];
    for (const cfg of ringConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#eefaff').lerp(new THREE.Color(palette.basinWater), 0.45),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = cfg.y;
      mesh.renderOrder = 2;
      fountainFx.add(mesh);
      rippleRings.push({ mesh, mat, phase: cfg.phase, minR: cfg.minR, maxR: cfg.maxR });
    }

    // 5. Sparkling ballistic water droplets & mist around the fountain crown and splash zone
    const dropCount = 30;
    const dropPositions = new Float32Array(dropCount * 3);
    const dropSeeds = Array.from({ length: dropCount }, (_, i) => ({
      angle: (i / dropCount) * Math.PI * 2 + (i % 5) * 0.23,
      phase: (i * 0.37) % 1,
      speed: 0.72 + (i % 4) * 0.14,
      reach: 0.36 + (i % 6) * 0.048,
      peak: 0.96 + (i % 3) * 0.11,
    }));
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPositions, 3));
    const dropMat = new THREE.PointsMaterial({
      color: new THREE.Color('#ffffff').lerp(new THREE.Color(palette.basinWater), 0.3),
      map: getHaloMaterial(palette.basinWater).map,
      size: 0.11,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const drops = new THREE.Points(dropGeo, dropMat);
    drops.name = 'BasinWaterDroplets';
    drops.renderOrder = 3;
    fountainFx.add(drops);

    const light = new THREE.PointLight(palette.basinWater, 1.35, 4.4, 1.8);
    light.position.set(0, 0.78, 0);
    light.name = 'BasinPool';
    model.add(light);

    updaters.push((elapsed) => {
      jetStream.uniforms.uTime.value = elapsed;
      arcStream.uniforms.uTime.value = elapsed;
      spillStream.uniforms.uTime.value = elapsed;

      const pulse = 1 + Math.sin(elapsed * 3.6) * 0.055;
      jetMesh.scale.set(1, pulse, 1);
      crownMesh.position.y = 0.89 * pulse;
      crownMesh.scale.set(1.12 + Math.sin(elapsed * 5.2) * 0.1, 0.72 + Math.cos(elapsed * 4.4) * 0.08, 1.12 + Math.sin(elapsed * 5.2) * 0.1);
      light.intensity = 1.3 + Math.sin(elapsed * 3.1) * 0.16;

      for (const ring of rippleRings) {
        const p = (elapsed * 0.55 + ring.phase) % 1;
        const radius = THREE.MathUtils.lerp(ring.minR, ring.maxR, p);
        ring.mesh.scale.setScalar(radius);
        ring.mat.opacity = Math.sin(p * Math.PI) * 0.55;
      }

      const posAttr = dropGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dropCount; i++) {
        const s = dropSeeds[i];
        const t = (elapsed * s.speed + s.phase) % 1;
        const r = 0.05 + t * s.reach;
        // Parabolic height from crown (0.86) over peak down to lower pool (0.14)
        const inv = 1 - t;
        const y = inv * inv * 0.86 + 2 * inv * t * s.peak + t * t * 0.14;
        posAttr.setXYZ(i, Math.cos(s.angle) * r, y, Math.sin(s.angle) * r);
      }
      posAttr.needsUpdate = true;
    });
  };

  const loadTemplate = (asset: DecorAsset): Promise<THREE.Group | null> => {
    let pending = templates.get(asset);
    if (!pending) {
      pending = loader
        .loadAsync(`${BASE_URL}/${asset}.glb`)
        .then((gltf) => {
          const converted = new WeakMap<THREE.Material, THREE.Material>();
          gltf.scene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh) return;
            const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const next = list.map((material) => {
              let tuned = converted.get(material);
              if (!tuned) {
                if (asset === 'star_basin' && /water/i.test(material.name)) {
                  material.dispose();
                  tuned = basinPoolShader.material;
                } else {
                  tuned = restyleMaterial(material, asset, realm);
                }
                converted.set(material, tuned);
              }
              return tuned;
            });
            mesh.material = Array.isArray(mesh.material) ? next : next[0];
            const mat = next[0] as THREE.Material;
            mesh.castShadow = !mat.transparent && !/Ruins__defaultMat/.test(mat.name);
            mesh.receiveShadow = true;
          });
          return gltf.scene;
        })
        .catch((error: unknown) => {
          console.warn(`[SceneManager] Optional CC0 decor ${asset} could not load:`, error);
          return null;
        });
      templates.set(asset, pending);
    }
    return pending;
  };

  const jobs = DECOR[realm].map((placement) =>
    loadTemplate(placement.asset).then((template) => {
      if (!template) return false;
      const model = template.clone(true);
      model.name = `${realm}_${placement.asset}`;
      model.position.set(placement.x, placement.y, placement.z);
      model.rotation.y = placement.rotationY;
      model.scale.setScalar(placement.scale);
      if (placement.asset === 'lantern_post') decorateLantern(model, placement);
      else if (placement.asset === 'star_basin') decorateBasin(model);
      layer.add(model);
      return true;
    })
  );

  return Promise.all(jobs).then((results) => results.some(Boolean));
}

interface LilyPlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
}

// Water garden for Home: kept in loose clusters and clear of the central basin,
// benches and lamp line. Only two small CC0 source meshes supply the whole garden.
const HOME_LILIES: Record<'large' | 'small', readonly LilyPlacement[]> = {
  large: [
    { x: -6.8, z: -3.2, scale: 2.4, rotationY: 0.4 },
    { x: 6.9, z: -3.6, scale: 2.8, rotationY: 1.7 },
    { x: -8.8, z: -6.6, scale: 2.1, rotationY: 2.3 },
    { x: 8.6, z: -7.1, scale: 2.5, rotationY: 0.9 },
    { x: -4.2, z: -9.6, scale: 2.2, rotationY: 2.6 },
    { x: 4.4, z: -9.4, scale: 2.0, rotationY: 1.2 },
    { x: -12.4, z: -1.6, scale: 2.7, rotationY: 0.2 },
    { x: 12.4, z: 0.8, scale: 2.3, rotationY: 2.0 },
    { x: 3.0, z: 4.9, scale: 2.0, rotationY: 0.8 },
    { x: -3.4, z: 4.3, scale: 2.6, rotationY: 1.5 },
  ],
  small: [
    { x: -5.4, z: -5.2, scale: 2.5, rotationY: 0.1 },
    { x: 5.8, z: -5.4, scale: 2.1, rotationY: 1.4 },
    { x: -7.7, z: -5.4, scale: 2.3, rotationY: 2.8 },
    { x: 7.2, z: -5.2, scale: 2.6, rotationY: 0.6 },
    { x: -9.7, z: -1.4, scale: 2.1, rotationY: 1.9 },
    { x: 9.8, z: -2.4, scale: 2.4, rotationY: 2.2 },
    { x: -2.2, z: 6.1, scale: 2.0, rotationY: 0.7 },
    { x: 2.8, z: 6.5, scale: 2.6, rotationY: 1.1 },
    { x: -11.0, z: 3.8, scale: 2.2, rotationY: 2.5 },
    { x: 11.2, z: 4.3, scale: 2.3, rotationY: 0.3 },
  ],
};

/**
 * The lily has 2–3 tiny material primitives. Instancing each primitive across
 * all home pads keeps the whole 20-plant water garden at only five draw calls.
 */
export function mountWaterLilies(
  realmGroup: THREE.Group,
  loader: GLTFLoader
): Promise<boolean> {
  const layer = new THREE.Group();
  layer.name = 'WaterGarden_home';
  realmGroup.add(layer);

  const colors: Record<string, string> = {
    leafsGreen: '#63b8ad',
    leafsDark: '#418e93',
    colorRed: '#ffd0ae',
  };
  const jobs = (['large', 'small'] as const).map(async (kind) => {
    try {
      const gltf = await loader.loadAsync(`${BASE_URL}/water_lily_${kind}.glb`);
      gltf.scene.updateMatrixWorld(true);
      const placements = HOME_LILIES[kind];
      const matrices = placements.map((placement) => {
        const position = new THREE.Vector3(placement.x, -0.034, placement.z);
        const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotationY);
        // These are miniature source props; scale them up to readable lotus-leaf
        // clusters for the Home water-garden composition.
        return new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3().setScalar(placement.scale * 1.75));
      });
      gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = Array.isArray(mesh.material) ? mesh.material[0].name : mesh.material.name;
        const color = colors[name] ?? colors.leafsGreen;
        const material = new THREE.MeshStandardMaterial({
          name: `Lily_${name}`,
          color,
          roughness: 0.68,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
        if (name === 'colorRed') {
          material.emissive.set(color);
          material.emissiveIntensity = 0.24;
        }
        enhanceGlbSkyMaterial(material, '#ffcfae');
        const instances = new THREE.InstancedMesh(mesh.geometry, material, placements.length);
        for (let i = 0; i < placements.length; i++) {
          instances.setMatrixAt(i, matrices[i].clone().multiply(mesh.matrixWorld));
        }
        instances.instanceMatrix.needsUpdate = true;
        instances.castShadow = false;
        instances.receiveShadow = false;
        instances.frustumCulled = false;
        layer.add(instances);
      });
      return true;
    } catch (error) {
      console.warn(`[SceneManager] Optional water lilies (${kind}) could not load:`, error);
      return false;
    }
  });
  return Promise.all(jobs).then((results) => results.some(Boolean));
}
