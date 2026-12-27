import * as THREE from 'three';
import type { Rig } from '../wardrobe/LocalWardrobe';

type Joint = { world: THREE.Matrix4; local: THREE.Matrix4; parent: number };
const ramp = THREE.MathUtils.smoothstep;

// The preview rig has separate front, side and rear panels, each with its own
// shoulder pivot and tip. Measure elbows and knees in the idle chest frame so
// turning or leaning the whole body cannot spuriously open the cape.
export class CapeMotion {
  private readonly chest: number;
  private readonly chestRest: THREE.Matrix4;
  private readonly sides;
  private readonly center: number[];
  private readonly toRest = new THREE.Matrix4();
  private readonly toWorld = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly pivot = new THREE.Vector3();
  private readonly swing = new THREE.Matrix4();
  private readonly limb = new THREE.Vector3();

  constructor(rig: Rig, idle: THREE.Matrix4[]) {
    const ids = new Map(rig.pack.bones.map((b,i) => [b.name.split(':').pop(),i]));
    const id = (name: string) => {
      const i = ids.get(name);
      if (i === undefined) throw Error('缺少骨骼 '+name);
      return i;
    };
    this.chest = id('M_chest');
    this.chestRest = idle[this.chest];
    this.center = [id('M_WingBRoot'),id('M_capBRoot')];
    this.sides = ['L','R'].map(s => ({
      sign:s === 'L' ? -1 : 1,
      shoulder:id(s+'_armRoot'), elbow:id(s+'_elbow'), hand:id(s+'_hand'), knee:id(s+'_knee'),
      front:[id(s+'_WingFRoot'),id(s+'_capFRoot')],
      side:id(s+'_WingSRoot'), rear:[id(s+'_WingBRoot'),id(s+'_capBRoot')],
      lift:0, open:0, trail:0,
    }));
  }

  update(joints: Joint[], dt: number, height: number, speed: number) {
    this.toRest.copy(joints[this.chest].world).invert().premultiply(this.chestRest);
    this.toWorld.setFromRotationMatrix(this.toRest).normalize().invert();
    const air = ramp(height,0,0.78);
    const run = ramp(speed,0,5.3);
    let trail = 0;
    for (const side of this.sides) {
      const shoulder = this.at(joints,side.shoulder);
      const x = shoulder.x, y = shoulder.y, z = shoulder.z;
      const elbow = this.at(joints,side.elbow);
      const lift = ramp(elbow.y-y,-1.94,0.25);
      const outward = ramp((elbow.x-x)*side.sign,0.65,2.05);
      const reach = ramp(z-elbow.z,0.2,1.9);
      const hand = this.at(joints,side.hand);
      const forward = Math.max(reach,ramp(z-hand.z,0.55,2.8));
      const behind = ramp(hand.z-z,0.6,2.8);
      const knee = ramp(z-this.at(joints,side.knee).z,0.3,2.6);
      const open = Math.max(forward*0.98, lift, 0.58*knee, air);
      const raise = Math.max(outward*0.82, lift*0.85, 0.35*forward, air);
      // Open promptly to clear an arm. Let the lower hem settle more slowly.
      side.open = THREE.MathUtils.damp(side.open,open,open>side.open ? 38 : 12,dt);
      side.lift = THREE.MathUtils.damp(side.lift,raise,raise>side.lift ? 34 : 10,dt);
      side.trail = THREE.MathUtils.damp(side.trail,0.35*run+0.55*air+0.23*behind,10,dt);
      trail += side.trail*0.5;
      for (const i of side.front) this.turn(joints,i,side.sign*side.open*1.32,-0.20*side.open);
      this.turn(joints,side.side,side.sign*side.lift*1.14,-0.4*side.trail);
      for (const i of side.rear) this.turn(joints,i,side.sign*side.lift*0.53,-side.trail);
    }
    for (const i of this.center) this.turn(joints,i,0,-trail);
  }

  private at(joints: Joint[], index: number) {
    return this.limb.setFromMatrixPosition(joints[index].world).applyMatrix4(this.toRest);
  }

  private turn(joints: Joint[], index: number, spread: number, back: number) {
    const root = joints[index];
    const angle = Math.hypot(spread,back);
    if (angle < 1e-5) return;
    this.axis.set(back,0,spread).normalize().applyQuaternion(this.toWorld);
    this.rotation.setFromAxisAngle(this.axis,angle);
    this.pivot.setFromMatrixPosition(root.world);
    root.world.premultiply(this.swing.makeRotationFromQuaternion(this.rotation)).setPosition(this.pivot);
    const tip = joints[index+1];
    if (tip?.parent === index) tip.world.multiplyMatrices(root.world,tip.local);
  }
}