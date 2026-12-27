import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createGlowMaterial, createSkyMaterial, enhanceGlbSkyMaterial } from '../shaders/skyShaders';
import { getNestTextures, type TexturePair } from './NestTextures';
import { createHearthFire, createStylizedFlame } from './FlameEffect';
import { buildSculptedCandleGroup } from '../scenes/CandleClusters';

export type FurnitureCategory = 'bed' | 'seating' | 'table' | 'lighting' | 'decor';
export type PlacementKind = 'floor' | 'wall' | 'surface';

export interface LocalSeatSpec {
  localX: number;
  localY: number;
  localZ: number;
  localYaw: number;
  offsetForward: number;
  interactRadius: number;
  posture?: 'sit' | 'lie';
}

export interface FurnitureLightSpec {
  localY: number;
  localZ?: number;
  color: string;
  intensity: number;
  distance: number;
  flicker?: boolean;
}

export interface FurnitureDef {
  id: string;
  name: string;
  category: FurnitureCategory;
  icon: string;
  tag?: string;
  placement: PlacementKind;
  /** Horizontal footprint radius for collision & edit-mode spacing; 0 for rugs/wall items. */
  radius: number;
  /** Optional oriented box half-extents for rectangular furniture collision & top landing. */
  halfW?: number;
  halfD?: number;
  /** Walk-through floor decor (rugs) does not block movement or other furniture. */
  walkThrough?: boolean;
  /** Standable top surface Y (for jumping on top). Omit for tall impassable furniture. */
  topY?: number;
  /** Surface height where 'surface' tabletop items can snap on top. */
  supportSurfaceY?: number;
  supportRadius?: number;
  seats?: LocalSeatSpec[];
  light?: FurnitureLightSpec;
  defaultTint?: string;
  glbUrl?: string;
  glbScale?: number;
}

export interface PlacedFurnitureData {
  uid: string;
  assetId: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tint?: string;
}

export const FURNITURE_CATEGORIES: { id: 'all' | FurnitureCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'bed', label: '床铺' },
  { id: 'seating', label: '座椅' },
  { id: 'table', label: '桌子' },
  { id: 'lighting', label: '照明' },
  { id: 'decor', label: '软装' },
];

export const FURNITURE_TINTS = [
  '#f0e6d8', // 象牙米白
  '#d98b6c', // 晚霞暖橘
  '#e8a5ba', // 樱花柔粉
  '#6ea8a1', // 雨林青碧
  '#6b89c4', // 晴空蔚蓝
  '#8c73b8', // 禁阁星紫
  '#c9a25e', // 晨光暖金
  '#464a63', // 深空黛灰
] as const;

export const FURNITURE_CATALOG: FurnitureDef[] = [
  // ── 床铺 ───────────────────────────────────────────────────
  {
    id: 'cozy_bed',
    name: '暖木单人床',
    category: 'bed',
    icon: '🛏️',
    tag: '可躺',
    placement: 'floor',
    radius: 0.92,
    halfW: 0.62,
    halfD: 0.98,
    topY: 0.56,
    defaultTint: '#d98b6c',
    seats: [
      { localX: 0, localY: 0.56, localZ: 0.08, localYaw: 0, offsetForward: 0, interactRadius: 1.55, posture: 'lie' },
    ],
  },
  {
    id: 'star_daybed',
    name: '星纹软榻',
    category: 'bed',
    icon: '🌙',
    tag: '可躺',
    placement: 'floor',
    radius: 0.88,
    halfW: 0.64,
    halfD: 0.93,
    topY: 0.44,
    defaultTint: '#6b89c4',
    seats: [
      { localX: 0, localY: 0.44, localZ: 0.05, localYaw: 0, offsetForward: 0, interactRadius: 1.5, posture: 'lie' },
    ],
  },

  // ── 座椅 ───────────────────────────────────────────────────
  {
    id: 'plush_sofa',
    name: '云朵双人沙发',
    category: 'seating',
    icon: '🛋️',
    tag: '可坐',
    placement: 'floor',
    radius: 0.88,
    halfW: 0.86,
    halfD: 0.44,
    topY: 0.52,
    defaultTint: '#f0e6d8',
    seats: [
      { localX: -0.38, localY: 0.47, localZ: 0.06, localYaw: 0, offsetForward: 0.14, interactRadius: 1.45, posture: 'sit' },
      { localX: 0.38, localY: 0.47, localZ: 0.06, localYaw: 0, offsetForward: 0.14, interactRadius: 1.45, posture: 'sit' },
    ],
  },
  {
    id: 'armchair',
    name: '暖织扶手椅',
    category: 'seating',
    icon: '🪑',
    tag: '可坐',
    placement: 'floor',
    radius: 0.58,
    halfW: 0.46,
    halfD: 0.42,
    topY: 0.48,
    defaultTint: '#e8a5ba',
    seats: [
      { localX: 0, localY: 0.46, localZ: 0.04, localYaw: 0, offsetForward: 0.14, interactRadius: 1.3, posture: 'sit' },
    ],
  },
  {
    id: 'floor_cushion',
    name: '星绣蒲团',
    category: 'seating',
    icon: '🟠',
    tag: '可坐',
    placement: 'floor',
    radius: 0.42,
    topY: 0.18,
    defaultTint: '#c9a25e',
    seats: [
      { localX: 0, localY: 0.18, localZ: 0, localYaw: 0, offsetForward: 0.05, interactRadius: 1.15, posture: 'sit' },
    ],
  },
  {
    id: 'stone_bench',
    name: '雕纹石长凳',
    category: 'seating',
    icon: '🪨',
    tag: '可坐',
    placement: 'floor',
    radius: 0.68,
    halfW: 0.72,
    halfD: 0.36,
    topY: 0.545,
    glbUrl: '/models/props/stone_bench.glb',
    glbScale: 1,
    seats: [
      { localX: -0.32, localY: 0.545, localZ: 0, localYaw: 0, offsetForward: 0.12, interactRadius: 1.4, posture: 'sit' },
      { localX: 0.32, localY: 0.545, localZ: 0, localYaw: 0, offsetForward: 0.12, interactRadius: 1.4, posture: 'sit' },
    ],
  },
  {
    id: 'wood_stool',
    name: '原木矮凳',
    category: 'seating',
    icon: '🪵',
    tag: '可坐',
    placement: 'floor',
    radius: 0.42,
    topY: 0.42,
    glbUrl: '/models/props/wood_stool.glb',
    glbScale: 1.8,
    seats: [
      { localX: 0, localY: 0.42, localZ: 0, localYaw: 0, offsetForward: 0.08, interactRadius: 1.2, posture: 'sit' },
    ],
  },

  // ── 桌子与收纳 ─────────────────────────────────────────────
  {
    id: 'coffee_table',
    name: '云石矮茶几',
    category: 'table',
    icon: '🍵',
    tag: '可置物',
    placement: 'floor',
    radius: 0.66,
    halfW: 0.62,
    halfD: 0.36,
    topY: 0.46,
    supportSurfaceY: 0.46,
    supportRadius: 0.6,
  },
  {
    id: 'study_desk',
    name: '旅人木书桌',
    category: 'table',
    icon: '📖',
    tag: '可置物',
    placement: 'floor',
    radius: 0.72,
    halfW: 0.68,
    halfD: 0.38,
    topY: 0.78,
    supportSurfaceY: 0.78,
    supportRadius: 0.62,
  },
  {
    id: 'stone_table',
    name: '星纹圆石桌',
    category: 'table',
    icon: '✨',
    tag: '可置物',
    placement: 'floor',
    radius: 0.92,
    topY: 0.966,
    supportSurfaceY: 0.966,
    supportRadius: 0.8,
    glbUrl: '/models/props/stone_table.glb',
    glbScale: 1,
  },
  {
    id: 'bookshelf',
    name: '星光书柜',
    category: 'table',
    icon: '📚',
    tag: '靠墙',
    placement: 'floor',
    radius: 0.68,
    halfW: 0.63,
    halfD: 0.24,
  },

  // ── 照明与暖炉 ─────────────────────────────────────────────
  {
    id: 'floor_lamp',
    name: '星芒落地灯',
    category: 'lighting',
    icon: '🏮',
    tag: '柔光',
    placement: 'floor',
    radius: 0.34,
    light: { localY: 1.68, color: '#ffd996', intensity: 1.25, distance: 6.5 },
  },
  {
    id: 'hearth_fireplace',
    name: '暖石壁炉',
    category: 'lighting',
    icon: '🔥',
    tag: '暖光',
    placement: 'floor',
    radius: 0.74,
    halfW: 0.78,
    halfD: 0.44,
    light: { localY: 0.72, localZ: 0.35, color: '#ffae5c', intensity: 1.65, distance: 7.5, flicker: true },
  },
  {
    id: 'table_candle',
    name: '心火烛台',
    category: 'lighting',
    icon: '🕯️',
    tag: '桌面',
    placement: 'surface',
    radius: 0.22,
    light: { localY: 0.36, color: '#ffcf7a', intensity: 0.85, distance: 4.5, flicker: true },
  },
  {
    id: 'candle_cluster',
    name: '暖光小烛簇',
    category: 'lighting',
    icon: '🕯️',
    tag: '桌面/地面',
    placement: 'surface',
    radius: 0.26,
    light: { localY: 0.42, color: '#ffd07d', intensity: 1.05, distance: 5.2, flicker: true },
  },
  {
    id: 'candle_cake',
    name: '星光大烛堆',
    category: 'lighting',
    icon: '🎂',
    tag: '大蜡烛',
    placement: 'floor',
    radius: 0.44,
    light: { localY: 0.68, color: '#ffcb72', intensity: 1.45, distance: 6.8, flicker: true },
  },
  {
    id: 'wall_sconce',
    name: '石质壁灯',
    category: 'lighting',
    icon: '💡',
    tag: '贴墙',
    placement: 'wall',
    radius: 0.24,
    light: { localY: 0.05, localZ: 0.26, color: '#ffdba0', intensity: 0.95, distance: 5.2 },
  },

  // ── 软装与装饰 ─────────────────────────────────────────────
  {
    id: 'round_rug',
    name: '星辉圆地毯',
    category: 'decor',
    icon: '⭕',
    tag: '地毯',
    placement: 'floor',
    radius: 0,
    walkThrough: true,
    defaultTint: '#8c73b8',
  },
  {
    id: 'rect_rug',
    name: '暖织长地毯',
    category: 'decor',
    icon: '🧶',
    tag: '地毯',
    placement: 'floor',
    radius: 0,
    walkThrough: true,
    defaultTint: '#6ea8a1',
  },
  {
    id: 'potted_plant',
    name: '云野盆栽',
    category: 'decor',
    icon: '🪴',
    tag: '桌面/地面',
    placement: 'surface',
    radius: 0.28,
    defaultTint: '#d98b6c',
  },
  {
    id: 'tea_set',
    name: '星光茶具',
    category: 'decor',
    icon: '🫖',
    tag: '桌面',
    placement: 'surface',
    radius: 0.22,
  },
  {
    id: 'wall_painting',
    name: '暮色星海挂画',
    category: 'decor',
    icon: '🖼️',
    tag: '贴墙',
    placement: 'wall',
    radius: 0.35,
  },
];

export const FURNITURE_BY_ID = new Map<string, FurnitureDef>(
  FURNITURE_CATALOG.map((item) => [item.id, item])
);

/** Cozy built-in starter layout: keeps spawn (0, 0.55) & return portal (-3.35, 2.55) completely clear. */
export const DEFAULT_NEST_LAYOUT: PlacedFurnitureData[] = [
  // Rugs on the floor
  { uid: 'def-rug-1', assetId: 'round_rug', x: 0.35, y: 0, z: -0.95, rotY: 0, tint: '#8c73b8' },
  { uid: 'def-rug-2', assetId: 'rect_rug', x: -2.8, y: 0, z: -1.6, rotY: 0, tint: '#d98b6c' },
  // Left corner sleeping nook
  { uid: 'def-bed-1', assetId: 'cozy_bed', x: -3.2, y: 0, z: -2.15, rotY: Math.PI * 0.5, tint: '#d98b6c' },
  { uid: 'def-lamp-1', assetId: 'floor_lamp', x: -3.95, y: 0, z: -0.75, rotY: 0 },
  // Center lounging area facing the panoramic sky window
  { uid: 'def-sofa-1', assetId: 'plush_sofa', x: 0.45, y: 0, z: -2.35, rotY: 0, tint: '#f0e6d8' },
  { uid: 'def-ctable-1', assetId: 'coffee_table', x: 0.45, y: 0, z: -0.95, rotY: 0 },
  { uid: 'def-tea-1', assetId: 'tea_set', x: 0.25, y: 0.46, z: -0.95, rotY: 0.35 },
  { uid: 'def-candle-1', assetId: 'table_candle', x: 0.72, y: 0.46, z: -0.92, rotY: 0 },
  { uid: 'def-cushion-1', assetId: 'floor_cushion', x: -0.75, y: 0, z: -0.8, rotY: 0.5, tint: '#c9a25e' },
  // Right wall reading & fireplace nook
  { uid: 'def-fire-1', assetId: 'hearth_fireplace', x: 3.9, y: 0, z: -0.35, rotY: -Math.PI * 0.5 },
  { uid: 'def-chair-1', assetId: 'armchair', x: 2.35, y: 0, z: -0.9, rotY: -Math.PI * 0.72, tint: '#6ea8a1' },
  { uid: 'def-shelf-1', assetId: 'bookshelf', x: 3.95, y: 0, z: -2.45, rotY: -Math.PI * 0.5 },
  { uid: 'def-desk-1', assetId: 'study_desk', x: 3.75, y: 0, z: 1.85, rotY: -Math.PI * 0.5 },
  { uid: 'def-plant-1', assetId: 'potted_plant', x: 3.75, y: 0.78, z: 1.5, rotY: 0, tint: '#d98b6c' },
  { uid: 'def-stool-1', assetId: 'wood_stool', x: 2.9, y: 0, z: 1.85, rotY: 0 },
  // Wall decor
  { uid: 'def-art-1', assetId: 'wall_painting', x: 4.56, y: 1.85, z: -0.35, rotY: -Math.PI * 0.5 },
  { uid: 'def-sconce-1', assetId: 'wall_sconce', x: -4.56, y: 1.95, z: -2.15, rotY: Math.PI * 0.5 },
  { uid: 'def-sconce-2', assetId: 'wall_sconce', x: 4.56, y: 1.95, z: 1.85, rotY: -Math.PI * 0.5 },
];

const glbCache = new Map<string, Promise<THREE.Group | null>>();

function loadCachedGlb(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  let promise = glbCache.get(url);
  if (!promise) {
    promise = loader
      .loadAsync(url)
      .then((gltf) => {
        const root = gltf.scene;
        const tex = getNestTextures();
        const isUnmappedStoneGlb = /stone_(table|bench|stool)\.glb$/i.test(url);
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const std = mat as THREE.MeshStandardMaterial;
              // Add tactile sandstone grain to our untextured stone GLBs while preserving glowing gold inlays
              if (isUnmappedStoneGlb && tex && !std.map && std.emissiveIntensity < 0.25) {
                std.color.set('#d8cfc2');
                std.map = tex.stone.map;
                std.bumpMap = tex.stone.bumpMap;
                std.bumpScale = 0.024;
                std.roughness = 0.84;
              }
              enhanceGlbSkyMaterial(std, '#ffe0b8');
            }
          }
        });
        return root;
      })
      .catch(() => null);
    glbCache.set(url, promise);
  }
  return promise;
}

function makeMat(
  color: string,
  opts: {
    roughness?: number;
    tintable?: boolean;
    pair?: TexturePair;
    map?: THREE.Texture;
    bumpMap?: THREE.Texture;
    bumpScale?: number;
    metalness?: number;
  } = {}
): THREE.MeshStandardMaterial {
  const mat = createSkyMaterial({
    color,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.04,
    rimColor: '#ffe4bc',
    rimStrength: 0.24,
  });
  const map = opts.pair?.map ?? opts.map;
  const bumpMap = opts.pair?.bumpMap ?? opts.bumpMap;
  if (map) mat.map = map;
  if (bumpMap) {
    mat.bumpMap = bumpMap;
    mat.bumpScale = opts.bumpScale ?? 0.018;
  }
  mat.userData.tintable = !!opts.tintable;
  return mat;
}

function createProceduralFurniture(def: FurnitureDef, tint?: string): THREE.Group {
  const g = new THREE.Group();
  const tex = getNestTextures();
  const tintColor = tint ?? def.defaultTint ?? '#d98b6c';

  const wood = makeMat('#a87852', { roughness: 0.72, pair: tex?.wood, bumpScale: 0.018 });
  const darkWood = makeMat('#765139', { roughness: 0.78, pair: tex?.wood, bumpScale: 0.02 });
  const stone = makeMat('#e3dad0', { roughness: 0.84, pair: tex?.stone, bumpScale: 0.022 });
  const stoneBlock = makeMat('#dfd6ca', { roughness: 0.86, pair: tex?.stoneBlock, bumpScale: 0.032 });
  const linen = makeMat('#f8f2e8', { roughness: 0.88, pair: tex?.linen, bumpScale: 0.014 });
  const fabric = makeMat(tintColor, { roughness: 0.86, tintable: true, pair: tex?.fabric, bumpScale: 0.02 });
  const gold = createGlowMaterial('#ffe29c', 1.25);

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material | THREE.Material[],
    x = 0,
    y = 0,
    z = 0,
    shadow = true
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    g.add(m);
    return m;
  };

  switch (def.id) {
    case 'cozy_bed': {
      const blanket = makeMat(tintColor, { roughness: 0.88, tintable: true, pair: tex?.blanket, bumpScale: 0.024 });
      // Legs & wooden frame
      for (const lx of [-0.52, 0.52]) {
        for (const lz of [-0.88, 0.88]) {
          add(new THREE.CylinderGeometry(0.05, 0.04, 0.24, 8), darkWood, lx, 0.12, lz);
        }
      }
      add(new THREE.BoxGeometry(1.16, 0.18, 1.92), wood, 0, 0.28, 0);
      // Carved headboard with gold star emblem
      add(new THREE.BoxGeometry(1.2, 0.86, 0.1), wood, 0, 0.56, -0.94);
      add(new THREE.OctahedronGeometry(0.08, 0), gold, 0, 0.76, -0.87, false);
      // Quilted mattress
      add(new THREE.BoxGeometry(1.06, 0.22, 1.78), linen, 0, 0.45, 0.02);
      // Knitted striped blanket (tintable)
      add(new THREE.BoxGeometry(1.1, 0.16, 1.18), blanket, 0, 0.5, 0.34);
      // Fluffy quilted pillow
      const pillow = add(new THREE.BoxGeometry(0.68, 0.14, 0.36), linen, 0, 0.61, -0.58);
      pillow.rotation.x = 0.12;
      break;
    }

    case 'star_daybed': {
      const daybedMat = makeMat(tintColor, { roughness: 0.86, tintable: true, pair: tex?.blanket, bumpScale: 0.02 });
      add(new THREE.BoxGeometry(1.24, 0.22, 1.82), stoneBlock, 0, 0.11, 0);
      add(new THREE.BoxGeometry(1.16, 0.2, 1.72), daybedMat, 0, 0.32, 0);
      for (const bx of [-0.54, 0.54]) {
        add(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 10), wood, bx, 0.22, -0.86);
      }
      const bolster = add(new THREE.CylinderGeometry(0.11, 0.11, 0.96, 14), linen, 0, 0.48, -0.68);
      bolster.rotation.z = Math.PI * 0.5;
      add(new THREE.BoxGeometry(1.28, 0.03, 0.04), gold, 0, 0.22, 0.91, false);
      break;
    }

    case 'plush_sofa': {
      for (const lx of [-0.72, 0.72]) {
        for (const lz of [-0.34, 0.34]) {
          add(new THREE.CylinderGeometry(0.045, 0.035, 0.18, 8), darkWood, lx, 0.09, lz);
        }
      }
      add(new THREE.BoxGeometry(1.62, 0.22, 0.84), wood, 0, 0.24, 0);
      // Two plush woven upholstery seat cushions (tintable)
      add(new THREE.BoxGeometry(0.72, 0.18, 0.72), fabric, -0.37, 0.41, 0.04);
      add(new THREE.BoxGeometry(0.72, 0.18, 0.72), fabric, 0.37, 0.41, 0.04);
      const back = add(new THREE.BoxGeometry(1.52, 0.56, 0.22), fabric, 0, 0.66, -0.32);
      back.rotation.x = -0.1;
      for (const ax of [-0.78, 0.78]) {
        add(new THREE.BoxGeometry(0.18, 0.42, 0.82), fabric, ax, 0.52, 0);
      }
      const tp = add(new THREE.BoxGeometry(0.28, 0.26, 0.12), linen, -0.52, 0.6, -0.14);
      tp.rotation.set(-0.18, 0.35, 0.12);
      break;
    }

    case 'armchair': {
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-0.32, 0.32]) {
          add(new THREE.CylinderGeometry(0.04, 0.03, 0.2, 8), darkWood, lx, 0.1, lz);
        }
      }
      add(new THREE.BoxGeometry(0.84, 0.18, 0.8), wood, 0, 0.24, 0);
      add(new THREE.BoxGeometry(0.72, 0.16, 0.7), fabric, 0, 0.39, 0.04);
      const back = add(new THREE.BoxGeometry(0.78, 0.56, 0.18), fabric, 0, 0.64, -0.32);
      back.rotation.x = -0.12;
      for (const ax of [-0.39, 0.39]) {
        add(new THREE.BoxGeometry(0.14, 0.36, 0.76), fabric, ax, 0.48, 0);
      }
      break;
    }

    case 'floor_cushion': {
      const topMat = makeMat(tintColor, { roughness: 0.86, tintable: true, pair: tex?.cushionTop, bumpScale: 0.026 });
      add(new THREE.CylinderGeometry(0.42, 0.44, 0.16, 24), [fabric, topMat, fabric], 0, 0.08, 0);
      add(new THREE.TorusGeometry(0.42, 0.02, 8, 28), gold, 0, 0.09, 0, false).rotation.x = Math.PI * 0.5;
      add(new THREE.SphereGeometry(0.05, 10, 8), linen, 0, 0.17, 0);
      break;
    }

    case 'coffee_table': {
      for (const lx of [-0.52, 0.52]) {
        for (const lz of [-0.28, 0.28]) {
          add(new THREE.CylinderGeometry(0.04, 0.035, 0.42, 8), darkWood, lx, 0.21, lz);
        }
      }
      add(new THREE.BoxGeometry(1.18, 0.06, 0.68), wood, 0, 0.43, 0);
      add(new THREE.BoxGeometry(1.04, 0.035, 0.54), stone, 0, 0.17, 0);
      add(new THREE.BoxGeometry(1.2, 0.015, 0.7), gold, 0, 0.462, 0, false);
      break;
    }

    case 'study_desk': {
      for (const lx of [-0.58, 0.58]) {
        for (const lz of [-0.3, 0.3]) {
          add(new THREE.BoxGeometry(0.07, 0.74, 0.07), darkWood, lx, 0.37, lz);
        }
      }
      add(new THREE.BoxGeometry(1.32, 0.07, 0.72), wood, 0, 0.745, 0);
      add(new THREE.BoxGeometry(0.42, 0.22, 0.62), wood, 0.38, 0.6, 0);
      add(new THREE.SphereGeometry(0.028, 8, 8), gold, 0.38, 0.6, 0.32, false);
      // Open star-sketch journal on desk corner
      const journalTop = makeMat('#ffffff', { roughness: 0.85, map: tex?.journal });
      add(new THREE.BoxGeometry(0.3, 0.022, 0.22), [linen, linen, journalTop, linen, linen, linen], -0.34, 0.79, 0.06);
      break;
    }

    case 'bookshelf': {
      add(new THREE.BoxGeometry(1.18, 1.92, 0.42), wood, 0, 0.96, 0);
      add(new THREE.BoxGeometry(1.26, 0.09, 0.48), darkWood, 0, 1.94, 0);
      const bookColors = ['#d97b59', '#6e8ec7', '#7ab8a5', '#e8b86b', '#b87ea8', '#f0e6d2'];
      for (let row = 0; row < 4; row++) {
        const sy = 0.28 + row * 0.44;
        add(new THREE.BoxGeometry(1.06, 0.04, 0.4), darkWood, 0, sy, 0.02);
        for (let b = 0; b < 7; b++) {
          const bh = 0.22 + ((row * 5 + b * 3) % 4) * 0.03;
          const bMat = makeMat(bookColors[(row * 3 + b) % bookColors.length], {
            roughness: 0.72,
            map: tex?.bookSpine,
          });
          add(new THREE.BoxGeometry(0.095, bh, 0.26), bMat, -0.4 + b * 0.13, sy + 0.02 + bh * 0.5, 0.07);
        }
      }
      break;
    }

    case 'floor_lamp': {
      add(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 16), darkWood, 0, 0.035, 0);
      add(new THREE.CylinderGeometry(0.028, 0.035, 1.62, 10), wood, 0, 0.84, 0);
      // Warm glowing rice-paper & golden lattice lantern shade
      const shadeMat = new THREE.MeshStandardMaterial({
        color: '#fff4d6',
        map: tex?.lantern ?? null,
        emissive: new THREE.Color('#ffd685'),
        emissiveMap: tex?.lantern ?? null,
        emissiveIntensity: 1.25,
        roughness: 0.75,
        toneMapped: false,
      });
      add(new THREE.CylinderGeometry(0.16, 0.25, 0.34, 16), shadeMat, 0, 1.68, 0, false);
      add(new THREE.TorusGeometry(0.25, 0.015, 8, 24), gold, 0, 1.52, 0, false).rotation.x = Math.PI * 0.5;
      add(new THREE.TorusGeometry(0.16, 0.015, 8, 24), gold, 0, 1.84, 0, false).rotation.x = Math.PI * 0.5;
      break;
    }

    case 'hearth_fireplace': {
      add(new THREE.BoxGeometry(1.48, 0.14, 0.86), stone, 0, 0.07, 0.04);
      add(new THREE.BoxGeometry(0.32, 1.25, 0.64), stoneBlock, -0.52, 0.72, -0.02);
      add(new THREE.BoxGeometry(0.32, 1.25, 0.64), stoneBlock, 0.52, 0.72, -0.02);
      add(new THREE.BoxGeometry(1.38, 0.36, 0.64), stoneBlock, 0, 1.2, -0.02);
      add(new THREE.BoxGeometry(0.84, 1.2, 0.14), makeMat('#423632', { roughness: 0.92, pair: tex?.stoneBlock }), 0, 0.68, -0.26);
      add(new THREE.BoxGeometry(1.56, 0.12, 0.78), wood, 0, 1.42, 0.02);
      add(new THREE.BoxGeometry(1.06, 1.15, 0.48), stoneBlock, 0, 2.04, -0.08);
      const logA = add(new THREE.CylinderGeometry(0.06, 0.06, 0.52, 8), darkWood, 0, 0.21, 0.02);
      logA.rotation.set(0.1, 0.35, Math.PI * 0.5);
      const logB = add(new THREE.CylinderGeometry(0.055, 0.055, 0.48, 8), darkWood, 0, 0.24, 0.06);
      logB.rotation.set(-0.1, -0.42, Math.PI * 0.5);
      g.add(createHearthFire(1.7));
      break;
    }

    case 'table_candle': {
      add(new THREE.CylinderGeometry(0.11, 0.13, 0.03, 14), gold, 0, 0.015, 0, false);
      const waxA = makeMat('#c94d3c', { roughness: 0.55, pair: tex?.stone, bumpScale: 0.008 });
      const waxB = makeMat('#d96652', { roughness: 0.55, pair: tex?.stone, bumpScale: 0.008 });
      const wickMat = new THREE.MeshBasicMaterial({ color: '#2b201c' });
      add(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 14), waxA, 0, 0.14, 0);
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.025, 6), wickMat, 0, 0.27, 0, false);
      add(new THREE.CylinderGeometry(0.036, 0.04, 0.15, 12), waxB, 0.06, 0.095, 0.04);
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.022, 6), wickMat, 0.06, 0.178, 0.04, false);

      const tallFlame = createStylizedFlame({
        height: 0.125,
        radius: 0.036,
        turbulence: 0.78,
        sparkCount: 5,
        sparkRise: 0.42,
        sparkSpread: 0.09,
        haloScale: 2.8,
        seed: 1.2,
      });
      tallFlame.position.set(0, 0.272, 0);
      g.add(tallFlame);

      const shortFlame = createStylizedFlame({
        height: 0.095,
        radius: 0.028,
        turbulence: 0.72,
        sparkCount: 3,
        sparkRise: 0.34,
        sparkSpread: 0.075,
        haloScale: 2.6,
        seed: 5.8,
      });
      shortFlame.position.set(0.06, 0.18, 0.04);
      g.add(shortFlame);
      break;
    }

    case 'candle_cluster':
    case 'candle_cake': {
      const style = def.id === 'candle_cake' ? 'cake' : 'cluster';
      const { group: cg, subCandles } = buildSculptedCandleGroup(style, true, style === 'cake' ? 2.4 : 4.7);
      const flameContainer = new THREE.Group();
      flameContainer.userData.flameAnimator = {
        update(elapsed: number, delta: number) {
          for (const sub of subCandles) {
            if (sub.flameGroup.visible) sub.animator.update(elapsed, delta);
          }
        },
      };
      // Attach container for ghost-preview hiding & unified per-frame flame update
      g.add(cg);
      g.add(flameContainer);
      break;
    }

    case 'wall_sconce': {
      add(new THREE.BoxGeometry(0.18, 0.36, 0.05), stone, 0, 0, 0.025);
      add(new THREE.BoxGeometry(0.06, 0.06, 0.18), darkWood, 0, -0.04, 0.12);
      // Translucent warm glass lantern housing with real dancing flame inside
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#fff1cc',
        transparent: true,
        opacity: 0.34,
        roughness: 0.2,
        emissive: new THREE.Color('#ffd382'),
        emissiveIntensity: 0.45,
        depthWrite: false,
      });
      add(new THREE.SphereGeometry(0.11, 14, 12), glassMat, 0, 0.08, 0.18, false);
      const sconceFlame = createStylizedFlame({
        height: 0.12,
        radius: 0.038,
        turbulence: 0.62,
        sparkCount: 3,
        sparkRise: 0.26,
        sparkSpread: 0.06,
        haloScale: 2.9,
        seed: 3.1,
      });
      sconceFlame.position.set(0, 0.025, 0.18);
      g.add(sconceFlame);
      break;
    }

    case 'round_rug': {
      const topMat = makeMat(tintColor, { roughness: 0.9, tintable: true, pair: tex?.roundRug, bumpScale: 0.024 });
      const rug = add(new THREE.CylinderGeometry(1.42, 1.44, 0.024, 48), [fabric, topMat, fabric], 0, 0.012, 0, false);
      rug.receiveShadow = true;
      const ring = add(new THREE.RingGeometry(1.12, 1.16, 48), gold, 0, 0.026, 0, false);
      ring.rotation.x = -Math.PI * 0.5;
      break;
    }

    case 'rect_rug': {
      const topMat = makeMat(tintColor, { roughness: 0.9, tintable: true, pair: tex?.rectRug, bumpScale: 0.024 });
      const rug = add(
        new THREE.BoxGeometry(1.9, 0.022, 1.32),
        [fabric, fabric, topMat, fabric, fabric, fabric],
        0,
        0.011,
        0,
        false
      );
      rug.receiveShadow = true;
      break;
    }

    case 'potted_plant': {
      const potMat = makeMat(tintColor, { roughness: 0.8, tintable: true, pair: tex?.terracotta, bumpScale: 0.022 });
      add(new THREE.CylinderGeometry(0.18, 0.13, 0.26, 16), potMat, 0, 0.13, 0);
      add(new THREE.CylinderGeometry(0.195, 0.19, 0.045, 16), potMat, 0, 0.25, 0);
      const leafMat = makeMat('#ffffff', { roughness: 0.68, map: tex?.leaf });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const leaf = add(new THREE.ConeGeometry(0.085, 0.34, 6), leafMat, Math.cos(a) * 0.09, 0.38 + (i % 2) * 0.06, Math.sin(a) * 0.09);
        leaf.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42);
      }
      add(new THREE.SphereGeometry(0.045, 8, 8), createGlowMaterial('#ffe59c', 1.4), 0, 0.56, 0, false);
      break;
    }

    case 'tea_set': {
      const tray = add(new THREE.CylinderGeometry(0.24, 0.25, 0.022, 20), wood, 0, 0.011, 0);
      tray.receiveShadow = true;
      const porcelain = makeMat('#ffffff', { roughness: 0.32, map: tex?.porcelain });
      add(new THREE.SphereGeometry(0.085, 14, 12), porcelain, -0.05, 0.09, -0.02);
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), gold, -0.05, 0.17, -0.02, false);
      add(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 12), porcelain, 0.11, 0.048, 0.05);
      add(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 12), porcelain, 0.08, 0.048, -0.1);
      break;
    }

    case 'wall_painting': {
      add(new THREE.BoxGeometry(1.26, 0.9, 0.06), wood, 0, 0, 0.03);
      const artMat = new THREE.MeshStandardMaterial({
        map: tex?.painting ?? null,
        bumpMap: tex?.fabric.bumpMap ?? null,
        bumpScale: 0.006,
        roughness: 0.62,
      });
      add(new THREE.PlaneGeometry(1.12, 0.76), artMat, 0, 0, 0.062, false);
      break;
    }

    default: {
      add(new THREE.BoxGeometry(0.6, 0.6, 0.6), stone, 0, 0.3, 0);
      break;
    }
  }

  return g;
}

export async function instantiateFurnitureMesh(
  def: FurnitureDef,
  loader: GLTFLoader,
  tint?: string
): Promise<THREE.Group> {
  if (def.glbUrl) {
    const template = await loadCachedGlb(loader, def.glbUrl);
    if (template) {
      const wrapper = new THREE.Group();
      const clone = template.clone(true);
      if (def.glbScale) clone.scale.setScalar(def.glbScale);
      wrapper.add(clone);
      return wrapper;
    }
  }
  return createProceduralFurniture(def, tint);
}

export function applyFurnitureTint(root: THREE.Object3D, hex: string): void {
  const color = new THREE.Color(hex);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (std && std.userData?.tintable) {
        std.color.copy(color);
      }
    }
  });
}
