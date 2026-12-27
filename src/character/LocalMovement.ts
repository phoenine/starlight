import * as THREE from 'three';
import type { GaitId } from '../types/wardrobe';
import { MODEL_SCALE, type Rig } from '../wardrobe/LocalWardrobe';
import type { DressMotion } from './DressMotion';
import { GAITS } from '../data/catalog';

type Travel = GaitId | 'jump' | 'sit';
type Cycle = { frames: Float32Array[]; fps: number; walking?: boolean };

// Calibrated from toe travel during the planted portion of each step.
const walkFps = (speed: number) => 10*speed/(4.9*MODEL_SCALE);

// Fractions of the actual flight. Skip the overhead reach at 58 and
// the separate tuck / high kick sequence at 1409–1438.
const jumpKeys = [
  [0, 6], [0.32, 56], [0.54, 57], [0.81, 59], [1, 52],
] as const;

export class LocalMovement {
  private active?: Travel;
  private phase = 0;
  private fade = 0;
  private readonly previous: THREE.Matrix4[];
  private readonly cycles = new Map<GaitId,Cycle>();
  private readonly jump: Float32Array[];
  private readonly sit: Float32Array[];
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();
  get activeNow() { return !!this.active; }

  constructor(player: Rig, states: Rig, actions: Rig, private poses: DressMotion) {
    const bones = states.pack.bones;
    this.previous = bones.map(() => new THREE.Matrix4());
    const read = (start: number, count = 20) => {
      if (!states.ranges.some(([a,b])=>a===start && b===start+count-1)) throw Error('无法匹配移动片段 '+start);
      return Array.from({length:count},(_,i)=>states.sample(start+i));
    };
    // Keep the forward steps and level gaze, but replace the one-sided
    // arm and cape pose. Both swing tracks look down when used unmodified.
    const steps = [...read(1160,10), ...read(1170,10)];
    const relaxed = read(220), brisk = read(260), weary = read(920);
    const spine = bones.findIndex(b=>b.name.endsWith(':M_spine'));
    const neck = bones.findIndex(b=>b.name.endsWith(':M_neckTop'));
    if (spine<0 || neck<0) throw Error('缺少脊柱或颈部骨骼');
    const upper = new Set([spine]), head = new Set([neck]);
    bones.forEach((bone,i)=>{
      if (upper.has(bone.parentIndex)) upper.add(i);
      if (head.has(bone.parentIndex)) head.add(i);
    });
    const bindPoint = (i:number) => new THREE.Vector3().setFromMatrixPosition(
      new THREE.Matrix4().fromArray(bones[i].matrix).invert());
    const hip = bindPoint(0);
    const toes = bones.flatMap((bone,i)=>bone.name.endsWith('_toe') ? [{i,origin:bindPoint(i)}] : []);
    for (const {id,groundStart,timeScale,speed} of GAITS) {
      if (groundStart===undefined) continue;
      const frames = groundStart===1160 ? steps : read(groundStart);
      if (groundStart===1160 || groundStart===1180) {
        this.cycles.set(id,{frames, fps:walkFps(speed), walking:true});
        continue;
      }
      // Some source clips were authored above/below the floor or off centre.
      // Move the entire cycle by one fixed offset, preserving its joint motion.
      if (id!=='run' && id!=='sprint' && toes.length) {
        const meanHip = new THREE.Vector3();
        let floor = Infinity;
        for (const data of frames) {
          meanHip.add(hip.clone().applyMatrix4(this.a.fromArray(data)));
          for (const {i,origin} of toes) {
            floor = Math.min(floor,origin.clone().applyMatrix4(this.a.fromArray(data,i*16)).y);
          }
        }
        meanHip.divideScalar(frames.length);
        for (const data of frames) for (let k=12;k<data.length;k+=16) {
          data[k] -= meanHip.x;
          data[k+1] += 0.15-floor;
          data[k+2] += hip.z-meanHip.z;
        }
      }
      this.cycles.set(id,{frames,fps:30*timeScale});
    }
    const spineOrigin = bindPoint(spine), neckOrigin = bindPoint(neck);
    const pivot = (data: Float32Array) => spineOrigin.clone().applyMatrix4(this.a.fromArray(data,spine*16));
    const mixed = new THREE.Matrix4();
    for (const [gait, track, weight, lift] of [
      ['walk-weary',weary,0.65,0],
      ['walk',brisk,0.18,13],
      ['walk-brisk',brisk,0.39,16],
    ] as const) {
      const frames = steps.map((step,f) => {
        const result = step.slice();
        const source = track[f];
        // Rotate the whole torso, cape and arms around the spine, never
        // around the model origin. Foot contact stays exactly as authored.
        const align = new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(lift));
        const from = pivot(relaxed[f]).lerp(pivot(source),weight);
        align.setPosition(pivot(step).sub(from.applyMatrix4(align)));
        for (const i of upper) {
          this.poses.blend(i,this.a.fromArray(relaxed[f],i*16),this.b.fromArray(source,i*16),weight,mixed);
          mixed.premultiply(align).toArray(result,i*16);
        }
        if (gait !== 'walk-weary') {
          // Reattach the forward-looking head, hair and accessories at the
          // corrected neck joint, preserving the original subtle head motion.
          const shift = neckOrigin.clone().applyMatrix4(this.a.fromArray(result,neck*16))
            .sub(neckOrigin.clone().applyMatrix4(this.b.fromArray(step,neck*16)));
          align.makeTranslation(shift.x,shift.y,shift.z);
          for (const i of head) this.a.fromArray(step,i*16).premultiply(align).toArray(result,i*16);
        }
        return result;
      });
      const speed = GAITS.find(g=>g.id===gait)!.speed;
      this.cycles.set(gait,{frames,fps:walkFps(speed),walking:true});
    }

    // Remove the authored vertical travel during flight. The controller
    // supplies the parabola once. Keep the bent knees on touchdown.
    const hipY = (data: Float32Array) => hip.clone().applyMatrix4(this.a.fromArray(data)).y;
    const launchY = hipY(actions.sample(6));
    this.jump = jumpKeys.map(([time,frame])=>{
      if (!actions.ranges.some(([a,b])=>a<=frame && frame<=b)) throw Error('无法匹配跳跃帧 '+frame);
      const data = actions.sample(frame).slice();
      if (time<1) {
        const shift = launchY-hipY(data);
        for (let k=13;k<data.length;k+=16) data[k]+=shift;
      }
      return data;
    });

    if (!player.ranges.some(([a, b]) => a <= 824 && 854 <= b)) throw Error('无法匹配坐姿片段');
    const sitFrames = Array.from({ length: 31 }, (_, i) => player.sample(824 + i).slice());
    const meanSitX = sitFrames.reduce((sum, data) => sum + hip.clone().applyMatrix4(this.a.fromArray(data)).x, 0) / sitFrames.length;
    for (const data of sitFrames) {
      for (let k = 12; k < data.length; k += 16) data[k] -= meanSitX;
    }
    this.sit = sitFrames;
  }

  select(next: Travel | undefined, current: THREE.Matrix4[], flight = 0) {
    if (next==='jump') this.phase = flight;
    if (this.active===next) return;
    if (next!=='jump' && (!next || !this.active || this.active==='jump' || next==='sit' || this.active==='sit')) this.phase = 0;
    this.active = next;
    for (let i=0; i<current.length; i++) this.previous[i].copy(current[i]);
    this.fade = 1;
  }

  apply(dt: number, out: THREE.Matrix4[]) {
    if (this.active) {
      let a: Float32Array, b: Float32Array, t: number;
      if (this.active==='jump') {
        let k = 0;
        while (k<jumpKeys.length-2 && this.phase>jumpKeys[k+1][0]) k++;
        a = this.jump[k];
        b = this.jump[k+1];
        t = THREE.MathUtils.smoothstep(this.phase,jumpKeys[k][0],jumpKeys[k+1][0]);
      } else if (this.active==='sit') {
        this.phase = (this.phase+dt*24)%this.sit.length;
        const i = Math.floor(this.phase);
        a = this.sit[i];
        b = this.sit[(i+1)%this.sit.length];
        t = this.phase-i;
      } else {
        const {frames,fps,walking} = this.cycles.get(this.active)!;
        this.phase = (this.phase+dt*fps)%frames.length;
        // Speed up the foot exchange and slow down mid-stance to keep
        // toe travel in sync with constant forward world velocity.
        const frame = walking ? this.phase + 0.55*Math.sin(this.phase*Math.PI/5) : this.phase;
        const i = Math.floor(frame);
        a = frames[i];
        b = frames[(i+1)%frames.length];
        t = frame-i;
      }
      for (let i=0;i<out.length;i++) {
        this.poses.blend(i,this.a.fromArray(a,i*16),this.b.fromArray(b,i*16),t,out[i]);
      }
    }
    if (this.fade>0) {
      this.fade = Math.max(0,this.fade-dt/(this.active==='jump'?0.1:0.14));
      const weight = THREE.MathUtils.smoothstep(this.fade,0,1);
      for (let i=0;i<out.length;i++) this.poses.blend(i,out[i],this.previous[i],weight,out[i]);
    }
  }
}
