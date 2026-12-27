import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneObstacle, SceneSeat } from './StoneFurniture';
import { enhanceGlbSkyMaterial } from '../shaders/skyShaders';
import type { PropKind, PropSpec } from '../wardrobe/PropBehavior';
import { buildBackpackPropModel } from './BackpackPropModels';
import { getNestTextures } from '../nest/NestTextures';

const MAX_PLACED_PROPS = 6;

export interface PlacedPropEntry {
  id: string;
  itemName: string;
  label: string;
  kind: PropKind;
  group: THREE.Group;
  obstacles: SceneObstacle[];
  seats: SceneSeat[];
  update?: (elapsed: number, delta: number) => void;
}

export interface PlacePropRequest {
  itemName: string;
  label: string;
  spec: PropSpec;
  /** Live mesh & material cloned from OutfitRenderer when the prop has its own real 3D model. */
  sourceMesh?: THREE.Mesh;
  worldX: number;
  worldY: number;
  worldZ: number;
  facingYaw: number;
}

/**
 * Manages player-placed props in the active scene:
 * - Supports real prop meshes (umbrellas, lanterns, staffs, plushies, chairs, tea tables, tents, instruments)
 * - Unfolds backpack-proxy tables/chairs/stools/lanterns into full-size scene GLBs
 * - Registers live 3D obstacles (jumpable tops) and sittable seats for placed furniture
 */
export class PlacedPropManager {
  readonly layer = new THREE.Group();
  private entries: PlacedPropEntry[] = [];
  private glbCache = new Map<string, Promise<THREE.Group | null>>();
  private nextId = 1;

  constructor(parentScene: THREE.Scene, private loader: GLTFLoader) {
    this.layer.name = 'PlayerPlacedProps';
    parentScene.add(this.layer);
  }

  get count(): number {
    return this.entries.length;
  }

  hasItem(itemName: string): boolean {
    return this.entries.some((e) => e.itemName === itemName);
  }

  getObstacles(): SceneObstacle[] {
    return this.entries.flatMap((e) => e.obstacles);
  }

  getSeats(): SceneSeat[] {
    return this.entries.flatMap((e) => e.seats);
  }

  update(elapsed: number, delta = 1 / 60): void {
    for (const entry of this.entries) {
      entry.update?.(elapsed, delta);
    }
  }

  light(direction: THREE.Vector3, key: THREE.Color, fill: THREE.Color, ambient: THREE.Color): void {
    for (const entry of this.entries) {
      entry.group.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mat = obj.material;
        if (mat instanceof THREE.ShaderMaterial && mat.uniforms?.uLightDir) {
          mat.uniforms.uLightDir.value.copy(direction);
          mat.uniforms.uKey?.value.set(key.r, key.g, key.b);
          mat.uniforms.uFill?.value.set(fill.r, fill.g, fill.b);
          mat.uniforms.uAmbient?.value.set(ambient.r, ambient.g, ambient.b);
        }
      });
    }
  }

  removeByItemName(itemName: string): boolean {
    const idx = this.entries.findIndex((e) => e.itemName === itemName);
    if (idx < 0) return false;
    this.disposeEntry(this.entries[idx]);
    this.entries.splice(idx, 1);
    return true;
  }

  clearAll(): void {
    for (const entry of this.entries) this.disposeEntry(entry);
    this.entries = [];
  }

  private disposeEntry(entry: PlacedPropEntry): void {
    entry.group.removeFromParent();
    entry.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.ownedGeometry) {
        obj.geometry.dispose();
      }
      if (obj instanceof THREE.Mesh && obj.userData.ownedMaterial) {
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  private loadFallbackGlb(name: string): Promise<THREE.Group | null> {
    let pending = this.glbCache.get(name);
    if (!pending) {
      pending = this.loader
        .loadAsync(`/models/props/${name}.glb`)
        .then((gltf) => {
          const tex = getNestTextures();
          const isWood = name.startsWith('wood_');
          gltf.scene.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                if (m.name === 'RuneInlay') {
                  m.color.set('#ffe4a0');
                  m.emissive.set('#ffe4a0');
                  m.emissiveIntensity = 0.72;
                  m.roughness = 0.4;
                } else {
                  if (!m.map) {
                    const pair = isWood ? tex?.wood : tex?.stone;
                    if (pair) {
                      m.map = pair.map;
                      m.bumpMap = pair.bumpMap;
                      m.bumpScale = 0.02;
                    }
                    m.color.set(isWood ? '#b58d68' : '#b8b0c4');
                    m.roughness = isWood ? 0.76 : 0.78;
                  }
                }
                enhanceGlbSkyMaterial(m, '#ffe5b8');
                m.needsUpdate = true;
              }
            }
          });
          return gltf.scene;
        })
        .catch((err) => {
          console.warn(`[PlacedPropManager] Failed to load fallback GLB ${name}:`, err);
          return null;
        });
      this.glbCache.set(name, pending);
    }
    return pending;
  }

  /** Places the requested prop onto the ground and returns the created entry. */
  async place(req: PlacePropRequest): Promise<PlacedPropEntry | null> {
    // Replace if same item is already placed; cap total placed props cleanly
    this.removeByItemName(req.itemName);
    while (this.entries.length >= MAX_PLACED_PROPS) {
      const oldest = this.entries.shift();
      if (oldest) this.disposeEntry(oldest);
    }

    const holder = new THREE.Group();
    holder.name = `PlacedProp_${req.itemName}`;
    holder.position.set(req.worldX, req.worldY, req.worldZ);
    // Face the player nicely when placed
    const propYaw = req.facingYaw + Math.PI;
    holder.rotation.y = propYaw;

    const obstacles: SceneObstacle[] = [];
    const seats: SceneSeat[] = [];
    let updater: ((elapsed: number, delta: number) => void) | undefined;

    if (req.spec.deployedModel) {
      const built = await buildBackpackPropModel(req.spec.deployedModel, holder, {
        itemName: req.itemName,
        label: req.label,
        worldX: req.worldX,
        worldY: req.worldY,
        worldZ: req.worldZ,
        propYaw,
        tint: req.spec.furnitureTint,
        loader: this.loader,
      });
      obstacles.push(...built.obstacles);
      seats.push(...built.seats);
      updater = built.update;
    } else if (req.spec.fallbackGlb) {
      const built = await this.buildFallbackGlbProp(holder, req, propYaw, obstacles, seats);
      if (!built) return null;
      updater = built.update;
    } else if (req.sourceMesh) {
      updater = this.buildFromSourceMesh(holder, req, propYaw, obstacles, seats);
    } else {
      return null;
    }

    this.layer.add(holder);
    const entry: PlacedPropEntry = {
      id: `placed-${this.nextId++}`,
      itemName: req.itemName,
      label: req.label,
      kind: req.spec.kind,
      group: holder,
      obstacles,
      seats,
      update: updater,
    };
    this.entries.push(entry);
    return entry;
  }

  private applyFurnitureTint(root: THREE.Object3D, tint?: { main: string; accent?: string }): void {
    if (!tint) return;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const next = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const cloned = m.clone();
        if (cloned.name === 'RuneInlay' && tint.accent) {
          cloned.color.set(tint.accent);
          cloned.emissive.set(tint.accent);
          cloned.emissiveIntensity = 0.65;
        } else {
          cloned.color.set(tint.main);
        }
        enhanceGlbSkyMaterial(cloned, tint.accent ?? '#ffe5b8');
        return cloned;
      });
      obj.material = Array.isArray(obj.material) ? next : next[0];
      obj.userData.ownedMaterial = true;
    });
  }

  private async buildFallbackGlbProp(
    holder: THREE.Group,
    req: PlacePropRequest,
    propYaw: number,
    obstacles: SceneObstacle[],
    seats: SceneSeat[]
  ): Promise<{ update?: (elapsed: number) => void } | null> {
    const glbName = req.spec.fallbackGlb!;
    const template = await this.loadFallbackGlb(glbName);
    if (!template) return null;

    const mainModel = template.clone(true);
    const isWood = glbName.startsWith('wood_');
    const scale = isWood ? 1.75 : glbName === 'lantern_post' ? 1.35 : 1.0;
    mainModel.scale.setScalar(scale);
    this.applyFurnitureTint(mainModel, req.spec.furnitureTint);
    holder.add(mainModel);

    if (glbName === 'stone_table') {
      obstacles.push({ x: req.worldX, z: req.worldZ, radius: 0.96, topY: req.worldY + 0.966 });
      // Summon two matching stone stools on left & right of the placed table so the user can sit!
      const stoolTpl = await this.loadFallbackGlb('stone_stool');
      const sideX = Math.cos(propYaw);
      const sideZ = -Math.sin(propYaw);
      for (const side of [-1, 1]) {
        const dist = 1.32;
        const sx = req.worldX + sideX * side * dist;
        const sz = req.worldZ + sideZ * side * dist;
        if (stoolTpl) {
          const stoolMesh = stoolTpl.clone(true);
          stoolMesh.position.set(side * dist, 0, 0);
          this.applyFurnitureTint(stoolMesh, req.spec.furnitureTint);
          holder.add(stoolMesh);
        }
        obstacles.push({ x: sx, z: sz, radius: 0.38, topY: req.worldY + 0.457 });
        seats.push({
          label: `${req.label}·座椅`,
          x: sx,
          y: req.worldY + 0.457,
          z: sz,
          facingYaw: Math.atan2(req.worldX - sx, req.worldZ - sz),
          seatOffsetForward: 0.14,
          interactRadius: 1.25,
        });
      }
      return {};
    }

    if (glbName === 'stone_bench' || glbName === 'wood_bench') {
      const topY = req.worldY + (glbName === 'stone_bench' ? 0.545 : 0.226 * scale);
      obstacles.push({ x: req.worldX, z: req.worldZ, radius: 0.68, topY });
      seats.push({
        label: req.label,
        x: req.worldX,
        y: topY,
        z: req.worldZ,
        facingYaw: propYaw,
        seatOffsetForward: 0.08,
        interactRadius: 1.5,
      });
      return {};
    }

    if (glbName === 'stone_stool' || glbName === 'wood_stool') {
      const topY = req.worldY + (glbName === 'stone_stool' ? 0.457 : 0.226 * scale);
      obstacles.push({ x: req.worldX, z: req.worldZ, radius: 0.42, topY });
      seats.push({
        label: req.label,
        x: req.worldX,
        y: topY,
        z: req.worldZ,
        facingYaw: propYaw,
        seatOffsetForward: 0.12,
        interactRadius: 1.25,
      });
      return {};
    }

    if (glbName === 'lantern_post') {
      obstacles.push({ x: req.worldX, z: req.worldZ, radius: 0.28 });
      const light = new THREE.PointLight('#ffd27d', 2.1, 5.5, 1.7);
      light.position.set(0, 1.36 * scale, 0);
      holder.add(light);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.14 * scale, 12, 10),
        new THREE.MeshBasicMaterial({ color: '#ffe8a8' })
      );
      glow.userData.ownedGeometry = true;
      glow.userData.ownedMaterial = true;
      glow.position.set(0, 1.33 * scale, 0);
      holder.add(glow);
      return {
        update: (elapsed) => {
          light.intensity = 2.0 + Math.sin(elapsed * 3.1) * 0.22;
        },
      };
    }

    return {};
  }

  private buildFromSourceMesh(
    holder: THREE.Group,
    req: PlacePropRequest,
    _propYaw: number,
    obstacles: SceneObstacle[],
    _seats: SceneSeat[]
  ): ((elapsed: number) => void) | undefined {
    const src = req.sourceMesh!;
    const geo = src.geometry.clone();
    const cal = req.spec.calibration;
    const deg = THREE.MathUtils.degToRad;

    // Step 1: Apply exact per-prop straightening + ground orientation BEFORE measuring bounds
    const qStraight = new THREE.Quaternion();
    if (cal.straightenDeg) {
      qStraight.setFromEuler(new THREE.Euler(deg(cal.straightenDeg[0]), deg(cal.straightenDeg[1]), deg(cal.straightenDeg[2]), 'XYZ'));
    }
    const qGround = new THREE.Quaternion();
    if (cal.groundTiltDeg) {
      qGround.setFromEuler(new THREE.Euler(deg(cal.groundTiltDeg[0]), deg(cal.groundTiltDeg[1]), deg(cal.groundTiltDeg[2]), 'YXZ'));
    }
    const qFinal = qGround.multiply(qStraight);
    if (Math.abs(qFinal.w) < 0.999999) {
      geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(qFinal));
    }

    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const size = bb.getSize(new THREE.Vector3());
    const center = bb.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.01);

    // Choose realistic world-metre scale per prop category
    const { kind } = req.spec;
    const targetSize = cal.groundSize ?? (
      kind === 'umbrella' ? 1.85
      : kind === 'lantern' ? 0.54
      : kind === 'staff' ? 1.48
      : kind === 'plush' ? 0.46
      : kind === 'tent' ? 1.75
      : kind === 'instrument' ? 0.72
      : kind === 'backpack' ? 0.45
      : 0.62
    );

    const refDim =
      kind === 'umbrella' || kind === 'lantern' || kind === 'staff' || kind === 'tent'
        ? Math.max(size.y, 0.1)
        : req.spec.instrumentSubkind === 'piano'
          ? Math.max(size.x, size.z, 0.1)
          : maxDim;
    const targetWorldScale = targetSize / refDim;

    // Center XZ and rest bottom cleanly on y = 0
    geo.translate(-center.x, -bb.min.y, -center.z);

    const clonedMat = Array.isArray(src.material) ? src.material[0].clone() : src.material.clone();
    const mesh = new THREE.Mesh(geo, clonedMat);
    mesh.userData.ownedGeometry = true;
    mesh.userData.ownedMaterial = true;
    mesh.scale.setScalar(targetWorldScale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const worldW = size.x * targetWorldScale;
    const worldH = size.y * targetWorldScale;
    const worldD = size.z * targetWorldScale;
    let elevationY = 0;

    // Step 2: Optional stylized stand so pianos, umbrellas, and staffs sit naturally on the ground
    const stand = cal.groundStand ?? 'none';
    if (stand === 'piano') {
      const standH = 0.54;
      elevationY = standH;
      const standMat = new THREE.MeshStandardMaterial({ color: '#4a3d46', roughness: 0.72, metalness: 0.12 });
      enhanceGlbSkyMaterial(standMat, '#ffe0b3');
      const legGeo = new THREE.BoxGeometry(0.05, standH, 0.05);
      const legSpanX = Math.max(0.24, worldW * 0.36);
      const legSpanZ = Math.max(0.12, worldD * 0.34);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, standMat);
          leg.userData.ownedGeometry = true;
          leg.userData.ownedMaterial = true;
          leg.position.set(sx * legSpanX, standH * 0.5, sz * legSpanZ);
          leg.castShadow = true;
          holder.add(leg);
        }
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(legSpanX * 2 + 0.06, 0.045, legSpanZ * 2 + 0.04), standMat);
      bar.userData.ownedGeometry = true;
      bar.userData.ownedMaterial = true;
      bar.position.set(0, standH - 0.02, 0);
      holder.add(bar);
    } else if (stand === 'parasol') {
      const baseMat = new THREE.MeshStandardMaterial({ color: '#9c958d', roughness: 0.78 });
      enhanceGlbSkyMaterial(baseMat, '#ffe4b5');
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.08, 20), baseMat);
      base.userData.ownedGeometry = true;
      base.userData.ownedMaterial = true;
      base.position.y = 0.04;
      base.receiveShadow = true;
      holder.add(base);
      elevationY = 0.05;
    } else if (stand === 'rune') {
      const rune = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.28, 32),
        new THREE.MeshBasicMaterial({
          color: req.spec.glowColor ?? '#ffe49e',
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      rune.userData.ownedGeometry = true;
      rune.userData.ownedMaterial = true;
      rune.rotation.x = -Math.PI * 0.5;
      rune.position.y = 0.012;
      holder.add(rune);
    }

    mesh.position.y = elevationY;
    holder.add(mesh);

    const footprintR = THREE.MathUtils.clamp(Math.max(worldW, worldD) * 0.44, 0.24, 0.85);
    const totalTopY = req.worldY + elevationY + worldH;

    if (kind === 'tent') {
      obstacles.push({ x: req.worldX, z: req.worldZ, radius: Math.max(0.65, footprintR) });
    } else if (kind !== 'umbrella') {
      obstacles.push({
        x: req.worldX,
        z: req.worldZ,
        radius: THREE.MathUtils.clamp(footprintR, 0.24, 0.55),
        topY: Math.min(totalTopY, req.worldY + 0.82),
      });
    }

    if (req.spec.glowColor) {
      const light = new THREE.PointLight(req.spec.glowColor, kind === 'lantern' ? 2.1 : 1.0, 5.4, 1.7);
      light.position.set(0, elevationY + Math.max(0.35, worldH * 0.65), 0);
      holder.add(light);
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'lantern' ? 0.16 : 0.11, 12, 10),
        new THREE.MeshBasicMaterial({
          color: req.spec.glowColor,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      aura.userData.ownedGeometry = true;
      aura.userData.ownedMaterial = true;
      aura.position.copy(light.position);
      holder.add(aura);
      return (elapsed) => {
        light.intensity = (kind === 'lantern' ? 2.0 : 0.95) + Math.sin(elapsed * 3.2) * 0.2;
      };
    }

    return undefined;
  }
}
