import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneId } from '../types/wardrobe';
import { enhanceGlbSkyMaterial } from '../shaders/skyShaders';

type StoneAsset = 'stone_table' | 'stone_bench' | 'stone_stool';

interface FurniturePlacement {
  asset: StoneAsset;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  /** Horizontal circle used to push the character around the piece. */
  radius: number;
  /** Top surface height (world Y) so the character can jump onto & stand on the piece. */
  topY: number;
}

interface StonePalette {
  stone: string;
  rim: string;
  trim: string;
  trimGlow: number;
  roughness: number;
}

export interface SceneObstacle {
  x: number;
  z: number;
  radius: number;
  /** Optional oriented box half-extents for rectangular indoor furniture. */
  halfW?: number;
  halfD?: number;
  rotY?: number;
  /** Standable top surface Y in metres; omit for tall impassable props. */
  topY?: number;
}

export interface SceneSeat {
  label: string;
  x: number;
  y: number;
  z: number;
  /** Facing angle (radians) while seated/resting. */
  facingYaw: number;
  /** Forward offset along facingYaw so shins clear the front edge. */
  seatOffsetForward: number;
  /** Proximity radius within which sitting/lying is offered. */
  interactRadius: number;
  /** Interaction posture: default 'sit', or 'lie' for beds. */
  posture?: 'sit' | 'lie';
}

const DEG = Math.PI / 180;
const BASE_URL = '/models/props';

/** Kept grass-free so blades do not pierce the seating groups or meadow stalls. */
export const PRAIRIE_GRASS_CLEARINGS = [
  { x: -3.6, z: -0.4, radius: 2.1 },
  { x: 3.1, z: 3.2, radius: 1.55 },
  { x: 5.4, z: -1.4, radius: 1.45 },
  { x: 4.5, z: 1.4, radius: 1.35 },
] as const;

function fromFront(radius: number, degrees: number) {
  const angle = degrees * DEG;
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius, rotationY: angle };
}

function bench(radius: number, degrees: number, y: number): FurniturePlacement {
  return { asset: 'stone_bench', ...fromFront(radius, degrees), y, radius: 0.68, topY: y + 0.545 };
}

function stool(x: number, z: number, y = 0, rotationY = 0): FurniturePlacement {
  return { asset: 'stone_stool', x, y, z, rotationY, radius: 0.4, topY: y + 0.457 };
}

/**
 * Small sitting corners placed inside the newly enlarged areas. All coordinates
 * are in metres and remain well inside each realm's arena so the collider can
 * slide around them. A table and a stool cost two materials/draw calls each.
 */
const FURNITURE: Record<SceneId, readonly FurniturePlacement[]> = {
  home: [
    bench(3.3, -55, -0.04),
    bench(3.3, 55, -0.04),
  ],
  prairie: [
    { asset: 'stone_table', x: -3.6, y: 0, z: -0.4, rotationY: 0.2, radius: 1.0, topY: 0.966 },
    stool(-2.15, -0.05, 0, 0.3),
    stool(-4.6, 0.8, 0, -0.4),
    stool(-3.25, -1.9, 0, 0.9),
  ],
  forest: [
    bench(5.2, -52, 0),
    bench(5.2, 52, 0),
  ],
  valley: [
    bench(11.6, 110, -0.018),
    bench(11.6, 250, -0.018),
  ],
  vault: [
    { asset: 'stone_table', x: -3.4, y: 0.008, z: -1.2, rotationY: 0.15, radius: 1.0, topY: 0.974 },
    stool(-1.95, -1.2, 0.008, 0.3),
    stool(-4.12, 0.05, 0.008, -0.4),
    stool(-4.12, -2.45, 0.008, 0.9),
    bench(5.4, 62, 0.008),
    bench(5.4, -62, 0.008),
  ],
  nest: [],
};

const PALETTES: Record<SceneId, StonePalette> = {
  home: { stone: '#b3abc7', rim: '#ffd8b3', trim: '#ffe5a8', trimGlow: 0.72, roughness: 0.76 },
  prairie: { stone: '#c7c2a7', rim: '#fff0c8', trim: '#ffe5a3', trimGlow: 0.52, roughness: 0.8 },
  forest: { stone: '#547a7b', rim: '#75e4d9', trim: '#8affdf', trimGlow: 0.82, roughness: 0.82 },
  valley: { stone: '#8f8daa', rim: '#ffe0b3', trim: '#ffd68a', trimGlow: 0.64, roughness: 0.72 },
  vault: { stone: '#646ca4', rim: '#a9bdff', trim: '#ffe399', trimGlow: 0.86, roughness: 0.7 },
  nest: { stone: '#c8bfb3', rim: '#ffe0b8', trim: '#ffe5a8', trimGlow: 0.65, roughness: 0.78 },
};

export function getStoneFurnitureObstacles(realm: SceneId): SceneObstacle[] {
  return FURNITURE[realm].map(({ x, z, radius, topY }) => ({ x, z, radius, topY }));
}

export function getStoneFurnitureSeats(realm: SceneId): SceneSeat[] {
  const table = FURNITURE[realm].find((f) => f.asset === 'stone_table');
  const seats: SceneSeat[] = [];
  for (const f of FURNITURE[realm]) {
    if (f.asset === 'stone_bench') {
      seats.push({
        label: '石长椅',
        x: f.x,
        y: f.topY,
        z: f.z,
        facingYaw: Math.atan2(-f.x, -f.z),
        seatOffsetForward: 0.08,
        interactRadius: f.radius + 0.9,
      });
    } else if (f.asset === 'stone_stool') {
      const tx = table ? table.x - f.x : -f.x;
      const tz = table ? table.z - f.z : -f.z;
      seats.push({
        label: '石凳',
        x: f.x,
        y: f.topY,
        z: f.z,
        facingYaw: Math.atan2(tx, tz),
        seatOffsetForward: 0.14,
        interactRadius: f.radius + 0.85,
      });
    }
  }
  return seats;
}

function tuneFurnitureMaterial(material: THREE.Material, realm: SceneId): void {
  if (!(material instanceof THREE.MeshStandardMaterial)) return;
  const palette = PALETTES[realm];
  if (material.name === 'RuneInlay') {
    material.color.set(palette.trim);
    material.roughness = 0.42;
    material.metalness = 0.18;
    material.emissive.set(palette.trim);
    material.emissiveIntensity = palette.trimGlow;
  } else {
    material.color.set(palette.stone);
    material.roughness = palette.roughness;
    material.metalness = 0.02;
  }
  enhanceGlbSkyMaterial(material, palette.rim);
  material.needsUpdate = true;
}

/**
 * Load our original stone furniture asynchronously. Failure is non-fatal: the
 * realm remains fully usable and character collisions simply stay empty.
 */
export function mountStoneFurniture(
  realmGroup: THREE.Group,
  realm: SceneId,
  loader: GLTFLoader
): Promise<boolean> {
  const layer = new THREE.Group();
  layer.name = `StoneFurniture_${realm}`;
  realmGroup.add(layer);

  const templates = new Map<StoneAsset, Promise<THREE.Group | null>>();
  const loadTemplate = (asset: StoneAsset): Promise<THREE.Group | null> => {
    let pending = templates.get(asset);
    if (!pending) {
      pending = loader
        .loadAsync(`${BASE_URL}/${asset}.glb`)
        .then((gltf) => {
          const seen = new Set<THREE.Material>();
          gltf.scene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh) return;
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
              if (!seen.has(material)) {
                seen.add(material);
                tuneFurnitureMaterial(material, realm);
              }
            }
          });
          return gltf.scene;
        })
        .catch((error: unknown) => {
          console.warn(`[SceneManager] Optional stone furniture ${asset} could not load:`, error);
          return null;
        });
      templates.set(asset, pending);
    }
    return pending;
  };

  const jobs = FURNITURE[realm].map((placement) =>
    loadTemplate(placement.asset).then((template) => {
      if (!template) return false;
      const model = template.clone(true);
      model.name = `${realm}_${placement.asset}`;
      model.position.set(placement.x, placement.y, placement.z);
      model.rotation.y = placement.rotationY;
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
        mesh.castShadow = material.name !== 'RuneInlay';
        mesh.receiveShadow = true;
      });
      layer.add(model);
      return true;
    })
  );

  return Promise.all(jobs).then((results) => results.some(Boolean));
}
