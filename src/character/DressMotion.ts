import * as THREE from 'three';
import type { Rig } from '../wardrobe/LocalWardrobe';

const FPS = 30;
const BLEND = 0.1;

// Use the preview's native skin matrices for all joints, including the secondary
// cloth and hair bones. Blend rotations about the actual joints, not the origin.
export class DressMotion {
  private action?: { start: number; length: number; elapsed: number; frame: number; data?: Float32Array };
  private fade = 0;
  private capturedWeight = 0;
  weight = 0;
  private readonly snapshot: THREE.Matrix4[];
  private readonly bind: THREE.Matrix4[];
  private readonly inverse: THREE.Matrix4[];
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly toP = new THREE.Vector3();
  private readonly toQ = new THREE.Quaternion();
  private readonly toScale = new THREE.Vector3();

  constructor(private rig: Rig) {
    this.inverse = rig.pack.bones.map(b => new THREE.Matrix4().fromArray(b.matrix));
    this.bind = this.inverse.map(m => m.clone().invert());
    this.snapshot = this.inverse.map(() => new THREE.Matrix4());
  }

  start(slot: string, current: THREE.Matrix4[]) {
    const [start, length] = this.rig.dressRange(slot);
    if (start < 1 || length < 2 || start+length > this.rig.frameCount) return;
    this.capture(current);
    this.fade = 0;
    this.action = { start, length, elapsed:0, frame:-1 };
  }

  cancel(current: THREE.Matrix4[]) {
    if (!this.action) return;
    this.capture(current);
    this.action = undefined;
    this.fade = BLEND;
  }

  private capture(current: THREE.Matrix4[]) {
    this.capturedWeight = this.weight;
    for (let i=0; i<current.length; i++) this.snapshot[i].copy(current[i]);
  }

  apply(dt: number, matrices: THREE.Matrix4[]) {
    const action = this.action;
    if (action) {
      const frame = action.start + Math.min(action.length-1, Math.floor(action.elapsed*FPS + 1e-6));
      if (action.frame !== frame) {
        action.data = this.rig.sample(frame);
        action.frame = frame;
      }
      const duration = action.length/FPS;
      const weight = THREE.MathUtils.smoothstep(Math.min(action.elapsed, duration-action.elapsed),0,BLEND);
      this.weight = action.elapsed < BLEND ? THREE.MathUtils.lerp(this.capturedWeight,1,weight) : weight;
      for (let i=0; i<matrices.length; i++) {
        if (weight === 1) matrices[i].fromArray(action.data!, i*16);
        else {
          const from = action.elapsed < BLEND ? this.snapshot[i] : matrices[i];
          this.blend(i, from, this.b.fromArray(action.data!, i*16), weight, matrices[i]);
        }
      }
      action.elapsed += dt;
      if (action.elapsed + 1e-8 >= duration) this.action = undefined;
    } else if (this.fade > 0) {
      this.fade = Math.max(0,this.fade-dt);
      this.weight = this.capturedWeight * this.fade/BLEND;
      for (let i=0; i<matrices.length; i++) {
        this.blend(i, matrices[i], this.snapshot[i], this.fade/BLEND, matrices[i]);
      }
    } else this.weight = 0;
  }

  blend(i: number, from: THREE.Matrix4, to: THREE.Matrix4, t: number, out: THREE.Matrix4) {
    this.a.multiplyMatrices(from,this.bind[i]).decompose(this.p,this.q,this.scale);
    this.a.multiplyMatrices(to,this.bind[i]).decompose(this.toP,this.toQ,this.toScale);
    out.compose(this.p.lerp(this.toP,t),this.q.slerp(this.toQ,t),this.scale.lerp(this.toScale,t))
      .multiply(this.inverse[i]);
  }
}
