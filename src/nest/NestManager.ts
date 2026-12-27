import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SceneObstacle, SceneSeat } from '../scenes/StoneFurniture';
import {
  DEFAULT_NEST_LAYOUT,
  FURNITURE_BY_ID,
  applyFurnitureTint,
  instantiateFurnitureMesh,
  type FurnitureDef,
  type PlacedFurnitureData,
} from './FurnitureCatalog';
import { NEST_HALF_D, NEST_HALF_W, type NestRoomHandle } from './NestRoom';
import type { FlameAnimator } from './FlameEffect';

const LAYOUT_STORAGE_KEY = 'guangyu_nest_layout_v1';
const PRESETS_STORAGE_KEY = 'guangyu_nest_presets_v1';
const MAX_DYNAMIC_LIGHTS = 6;
const GRID_STEP = 0.25;

export interface NestLayoutPreset {
  id: string;
  name: string;
  count: number;
  items: PlacedFurnitureData[];
  createdAt: number;
}

export interface NestEditorSnapshot {
  editMode: boolean;
  placingAssetId: string | null;
  movingUid: string | null;
  selected: PlacedFurnitureData | null;
  selectedDef: FurnitureDef | null;
  itemCount: number;
  canUndo: boolean;
  canRedo: boolean;
  presets: NestLayoutPreset[];
}

interface LiveInstance {
  data: PlacedFurnitureData;
  def: FurnitureDef;
  group: THREE.Group;
  light?: THREE.PointLight;
  baseIntensity: number;
  flameAnimators: FlameAnimator[];
  popProgress: number;
}

function snap(value: number, free: boolean): number {
  return free ? Math.round(value * 100) / 100 : Math.round(value / GRID_STEP) * GRID_STEP;
}

function cloneLayout(items: PlacedFurnitureData[]): PlacedFurnitureData[] {
  return items.map((item) => ({ ...item }));
}

export class NestManager {
  private items: PlacedFurnitureData[] = [];
  private presets: NestLayoutPreset[] = [];
  private live = new Map<string, LiveInstance>();
  private undoStack: PlacedFurnitureData[][] = [];
  private redoStack: PlacedFurnitureData[][] = [];

  private editMode = false;
  private placingAssetId: string | null = null;
  private movingUid: string | null = null;
  private selectedUid: string | null = null;
  private ghostRoot = new THREE.Group();
  private ghostMesh: THREE.Group | null = null;
  private ghostRing: THREE.Mesh;
  private ghostValid = false;
  private ghostPose = { x: 0, y: 0, z: 0, rotY: 0 };
  private altHeld = false;

  private selectionRing: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hitPt = new THREE.Vector3();
  private pointerDownPos = { x: 0, y: 0, active: false };
  private syncRevision = 0;

  public onLayoutChange?: () => void;
  public onEditorChange?: (snapshot: NestEditorSnapshot) => void;
  public onSparkle?: (x: number, y: number, z: number) => void;
  public onToast?: (message: string) => void;

  constructor(
    private readonly room: NestRoomHandle,
    private readonly loader: GLTFLoader,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement
  ) {
    // Ghost placement ring
    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.56, 36),
      new THREE.MeshBasicMaterial({
        color: '#ffe4a3',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );
    this.ghostRing.rotation.x = -Math.PI * 0.5;
    this.ghostRing.position.y = 0.025;
    this.ghostRoot.add(this.ghostRing);
    this.ghostRoot.visible = false;
    this.room.group.add(this.ghostRoot);

    // Selected item golden halo ring
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.66, 40),
      new THREE.MeshBasicMaterial({
        color: '#ffe29c',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    this.selectionRing.rotation.x = -Math.PI * 0.5;
    this.selectionRing.visible = false;
    this.room.group.add(this.selectionRing);

    this.items = this.loadSavedLayout();
    this.presets = this.loadPresets();
    void this.rebuildMeshes(false);

    this.bindEvents();
  }

  private bindEvents(): void {
    this.domElement.addEventListener('pointermove', this.onPointerMove);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.domElement.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public isEditMode(): boolean {
    return this.editMode;
  }

  public setEditMode(enabled: boolean): void {
    if (this.editMode === enabled) return;
    this.editMode = enabled;
    this.room.setEditMode(enabled);
    if (!enabled) {
      this.cancelActiveTool();
      this.selectedUid = null;
      this.updateSelectionRing();
    }
    this.emitEditorChange();
  }

  public getSnapshot(): NestEditorSnapshot {
    const selected = this.selectedUid ? this.items.find((i) => i.uid === this.selectedUid) ?? null : null;
    const selectedDef = selected ? FURNITURE_BY_ID.get(selected.assetId) ?? null : null;
    return {
      editMode: this.editMode,
      placingAssetId: this.placingAssetId,
      movingUid: this.movingUid,
      selected: selected ? { ...selected } : null,
      selectedDef,
      itemCount: this.items.length,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      presets: this.presets,
    };
  }

  public startPlacing(assetId: string): void {
    const def = FURNITURE_BY_ID.get(assetId);
    if (!def) return;
    this.cancelActiveTool();
    this.selectedUid = null;
    this.updateSelectionRing();
    this.placingAssetId = assetId;
    this.ghostPose = { x: 0, y: 0, z: -0.5, rotY: 0 };
    void this.buildGhost(def, def.defaultTint);
    this.emitEditorChange();
  }

  public startMovingSelected(): void {
    if (!this.selectedUid) return;
    const item = this.items.find((i) => i.uid === this.selectedUid);
    if (!item) return;
    const def = FURNITURE_BY_ID.get(item.assetId);
    if (!def) return;

    this.cancelActiveTool();
    this.movingUid = item.uid;
    this.ghostPose = { x: item.x, y: item.y, z: item.z, rotY: item.rotY };
    const inst = this.live.get(item.uid);
    if (inst) inst.group.visible = false;
    this.selectionRing.visible = false;
    void this.buildGhost(def, item.tint ?? def.defaultTint);
    this.emitEditorChange();
  }

  public cancelActiveTool(): void {
    if (this.movingUid) {
      const inst = this.live.get(this.movingUid);
      if (inst) inst.group.visible = true;
    }
    this.placingAssetId = null;
    this.movingUid = null;
    this.clearGhost();
    this.updateSelectionRing();
    this.emitEditorChange();
  }

  public rotateActive(stepRad = Math.PI * 0.25): void {
    if (this.placingAssetId || this.movingUid) {
      const activeId = this.placingAssetId ?? this.items.find((i) => i.uid === this.movingUid)?.assetId;
      const def = activeId ? FURNITURE_BY_ID.get(activeId) : null;
      if (def?.placement === 'wall') return;
      this.ghostPose.rotY = (this.ghostPose.rotY + stepRad) % (Math.PI * 2);
      this.ghostRoot.rotation.y = this.ghostPose.rotY;
      return;
    }
    if (!this.selectedUid) return;
    const item = this.items.find((i) => i.uid === this.selectedUid);
    if (!item) return;
    const def = FURNITURE_BY_ID.get(item.assetId);
    if (def?.placement === 'wall') {
      this.onToast?.('贴墙装饰会自动朝向墙面');
      return;
    }
    this.pushUndo();
    item.rotY = (item.rotY + stepRad) % (Math.PI * 2);
    const inst = this.live.get(item.uid);
    if (inst) inst.group.rotation.y = item.rotY;
    this.persistLayout();
    this.onLayoutChange?.();
    this.emitEditorChange();
  }

  public tintSelected(hex: string): void {
    if (!this.selectedUid) return;
    const item = this.items.find((i) => i.uid === this.selectedUid);
    if (!item) return;
    const def = FURNITURE_BY_ID.get(item.assetId);
    if (!def?.defaultTint) return;
    this.pushUndo();
    item.tint = hex;
    const inst = this.live.get(item.uid);
    if (inst) applyFurnitureTint(inst.group, hex);
    this.persistLayout();
    this.emitEditorChange();
  }

  public duplicateSelected(): void {
    if (!this.selectedUid) return;
    const item = this.items.find((i) => i.uid === this.selectedUid);
    if (!item) return;
    const def = FURNITURE_BY_ID.get(item.assetId);
    if (!def) return;
    this.cancelActiveTool();
    this.placingAssetId = item.assetId;
    this.ghostPose = { x: item.x, y: item.y, z: item.z, rotY: item.rotY };
    void this.buildGhost(def, item.tint ?? def.defaultTint);
    this.emitEditorChange();
  }

  public deleteSelected(): void {
    if (!this.selectedUid) return;
    const target = this.items.find((i) => i.uid === this.selectedUid);
    if (!target) return;
    this.pushUndo();
    this.items = this.items.filter((i) => i.uid !== this.selectedUid);
    this.selectedUid = null;
    this.persistLayout();
    void this.rebuildMeshes(false);
    this.onToast?.(`已收回「${FURNITURE_BY_ID.get(target.assetId)?.name ?? '家具'}」`);
  }

  public undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(cloneLayout(this.items));
    this.cancelActiveTool();
    this.selectedUid = null;
    this.items = prev;
    this.persistLayout();
    void this.rebuildMeshes(false);
    this.onToast?.('已撤销上一步布置');
  }

  public redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(cloneLayout(this.items));
    this.cancelActiveTool();
    this.selectedUid = null;
    this.items = next;
    this.persistLayout();
    void this.rebuildMeshes(false);
    this.onToast?.('已恢复布置');
  }

  public resetDefaultLayout(): void {
    this.pushUndo();
    this.cancelActiveTool();
    this.selectedUid = null;
    this.items = cloneLayout(DEFAULT_NEST_LAYOUT);
    this.persistLayout();
    void this.rebuildMeshes(true);
    this.onToast?.('已恢复温馨默认样板间 ✦');
  }

  public clearAllFurniture(): void {
    if (!this.items.length) return;
    this.pushUndo();
    this.cancelActiveTool();
    this.selectedUid = null;
    this.items = [];
    this.persistLayout();
    void this.rebuildMeshes(false);
    this.onToast?.('已清空小屋家具');
  }

  public savePreset(nameInput: string): void {
    const name = nameInput.trim() || `温馨小屋 #${this.presets.length + 1}`;
    const preset: NestLayoutPreset = {
      id: `nest-${Date.now()}`,
      name,
      count: this.items.length,
      items: cloneLayout(this.items),
      createdAt: Date.now(),
    };
    this.presets.unshift(preset);
    this.persistPresets();
    this.onToast?.(`已保存小屋方案「${name}」✦`);
    this.emitEditorChange();
  }

  public applyPreset(presetId: string): void {
    const found = this.presets.find((p) => p.id === presetId);
    if (!found) return;
    this.pushUndo();
    this.cancelActiveTool();
    this.selectedUid = null;
    this.items = cloneLayout(found.items);
    this.persistLayout();
    void this.rebuildMeshes(true);
    this.onToast?.(`已切换小屋方案「${found.name}」✨`);
  }

  public deletePreset(presetId: string): void {
    this.presets = this.presets.filter((p) => p.id !== presetId);
    this.persistPresets();
    this.onToast?.('已删除该小屋方案');
    this.emitEditorChange();
  }

  public getObstacles(): SceneObstacle[] {
    const out: SceneObstacle[] = [];
    for (const item of this.items) {
      const def = FURNITURE_BY_ID.get(item.assetId);
      if (!def || def.walkThrough || def.placement === 'wall' || def.radius <= 0) continue;
      // Tabletop props sitting elevated on a table do not add ground collision cylinders
      if (item.y > 0.12) continue;
      out.push({
        x: item.x,
        z: item.z,
        radius: def.radius,
        halfW: def.halfW,
        halfD: def.halfD,
        rotY: item.rotY,
        topY: def.topY !== undefined ? item.y + def.topY : undefined,
      });
    }
    return out;
  }

  public getSeats(): SceneSeat[] {
    const seats: SceneSeat[] = [];
    for (const item of this.items) {
      const def = FURNITURE_BY_ID.get(item.assetId);
      if (!def?.seats?.length) continue;
      const cos = Math.cos(item.rotY);
      const sin = Math.sin(item.rotY);
      for (const spec of def.seats) {
        const wx = item.x + spec.localX * cos + spec.localZ * sin;
        const wz = item.z - spec.localX * sin + spec.localZ * cos;
        seats.push({
          label: def.name,
          x: wx,
          y: item.y + spec.localY,
          z: wz,
          facingYaw: item.rotY + spec.localYaw,
          seatOffsetForward: spec.offsetForward,
          interactRadius: spec.interactRadius,
          posture: spec.posture ?? 'sit',
        });
      }
    }
    return seats;
  }

  public update(elapsed: number, delta: number): void {
    for (const inst of this.live.values()) {
      // Elastic pop-in scale animation
      if (inst.popProgress < 1) {
        inst.popProgress = Math.min(1, inst.popProgress + delta * 3.8);
        const t = inst.popProgress;
        const overshoot = t < 0.72
          ? THREE.MathUtils.lerp(0.25, 1.07, t / 0.72)
          : THREE.MathUtils.lerp(1.07, 1.0, (t - 0.72) / 0.28);
        inst.group.scale.setScalar(overshoot);
      }

      // Animated stylized GLSL flames, rising embers & warm light flicker
      if (inst.flameAnimators.length) {
        for (const anim of inst.flameAnimators) {
          anim.update(elapsed, delta);
        }
        if (inst.light && inst.def.light?.flicker) {
          const wave = Math.sin(elapsed * 8.4 + inst.data.x * 3.1) * 0.09
            + Math.cos(elapsed * 13.7 + inst.data.z * 2.3) * 0.05;
          inst.light.intensity = inst.baseIntensity * (0.94 + wave);
        }
      }
    }

    if (this.selectionRing.visible) {
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.035;
      this.selectionRing.scale.setScalar(pulse);
    }
  }

  private pushUndo(): void {
    this.undoStack.push(cloneLayout(this.items));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  private async buildGhost(def: FurnitureDef, tint?: string): Promise<void> {
    this.clearGhost();
    const mesh = await instantiateFurnitureMesh(def, this.loader, tint);
    // If cancelled while loading
    if (!this.placingAssetId && !this.movingUid) return;

    mesh.traverse((obj) => {
      if (obj.userData?.flameAnimator) {
        obj.visible = false;
        return;
      }
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      m.material = mats.map((orig) => {
        const clone = orig.clone();
        clone.transparent = true;
        clone.opacity = 0.62;
        clone.depthWrite = false;
        return clone;
      });
      if (Array.isArray(m.material) && m.material.length === 1) {
        m.material = m.material[0];
      }
    });

    this.ghostMesh = mesh;
    this.ghostRoot.add(mesh);
    const ringR = Math.max(0.32, def.radius || 0.45);
    this.ghostRing.scale.setScalar(ringR / 0.5);
    this.ghostRing.visible = def.placement !== 'wall';
    this.ghostRoot.position.set(this.ghostPose.x, this.ghostPose.y, this.ghostPose.z);
    this.ghostRoot.rotation.y = this.ghostPose.rotY;
    this.ghostRoot.visible = true;
    this.setGhostValidity(this.checkPlacementValid(def, this.ghostPose.x, this.ghostPose.y, this.ghostPose.z));
  }

  private clearGhost(): void {
    if (this.ghostMesh) {
      this.ghostRoot.remove(this.ghostMesh);
      this.ghostMesh = null;
    }
    this.ghostRoot.visible = false;
  }

  private setGhostValidity(valid: boolean): void {
    this.ghostValid = valid;
    const tint = valid ? new THREE.Color('#ffe4a3') : new THREE.Color('#ff7070');
    (this.ghostRing.material as THREE.MeshBasicMaterial).color.copy(tint);
    if (this.ghostMesh) {
      this.ghostMesh.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.emissive) {
            std.emissive.copy(valid ? new THREE.Color('#7a5b20') : new THREE.Color('#8c1e1e'));
            std.emissiveIntensity = valid ? 0.35 : 0.7;
          }
        }
      });
    }
  }

  private checkPlacementValid(def: FurnitureDef, x: number, y: number, z: number): boolean {
    if (def.placement === 'wall') {
      // Avoid placing wall art/sconces across the central open back window
      if (z < -NEST_HALF_D + 0.15 && Math.abs(x) < 2.28 && y > 0.65 && y < 3.15) return false;
      return true;
    }

    const margin = Math.max(0.32, def.radius);
    if (Math.abs(x) > NEST_HALF_W - margin || Math.abs(z) > NEST_HALF_D - margin) return false;

    // Keep return portal clear for blocking floor furniture
    if (!def.walkThrough && y < 0.1) {
      const portalDist = Math.hypot(x - this.room.portalPosition.x, z - this.room.portalPosition.z);
      if (portalDist < def.radius + 0.95) return false;
    }

    if (def.walkThrough || def.radius <= 0) return true;

    for (const other of this.items) {
      if (other.uid === this.movingUid) continue;
      const oDef = FURNITURE_BY_ID.get(other.assetId);
      if (!oDef || oDef.walkThrough || oDef.placement === 'wall' || oDef.radius <= 0) continue;
      // Different vertical layers (e.g. candle on table vs table itself) do not collide
      if (Math.abs(other.y - y) > 0.25) continue;
      const minGap = (def.radius + oDef.radius) * 0.82;
      if (Math.hypot(x - other.x, z - other.z) < minGap) return false;
    }
    return true;
  }

  private updateGhostFromPointer(clientX: number, clientY: number): void {
    const activeAssetId = this.placingAssetId ?? this.items.find((i) => i.uid === this.movingUid)?.assetId;
    if (!activeAssetId || !this.ghostMesh) return;
    const def = FURNITURE_BY_ID.get(activeAssetId);
    if (!def) return;

    const rect = this.domElement.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);

    if (def.placement === 'wall') {
      let bestDist = Infinity;
      let bestPose: { x: number; y: number; z: number; rotY: number } | null = null;
      for (const wall of this.room.wallPlanes) {
        if (!this.raycaster.ray.intersectPlane(wall.plane, this.hitPt)) continue;
        // Only snap to walls facing toward the camera
        if (this.raycaster.ray.direction.dot(wall.normal) >= -0.05) continue;
        const dist = this.hitPt.distanceTo(this.camera.position);
        const u = wall.id === 'back' ? this.hitPt.x : this.hitPt.z;
        if (u < wall.minU - 0.3 || u > wall.maxU + 0.3) continue;
        if (this.hitPt.y < 0.3 || this.hitPt.y > 3.6) continue;
        if (dist < bestDist) {
          bestDist = dist;
          const clampedU = THREE.MathUtils.clamp(snap(u, this.altHeld), wall.minU, wall.maxU);
          const clampedY = THREE.MathUtils.clamp(snap(this.hitPt.y, this.altHeld), wall.minY, wall.maxY);
          bestPose = {
            x: wall.id === 'back' ? clampedU : wall.id === 'left' ? -NEST_HALF_W + 0.04 : NEST_HALF_W - 0.04,
            y: clampedY,
            z: wall.id === 'back' ? -NEST_HALF_D + 0.04 : clampedU,
            rotY: wall.rotY,
          };
        }
      }
      if (bestPose) {
        this.ghostPose = bestPose;
        this.ghostRoot.position.set(bestPose.x, bestPose.y, bestPose.z);
        this.ghostRoot.rotation.y = bestPose.rotY;
        this.setGhostValidity(this.checkPlacementValid(def, bestPose.x, bestPose.y, bestPose.z));
      }
      return;
    }

    // Check tabletop surfaces first for 'surface' decor items
    if (def.placement === 'surface') {
      let bestSurface: { x: number; y: number; z: number; dist: number } | null = null;
      for (const other of this.items) {
        if (other.uid === this.movingUid) continue;
        const oDef = FURNITURE_BY_ID.get(other.assetId);
        if (!oDef?.supportSurfaceY || !oDef.supportRadius) continue;
        const surfaceY = other.y + oDef.supportSurfaceY;
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -surfaceY);
        if (!this.raycaster.ray.intersectPlane(plane, this.hitPt)) continue;
        if (Math.hypot(this.hitPt.x - other.x, this.hitPt.z - other.z) <= oDef.supportRadius) {
          const dist = this.hitPt.distanceTo(this.camera.position);
          if (!bestSurface || dist < bestSurface.dist) {
            bestSurface = { x: this.hitPt.x, y: surfaceY, z: this.hitPt.z, dist };
          }
        }
      }
      if (bestSurface) {
        const sx = Math.round(bestSurface.x * 20) / 20;
        const sz = Math.round(bestSurface.z * 20) / 20;
        this.ghostPose = { ...this.ghostPose, x: sx, y: bestSurface.y, z: sz };
        this.ghostRoot.position.set(sx, bestSurface.y, sz);
        this.ghostRoot.rotation.y = this.ghostPose.rotY;
        this.setGhostValidity(this.checkPlacementValid(def, sx, bestSurface.y, sz));
        return;
      }
    }

    // Standard floor raycast
    if (this.raycaster.ray.intersectPlane(this.room.floorPlane, this.hitPt)) {
      const margin = Math.max(0.35, def.radius);
      const gx = THREE.MathUtils.clamp(snap(this.hitPt.x, this.altHeld), -NEST_HALF_W + margin, NEST_HALF_W - margin);
      const gz = THREE.MathUtils.clamp(snap(this.hitPt.z, this.altHeld), -NEST_HALF_D + margin, NEST_HALF_D - margin);
      this.ghostPose = { ...this.ghostPose, x: gx, y: 0, z: gz };
      this.ghostRoot.position.set(gx, 0, gz);
      this.ghostRoot.rotation.y = this.ghostPose.rotY;
      this.setGhostValidity(this.checkPlacementValid(def, gx, 0, gz));
    }
  }

  private pickPlacedItem(clientX: number, clientY: number): string | null {
    const rect = this.domElement.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.room.furnitureRoot.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node && node !== this.room.furnitureRoot) {
        if (typeof node.userData.nestUid === 'string') {
          return node.userData.nestUid;
        }
        node = node.parent;
      }
    }
    return null;
  }

  private commitGhostPlacement(keepPlacing: boolean): void {
    if (!this.ghostValid) {
      this.onToast?.('这里空间不足或遮挡了窗洞/入口，请微调位置');
      return;
    }

    if (this.movingUid) {
      const target = this.items.find((i) => i.uid === this.movingUid);
      if (target) {
        this.pushUndo();
        target.x = this.ghostPose.x;
        target.y = this.ghostPose.y;
        target.z = this.ghostPose.z;
        target.rotY = this.ghostPose.rotY;
        const uid = target.uid;
        this.movingUid = null;
        this.selectedUid = uid;
        this.clearGhost();
        this.persistLayout();
        void this.rebuildMeshes(false, uid);
        this.onSparkle?.(target.x, target.y + 0.45, target.z);
      }
      return;
    }

    if (this.placingAssetId) {
      const def = FURNITURE_BY_ID.get(this.placingAssetId);
      if (!def) return;
      this.pushUndo();
      const uid = `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const placed: PlacedFurnitureData = {
        uid,
        assetId: def.id,
        x: this.ghostPose.x,
        y: this.ghostPose.y,
        z: this.ghostPose.z,
        rotY: this.ghostPose.rotY,
        tint: def.defaultTint,
      };
      this.items.push(placed);
      this.persistLayout();
      this.onSparkle?.(placed.x, placed.y + 0.45, placed.z);
      if (!keepPlacing) {
        this.placingAssetId = null;
        this.clearGhost();
        this.selectedUid = uid;
      }
      void this.rebuildMeshes(false, uid);
    }
  }

  private updateSelectionRing(): void {
    if (!this.editMode || !this.selectedUid || this.movingUid) {
      this.selectionRing.visible = false;
      return;
    }
    const item = this.items.find((i) => i.uid === this.selectedUid);
    const def = item ? FURNITURE_BY_ID.get(item.assetId) : null;
    if (!item || !def) {
      this.selectionRing.visible = false;
      return;
    }
    if (def.placement === 'wall') {
      this.selectionRing.visible = false;
      return;
    }
    const r = Math.max(0.42, def.radius || 1.2);
    this.selectionRing.scale.setScalar(r / 0.6);
    this.selectionRing.position.set(item.x, item.y + 0.025, item.z);
    this.selectionRing.visible = true;
  }

  private async rebuildMeshes(popAll: boolean, popUid?: string): Promise<void> {
    const rev = ++this.syncRevision;

    // Clear old meshes
    for (const inst of this.live.values()) {
      this.room.furnitureRoot.remove(inst.group);
    }
    this.live.clear();

    let allocatedLights = 0;
    const nextLive = new Map<string, LiveInstance>();

    await Promise.all(
      this.items.map(async (item) => {
        const def = FURNITURE_BY_ID.get(item.assetId);
        if (!def) return;
        const mesh = await instantiateFurnitureMesh(def, this.loader, item.tint ?? def.defaultTint);
        if (rev !== this.syncRevision) return;

        mesh.userData.nestUid = item.uid;
        mesh.position.set(item.x, item.y, item.z);
        mesh.rotation.y = item.rotY;

        const flameAnimators: FlameAnimator[] = [];
        mesh.traverse((obj) => {
          if (obj.userData?.flameAnimator) {
            flameAnimators.push(obj.userData.flameAnimator as FlameAnimator);
          }
        });

        let light: THREE.PointLight | undefined;
        let baseIntensity = 0;
        if (def.light && allocatedLights < MAX_DYNAMIC_LIGHTS) {
          allocatedLights++;
          baseIntensity = def.light.intensity;
          light = new THREE.PointLight(def.light.color, def.light.intensity, def.light.distance, 1.6);
          light.position.set(0, def.light.localY, def.light.localZ ?? 0);
          mesh.add(light);
        }

        const shouldPop = popAll || popUid === item.uid;
        if (shouldPop) mesh.scale.setScalar(0.25);

        nextLive.set(item.uid, {
          data: item,
          def,
          group: mesh,
          light,
          baseIntensity,
          flameAnimators,
          popProgress: shouldPop ? 0 : 1,
        });
      })
    );

    if (rev !== this.syncRevision) return;
    for (const inst of nextLive.values()) {
      this.room.furnitureRoot.add(inst.group);
      this.live.set(inst.data.uid, inst);
    }
    this.updateSelectionRing();
    this.onLayoutChange?.();
    this.emitEditorChange();
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.editMode) return;
    if (this.placingAssetId || this.movingUid) {
      this.updateGhostFromPointer(e.clientX, e.clientY);
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.editMode || !e.isPrimary || e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY, active: true };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.editMode || !this.pointerDownPos.active || e.button !== 0) return;
    this.pointerDownPos.active = false;
    // Ignore camera orbit drags
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 6) return;

    if (this.placingAssetId || this.movingUid) {
      this.updateGhostFromPointer(e.clientX, e.clientY);
      this.commitGhostPlacement(e.shiftKey);
      return;
    }

    const hitUid = this.pickPlacedItem(e.clientX, e.clientY);
    this.selectedUid = hitUid;
    this.updateSelectionRing();
    this.emitEditorChange();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Alt') this.altHeld = true;
    if (!this.editMode) return;
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }

    if (e.code === 'KeyR') {
      e.preventDefault();
      this.rotateActive(e.shiftKey ? Math.PI / 12 : Math.PI * 0.25);
    } else if (e.code === 'KeyM' && this.selectedUid && !this.movingUid) {
      e.preventDefault();
      this.startMovingSelected();
    } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.selectedUid && !this.movingUid) {
      e.preventDefault();
      this.deleteSelected();
    } else if (e.key === 'Escape') {
      if (this.placingAssetId || this.movingUid) {
        this.cancelActiveTool();
      } else if (this.selectedUid) {
        this.selectedUid = null;
        this.updateSelectionRing();
        this.emitEditorChange();
      } else {
        this.setEditMode(false);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Alt') this.altHeld = false;
  };

  private emitEditorChange(): void {
    this.onEditorChange?.(this.getSnapshot());
  }

  private loadSavedLayout(): PlacedFurnitureData[] {
    try {
      const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (!raw) return cloneLayout(DEFAULT_NEST_LAYOUT);
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return cloneLayout(DEFAULT_NEST_LAYOUT);
      return parsed.filter(
        (item) =>
          item &&
          typeof item.uid === 'string' &&
          typeof item.assetId === 'string' &&
          FURNITURE_BY_ID.has(item.assetId) &&
          Number.isFinite(item.x) &&
          Number.isFinite(item.y) &&
          Number.isFinite(item.z) &&
          Number.isFinite(item.rotY)
      );
    } catch {
      return cloneLayout(DEFAULT_NEST_LAYOUT);
    }
  }

  private persistLayout(): void {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(this.items));
    } catch {
      // Ignore storage errors gracefully
    }
  }

  private loadPresets(): NestLayoutPreset[] {
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persistPresets(): void {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(this.presets));
    } catch {
      // Ignore storage errors gracefully
    }
  }
}
