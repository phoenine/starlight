import { CapeMotion } from './CapeMotion';
import { DressMotion } from './DressMotion';
import { LocalPlayback } from './LocalPlayback';
import { LocalMovement } from './LocalMovement';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Rig, packLoader } from '../wardrobe/LocalWardrobe';
import type { HoldPoseStyle } from '../wardrobe/PropBehavior';
import { EMOTES, GAITS } from '../data/catalog';

const mapping: Record<string,string> = {
  M_hip: 'Hips', M_spine: 'Spine', M_chest: 'Chest', M_neckRoot: 'Neck', M_neckTop: 'Head',
};
for (const side of ['L','R']) {
  for (const [to,from] of Object.entries({
    legRoot:'Thigh', knee:'Shin', foot:'Foot', shoulder:'Shoulder',
    armRoot:'UpperArm', elbow:'Forearm', hand:'Hand',
  })) mapping[side+'_'+to] = from+side;
}

export async function loadMotion(rig: Rig, loadPack: ReturnType<typeof packLoader>) {
  const loader = new GLTFLoader();
  const [base, extra, states, actions] = await Promise.all([
    loader.loadAsync('/motion/base.glb'),loader.loadAsync('/motion/extra.glb'),
    loadPack('GroundState'),loadPack('GroundAct'),
  ]);
  return new MotionRig(rig, base.scene, [...base.animations,...extra.animations],states,actions);
}

// The two rigs have different bind axes, proportions and arm angles. Transfer
// world-space changes relative to a shared idle pose, not raw local quaternions.
export class MotionRig {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private active?: THREE.AnimationAction;
  private activeIsEmote = false;
  private emoteRate = 1;
  private readonly hips: THREE.Object3D;
  private readonly idleHip = new THREE.Vector3();
  private readonly yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), Math.PI);
  private readonly q = new THREE.Quaternion();
  private readonly delta = new THREE.Vector3();
  private readonly joints;
  private readonly cape: CapeMotion;
  private readonly dressing: DressMotion;
  private holdPose: HoldPoseStyle = 'none';
  private holdBlend = 0;
  private readonly armSubtrees: {
    rArm: number[];
    rElbow: number[];
    lArm: number[];
    lElbow: number[];
    rArmOrigin: THREE.Vector3;
    rElbowOrigin: THREE.Vector3;
    lArmOrigin: THREE.Vector3;
    lElbowOrigin: THREE.Vector3;
  };
  private readonly armPivot = new THREE.Vector3();
  private readonly armRotMat = new THREE.Matrix4();
  private readonly armTransform = new THREE.Matrix4();
  private readonly armToOrigin = new THREE.Matrix4();
  private readonly armFromOrigin = new THREE.Matrix4();
  private readonly armEuler = new THREE.Euler();
  readonly matrices: THREE.Matrix4[];
  readonly local = new LocalPlayback();
  readonly movement: LocalMovement;
  onEnd?: () => void;

  constructor(rig: Rig, private source: THREE.Object3D, clips: THREE.AnimationClip[], states: Rig, actions: Rig) {
    this.mixer = new THREE.AnimationMixer(source);
    this.mixer.addEventListener('finished', e => {
      if (e.action === this.active && !e.action.clampWhenFinished) this.onEnd?.();
    });
    for (const clip of clips) {
      if (clip.name==='Jump' || GAITS.some(g=>g.clipName===clip.name)) continue;
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    this.play('Idle');
    this.mixer.update(0);
    source.updateMatrixWorld(true);
    this.hips = source.getObjectByName('Hips')!;
    this.idleHip.copy(this.hips.position);
    const idle = rig.pack.bones.map((bone,i) => new THREE.Matrix4().fromArray(rig.pose,i*16)
      .multiply(new THREE.Matrix4().fromArray(bone.matrix).invert()));
    this.joints = rig.pack.bones.map((bone,i) => {
      const parent = bone.parentIndex;
      const local = idle[i].clone();
      if (parent >= 0) local.premultiply(idle[parent].clone().invert());
      const name = mapping[bone.name.split(':').pop()!];
      const driver = name ? source.getObjectByName(name) : undefined;
      const correction = new THREE.Quaternion().setFromRotationMatrix(idle[i]);
      if (driver) correction.premultiply(this.yaw.clone().multiply(driver.getWorldQuaternion(this.q)).invert());
      return {
        parent, driver, correction, local, inverse: new THREE.Matrix4().fromArray(bone.matrix),
        world: new THREE.Matrix4(), pivot: new THREE.Vector3().setFromMatrixPosition(local),
        position: new THREE.Vector3(),
      };
    });
    this.matrices = idle.map((_,i) => new THREE.Matrix4().fromArray(rig.pose,i*16));
    const bones = rig.pack.bones;
    const findBone = (suffix: string) => bones.findIndex((b) => b.name.endsWith(suffix));
    const collectSubtree = (rootIdx: number): number[] => {
      if (rootIdx < 0) return [];
      const set = new Set<number>([rootIdx]);
      bones.forEach((b, i) => {
        if (set.has(b.parentIndex)) set.add(i);
      });
      return [...set];
    };
    const bindOrigin = (i: number) =>
      i >= 0
        ? new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(bones[i].matrix).invert())
        : new THREE.Vector3();
    const rArmIdx = findBone(':R_armRoot');
    const rElbowIdx = findBone(':R_elbow');
    const lArmIdx = findBone(':L_armRoot');
    const lElbowIdx = findBone(':L_elbow');
    this.armSubtrees = {
      rArm: collectSubtree(rArmIdx),
      rElbow: collectSubtree(rElbowIdx),
      lArm: collectSubtree(lArmIdx),
      lElbow: collectSubtree(lElbowIdx),
      rArmOrigin: bindOrigin(rArmIdx),
      rElbowOrigin: bindOrigin(rElbowIdx),
      lArmOrigin: bindOrigin(lArmIdx),
      lElbowOrigin: bindOrigin(lElbowIdx),
    };
    this.cape = new CapeMotion(rig,idle);
    this.dressing = new DressMotion(rig);
    this.movement = new LocalMovement(rig,states,actions,this.dressing);
  }

  setEmoteRate(rate: number) {
    this.emoteRate = rate;
    if (this.active && this.activeIsEmote) {
      this.active.setEffectiveTimeScale(rate);
    }
  }

  play(name: string) {
    const action = this.actions.get(name);
    if (!action || action === this.active) return;
    const meta = EMOTES.find(e => e.clipName === name);
    const loop = meta?.loop ?? true;
    const blend = 0.16;
    this.activeIsEmote = !!meta;
    action.reset().setEffectiveTimeScale(meta ? this.emoteRate : 1).setEffectiveWeight(1);
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !!meta?.clampHold;
    if (this.active) {
      this.active.fadeOut(blend);
      action.fadeIn(blend);
    }
    action.play();
    this.active = action;
  }

  get capeClearance() { return this.local.active ? 0 : 1-this.dressing.weight; }
  dress(slot: string) { this.dressing.start(slot,this.matrices); }
  cancelDress() { this.dressing.cancel(this.matrices); }
  setHoldPose(style: HoldPoseStyle) { this.holdPose = style; }

  update(dt: number, height = 0, speed = 0) {
    if (this.local.active) {
      this.local.update(dt,this.matrices);
      return;
    }
    if (!this.movement.activeNow) this.updateGeneral(dt,height,speed);
    this.movement.apply(dt,this.matrices);
    this.dressing.apply(dt,this.matrices);
    this.applyHoldArmPose(dt);
  }

  private rotateBoneSubtree(indices: number[], origin: THREE.Vector3, rx: number, ry: number, rz: number) {
    if (!indices.length || (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4)) return;
    this.armPivot.copy(origin).applyMatrix4(this.matrices[indices[0]]);
    this.armEuler.set(rx, ry, rz, 'YXZ');
    this.armRotMat.makeRotationFromEuler(this.armEuler);
    this.armToOrigin.makeTranslation(-this.armPivot.x, -this.armPivot.y, -this.armPivot.z);
    this.armFromOrigin.makeTranslation(this.armPivot.x, this.armPivot.y, this.armPivot.z);
    this.armTransform.multiplyMatrices(this.armFromOrigin, this.armRotMat).multiply(this.armToOrigin);
    for (const idx of indices) {
      this.matrices[idx].premultiply(this.armTransform);
    }
  }

  private applyHoldArmPose(dt: number) {
    const target = this.holdPose === 'none' ? 0 : 1;
    this.holdBlend = THREE.MathUtils.damp(this.holdBlend, target, 12, dt);
    if (this.holdBlend < 0.005) return;
    const w = this.holdBlend * (1 - this.dressing.weight);
    if (w < 0.005) return;
    const deg = THREE.MathUtils.degToRad;
    const a = this.armSubtrees;

    // Verified in model space (-Z forward, +Y up, +X right side):
    // +X swings downward arm forward/up; +Y swings right forearm inward toward center (-X), -Y swings left forearm inward (+X).
    if (this.holdPose === 'umbrella') {
      this.rotateBoneSubtree(a.rArm, a.rArmOrigin, deg(58 * w), deg(10 * w), deg(-4 * w));
      this.rotateBoneSubtree(a.rElbow, a.rElbowOrigin, deg(46 * w), deg(18 * w), 0);
    } else if (this.holdPose === 'lantern') {
      this.rotateBoneSubtree(a.rArm, a.rArmOrigin, deg(52 * w), deg(10 * w), deg(-4 * w));
      this.rotateBoneSubtree(a.rElbow, a.rElbowOrigin, deg(28 * w), deg(10 * w), 0);
    } else if (this.holdPose === 'staff') {
      this.rotateBoneSubtree(a.rArm, a.rArmOrigin, deg(38 * w), deg(10 * w), deg(-4 * w));
      this.rotateBoneSubtree(a.rElbow, a.rElbowOrigin, deg(30 * w), deg(12 * w), 0);
    } else if (this.holdPose === 'plush') {
      this.rotateBoneSubtree(a.rArm, a.rArmOrigin, deg(38 * w), deg(18 * w), deg(-8 * w));
      this.rotateBoneSubtree(a.rElbow, a.rElbowOrigin, deg(40 * w), deg(26 * w), 0);
      this.rotateBoneSubtree(a.lArm, a.lArmOrigin, deg(38 * w), deg(-18 * w), deg(8 * w));
      this.rotateBoneSubtree(a.lElbow, a.lElbowOrigin, deg(40 * w), deg(-26 * w), 0);
    } else if (this.holdPose === 'instrument') {
      this.rotateBoneSubtree(a.rArm, a.rArmOrigin, deg(36 * w), deg(12 * w), deg(-4 * w));
      this.rotateBoneSubtree(a.rElbow, a.rElbowOrigin, deg(38 * w), deg(14 * w), 0);
      this.rotateBoneSubtree(a.lArm, a.lArmOrigin, deg(36 * w), deg(-12 * w), deg(4 * w));
      this.rotateBoneSubtree(a.lElbow, a.lElbowOrigin, deg(38 * w), deg(-14 * w), 0);
    }
  }

  private updateGeneral(dt: number, height: number, speed: number) {
    this.mixer.update(dt);
    this.source.updateMatrixWorld(true);
    this.delta.subVectors(this.hips.position,this.idleHip).applyQuaternion(this.yaw).multiplyScalar(10.4);
    for (let i=0; i<this.joints.length; i++) {
      const j = this.joints[i], parent = this.joints[j.parent];
      if (j.driver) {
        this.q.setFromRotationMatrix(j.driver.matrixWorld).normalize().premultiply(this.yaw).multiply(j.correction);
        j.position.copy(j.pivot);
        if (parent) j.position.applyMatrix4(parent.world);
        else j.position.add(this.delta);
        j.world.makeRotationFromQuaternion(this.q).setPosition(j.position);
      } else if (parent) j.world.multiplyMatrices(parent.world,j.local);
      else j.world.copy(j.local);
    }
    this.cape.update(this.joints,dt,height,speed);
    for (let i=0; i<this.joints.length; i++) {
      const j = this.joints[i];
      this.matrices[i].multiplyMatrices(j.world,j.inverse);
    }
  }
}
