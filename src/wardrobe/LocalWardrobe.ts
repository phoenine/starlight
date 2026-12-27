import { installPick, pickZone } from './DyePick';
import { applyDyes, canDye, installDyes, type Dyes } from './Dyes';
import { BackMount, useFoldedSunflower } from './BackMount';
import { HandMount } from './HandMount';
import { classifyProp, useOpenSunflower, type HoldPoseStyle, type PropMode, type PropSpec } from './PropBehavior';
import { CapeClearance } from './CapeClearance';
import * as THREE from 'three';
import type { LightPreset, Time } from '../scenes/Lighting';
import type { SceneId, StanceId, GaitId } from '../types/wardrobe';

export interface Look {
  height: number;
  scene: SceneId;
  stance: StanceId;
  gait: GaitId;
  worn: Record<string, string>;
  dyes?: Dyes;
}

export interface Item {
  name: string;
  label: string;
  season?: string;
  type: string;
  meshFile: string;
  maskTex?: string | null;
  iconFile?: string;
  icon?: string;
  isDefault?: boolean;
  none?: boolean;
  mesh?: string;
  offsets?: { propScale?: number; propRot?: number[]; prop?: number[] };
}
interface Slot { key: string; label: string; items: Item[] }
interface Bone { name: string; parentIndex: number; matrix: number[] }
export type PackId = 'PlayerAct' | 'GroundAct' | 'GroundState' | 'Add';
export interface Rig {
  pack: { bones: Bone[] };
  pose: Float32Array;
  frameCount: number;
  first: number;
  last: number;
  ranges: [number, number][];
  dressRange(slot: string): [number, number];
  sample(frame: number): Float32Array;
}
interface MeshData { boneIndices?: Uint8Array; skeletonBones?: Bone[] }
interface Provider {
  lights: Record<Time,LightPreset>;
  buildSkinDepthMaterial(count: number): THREE.ShaderMaterial;
  rig(id?: PackId, idle?: ReturnType<typeof localIdle>): Promise<Rig>;
  loadTexture(name:string): Promise<THREE.DataTexture|null>;
  loadMeshParsed(file: string): Promise<MeshData>;
  buildGeometry(data: MeshData): THREE.BufferGeometry;
  buildPartFor(item: Item, skin: boolean, count: number, geo: THREE.BufferGeometry): Promise<THREE.ShaderMaterial>;
  buildBoneMapping(bones: Bone[], pack: Rig['pack']): Int32Array;
  offset(mesh: THREE.Mesh, item: Item, worn: Record<string, Item>): void;
}

const prefix = '/wardrobe/';
function localIdle(rig: Rig) {
  const world = rig.pack.bones.map((b,i) => new THREE.Matrix4().fromArray(rig.pose,i*16)
    .multiply(new THREE.Matrix4().fromArray(b.matrix).invert()));
  return rig.pack.bones.map(({parentIndex},i) => {
    const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    const local = parentIndex < 0 ? world[i] : world[parentIndex].clone().invert().multiply(world[i]);
    local.decompose(position, rotation, scale);
    return {position, rotation, scale};
  });
}

export function packLoader(provider: Pick<Provider,'rig'>, rig: Rig) {
  const cache = new Map<PackId,Promise<Rig>>([['PlayerAct',Promise.resolve(rig)]]);
  return (id: PackId) => {
    const loaded = cache.get(id);
    if (loaded) return loaded;
    const request = provider.rig(id, id === 'Add' ? localIdle(rig) : undefined).then(next => {
      const bones = next.pack.bones;
      if (bones.length !== rig.pack.bones.length || bones.some((bone,i) => {
        const ref = rig.pack.bones[i];
        return bone.name.split(':').pop() !== ref.name.split(':').pop() ||
          bone.parentIndex !== ref.parentIndex ||
          bone.matrix.some((v,k) => Math.abs(v-ref.matrix[k]) > 1e-4);
      })) throw Error('动画骨骼与角色不匹配');
      return next;
    }).catch(error => { cache.delete(id); throw error; });
    cache.set(id,request);
    return request;
  };
}

export async function loadWardrobe() {
  const url = prefix + 'provider.js';
  const [module, response] = await Promise.all([
    import(/* @vite-ignore */ url), fetch(prefix+'data/outfitdefs.min.json')
  ]);
  if (!response.ok) throw Error('无法读取服装目录');
  const provider: Provider = module.createProvider(THREE, (path: string) => fetch(prefix + path));
  const { slots }: { slots: Slot[] } = await response.json();
  const worn: Look['worn'] = {};
  for (const slot of slots) {
    slot.items = slot.items.filter(i => i.meshFile && !i.none && !/^(NPC_|CharSkyNPC_)/.test(i.name)
      && !/^CharSkyNPC_/.test(i.mesh || ''));
    const item = slot.items.find(i => i.isDefault) ?? (slot.key === 'body' ? slot.items[0] : null);
    if (item) worn[slot.key] = item.name;
  }
  if (!worn.body) throw Error('缺少可用的身体模型');
  const rig = await provider.rig();
  return { lights: provider.lights, slots, worn, renderer: new OutfitRenderer(provider, rig), rig,
    loadPack: packLoader(provider,rig) };
}

type Part = {
  item: Item;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  map?: Int32Array;
  zones: number[];
  mount?: BackMount;
  wave: number;
  unfolded?: boolean;
};

function release(part: Part) {
  part.mesh.removeFromParent();
  part.mesh.geometry.dispose();
  part.mesh.material.userData.boneTex?.dispose();
  part.mesh.customDepthMaterial?.dispose();
  part.mesh.material.dispose();
}

export const MODEL_SCALE = 0.103;

export class OutfitRenderer {
  readonly group = new THREE.Group();
  private parts = new Map<string, Part>();
  private revision = 0;
  private dyes: Dyes = {};
  private chest: number;
  private readonly clearance: CapeClearance;
  private propMode: PropMode = 'back';
  private propSpec: PropSpec | null = null;
  private handMount?: HandMount;
  private lastTime = 0;
  constructor(private provider: Provider, private rig: Rig) {
    this.clearance = new CapeClearance(rig);
    this.chest = rig.pack.bones.findIndex(b => b.name.endsWith(':M_chest'));
    this.group.scale.setScalar(MODEL_SCALE);
    this.group.rotation.y = Math.PI;
  }

  private async create(item: Item, unfolded = false): Promise<Part> {
    const data = await this.provider.loadMeshParsed(item.meshFile);
    const geo = this.provider.buildGeometry(data);
    const bones = data.boneIndices && data.skeletonBones?.length ? data.skeletonBones : undefined;
    try {
      if (item.mesh === 'Prop_BloomSunflowerUmbrella' && bones) {
        if (unfolded) useOpenSunflower(geo, bones);
        else useFoldedSunflower(geo, bones);
      }
      // An umbrella's own rig is not a character skin. Mount it as a rigid prop.
      const mapping = bones && this.provider.buildBoneMapping(bones, this.rig.pack);
      const map = item.type === 'prop' && !mapping?.some(i => i>=0) ? undefined : mapping;
      const mat = await this.provider.buildPartFor(item, !!map, map?.length ?? 0, geo);
      // SkyEngine's OutputPass already applies tone mapping and sRGB encoding.
      mat.fragmentShader = mat.fragmentShader.replace(/vec3 softClip\(vec3 c\)\s*\{[^}]*\}/,
        'vec3 softClip(vec3 c) { return max(c, vec3(0.0)) * uExposure; }');
      mat.uniforms.uExposure.value = 1.2;
      let zones: number[] = [];
      if (canDye(item.type)) {
        const mask = item.maskTex ? await this.provider.loadTexture(item.maskTex).catch(()=>null) : null;
        zones = installDyes(item,geo,mat,mask);
      }
      installPick(mat,zones.length>0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !mat.transparent;
      if (map && mesh.castShadow) {
        const depth = this.provider.buildSkinDepthMaterial(map.length);
        depth.uniforms.uBoneTexture.value = mat.userData.boneTex;
        mesh.customDepthMaterial = depth;
      }
      if (item.type === 'wing' && bones) {
        this.clearance.attach(mat);
        if (mesh.customDepthMaterial) this.clearance.attach(mesh.customDepthMaterial as THREE.ShaderMaterial,true);
      }
      mesh.name = item.type;
      mesh.frustumCulled = false;
      return { item, mesh, map, zones, wave: mat.uniforms.uClothWave.value, unfolded };
    } catch (error) {
      geo.dispose();
      throw error;
    }
  }

  // Commit all changed slots together. A slow request must never replace a later look.
  async equip(slots: Slot[], worn: Look['worn']) {
    const revision = ++this.revision;
    const items: Record<string, Item> = {};
    const next = new Map<string, Part>();
    const created: Part[] = [];
    const results = await Promise.allSettled(slots.map(async slot => {
      const item = slot.items.find(i => i.name === worn[slot.key]);
      if (!item) {
        if (slot.key === 'body' || worn[slot.key]) throw Error('找不到' + slot.label);
        return;
      }
      items[slot.key] = item;
      let part = this.parts.get(slot.key);
      if (part?.item !== item) {
        part = await this.create(item);
        created.push(part);
      }
      next.set(slot.key, part);
    }));
    const failed = results.find(r => r.status === 'rejected');
    if (revision !== this.revision || failed) {
      created.forEach(release);
      if (revision === this.revision && failed) throw failed.reason;
      return false;
    }
    const prevPropItem = this.parts.get('prop')?.item;
    for (const [key, part] of this.parts) if (next.get(key) !== part) release(part);
    this.parts = next;
    for (const { key } of slots) {
      const part = next.get(key);
      if (!part) continue;
      const {mesh, item, map} = part;
      mesh.position.set(0,0,0);
      if (key !== 'prop' || map) {
        this.provider.offset(mesh, item, items);
        mesh.updateMatrix();
      }
      if (!mesh.parent) this.group.add(mesh);
    }
    const prop = next.get('prop');
    if (prop?.item !== prevPropItem) {
      this.handMount?.dispose();
      this.handMount = undefined;
      this.propMode = 'back';
    }
    this.propSpec = prop ? classifyProp(prop.item) : null;
    if (prop && !prop.map) {
      prop.mount = new BackMount(prop.mesh,prop.item,next.get('body')!,next.get('wing'));
      if (this.propMode === 'hand' && this.propSpec?.canHold) {
        this.handMount?.dispose();
        this.handMount = new HandMount(prop.mesh, prop.item, this.propSpec, this.rig);
        if (this.handMount.fxGroup) this.group.add(this.handMount.fxGroup);
        prop.mesh.visible = true;
      } else {
        prop.mesh.visible = this.propMode !== 'ground';
      }
    }
    this.setDyes(this.dyes);
    return true;
  }

  getEquippedPropInfo(): { item: Item; spec: PropSpec; mode: PropMode } | null {
    const prop = this.parts.get('prop');
    if (!prop || !this.propSpec) return null;
    return { item: prop.item, spec: this.propSpec, mode: this.propMode };
  }

  getPropMode(): PropMode {
    return this.propMode;
  }

  getHoldPose(): HoldPoseStyle {
    return this.propMode === 'hand' && this.propSpec ? this.propSpec.holdPose : 'none';
  }

  async setPropMode(mode: PropMode): Promise<void> {
    const prop = this.parts.get('prop');
    if (!prop || !this.propSpec) {
      this.propMode = 'back';
      this.handMount?.dispose();
      this.handMount = undefined;
      return;
    }
    const spec = this.propSpec;
    if (mode === 'hand' && !spec.canHold) return;

    // Dual-pose sunflower umbrella switches between folded (back) and open (hand/ground)
    if (spec.isDualSunflower) {
      const wantUnfolded = mode !== 'back';
      if (!!prop.unfolded !== wantUnfolded) {
        const rebuilt = await this.create(prop.item, wantUnfolded);
        if (this.parts.get('prop') !== prop) {
          release(rebuilt);
          return;
        }
        release(prop);
        this.parts.set('prop', rebuilt);
        this.group.add(rebuilt.mesh);
        if (canDye(rebuilt.item.type)) applyDyes(rebuilt.mesh.material, this.dyes[rebuilt.item.name]);
      }
    }

    const activeProp = this.parts.get('prop')!;
    this.propMode = mode;
    this.handMount?.dispose();
    this.handMount = undefined;

    if (mode === 'back') {
      activeProp.mesh.visible = true;
      if (!activeProp.map) {
        activeProp.mount = new BackMount(
          activeProp.mesh,
          activeProp.item,
          this.parts.get('body')!,
          this.parts.get('wing')
        );
      }
    } else if (mode === 'hand') {
      activeProp.mesh.visible = true;
      if (!activeProp.map) {
        this.handMount = new HandMount(activeProp.mesh, activeProp.item, spec, this.rig);
        if (this.handMount.fxGroup) this.group.add(this.handMount.fxGroup);
      }
    } else {
      activeProp.mesh.visible = false;
    }
  }

  /** Builds a standalone mesh copy for placing onto the ground (unfolding sunflower umbrellas). */
  async buildPropMeshForGround(): Promise<THREE.Mesh | null> {
    const prop = this.parts.get('prop');
    if (!prop || !this.propSpec) return null;
    if (this.propSpec.isDualSunflower && !prop.unfolded) {
      const openPart = await this.create(prop.item, true);
      if (canDye(openPart.item.type)) applyDyes(openPart.mesh.material, this.dyes[openPart.item.name]);
      const src = openPart.mesh;
      const cloned = new THREE.Mesh(src.geometry.clone(), src.material.clone());
      release(openPart);
      return cloned;
    }
    return prop.mesh;
  }

  zonesFor(name: string) {
    return [...this.parts.values()].find(p=>p.item.name===name)?.zones ?? [];
  }

  pickDyeZone(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera,
    name: string, x: number, y: number) {
    const parts = [...this.parts.values()];
    const selected = parts.find(p=>p.item.name===name);
    if (!selected?.zones.length) return -1;
    return pickZone(renderer,camera,parts.map(p=>p.mesh),selected.mesh,x,y);
  }

  setDyes(dyes: Dyes = {}) {
    this.dyes = dyes;
    for (const {item,mesh} of this.parts.values()) {
      if (canDye(item.type)) applyDyes(mesh.material,dyes[item.name]);
    }
  }

  light(direction: THREE.Vector3, key: THREE.Color, fill: THREE.Color, ambient: THREE.Color) {
    for (const {mesh} of this.parts.values()) {
      const u = mesh.material.uniforms;
      u.uLightDir.value.copy(direction);
      u.uKey.value.set(key.r,key.g,key.b);
      u.uFill.value.set(fill.r,fill.g,fill.b);
      u.uAmbient.value.set(ambient.r,ambient.g,ambient.b);
    }
  }

  update(time: number, matrices: THREE.Matrix4[], wind: number, clearance = 1) {
    this.lastTime = time;
    if (this.parts.has('wing')) this.clearance.update(matrices,clearance);
    for (const [slotKey, {mesh,map,mount,wave}] of this.parts) {
      const { uniforms, userData } = mesh.material;
      uniforms.uTime.value = time;
      uniforms.uClothWave.value = wave * (1+wind);
      if (map) {
        for (let i=0; i<map.length; i++) {
          if (map[i] >= 0) matrices[map[i]].toArray(userData.boneData, i*16);
        }
        userData.boneTex.needsUpdate = true;
      } else if (slotKey === 'prop' && this.propMode === 'hand' && this.handMount) {
        this.handMount.update(mesh, matrices, this.lastTime, wind);
      } else if (slotKey === 'prop' && this.propMode === 'ground') {
        // Hidden on character while placed in the world
      } else if (mount && this.chest >= 0) {
        mount.update(mesh,matrices,this.chest);
      }
    }
  }
}
