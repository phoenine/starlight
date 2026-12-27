import { Matrix4, Vector3 } from 'three';
import type { Rig } from '../wardrobe/LocalWardrobe';

// Inclusive frame numbers from the source pack. A one-frame range is a pose.
export class LocalPlayback {
  private track?: Rig;
  private cursor = 0;
  private shown = -1;
  private hipOrigin = new Vector3();
  private hip = new Vector3();
  start = 0;
  end = 0;
  playing = false;
  loop = false;
  rate = 1;
  onChange?: () => void;

  get active() { return !!this.track; }
  get frame() { return Math.floor(this.cursor + 1e-7); }

  select(track: Rig, start: number, end: number, play = true) {
    if (!Number.isInteger(start) || !Number.isInteger(end) ||
        start < track.first || end > track.last || start > end) throw Error('无效帧区间');
    this.track = track;
    this.hipOrigin.setFromMatrixPosition(new Matrix4().fromArray(track.pack.bones[0].matrix).invert());
    this.start = start;
    this.end = end;
    this.shown = -1;
    this.cursor = start;
    this.playing = play && start < end;
    this.onChange?.();
  }

  seek(frame: number) {
    if (!this.track || !Number.isFinite(frame)) return;
    this.cursor = Math.max(this.start, Math.min(this.end, Math.round(frame)));
    this.playing = false;
    this.onChange?.();
  }

  toggle() {
    if (!this.track || this.start === this.end) return;
    if (!this.playing && this.frame === this.end) this.cursor = this.start;
    this.playing = !this.playing;
    this.onChange?.();
  }

  stop() {
    if (!this.active) return;
    this.track = undefined;
    this.playing = false;
    this.onChange?.();
  }

  update(dt: number, matrices: Matrix4[]) {
    const track = this.track;
    if (!track) return;
    const wasPlaying = this.playing;
    if (this.playing && this.shown >= 0) {
      this.cursor += dt * 30 * this.rate;
      if (this.frame > this.end) {
        if (this.loop) this.cursor = this.start + Math.max(0,this.cursor-this.end-1) % (this.end-this.start+1);
        else { this.cursor = this.end; this.playing = false; }
      }
    }
    if (this.shown !== this.frame) {
      const data = track.sample(this.frame);
      for (let i=0; i<matrices.length; i++) matrices[i].fromArray(data,i*16);
      // Cinematic tracks can move over 100 model units away. Constrain
      // only the excess translation, keeping the whole skeleton together.
      const hip = this.hip.copy(this.hipOrigin).applyMatrix4(matrices[0]);
      const radius = Math.hypot(hip.x,hip.z);
      const offset = radius>5 ? 5/radius-1 : 0;
      const dy = Math.min(0,11-hip.y);
      if (offset || dy) for (const m of matrices) {
        m.elements[12] += hip.x*offset;
        m.elements[13] += dy;
        m.elements[14] += hip.z*offset;
      }
      this.shown = this.frame;
      this.onChange?.();
    } else if (wasPlaying !== this.playing) this.onChange?.();
  }
}
