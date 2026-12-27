import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { enhanceGlbSkyMaterial } from '../shaders/skyShaders';

type NatureRealm = 'prairie' | 'forest';

interface ScatterPlacement {
  asset: string;
  position: readonly [number, number, number];
  rotationY: number;
  scale: number;
}

/**
 * A small, curated set of the CC0 Quaternius free samples (see asset-credits).
 * Placements sit outside the expanded walkable circles so the dressing frames
 * each diorama without blocking the wardrobe stage or colliding with the walk.
 */
const PLACEMENTS: Record<NatureRealm, readonly ScatterPlacement[]> = {
  forest: [
    { asset: 'TwistedTree_1', position: [-10.6, -0.17, -8.7], rotationY: 0.55, scale: 0.82 },
    { asset: 'TwistedTree_3', position: [10.8, -0.17, -10.6], rotationY: -1.15, scale: 0.78 },
    { asset: 'TwistedTree_4', position: [1.2, -0.17, -17.0], rotationY: 2.4, scale: 0.74 },
    // Reuse the same three tree templates around the rest of the ring so the
    // enlarged clearing feels enclosed from every direction, at near-zero extra file cost.
    { asset: 'TwistedTree_1', position: [11.6, -0.17, 8.1], rotationY: -0.6, scale: 0.78 },
    { asset: 'TwistedTree_3', position: [-11.8, -0.17, 9.2], rotationY: 1.6, scale: 0.74 },
    { asset: 'TwistedTree_4', position: [-13.8, -0.17, 0.5], rotationY: 0.3, scale: 0.66 },
    { asset: 'Fern_1', position: [8.8, -0.31, -8.4], rotationY: -0.6, scale: 0.48 },
    { asset: 'Fern_1', position: [-9.8, -0.31, -7.2], rotationY: 1.8, scale: 0.42 },
    { asset: 'Fern_1', position: [0.4, -0.31, -12.1], rotationY: 0.4, scale: 0.5 },
    { asset: 'Fern_1', position: [11.9, -0.29, 0.8], rotationY: 2.2, scale: 0.46 },
    { asset: 'Fern_1', position: [-11.9, -0.29, 0.6], rotationY: -0.9, scale: 0.5 },
    { asset: 'Fern_1', position: [4.9, -0.28, 10.8], rotationY: 1.2, scale: 0.44 },
    { asset: 'Fern_1', position: [-5.0, -0.27, 10.6], rotationY: -1.7, scale: 0.4 },
    // Understory ferns tucked cleanly along the outer moss glade edges (no overlap with logs/stumps).
    { asset: 'Fern_1', position: [6.4, -0.01, 3.6], rotationY: 2.4, scale: 0.42 },
    { asset: 'Fern_1', position: [-6.4, -0.01, 3.5], rotationY: -1.1, scale: 0.38 },
    { asset: 'Fern_1', position: [7.8, -0.01, -0.4], rotationY: 0.8, scale: 0.4 },
    { asset: 'Fern_1', position: [-7.8, -0.01, -0.6], rotationY: 2.9, scale: 0.36 },
  ],
  prairie: [
    { asset: 'CommonTree_4', position: [-8.2, -0.84, -7.0], rotationY: 0.4, scale: 0.52 },
    { asset: 'CommonTree_3', position: [7.8, -0.98, -7.8], rotationY: 1.1, scale: 0.56 },
    { asset: 'CommonTree_3', position: [-1.6, -0.42, -9.95], rotationY: 2.1, scale: 0.5 },
    { asset: 'CommonTree_4', position: [10.5, -0.78, 1.8], rotationY: 2.8, scale: 0.5 },
    { asset: 'CommonTree_4', position: [-10.4, -0.78, 1.8], rotationY: -0.8, scale: 0.5 },
    { asset: 'CommonTree_3', position: [-4.5, -0.64, -9.4], rotationY: 1.9, scale: 0.5 },
    // Flower bushes border the outer meadow & frame the picnic/portal corners without cluttering center.
    { asset: 'Bush_Common_Flowers', position: [-8.2, -0.475, -6.0], rotationY: 0.9, scale: 0.62 },
    { asset: 'Bush_Common_Flowers', position: [6.8, 0, -3.2], rotationY: 1.6, scale: 0.62 },
    { asset: 'Bush_Common_Flowers', position: [5.4, 0, 5.2], rotationY: -0.4, scale: 0.55 },
    { asset: 'Bush_Common_Flowers', position: [-7.4, 0, -1.6], rotationY: 2.4, scale: 0.58 },
    { asset: 'Bush_Common_Flowers', position: [3.6, 0, -6.4], rotationY: -1.2, scale: 0.62 },
    { asset: 'Bush_Common_Flowers', position: [-1.4, 0, -7.2], rotationY: 0.5, scale: 0.52 },
    { asset: 'Bush_Common_Flowers', position: [-5.6, 0, 4.8], rotationY: -2.0, scale: 0.6 },
  ],
};

const BASE_URL = '/models/nature';

function isFoliage(material: THREE.MeshStandardMaterial): boolean {
  return /leaves|leaf|flower/i.test(material.name);
}

function tuneNatureMaterial(material: THREE.Material, realm: NatureRealm): void {
  if (!(material instanceof THREE.MeshStandardMaterial)) return;

  material.metalness = 0;
  material.roughness = Math.max(material.roughness, realm === 'forest' ? 0.84 : 0.8);
  material.envMapIntensity = 0.35;

  if (realm === 'forest') {
    if (isFoliage(material)) {
      // TwistedTree's leaf texture is already recoloured to jade at pack time.
      // Keep its silvery edge; tint the shared broadleaf/fern atlas cooler.
      if (!material.name.includes('TwistedTree')) material.color.set('#b7e5d0');
      material.emissive.set('#103b36');
      material.emissiveIntensity = 0.18;
    } else {
      // Moonlit bark: cooler and quieter than the sunny pack defaults.
      material.color.set('#9cb7b9');
    }
    enhanceGlbSkyMaterial(material, '#73dfd3');
  } else {
    if (isFoliage(material)) {
      material.emissive.set('#153426');
      material.emissiveIntensity = 0.08;
    }
    enhanceGlbSkyMaterial(material, '#fff0c8');
  }
  material.needsUpdate = true;
}

/**
 * Attach an immediately-available empty layer and fill it as GLBs resolve.
 * Missing/failed optional scenery is non-fatal: the original procedural
 * realm remains intact and the wardrobe stage is never blocked by the fetch.
 */
export function mountNatureScenery(
  realmGroup: THREE.Group,
  realm: NatureRealm,
  loader: GLTFLoader
): Promise<boolean> {
  const layer = new THREE.Group();
  layer.name = `NatureProps_${realm}`;
  realmGroup.add(layer);

  const placements = PLACEMENTS[realm];
  const templates = new Map<string, Promise<THREE.Group | null>>();

  const loadTemplate = (asset: string): Promise<THREE.Group | null> => {
    let pending = templates.get(asset);
    if (!pending) {
      pending = loader
        .loadAsync(`${BASE_URL}/${asset}.glb`)
        .then((gltf) => {
          const materials = new Set<THREE.Material>();
          gltf.scene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh) return;
            const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const material of list) materials.add(material);
          });
          for (const material of materials) tuneNatureMaterial(material, realm);
          return gltf.scene;
        })
        .catch((error: unknown) => {
          console.warn(`[SceneManager] Optional nature prop ${asset} could not load:`, error);
          return null;
        });
      templates.set(asset, pending);
    }
    return pending;
  };

  const jobs = placements.map((placement) =>
    loadTemplate(placement.asset).then((template) => {
      if (!template) return false;
      const model = template.clone(true);
      model.name = `${realm}_${placement.asset}`;
      model.position.set(...placement.position);
      model.rotation.y = placement.rotationY;
      model.scale.setScalar(placement.scale);
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Background dressing: skip the 1024² shadow-map pass entirely for
        // these trees. They still catch the scene's key/rim lighting, and the
        // original character + landmark shadows stay unchanged.
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      });
      layer.add(model);
      return true;
    })
  );

  return Promise.all(jobs).then((results) => results.some(Boolean));
}
