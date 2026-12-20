import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AvatarId,
  StanceId,
  WardrobeState,
} from '../types/wardrobe';
import {
  CapeShaderUniforms,
  createGlowMaterial,
  createSkyMaterial,
  enhanceGlbSkyMaterial,
} from '../shaders/skyShaders';
import {
  buildAccessory,
  buildCape,
  buildHair,
  buildMask,
  buildOutfit,
} from '../wardrobe/wardrobeBuilders';

interface StancePose {
  leftArm: [number, number, number];
  rightArm: [number, number, number];
  leftLeg: [number, number, number];
  rightLeg: [number, number, number];
  torso: [number, number, number];
  head: [number, number, number];
}

const STANCE_POSES: Record<StanceId, StancePose> = {
  relaxed: {
    leftArm: [0.06, 0, 0.16],
    rightArm: [0.06, 0, -0.16],
    leftLeg: [0, 0, 0.04],
    rightLeg: [0, 0, -0.04],
    torso: [0, 0, 0],
    head: [0.02, 0.04, 0],
  },
  confident: {
    leftArm: [-0.88, 0.62, -0.45],
    rightArm: [-0.82, -0.62, 0.45],
    leftLeg: [-0.04, 0.06, 0.09],
    rightLeg: [0.05, -0.08, -0.07],
    torso: [-0.04, -0.12, 0.02],
    head: [-0.04, 0.14, -0.03],
  },
  sassy: {
    leftArm: [-0.15, 0.12, 0.56],
    rightArm: [-0.18, -0.12, -0.56],
    leftLeg: [0.06, 0.1, 0.12],
    rightLeg: [-0.05, -0.05, -0.05],
    torso: [0.02, 0.14, -0.05],
    head: [0.05, -0.14, 0.08],
  },
  scholar: {
    leftArm: [0.52, -0.25, -0.24],
    rightArm: [0.52, 0.25, 0.24],
    leftLeg: [0, 0, 0.03],
    rightLeg: [0, 0, -0.03],
    torso: [-0.02, 0.06, 0],
    head: [-0.02, -0.05, 0.02],
  },
  pray: {
    leftArm: [-0.95, 0.48, -0.22],
    rightArm: [-0.95, -0.48, 0.22],
    leftLeg: [0, 0, 0.03],
    rightLeg: [0, 0, -0.03],
    torso: [0.05, 0, 0],
    head: [0.12, 0, 0.03],
  },
};

const STANCE_TO_ACTION: Record<StanceId, string> = {
  relaxed: 'Idle',
  confident: 'Confident',
  sassy: 'Sassy',
  scholar: 'Scholar',
  pray: 'Pray',
};

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  }
}

export class SkyCharacter {
  public readonly root = new THREE.Group();
  private readonly visualRoot = new THREE.Group();

  // ── 1. Rigged Modular Hunyuan 3D GLB Avatar (Armature + Animations + Dress-Up!) ──
  private readonly riggedRoot = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeActionName = '';
  private riggedLoaded = false;
  private riggedMeshes: {
    baseHeadArms?: THREE.Object3D;
    baseTorsoLegs?: THREE.Object3D;
    baseEyes?: THREE.Object3D;
    maskMaterial?: THREE.MeshStandardMaterial;
    hairWhiteBird?: THREE.Object3D;
    capeWhiteGold?: THREE.Object3D;
    outfitKnight?: THREE.Object3D;
  } = {};
  private riggedMaterials: {
    base: THREE.MeshStandardMaterial[];
    cape: THREE.MeshStandardMaterial[];
    outfit: THREE.MeshStandardMaterial[];
    hair: THREE.MeshStandardMaterial[];
  } = { base: [], cape: [], outfit: [], hair: [] };

  // Dynamic bone sockets attached directly to live Head / Chest bones of SkyArmature
  private readonly riggedHeadHairSocket = new THREE.Group();
  private readonly riggedHeadMaskSocket = new THREE.Group();
  private readonly riggedHeadAccSocket = new THREE.Group();
  private readonly riggedChestCapeSocket = new THREE.Group();
  private readonly riggedChestNeckSocket = new THREE.Group();
  private readonly riggedChestBackSocket = new THREE.Group();

  // ── 2. Sculpted Red-Robe Traveler GLB (earlier single-mesh Hunyuan export) ──
  private readonly sculptedRoot = new THREE.Group();
  private readonly sculptedModelSlot = new THREE.Group();
  private readonly sculptedGlowGroup = new THREE.Group();
  private readonly sculptedCapeAnchor = new THREE.Group();
  private readonly sculptedHeadAccAnchor = new THREE.Group();
  private readonly sculptedNeckAccAnchor = new THREE.Group();
  private readonly sculptedBackPropAnchor = new THREE.Group();
  private sculptedLoaded = false;
  private sculptedMaterials: THREE.MeshStandardMaterial[] = [];

  // ── 3. Procedural Low-Poly Articulated Rig (for Spirit / Frost / Shadow / Classic) ──
  private readonly pelvis = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private bodyMeshes: THREE.Mesh[] = [];
  private spiritAuraGroup = new THREE.Group();
  private heartCoreMesh!: THREE.Mesh;

  private readonly capeAnchor = new THREE.Group();
  private readonly hairAnchor = new THREE.Group();
  private readonly maskAnchor = new THREE.Group();
  private readonly outfitTorsoAnchor = new THREE.Group();
  private readonly outfitLeftLegAnchor = new THREE.Group();
  private readonly outfitRightLegAnchor = new THREE.Group();
  private readonly headAccessoryAnchor = new THREE.Group();
  private readonly neckAccessoryAnchor = new THREE.Group();
  private readonly backPropAnchor = new THREE.Group();

  // ── Shared Loader, State & Locomotion (WASD Walk + Space Jump!) ──
  private readonly gltfLoader = new GLTFLoader();
  private capeUniforms: CapeShaderUniforms[] = [];
  private animatedAccessories: THREE.Object3D[] = [];
  private latestState: WardrobeState | null = null;
  private currentStance: StanceId = 'relaxed';
  private activeMode: 'rigged' | 'sculpted' | 'procedural' = 'rigged';
  private targetHeight = 1.0;
  private currentHeight = 1.0;
  private bounceVelocity = 0;
  private bounceOffset = 0;

  // Locomotion physics state
  private velocityY = 0;
  private isGrounded = true;
  private isWalking = false;
  private walkPhase = 0;
  private targetFacingYaw = 0;
  private moveSpeed = 2.45;
  private readonly arenaRadius = 4.6;
  public onJumpDust?: (pos: THREE.Vector3) => void;

  constructor() {
    this.root.add(this.visualRoot);
    this.buildProceduralRig();
    this.buildSculptedRig();
    this.riggedRoot.visible = false;
    this.visualRoot.add(this.riggedRoot);

    void this.loadRiggedWardrobeGlb('/models/sky_rigged_wardrobe.glb');
    void this.loadSculptedGlb('/models/sky_traveler.glb');
  }

  // ═══════════════════════════════════════════════════════════
  // 1. RIGGED GLB LOADER (Armature + Animations + Bone Sockets)
  // ═══════════════════════════════════════════════════════════
  private async loadRiggedWardrobeGlb(url: string): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      this.riggedRoot.clear();
      this.riggedMeshes = {};
      this.riggedMaterials = { base: [], cape: [], outfit: [], hair: [] };

      const sceneRoot = gltf.scene;
      let headBone: THREE.Bone | null = null;
      let chestBone: THREE.Bone | null = null;

      sceneRoot.traverse((obj) => {
        if ((obj as THREE.Bone).isBone) {
          if (obj.name === 'Head') headBone = obj as THREE.Bone;
          if (obj.name === 'Chest') chestBone = obj as THREE.Bone;
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // Prevent SkinnedMesh frustum culling pop during jump/walk
          mesh.frustumCulled = false;

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const stdMats: THREE.MeshStandardMaterial[] = [];
          for (const m of mats) {
            if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const std = m as THREE.MeshStandardMaterial;
              enhanceGlbSkyMaterial(std, '#ffe8b8');
              stdMats.push(std);
            }
          }

          const n = obj.name.toLowerCase();
          if (n.includes('basebody_mask')) {
            this.riggedMeshes.maskMaterial = stdMats[0];
            this.riggedMaterials.base.push(...stdMats);
          } else if (n.includes('basebody_eyes')) {
            this.riggedMeshes.baseEyes = obj;
            this.riggedMaterials.base.push(...stdMats);
          } else if (n.includes('basebody_headarms')) {
            this.riggedMeshes.baseHeadArms = obj;
            this.riggedMaterials.base.push(...stdMats);
          } else if (n.includes('basebody_torsolegs') || n.includes('basebody')) {
            this.riggedMeshes.baseTorsoLegs = obj;
            this.riggedMaterials.base.push(...stdMats);
          } else if (n.includes('hair_whitebird')) {
            this.riggedMeshes.hairWhiteBird = obj;
            this.riggedMaterials.hair.push(...stdMats);
          } else if (n.includes('cape_whitegold')) {
            this.riggedMeshes.capeWhiteGold = obj;
            this.riggedMaterials.cape.push(...stdMats);
          } else if (n.includes('outfit_knight')) {
            this.riggedMeshes.outfitKnight = obj;
            this.riggedMaterials.outfit.push(...stdMats);
          }
        }
      });

      this.riggedRoot.add(sceneRoot);

      // Attach modular dress-up sockets directly onto live Head & Chest bones!
      // Note: In Three.js glTF bone space, local +Y runs along the bone from head to tail!
      if (headBone) {
        const hb = headBone as THREE.Bone;
        this.riggedHeadHairSocket.position.set(0, 0.14, 0);
        // Head's rest origin is 81 mm forward of the skull centre.
        this.riggedHeadMaskSocket.position.set(0, 0.095, -0.059);
        this.riggedHeadAccSocket.position.set(0, 0.34, 0);
        hb.add(
          this.riggedHeadHairSocket,
          this.riggedHeadMaskSocket,
          this.riggedHeadAccSocket
        );
      }

      if (chestBone) {
        const cb = chestBone as THREE.Bone;
        this.riggedChestCapeSocket.position.set(0, 0.18, 0.0);
        this.riggedChestCapeSocket.scale.set(1.06, 1.02, 1.06);
        this.riggedChestNeckSocket.position.set(0, 0.20, 0.0);
        this.riggedChestBackSocket.position.set(0, 0.04, -0.18);
        cb.add(
          this.riggedChestCapeSocket,
          this.riggedChestNeckSocket,
          this.riggedChestBackSocket
        );
      }

      // Setup AnimationMixer for all 7 Blender-baked NLA actions
      this.mixer = new THREE.AnimationMixer(sceneRoot);
      this.actions.clear();
      for (const clip of gltf.animations) {
        const action = this.mixer.clipAction(clip);
        if (clip.name === 'Jump') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        this.actions.set(clip.name, action);
      }

      this.riggedLoaded = true;
      if (this.latestState) {
        this.applyState(this.latestState, false);
      } else {
        this.playAction('Idle', 0);
      }
      this.syncRigVisibility();
    } catch (err) {
      console.warn('[SkyCharacter] Failed to load sky_rigged_wardrobe.glb:', err);
      this.riggedLoaded = false;
      this.syncRigVisibility();
    }
  }

  private playAction(name: string, fadeSec = 0.22): void {
    if (!this.mixer || this.activeActionName === name) return;
    const next = this.actions.get(name) ?? this.actions.get('Idle');
    if (!next) return;

    const prev = this.actions.get(this.activeActionName);
    next.reset();
    next.setEffectiveTimeScale(name === 'Walk' ? 1.25 : 1.0);
    next.setEffectiveWeight(1);
    next.play();

    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeSec, false);
    }
    this.activeActionName = name;
  }

  // ═══════════════════════════════════════════════════════════
  // 2. SCULPTED TRAVELER GLB & CUSTOM LOCAL GLB LOADER
  // ═══════════════════════════════════════════════════════════
  private buildSculptedRig(): void {
    this.sculptedRoot.visible = false;
    this.visualRoot.add(this.sculptedRoot);
    this.sculptedRoot.add(this.sculptedModelSlot, this.sculptedGlowGroup);

    this.sculptedCapeAnchor.position.set(0, 1.09, 0.02);
    this.sculptedCapeAnchor.scale.set(1.12, 1.04, 1.12);
    this.sculptedHeadAccAnchor.position.set(0, 1.49, 0.01);
    this.sculptedHeadAccAnchor.scale.set(1.06, 1.06, 1.06);
    this.sculptedNeckAccAnchor.position.set(0, 1.08, 0.02);
    this.sculptedNeckAccAnchor.scale.set(1.12, 1.0, 1.12);
    this.sculptedBackPropAnchor.position.set(0, 0.86, -0.15);
    this.sculptedBackPropAnchor.scale.set(1.05, 1.05, 1.05);

    this.sculptedRoot.add(
      this.sculptedCapeAnchor,
      this.sculptedHeadAccAnchor,
      this.sculptedNeckAccAnchor,
      this.sculptedBackPropAnchor
    );
  }

  public async loadSculptedGlb(url: string, autoNormalize = false): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      clearGroup(this.sculptedModelSlot);
      this.sculptedMaterials = [];

      const model = gltf.scene;
      if (autoNormalize) {
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const scale = 1.66 / Math.max(size.y, 0.001);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      }

      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const std = m as THREE.MeshStandardMaterial;
              enhanceGlbSkyMaterial(std, '#ffe8b8');
              this.sculptedMaterials.push(std);
            }
          }
        }
      });

      this.sculptedModelSlot.add(model);
      this.sculptedLoaded = true;
      this.syncRigVisibility();
    } catch (err) {
      console.warn('[SkyCharacter] Failed to load sculpted GLB:', err);
      this.sculptedLoaded = false;
      this.syncRigVisibility();
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 3. PROCEDURAL ARTICULATED RIG
  // ═══════════════════════════════════════════════════════════
  private buildProceduralRig(): void {
    this.pelvis.position.set(0, 0.72, 0);
    this.visualRoot.add(this.pelvis);

    this.leftLegPivot.position.set(-0.112, 0, 0);
    this.rightLegPivot.position.set(0.112, 0, 0);
    this.pelvis.add(this.leftLegPivot, this.rightLegPivot);

    this.torso.position.set(0, 0.02, 0);
    this.pelvis.add(this.torso);

    this.leftArmPivot.position.set(-0.185, 0.44, 0);
    this.rightArmPivot.position.set(0.185, 0.44, 0);
    this.torso.add(this.leftArmPivot, this.rightArmPivot);

    this.headGroup.position.set(0, 0.51, 0);
    this.torso.add(this.headGroup);

    this.capeAnchor.position.set(0, 0.48, -0.01);
    this.torso.add(this.capeAnchor);

    this.outfitTorsoAnchor.position.set(0, 0, 0);
    this.torso.add(this.outfitTorsoAnchor);
    this.leftLegPivot.add(this.outfitLeftLegAnchor);
    this.rightLegPivot.add(this.outfitRightLegAnchor);

    this.neckAccessoryAnchor.position.set(0, 0.49, 0);
    this.torso.add(this.neckAccessoryAnchor);

    this.backPropAnchor.position.set(0, 0.28, -0.14);
    this.torso.add(this.backPropAnchor);

    this.hairAnchor.position.set(0, 0.21, 0);
    this.maskAnchor.position.set(0, 0.21, 0);
    this.headAccessoryAnchor.position.set(0, 0.39, 0);
    this.headGroup.add(this.hairAnchor, this.maskAnchor, this.headAccessoryAnchor);

    const defaultMat = createSkyMaterial({ color: '#32364a', rimColor: '#ffe7a6', roughness: 0.72 });
    const reg = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.bodyMeshes.push(m);
      return m;
    };

    const coreTorso = reg(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.48, 16), defaultMat));
    coreTorso.position.set(0, 0.24, 0);
    coreTorso.scale.set(1, 1, 0.8);
    this.torso.add(coreTorso);

    const neck = reg(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.12, 12), defaultMat));
    neck.position.set(0, 0.50, 0);
    this.torso.add(neck);

    const head = reg(new THREE.Mesh(new THREE.SphereGeometry(0.205, 24, 20), defaultMat));
    head.position.set(0, 0.21, 0);
    head.scale.set(0.96, 1.03, 0.94);
    this.headGroup.add(head);

    const starShape = new THREE.Shape();
    const s = 0.052;
    starShape.moveTo(0, s);
    starShape.lineTo(s * 0.3, s * 0.3);
    starShape.lineTo(s, 0);
    starShape.lineTo(s * 0.3, -s * 0.3);
    starShape.lineTo(0, -s);
    starShape.lineTo(-s * 0.3, -s * 0.3);
    starShape.lineTo(-s, 0);
    starShape.lineTo(-s * 0.3, s * 0.3);
    starShape.closePath();

    this.heartCoreMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(starShape),
      createGlowMaterial('#ffe7a6', 1.9)
    );
    this.heartCoreMesh.position.set(0, 0.32, 0.165);
    this.torso.add(this.heartCoreMesh);

    for (const pivot of [this.leftArmPivot, this.rightArmPivot]) {
      const arm = reg(new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.36, 8, 12), defaultMat));
      arm.position.set(0, -0.22, 0);
      pivot.add(arm);
      const hand = reg(new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), defaultMat));
      hand.position.set(0, -0.44, 0.01);
      pivot.add(hand);
    }

    for (const pivot of [this.leftLegPivot, this.rightLegPivot]) {
      const leg = reg(new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.036, 0.68, 12), defaultMat));
      leg.position.set(0, -0.35, 0);
      pivot.add(leg);
      const foot = reg(new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), defaultMat));
      foot.scale.set(0.9, 0.62, 1.45);
      foot.position.set(0, -0.692, 0.025);
      pivot.add(foot);
    }

    const wispGeo = new THREE.OctahedronGeometry(0.032, 0);
    const wispMat = createGlowMaterial('#9be8ff', 2.0);
    for (let i = 0; i < 8; i++) {
      const wisp = new THREE.Mesh(wispGeo, wispMat);
      const ang = (i / 8) * Math.PI * 2;
      wisp.position.set(Math.cos(ang) * 0.55, 0.5 + (i % 4) * 0.35, Math.sin(ang) * 0.55);
      wisp.userData.phase = ang;
      wisp.userData.baseY = wisp.position.y;
      this.spiritAuraGroup.add(wisp);
    }
    this.spiritAuraGroup.visible = false;
    this.visualRoot.add(this.spiritAuraGroup);
  }

  private syncRigVisibility(): void {
    const showRigged = this.activeMode === 'rigged' && this.riggedLoaded;
    const showSculpted = this.activeMode === 'sculpted' && this.sculptedLoaded;
    this.riggedRoot.visible = showRigged;
    this.sculptedRoot.visible = showSculpted;
    this.pelvis.visible = !showRigged && !showSculpted;
  }

  private rebuildRiggedEyeGlow(lightAccent: string, hideEyes: boolean): void {
    if (this.riggedMeshes.baseEyes) {
      this.riggedMeshes.baseEyes.visible = !hideEyes;
    }
    for (const m of this.riggedMaterials.base) {
      if (m.name.toLowerCase().includes('skynativeeyes')) {
        m.emissive.set(lightAccent);
        m.emissiveIntensity = 1.9;
      }
    }
  }

  private rebuildSculptedGlow(lightAccent: string): void {
    clearGroup(this.sculptedGlowGroup);
    const eyeGlow = createGlowMaterial(lightAccent, 1.55, 0.72);
    for (const side of [-1, 1]) {
      const eyeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), eyeGlow);
      eyeOrb.scale.set(1.25, 0.85, 0.45);
      eyeOrb.position.set(side * 0.068, 1.245, 0.172);
      this.sculptedGlowGroup.add(eyeOrb);
    }
    const chestStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.032, 0),
      createGlowMaterial(lightAccent, 1.85, 0.88)
    );
    chestStar.scale.set(0.85, 1.15, 0.45);
    chestStar.position.set(0, 0.895, 0.214);
    this.sculptedGlowGroup.add(chestStar);
  }

  // ═══════════════════════════════════════════════════════════
  // 4. WARDROBE APPLICATION (Seamless Rigged + Sculpted + Procedural)
  // ═══════════════════════════════════════════════════════════
  public applyState(state: WardrobeState, triggerBounce = false): void {
    this.latestState = structuredClone(state);
    this.targetHeight = state.height;
    this.currentStance = state.stance;

    if (state.avatar === 'rigged-skykid') {
      this.activeMode = 'rigged';
    } else if (state.avatar === 'sculpted-traveler') {
      this.activeMode = 'sculpted';
    } else {
      this.activeMode = 'procedural';
    }
    this.syncRigVisibility();

    // Clear all procedural & bone-mounted slots first
    clearGroup(this.capeAnchor);
    clearGroup(this.hairAnchor);
    clearGroup(this.maskAnchor);
    clearGroup(this.outfitTorsoAnchor);
    clearGroup(this.outfitLeftLegAnchor);
    clearGroup(this.outfitRightLegAnchor);
    clearGroup(this.headAccessoryAnchor);
    clearGroup(this.neckAccessoryAnchor);
    clearGroup(this.backPropAnchor);

    clearGroup(this.sculptedCapeAnchor);
    clearGroup(this.sculptedHeadAccAnchor);
    clearGroup(this.sculptedNeckAccAnchor);
    clearGroup(this.sculptedBackPropAnchor);

    clearGroup(this.riggedHeadHairSocket);
    clearGroup(this.riggedHeadMaskSocket);
    clearGroup(this.riggedHeadAccSocket);
    clearGroup(this.riggedChestCapeSocket);
    clearGroup(this.riggedChestNeckSocket);
    clearGroup(this.riggedChestBackSocket);

    this.capeUniforms = [];
    this.animatedAccessories = [];

    if (this.activeMode === 'rigged') {
      this.spiritAuraGroup.visible = false;

      // Toggle sculpted GLB pieces vs procedural bone-mounted pieces seamlessly!
      const useGlbHair = state.hair === 'white-bird' && !!this.riggedMeshes.hairWhiteBird;
      const useGlbCape = state.cape === 'white-gold' && !!this.riggedMeshes.capeWhiteGold;
      const useGlbOutfit = state.outfit === 'knight-pants' && !!this.riggedMeshes.outfitKnight;

      if (this.riggedMeshes.baseHeadArms) this.riggedMeshes.baseHeadArms.visible = true;
      // Hide underlying torso/legs/boots whenever Outfit_Knight is worn -> ZERO double boots or shin clipping!
      if (this.riggedMeshes.baseTorsoLegs) this.riggedMeshes.baseTorsoLegs.visible = !useGlbOutfit;
      if (this.riggedMeshes.hairWhiteBird) this.riggedMeshes.hairWhiteBird.visible = useGlbHair;
      if (this.riggedMeshes.capeWhiteGold) this.riggedMeshes.capeWhiteGold.visible = useGlbCape;
      if (this.riggedMeshes.outfitKnight) this.riggedMeshes.outfitKnight.visible = useGlbOutfit;

      // Apply subtle dye tint to sculpted GLB cape & rim lights
      const capeTint = new THREE.Color(state.dyes.capePrimary);
      // Blend toward white so default ivory stays bright and custom dyes look rich!
      const gentleCapeTint = new THREE.Color('#ffffff').lerp(capeTint, 0.65);
      for (const m of this.riggedMaterials.cape) {
        m.color.copy(gentleCapeTint);
        const u = m.userData.glbSkyUniforms as { uRimColor: { value: THREE.Color } } | undefined;
        if (u) u.uRimColor.value.set(state.dyes.capeTrim);
      }
      for (const m of [...this.riggedMaterials.base, ...this.riggedMaterials.hair, ...this.riggedMaterials.outfit]) {
        const u = m.userData.glbSkyUniforms as { uRimColor: { value: THREE.Color } } | undefined;
        if (u) u.uRimColor.value.set(state.dyes.lightAccent);
      }

      // Non-white-bird hairstyles mount directly onto live Head bone!
      if (!useGlbHair) {
        const hairMesh = buildHair(state.hair, state.dyes);
        hairMesh.scale.setScalar(0.84);
        this.riggedHeadHairSocket.add(hairMesh);
      }

      // Keep the fitted face under the hair. Only attach each mask's details.
      const porcelain = this.riggedMeshes.maskMaterial;
      if (porcelain) {
        porcelain.color.set(state.mask === 'black-face' ? '#171822' : '#dad1c2');
      }
      const useDetails = state.mask !== 'classic-white' && !(porcelain && state.mask === 'black-face');
      if (useDetails) {
        const maskMesh = buildMask(state.mask, state.dyes, !!porcelain);
        maskMesh.scale.set(0.88, 0.84, 0.66);
        this.riggedHeadMaskSocket.add(maskMesh);
      }
      this.rebuildRiggedEyeGlow(state.dyes.lightAccent, useDetails);

      // Non-white-gold capes mount directly onto live Chest bone!
      if (!useGlbCape && state.cape !== 'none') {
        const capeRes = buildCape(state.cape, state.dyes);
        this.riggedChestCapeSocket.add(capeRes.group);
        this.capeUniforms = capeRes.uniformsList;
      }

      // Accessories mount directly onto live Head / Chest bones!
      const accRes = buildAccessory(state.accessory, state.dyes);
      this.riggedHeadAccSocket.add(accRes.headGroup);
      this.riggedChestNeckSocket.add(accRes.neckGroup);
      this.riggedChestBackSocket.add(accRes.backGroup);
      this.animatedAccessories = accRes.animatedParts ?? [];

      // Switch skeletal stance animation immediately if idle on ground
      if (this.isGrounded && !this.isWalking) {
        this.playAction(STANCE_TO_ACTION[state.stance], 0.25);
      }
    } else if (this.activeMode === 'sculpted') {
      this.spiritAuraGroup.visible = false;
      this.rebuildSculptedGlow(state.dyes.lightAccent);
      for (const m of this.sculptedMaterials) {
        const u = m.userData.glbSkyUniforms as { uRimColor: { value: THREE.Color } } | undefined;
        if (u) u.uRimColor.value.set(state.dyes.lightAccent);
      }

      const capeRes = buildCape(state.cape, state.dyes);
      this.sculptedCapeAnchor.add(capeRes.group);
      this.capeUniforms = capeRes.uniformsList;

      const accRes = buildAccessory(state.accessory, state.dyes);
      this.sculptedHeadAccAnchor.add(accRes.headGroup);
      this.sculptedNeckAccAnchor.add(accRes.neckGroup);
      this.sculptedBackPropAnchor.add(accRes.backGroup);
      this.animatedAccessories = accRes.animatedParts ?? [];
    } else {
      this.applyProceduralAvatar(state.avatar, state.dyes.lightAccent);

      const capeRes = buildCape(state.cape, state.dyes);
      this.capeAnchor.add(capeRes.group);
      this.capeUniforms = capeRes.uniformsList;

      this.hairAnchor.add(buildHair(state.hair, state.dyes));
      this.maskAnchor.add(buildMask(state.mask, state.dyes));

      const outfitRes = buildOutfit(state.outfit, state.dyes);
      this.outfitTorsoAnchor.add(outfitRes.torsoGroup);
      this.outfitLeftLegAnchor.add(outfitRes.leftLegGroup);
      this.outfitRightLegAnchor.add(outfitRes.rightLegGroup);

      const accRes = buildAccessory(state.accessory, state.dyes);
      this.headAccessoryAnchor.add(accRes.headGroup);
      this.neckAccessoryAnchor.add(accRes.neckGroup);
      this.backPropAnchor.add(accRes.backGroup);
      this.animatedAccessories = accRes.animatedParts ?? [];
    }

    if (triggerBounce) {
      this.bounceVelocity = 1.6;
    }
  }

  private applyProceduralAvatar(avatar: AvatarId, lightAccent: string): void {
    let newMat: THREE.MeshStandardMaterial;
    switch (avatar) {
      case 'spirit':
        newMat = createSkyMaterial({
          color: '#6ec4ff',
          emissive: '#2f82d4',
          emissiveIntensity: 0.65,
          rimColor: '#e8fbff',
          rimPower: 1.8,
          rimStrength: 0.8,
          transparent: true,
          opacity: 0.74,
          roughness: 0.32,
        });
        this.spiritAuraGroup.visible = true;
        break;
      case 'frost':
        newMat = createSkyMaterial({
          color: '#dce6f2',
          rimColor: '#a8eeff',
          rimStrength: 0.35,
          roughness: 0.52,
        });
        this.spiritAuraGroup.visible = false;
        break;
      case 'shadow':
        newMat = createSkyMaterial({
          color: '#191624',
          rimColor: lightAccent,
          rimPower: 2.0,
          rimStrength: 0.52,
          roughness: 0.58,
        });
        this.spiritAuraGroup.visible = false;
        break;
      default:
        newMat = createSkyMaterial({
          color: '#32364a',
          rimColor: lightAccent,
          rimStrength: 0.3,
          roughness: 0.72,
        });
        this.spiritAuraGroup.visible = false;
        break;
    }

    const oldMat = this.bodyMeshes[0]?.material as THREE.Material | undefined;
    for (const mesh of this.bodyMeshes) {
      mesh.material = newMat;
    }
    if (oldMat) oldMat.dispose();

    const oldHeartMat = this.heartCoreMesh.material as THREE.Material;
    this.heartCoreMesh.material = createGlowMaterial(lightAccent, 1.9);
    oldHeartMat.dispose();
  }

  // ═══════════════════════════════════════════════════════════
  // 5. LOCOMOTION (WASD Walk + Space Jump + Smooth Animation)
  // ═══════════════════════════════════════════════════════════
  public triggerJump(): void {
    if (!this.isGrounded) return;
    this.isGrounded = false;
    this.velocityY = 5.4;
    if (this.activeMode === 'rigged' && this.riggedLoaded) {
      this.playAction('Jump', 0.08);
    }
    this.onJumpDust?.(this.root.position.clone());
  }

  public resetPosition(): void {
    this.root.position.set(0, 0, 0);
    this.targetFacingYaw = 0;
    this.velocityY = 0;
    this.isGrounded = true;
    this.isWalking = false;
  }

  /**
   * Advances character physics, locomotion, skeletal animations, and cape/particle micro-motion.
   * Returns horizontal world displacement vector so the camera can follow smoothly!
   */
  public update(
    elapsed: number,
    delta: number,
    moveWorldDir?: THREE.Vector3
  ): THREE.Vector3 {
    const prevX = this.root.position.x;
    const prevZ = this.root.position.z;

    // 1. Horizontal WASD movement & smooth facing rotation
    const hasMove = !!moveWorldDir && moveWorldDir.lengthSq() > 0.001;
    this.isWalking = hasMove;

    if (hasMove && moveWorldDir) {
      const speed = this.moveSpeed * (0.85 + 0.15 * this.currentHeight);
      this.root.position.x += moveWorldDir.x * speed * delta;
      this.root.position.z += moveWorldDir.z * speed * delta;

      // Clamp cleanly inside walkable arena circle
      const dist = Math.hypot(this.root.position.x, this.root.position.z);
      if (dist > this.arenaRadius) {
        const s = this.arenaRadius / dist;
        this.root.position.x *= s;
        this.root.position.z *= s;
      }

      this.targetFacingYaw = Math.atan2(moveWorldDir.x, moveWorldDir.z);
      this.walkPhase += delta * 9.5;
    }

    // Shortest-arc smooth yaw rotation
    let diff = this.targetFacingYaw - this.visualRoot.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.visualRoot.rotation.y += diff * Math.min(1, delta * 11);

    // 2. Vertical Jump & Gravity physics
    if (!this.isGrounded) {
      this.velocityY -= 15.2 * delta;
      this.root.position.y += this.velocityY * delta;
      if (this.root.position.y <= 0) {
        this.root.position.y = 0;
        this.velocityY = 0;
        this.isGrounded = true;
        this.bounceVelocity = -1.1; // soft landing squish!
        this.onJumpDust?.(this.root.position.clone());
      }
    }

    // 3. Height scaling & elastic bounce
    this.currentHeight = THREE.MathUtils.lerp(this.currentHeight, this.targetHeight, Math.min(1, delta * 8));
    this.bounceOffset += this.bounceVelocity * delta;
    this.bounceVelocity -= this.bounceOffset * 48 * delta;
    this.bounceVelocity *= Math.pow(0.08, delta);
    if (Math.abs(this.bounceOffset) < 0.0005 && Math.abs(this.bounceVelocity) < 0.0005) {
      this.bounceOffset = 0;
      this.bounceVelocity = 0;
    }

    const widthScale = 0.85 + 0.15 * this.currentHeight;
    const bounceScaleY = 1 + this.bounceOffset * 0.075;
    const bounceScaleXZ = 1 - this.bounceOffset * 0.038;
    this.visualRoot.scale.set(
      widthScale * bounceScaleXZ,
      this.currentHeight * bounceScaleY,
      widthScale * bounceScaleXZ
    );

    const chibiBoost = 1 + Math.max(0, 1.0 - this.currentHeight) * 0.52;
    this.headGroup.scale.setScalar(chibiBoost);

    // 4. Drive Skeletal AnimationMixer for Rigged GLB!
    if (this.activeMode === 'rigged' && this.mixer && this.riggedLoaded) {
      if (!this.isGrounded) {
        if (this.activeActionName !== 'Jump') this.playAction('Jump', 0.08);
      } else if (this.isWalking) {
        this.playAction('Walk', 0.18);
      } else {
        this.playAction(STANCE_TO_ACTION[this.currentStance], 0.24);
      }
      this.mixer.update(delta);
    }

    // 5. Procedural Rig walk/jump/stance animation fallback
    const breath = Math.sin(elapsed * 2.1);
    const sway = Math.sin(elapsed * 1.15);
    const lerpSpeed = Math.min(1, delta * 8);

    if (this.pelvis.visible) {
      if (!this.isGrounded) {
        // Playful airborne pose for procedural avatars
        this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, 0.85, lerpSpeed);
        this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, -0.85, lerpSpeed);
        this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, -0.35, lerpSpeed);
        this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, 0.28, lerpSpeed);
      } else if (this.isWalking) {
        const w = Math.sin(this.walkPhase);
        this.pelvis.position.y = 0.72 + Math.abs(w) * 0.05;
        this.leftLegPivot.rotation.x = w * 0.58;
        this.rightLegPivot.rotation.x = -w * 0.58;
        this.leftArmPivot.rotation.x = -w * 0.48;
        this.rightArmPivot.rotation.x = w * 0.48;
        this.leftArmPivot.rotation.z = 0.18;
        this.rightArmPivot.rotation.z = -0.18;
        this.torso.rotation.x = 0.12;
        this.torso.rotation.y = w * 0.12;
      } else {
        const pose = STANCE_POSES[this.currentStance];
        const lerpEuler = (obj: THREE.Object3D, t: [number, number, number], ax = 0, ay = 0, az = 0) => {
          obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, t[0] + ax, lerpSpeed);
          obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, t[1] + ay, lerpSpeed);
          obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, t[2] + az, lerpSpeed);
        };
        lerpEuler(this.torso, pose.torso, breath * 0.018, 0, sway * 0.012);
        lerpEuler(this.headGroup, pose.head, -breath * 0.025, sway * 0.04, sway * 0.018);
        lerpEuler(this.leftArmPivot, pose.leftArm, breath * 0.025, 0, breath * 0.02);
        lerpEuler(this.rightArmPivot, pose.rightArm, breath * 0.025, 0, -breath * 0.02);
        lerpEuler(this.leftLegPivot, pose.leftLeg);
        lerpEuler(this.rightLegPivot, pose.rightLeg);
        this.pelvis.position.y = 0.72 + breath * 0.012;
      }
    }

    // Subtle breathing & hop lean for static sculpted traveler GLB
    if (this.sculptedRoot.visible) {
      const walkBob = this.isWalking && this.isGrounded ? Math.abs(Math.sin(this.walkPhase)) * 0.05 : 0;
      this.sculptedRoot.position.y = walkBob;
      this.sculptedRoot.rotation.x = this.isWalking ? 0.08 : breath * 0.012;
      this.sculptedRoot.rotation.z = this.isWalking ? Math.sin(this.walkPhase) * 0.05 : sway * 0.014;
    }

    // Heart pulse & Cape wind boost when running/jumping!
    const pulse = 0.94 + Math.sin(elapsed * 3.0) * 0.08;
    this.heartCoreMesh.scale.setScalar(pulse);
    const windBoost = !this.isGrounded ? 2.0 : this.isWalking ? 1.65 : 1.0;
    for (const u of this.capeUniforms) {
      u.uTime.value = elapsed;
      u.uWindStrength.value = THREE.MathUtils.lerp(u.uWindStrength.value, windBoost, Math.min(1, delta * 5));
    }

    for (const part of this.animatedAccessories) {
      part.rotation.x = Math.sin(elapsed * 1.9) * 0.06;
    }

    if (this.spiritAuraGroup.visible) {
      this.spiritAuraGroup.children.forEach((child, idx) => {
        const phase = (child.userData.phase as number) + elapsed * 0.8;
        const r = 0.52 + Math.sin(elapsed * 1.4 + idx) * 0.08;
        child.position.x = Math.cos(phase) * r;
        child.position.z = Math.sin(phase) * r;
        child.position.y = (child.userData.baseY as number) + Math.sin(elapsed * 2.0 + idx) * 0.1;
        child.rotation.y += delta * 2.2;
      });
    }

    return new THREE.Vector3(this.root.position.x - prevX, 0, this.root.position.z - prevZ);
  }
}
