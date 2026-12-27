import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneId } from '../types/wardrobe';
import { enhanceGlbSkyMaterial } from '../shaders/skyShaders';
import type { SceneObstacle, SceneSeat } from './StoneFurniture';

// A second, deliberately separate kit layer. It adds new silhouettes and ground
// detail without changing the existing hero props or the enlarged walk radius.
type ExtraAsset =
  | 'market_cart' | 'flower_stall' | 'garden_fence'
  | 'hill_pine_round' | 'hill_pine_tall'
  | 'moss_log' | 'moss_stump' | 'woodland_redcaps' | 'woodland_toadstools' | 'moss_rock'
  | 'frost_pine_a' | 'frost_pine_b' | 'star_shard_a' | 'star_shard_b';

interface ExtraPlacement {
  asset: ExtraAsset;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  radius?: number;
  topY?: number;
}

const BASE_URL = '/models/props';
const DEG = Math.PI / 180;

function frontPoint(radius: number, degrees: number) {
  const angle = degrees * DEG;
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
}

function fence(radius: number, degrees: number): ExtraPlacement {
  return { asset: 'garden_fence', ...frontPoint(radius, degrees), y: 0, rotationY: (degrees + 90) * DEG, scale: 1.22, radius: 0.45 };
}

function hillPine(x: number, y: number, z: number, rotationY: number, scale: number, tall = false): ExtraPlacement {
  return { asset: tall ? 'hill_pine_tall' : 'hill_pine_round', x, y, z, rotationY, scale };
}

function frostPine(kind: 'a' | 'b', radius: number, degrees: number, rotationY: number, scale: number): ExtraPlacement {
  return { asset: kind === 'a' ? 'frost_pine_a' : 'frost_pine_b', ...frontPoint(radius, degrees), y: -0.018, rotationY, scale };
}

const EXTRA: Record<SceneId, readonly ExtraPlacement[]> = {
  home: [],
  prairie: [
    // Small flower market on the right meadow edge, facing the open center cleanly.
    { asset: 'flower_stall', x: 5.4, y: 0, z: -1.4, rotationY: -1.85, scale: 1.65, radius: 1.0 },
    { asset: 'market_cart', x: 4.5, y: 0, z: 1.4, rotationY: -0.65, scale: 1.75, radius: 1.05 },
    // Two balanced arcs of low garden fence framing the outer left & right meadow rim.
    fence(8.55, 58), fence(8.55, 66), fence(8.55, 74), fence(8.55, 82),
    fence(8.55, 222), fence(8.55, 230), fence(8.55, 238), fence(8.55, 246),
    // Low-poly conifers on the far rolling hills; no extra shadow pass.
    hillPine(-10.5, 0.886, -13.5, 0.4, 2.2),
    hillPine(-15.4, 1.022, -11.5, 1.2, 1.9, true),
    hillPine(11.8, 1.561, -13.4, 2.1, 1.85),
    hillPine(15.8, 1.656, -12.4, 0.7, 2.0, true),
    hillPine(-18.2, 0.777, -4.2, 2.7, 1.65),
    hillPine(18.6, 0.826, 0.2, 0.3, 1.7),
  ],
  forest: [
    // Left mossy glade: boulder, fallen trunk, stump & luminous mushroom cluster.
    { asset: 'moss_rock', x: -7.2, y: 0, z: -4.4, rotationY: 0.4, scale: 2.1, radius: 1.25 },
    { asset: 'moss_log', x: -6.2, y: 0, z: -2.2, rotationY: 0.55, scale: 2.0, radius: 1.0 },
    { asset: 'moss_stump', x: -6.8, y: 0, z: 0.4, rotationY: 0.3, scale: 2.5, radius: 0.42 },
    { asset: 'woodland_redcaps', x: -5.2, y: 0, z: -2.6, rotationY: 0.35, scale: 1.9 },
    { asset: 'woodland_toadstools', x: -7.1, y: 0, z: -1.1, rotationY: 0.55, scale: 1.8 },
    // Right mossy glade: boulder, fallen trunk, stump & glowing caps.
    { asset: 'moss_rock', x: 7.3, y: 0, z: -2.6, rotationY: -0.6, scale: 2.05, radius: 1.18 },
    { asset: 'moss_log', x: 5.8, y: 0, z: -4.6, rotationY: -0.4, scale: 1.8, radius: 0.9 },
    { asset: 'moss_stump', x: 5.0, y: 0, z: -1.8, rotationY: -0.5, scale: 2.3, radius: 0.39 },
    { asset: 'woodland_redcaps', x: 4.6, y: 0, z: -4.9, rotationY: 1.3, scale: 1.7 },
    { asset: 'woodland_toadstools', x: 6.1, y: 0, z: -3.2, rotationY: 0.4, scale: 1.6 },
  ],
  valley: [
    // A thin ring of frosted evergreens beyond the skating boundary.
    frostPine('a', 18.6, 168, 0.4, 2.8),
    frostPine('b', 18.3, 155, 1.2, 2.35),
    frostPine('a', 19.0, 135, 2.3, 2.3),
    frostPine('b', 18.7, 198, 0.7, 2.45),
    frostPine('a', 18.4, 220, 1.8, 2.3),
  ],
  vault: [
    // Astral shards hover outside the platform, between the dark monoliths.
    { asset: 'star_shard_a', x: -2.72, y: 1.25, z: -10.14, rotationY: 0.4, scale: 2.1 },
    { asset: 'star_shard_b', x: -7.64, y: 1.05, z: -7.64, rotationY: 1.2, scale: 1.9 },
    { asset: 'star_shard_a', x: 5.6, y: 1.4, z: -9.7, rotationY: 1.9, scale: 2.3 },
    { asset: 'star_shard_b', x: 9.58, y: 1.4, z: -6.71, rotationY: 0.5, scale: 1.9 },
    { asset: 'star_shard_a', x: -11.0, y: 1.0, z: 0, rotationY: 2.2, scale: 1.65 },
    { asset: 'star_shard_b', x: -7.92, y: 0.9, z: 7.92, rotationY: 0.2, scale: 1.6 },
  ],
  nest: [],
};

const STANDABLE_EXTRA_MAX_Y: Partial<Record<ExtraAsset, number>> = {
  garden_fence: 0.38,
  market_cart: 0.536,
  moss_log: 0.367,
  moss_stump: 0.156,
  moss_rock: 0.518,
};

export function getExtraDecorObstacles(realm: SceneId): SceneObstacle[] {
  return EXTRA[realm]
    .filter((placement): placement is ExtraPlacement & { radius: number } => placement.radius !== undefined)
    .map(({ asset, x, y, z, scale, radius, topY }) => {
      const maxLocalY = STANDABLE_EXTRA_MAX_Y[asset];
      return {
        x,
        z,
        radius,
        topY: topY ?? (maxLocalY !== undefined ? y + maxLocalY * scale : undefined),
      };
    });
}

export function getExtraDecorSeats(realm: SceneId): SceneSeat[] {
  const seats: SceneSeat[] = [];
  for (const e of EXTRA[realm]) {
    if (e.asset === 'moss_stump') {
      seats.push({
        label: '苔藓木桩',
        x: e.x,
        y: e.y + 0.156 * e.scale,
        z: e.z,
        facingYaw: Math.atan2(-e.x, -e.z),
        seatOffsetForward: 0.12,
        interactRadius: (e.radius ?? 0.42) + 0.85,
      });
    } else if (e.asset === 'moss_log') {
      const yawA = e.rotationY;
      const yawB = e.rotationY + Math.PI;
      const dotA = Math.sin(yawA) * -e.x + Math.cos(yawA) * -e.z;
      seats.push({
        label: '林间倒木',
        x: e.x,
        y: e.y + 0.367 * e.scale,
        z: e.z,
        facingYaw: dotA >= 0 ? yawA : yawB,
        seatOffsetForward: 0.2,
        interactRadius: (e.radius ?? 0.9) + 0.85,
      });
    }
  }
  return seats;
}

const TOWN = new Set<ExtraAsset>(['market_cart', 'flower_stall', 'garden_fence', 'hill_pine_round', 'hill_pine_tall']);

const TOWN_TINT: Record<string, { color: string; rim: string; emissive: number }> = {
  market_cart: { color: '#fff1db', rim: '#ffd6a0', emissive: 0.08 },
  flower_stall: { color: '#fff8ec', rim: '#ffe0a8', emissive: 0.08 },
  garden_fence: { color: '#fff4e1', rim: '#ffe4ae', emissive: 0.05 },
  hill_pine_round: { color: '#dbead9', rim: '#e4ecd5', emissive: 0.05 },
  hill_pine_tall: { color: '#dbead9', rim: '#e4ecd5', emissive: 0.05 },
};

interface FlatTint {
  color: string;
  emissive?: string;
  strength?: number;
  roughness?: number;
}

/** Tints for untextured, flat-colour Nature Kit pieces. Kept per material name. */
function natureTint(asset: ExtraAsset, name: string): FlatTint {
  if (asset === 'moss_log' || asset === 'moss_stump') {
    return name === 'woodInner'
      ? { color: '#e2be8f', emissive: '#b98758', strength: 0.14, roughness: 0.72 }
      : { color: '#6c9d93', emissive: '#367f78', strength: 0.22, roughness: 0.88 };
  }
  if (asset === 'woodland_redcaps') {
    return name === 'colorRed'
      ? { color: '#ff8a80', emissive: '#ff544b', strength: 0.52, roughness: 0.46 }
      : { color: '#f3dbc2', emissive: '#ffd59c', strength: 0.12, roughness: 0.7 };
  }
  if (asset === 'woodland_toadstools') {
    return name === 'colorTan'
      ? { color: '#ffd270', emissive: '#ffad3d', strength: 0.56, roughness: 0.46 }
      : { color: '#e8ffe8', emissive: '#9ce6d2', strength: 0.12, roughness: 0.7 };
  }
  if (asset === 'moss_rock') {
    if (name === 'grass') return { color: '#66ccb0', emissive: '#4bc7ad', strength: 0.22 };
    if (name === '_defaultMat') return { color: '#a1f4d9', emissive: '#66e8d0', strength: 0.42 };
    return { color: '#6f929b', emissive: '#4d9fa2', strength: 0.18 };
  }
  if (asset === 'frost_pine_a' || asset === 'frost_pine_b') {
    return name === 'leafsDark'
      ? { color: '#83bfdc', emissive: '#75d6ff', strength: 0.22, roughness: 0.68 }
      : { color: '#4b5380', emissive: '#8a8cff', strength: 0.08, roughness: 0.8 };
  }
  // Astral shards: indigo bedrock, ice-blue crystal faces and a warm gold vein.
  if (name === '_defaultMat') return { color: '#ffe19a', emissive: '#ffc45c', strength: 1.7, roughness: 0.36 };
  if (name === 'grass') return { color: '#a5c6ff', emissive: '#83acff', strength: 0.42, roughness: 0.52 };
  return { color: '#555ba6', emissive: '#666eff', strength: 0.34, roughness: 0.62 };
}

function retuneMaterial(original: THREE.Material, asset: ExtraAsset, realm: SceneId): THREE.Material {
  if (TOWN.has(asset)) {
    if (!(original instanceof THREE.MeshStandardMaterial)) return original;
    const tint = TOWN_TINT[asset];
    original.color.set(tint.color);
    original.roughness = asset.startsWith('hill_pine') ? 0.82 : 0.68;
    original.metalness = asset === 'market_cart' ? 0.08 : 0.02;
    if (original.map) {
      original.emissiveMap = original.map;
      original.emissive.set(tint.rim);
      original.emissiveIntensity = tint.emissive;
    }
    enhanceGlbSkyMaterial(original, tint.rim);
    original.needsUpdate = true;
    return original;
  }

  // Nature Kit ships flat colours; convert to matte PBR so scene lights and
  // theme edges work on them. Geometry / UVs stay exactly as shipped.
  const name = original.name ?? '';
  const tint = natureTint(asset, name);
  const material = new THREE.MeshStandardMaterial({
    name: `Extra_${asset}_${name}`,
    color: tint.color,
    roughness: tint.roughness ?? 0.8,
    metalness: asset.startsWith('star_shard') ? 0.16 : 0.02,
    side: (original as THREE.MeshStandardMaterial).side ?? THREE.FrontSide,
  });
  if (tint.emissive) {
    material.emissive.set(tint.emissive);
    material.emissiveIntensity = tint.strength ?? 0.2;
  }
  const rim = realm === 'forest'
    ? '#79e2cf'
    : realm === 'vault'
      ? '#b8c6ff'
      : asset.startsWith('star_shard') ? '#c3d7ff' : '#d7ecff';
  enhanceGlbSkyMaterial(material, rim);
  return material;
}

/** Loads the extra scenery layer asynchronously; failure never blocks a realm. */
export function mountExtraDecor(realmGroup: THREE.Group, realm: SceneId, loader: GLTFLoader): Promise<boolean> {
  const placements = EXTRA[realm];
  if (placements.length === 0) return Promise.resolve(false);
  const layer = new THREE.Group();
  layer.name = `ExtraDecor_${realm}`;
  realmGroup.add(layer);

  const templates = new Map<ExtraAsset, Promise<THREE.Group | null>>();
  const loadTemplate = (asset: ExtraAsset): Promise<THREE.Group | null> => {
    let pending = templates.get(asset);
    if (!pending) {
      pending = loader.loadAsync(`${BASE_URL}/${asset}.glb`).then((gltf) => {
        const converted = new WeakMap<THREE.Material, THREE.Material>();
        gltf.scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const tuned = source.map((material) => {
            let next = converted.get(material);
            if (!next) {
              next = retuneMaterial(material, asset, realm);
              converted.set(material, next);
            }
            return next;
          });
          mesh.material = Array.isArray(mesh.material) ? tuned : tuned[0];
          const noShadow = asset.startsWith('hill_pine') || asset.startsWith('frost_pine') ||
            asset.startsWith('star_shard') || asset.startsWith('woodland_');
          mesh.castShadow = !noShadow;
          mesh.receiveShadow = true;
        });
        return gltf.scene;
      }).catch((error: unknown) => {
        console.warn(`[SceneManager] Optional extra scenery ${asset} could not load:`, error);
        return null;
      });
      templates.set(asset, pending);
    }
    return pending;
  };

  return Promise.all(placements.map((placement) =>
    loadTemplate(placement.asset).then((template) => {
      if (!template) return false;
      const model = template.clone(true);
      model.name = `${realm}_${placement.asset}`;
      model.position.set(placement.x, placement.y, placement.z);
      model.rotation.y = placement.rotationY;
      model.scale.setScalar(placement.scale);
      layer.add(model);
      return true;
    })
  )).then((results) => results.some(Boolean));
}
