import * as THREE from 'three';
import type { EmoteId, GaitId, StanceId } from '../types/wardrobe';
import { DEFAULT_GAIT, EMOTES, GAITS } from '../data/catalog';
import type { SceneSeat } from '../scenes/StoneFurniture';
import type { Look, OutfitRenderer } from '../wardrobe/LocalWardrobe';
import type { MotionRig } from './MotionRig';

const JUMP_VELOCITY = 6.2;
const JUMP_GRAVITY = 15.2;
const BODY_RADIUS = 0.28;
const SURFACE_EDGE_MARGIN = 0.12;
const SURFACE_STEP_CLEARANCE = 0.08;

export interface ArenaObstacle {
  x: number;
  z: number;
  radius: number;
  /** Optional oriented box half-extents for rectangular furniture. */
  halfW?: number;
  halfD?: number;
  rotY?: number;
  /** Standable top surface Y in metres; omit for tall impassable barriers. */
  topY?: number;
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const STANCE_TO_ACTION: Record<StanceId, string> = {
  relaxed: 'Idle',
  confident: 'Confident',
  sassy: 'Sassy',
  scholar: 'Scholar',
  pray: 'Pray',
};

export class CharacterController {
  readonly root = new THREE.Group();
  private visualRoot = new THREE.Group();
  private targetHeight = 1;
  private currentHeight = 1;
  private targetFacingYaw = 0;
  private flight = 0;
  private velocityY = 0;
  private groundY = 0;
  private isGrounded = true;
  private isWalking = false;
  private arenaRadius = 12;
  private arenaBounds: ArenaBounds | null = null;
  private obstacles: ArenaObstacle[] = [];
  private currentStance: StanceId = 'relaxed';
  private currentGait: GaitId = DEFAULT_GAIT;
  private sprintHeld = false;
  private activeEmote: EmoteId = 'none';
  private displacement = new THREE.Vector3();
  private boundaryContact = false;
  private seatedTarget: SceneSeat | null = null;
  private propActionTimer = 0;
  onEmoteChange?: (id: EmoteId) => void;
  onJumpDust?: (p: THREE.Vector3) => void;
  onSitChange?: (sitting: boolean, label?: string) => void;

  constructor(private renderer: OutfitRenderer, private motion: MotionRig) {
    this.root.add(this.visualRoot);
    this.visualRoot.add(renderer.group);
    motion.onEnd = () => this.playEmote('none');
  }
  applyState(state: Look) {
    if (this.currentStance !== state.stance) this.playEmote('none');
    this.targetHeight = state.height;
    this.currentGait = state.gait ?? DEFAULT_GAIT;
    this.currentStance = state.stance;
  }
  dress(slot: string) {
    if (this.isWalking || !this.isGrounded || this.seatedTarget) return;
    this.playEmote('none');
    this.motion.dress(slot);
  }

  /**
   * Plays a dedicated reach-behind-back ('draw'/'stow') or bend-down ('place'/'pickup')
   * character animation and invokes `onMidpoint` right as the hands reach the back/ground.
   */
  public playPropTransition(kind: 'draw' | 'stow' | 'place' | 'pickup', onMidpoint: () => void): void {
    window.clearTimeout(this.propActionTimer);
    if (!this.isGrounded) {
      onMidpoint();
      return;
    }
    if (kind === 'draw' || kind === 'stow') {
      if (!this.seatedTarget) {
        this.playEmote('none');
        this.motion.dress('prop');
        this.propActionTimer = window.setTimeout(onMidpoint, 260);
      } else {
        onMidpoint();
      }
      return;
    }
    // Bend down & reach toward the ground for placing or picking up a prop
    if (this.seatedTarget) this.standUp(false);
    this.motion.cancelDress();
    this.playEmote('pick-up');
    this.propActionTimer = window.setTimeout(onMidpoint, 340);
  }

  playEmote(id: EmoteId) {
    this.motion.local.stop();
    if (id !== 'none') {
      this.standUp(false);
      this.motion.cancelDress();
    }
    if (this.activeEmote === id) return;
    this.activeEmote = id;
    this.onEmoteChange?.(id);
  }
  public setEmoteRate(rate: number) { this.motion.setEmoteRate(rate); }
  setSprintHeld(value: boolean) { this.sprintHeld = value; }

  /** Turns toward a nearby world target, plays the reach-out gesture, and returns the hand world position. */
  public interactWithTarget(targetPos: THREE.Vector3): THREE.Vector3 {
    const dx = targetPos.x - this.root.position.x;
    const dz = targetPos.z - this.root.position.z;
    if (dx * dx + dz * dz > 1e-4) {
      this.targetFacingYaw = Math.atan2(dx, dz);
    }
    this.playEmote('interact');
    const yaw = this.targetFacingYaw;
    return new THREE.Vector3(
      this.root.position.x + Math.sin(yaw) * 0.34 * this.currentHeight,
      this.root.position.y + 0.86 * this.currentHeight,
      this.root.position.z + Math.cos(yaw) * 0.34 * this.currentHeight
    );
  }

  public isSitting(): boolean {
    return !!this.seatedTarget;
  }

  public getSeatedLabel(): string | undefined {
    return this.seatedTarget?.label;
  }

  public getSeatedPosture(): 'sit' | 'lie' | undefined {
    return this.seatedTarget ? (this.seatedTarget.posture ?? 'sit') : undefined;
  }

  public sitOnSeat(seat: SceneSeat): void {
    this.playEmote('none');
    this.motion.cancelDress();
    this.seatedTarget = seat;
    this.isGrounded = true;
    this.isWalking = false;
    this.velocityY = 0;
    this.flight = 0;
    this.groundY = seat.y;
    this.targetFacingYaw = seat.facingYaw;
    const tx = seat.x + Math.sin(seat.facingYaw) * seat.seatOffsetForward * this.currentHeight;
    const tz = seat.z + Math.cos(seat.facingYaw) * seat.seatOffsetForward * this.currentHeight;
    this.root.position.set(tx, seat.y + 0.025 * this.currentHeight, tz);
    this.onSitChange?.(true, seat.label);
  }

  public standUp(asJump = false): void {
    if (!this.seatedTarget) return;
    const seat = this.seatedTarget;
    this.seatedTarget = null;
    this.groundY = seat.y;
    this.root.position.y = seat.y;
    this.isGrounded = true;
    this.onSitChange?.(false);
    if (asJump) {
      this.triggerJump();
    }
  }

  public triggerJump(): void {
    if (this.seatedTarget) {
      this.standUp(true);
      return;
    }
    if (!this.isGrounded) return;
    this.isGrounded = false;
    this.flight = 0;
    this.velocityY = JUMP_VELOCITY;
    this.playEmote('none');
    this.onJumpDust?.(this.root.position.clone());
  }

  public getGroundHeight(): number {
    return this.groundY;
  }

  public getFacingYaw(): number {
    return this.visualRoot.rotation.y;
  }

  /** Highest standable surface directly under (x, z) reachable from `footY`. */
  private getSupportHeight(x: number, z: number, footY: number): number {
    let support = 0;
    for (const obstacle of this.obstacles) {
      if (obstacle.topY === undefined || !Number.isFinite(obstacle.topY)) continue;
      if (footY < obstacle.topY - SURFACE_STEP_CLEARANCE) continue;
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      let onTop = false;
      if (obstacle.halfW !== undefined && obstacle.halfD !== undefined) {
        const rot = obstacle.rotY ?? 0;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        onTop = Math.abs(lx) <= obstacle.halfW + SURFACE_EDGE_MARGIN &&
          Math.abs(lz) <= obstacle.halfD + SURFACE_EDGE_MARGIN;
      } else {
        const standR = obstacle.radius + SURFACE_EDGE_MARGIN;
        onTop = dx * dx + dz * dz <= standR * standR;
      }
      if (onTop && obstacle.topY > support) {
        support = obstacle.topY;
      }
    }
    return support;
  }

  public setArenaRadius(radius: number): void {
    this.arenaRadius = radius;
    this.arenaBounds = null;
    const dist = Math.hypot(this.root.position.x, this.root.position.z);
    if (dist > this.arenaRadius && dist > 1e-5) {
      const s = this.arenaRadius / dist;
      this.root.position.x *= s;
      this.root.position.z *= s;
    }
  }

  public setArenaBounds(bounds: ArenaBounds | null): void {
    this.arenaBounds = bounds ? { ...bounds } : null;
    if (this.arenaBounds) {
      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x, this.arenaBounds.minX, this.arenaBounds.maxX);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z, this.arenaBounds.minZ, this.arenaBounds.maxZ);
    }
  }

  private clampToArena(): boolean {
    if (this.arenaBounds) {
      const { minX, maxX, minZ, maxZ } = this.arenaBounds;
      const cx = THREE.MathUtils.clamp(this.root.position.x, minX, maxX);
      const cz = THREE.MathUtils.clamp(this.root.position.z, minZ, maxZ);
      const hit = Math.abs(cx - this.root.position.x) > 1e-4 || Math.abs(cz - this.root.position.z) > 1e-4;
      this.root.position.x = cx;
      this.root.position.z = cz;
      return hit;
    }
    const dist = Math.hypot(this.root.position.x, this.root.position.z);
    if (dist > this.arenaRadius + 1e-4) {
      const scale = this.arenaRadius / dist;
      this.root.position.x *= scale;
      this.root.position.z *= scale;
      return true;
    }
    return false;
  }

  public setObstacles(obstacles: readonly ArenaObstacle[]): void {
    this.obstacles = obstacles.map(({ x, z, radius, halfW, halfD, rotY, topY }) => ({
      x, z, radius, halfW, halfD, rotY, topY,
    }));
    if (!this.seatedTarget && this.isGrounded) {
      this.ensureClearOfObstacles();
    }
  }

  private isInsideArena(x: number, z: number): boolean {
    if (this.arenaBounds) {
      return x >= this.arenaBounds.minX && x <= this.arenaBounds.maxX &&
        z >= this.arenaBounds.minZ && z <= this.arenaBounds.maxZ;
    }
    return Math.hypot(x, z) <= this.arenaRadius;
  }

  private overlapsAnyObstacle(x: number, z: number, footY: number, pad = BODY_RADIUS): boolean {
    for (const obstacle of this.obstacles) {
      if (obstacle.topY !== undefined && Number.isFinite(obstacle.topY) && footY >= obstacle.topY - SURFACE_STEP_CLEARANCE) {
        continue;
      }
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      if (obstacle.halfW !== undefined && obstacle.halfD !== undefined) {
        const rot = obstacle.rotY ?? 0;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const cx = THREE.MathUtils.clamp(lx, -obstacle.halfW, obstacle.halfW);
        const cz = THREE.MathUtils.clamp(lz, -obstacle.halfD, obstacle.halfD);
        const distSq = (lx - cx) * (lx - cx) + (lz - cz) * (lz - cz);
        if (distSq < pad * pad - 1e-6) return true;
      } else {
        const minDist = obstacle.radius + pad;
        if (dx * dx + dz * dz < minDist * minDist - 1e-6) return true;
      }
    }
    return false;
  }

  /** Guarantees the character never spawns or gets stuck inside user-placed furniture. */
  private ensureClearOfObstacles(): void {
    const footY = this.root.position.y;
    if (!this.overlapsAnyObstacle(this.root.position.x, this.root.position.z, footY)) return;

    // First try iterative push-out
    this.resolveObstacleOverlap();
    if (!this.overlapsAnyObstacle(this.root.position.x, this.root.position.z, footY)) return;

    // If trapped between tight furniture pieces, spiral-search for the nearest clear floor spot
    const ox = this.root.position.x;
    const oz = this.root.position.z;
    for (let r = 0.35; r <= 4.5; r += 0.3) {
      const steps = Math.max(12, Math.round(r * 16));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const cx = ox + Math.sin(a) * r;
        const cz = oz + Math.cos(a) * r;
        if (!this.isInsideArena(cx, cz)) continue;
        if (!this.overlapsAnyObstacle(cx, cz, 0, BODY_RADIUS + 0.04)) {
          this.root.position.set(cx, 0, cz);
          this.groundY = 0;
          return;
        }
      }
    }
  }

  /** Slide around obstacles horizontally (circle or OBB) unless standing on top. */
  private resolveObstacleOverlap(): void {
    const footY = this.root.position.y;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const obstacle of this.obstacles) {
        if (obstacle.topY !== undefined && Number.isFinite(obstacle.topY) && footY >= obstacle.topY - SURFACE_STEP_CLEARANCE) {
          continue;
        }
        const dx = this.root.position.x - obstacle.x;
        const dz = this.root.position.z - obstacle.z;

        if (obstacle.halfW !== undefined && obstacle.halfD !== undefined) {
          const rot = obstacle.rotY ?? 0;
          const cos = Math.cos(rot);
          const sin = Math.sin(rot);
          // Transform character offset into obstacle's local frame
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          const cx = THREE.MathUtils.clamp(lx, -obstacle.halfW, obstacle.halfW);
          const cz = THREE.MathUtils.clamp(lz, -obstacle.halfD, obstacle.halfD);
          const rx = lx - cx;
          const rz = lz - cz;
          const distSq = rx * rx + rz * rz;

          let pushLx = 0;
          let pushLz = 0;
          if (distSq > 1e-8) {
            if (distSq >= BODY_RADIUS * BODY_RADIUS) continue;
            const dist = Math.sqrt(distSq);
            const pen = BODY_RADIUS - dist;
            pushLx = (rx / dist) * pen;
            pushLz = (rz / dist) * pen;
          } else {
            // Center is strictly inside the box: eject along the nearest face
            const penX = obstacle.halfW - Math.abs(lx) + BODY_RADIUS;
            const penZ = obstacle.halfD - Math.abs(lz) + BODY_RADIUS;
            if (penX < penZ) {
              pushLx = lx >= 0 ? penX : -penX;
            } else {
              pushLz = lz >= 0 ? penZ : -penZ;
            }
          }

          // Rotate push vector back to world XZ
          this.root.position.x += pushLx * cos + pushLz * sin;
          this.root.position.z += -pushLx * sin + pushLz * cos;
          moved = true;
          continue;
        }

        const minDistance = obstacle.radius + BODY_RADIUS;
        let ox = dx;
        let oz = dz;
        const distSq = ox * ox + oz * oz;
        if (distSq >= minDistance * minDistance) continue;
        if (distSq < 1e-8) {
          ox = 1;
          oz = 0;
        } else {
          const inv = 1 / Math.sqrt(distSq);
          ox *= inv;
          oz *= inv;
        }
        this.root.position.x = obstacle.x + ox * minDistance;
        this.root.position.z = obstacle.z + oz * minDistance;
        moved = true;
      }

      this.clampToArena();
      if (!moved) break;
    }
  }

  /** True on frames where forward movement is being held back by the outer rim. */
  public get isAtBoundary(): boolean {
    return this.boundaryContact;
  }

  public resetPosition(x = 0, z = 0, facingYaw = 0): void {
    this.root.position.set(x, 0, z);
    this.motion.movement.select(undefined,this.motion.matrices);
    this.motion.cancelDress();
    this.targetFacingYaw = facingYaw;
    this.visualRoot.rotation.y = facingYaw;
    this.flight = 0;
    this.velocityY = 0;
    this.groundY = 0;
    this.isGrounded = true;
    this.isWalking = false;
    if (this.seatedTarget) {
      this.seatedTarget = null;
      this.onSitChange?.(false);
    }
    this.clampToArena();
    this.ensureClearOfObstacles();
    this.playEmote('none');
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
    const prevGroundY = this.groundY;
    this.boundaryContact = false;

    // 1. Horizontal WASD movement & smooth facing rotation
    const hasMove = !!moveWorldDir && moveWorldDir.lengthSq() > 0.001;
    this.isWalking = hasMove;

    const effectiveGaitId: GaitId =
      this.sprintHeld
        ? 'sprint'
        : this.currentGait;
    const activeGait = GAITS.find((g) => g.id === effectiveGaitId) ?? GAITS[0];

    if (hasMove && moveWorldDir) {
      this.standUp(false);
      this.playEmote('none');
      const speed = activeGait.speed * this.currentHeight;
      this.root.position.x += moveWorldDir.x * speed * delta;
      this.root.position.z += moveWorldDir.z * speed * delta;

      // Clamp cleanly inside walkable arena (circular realm or rectangular room)
      if (this.clampToArena()) {
        this.boundaryContact = true;
      }
      this.resolveObstacleOverlap();

      // Keep camera-relative controls identical for forward, side and backward travel.
      this.targetFacingYaw = Math.atan2(moveWorldDir.x, moveWorldDir.z) + (activeGait.facingOffset ?? 0);
    }

    // Shortest-arc smooth yaw rotation
    let diff = this.targetFacingYaw - this.visualRoot.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.visualRoot.rotation.y += diff * Math.min(1, delta * 11);

    this.currentHeight = THREE.MathUtils.lerp(this.currentHeight, this.targetHeight, Math.min(1, delta * 8));
    this.visualRoot.scale.setScalar(this.currentHeight);

    if (this.seatedTarget) {
      const seat = this.seatedTarget;
      const isLie = seat.posture === 'lie';
      this.groundY = seat.y;
      const tx = seat.x + Math.sin(seat.facingYaw) * seat.seatOffsetForward * this.currentHeight;
      const tz = seat.z + Math.cos(seat.facingYaw) * seat.seatOffsetForward * this.currentHeight;
      this.root.position.set(tx, seat.y + (isLie ? 0.04 : 0.025) * this.currentHeight, tz);
      this.motion.movement.select(isLie ? undefined : 'sit', this.motion.matrices, 0);
      this.motion.play(isLie ? 'LieDown' : 'Idle');
      this.motion.local.stop();
      this.motion.cancelDress();
      this.motion.setHoldPose?.(isLie ? 'none' : (this.renderer.getHoldPose?.() ?? 'none'));
      this.motion.update(delta, 0, 0);
      this.renderer.update(elapsed, this.motion.matrices, 0, this.motion.capeClearance);
      return this.displacement.set(
        this.root.position.x - prevX,
        this.groundY - prevGroundY,
        this.root.position.z - prevZ
      );
    }

    // True gravity jump + 3D standable furniture top-surface landing
    if (this.isGrounded) {
      const supportY = this.getSupportHeight(this.root.position.x, this.root.position.z, this.root.position.y + 0.02);
      if (this.root.position.y > supportY + 0.02) {
        // Walked off the edge of a table/bench -> drop naturally
        this.isGrounded = false;
        this.velocityY = 0;
        this.flight = 0.55;
      } else {
        this.root.position.y = supportY;
        this.groundY = supportY;
      }
    }

    if (!this.isGrounded) {
      const prevY = this.root.position.y;
      this.velocityY -= JUMP_GRAVITY * delta;
      this.root.position.y += this.velocityY * delta;
      const supportY = this.getSupportHeight(this.root.position.x, this.root.position.z, Math.max(prevY, this.root.position.y));
      this.groundY = supportY;

      if (this.velocityY <= 0 && this.root.position.y <= supportY) {
        this.root.position.y = supportY;
        this.velocityY = 0;
        this.flight = 1;
        this.isGrounded = true;
      } else {
        // Map vertical velocity cleanly to normalized jump animation progress [0..1]
        this.flight = THREE.MathUtils.clamp(0.5 - this.velocityY / (2 * JUMP_VELOCITY), 0.04, 0.96);
      }

      // Descending below a standable surface can re-enable its side
      // collider even without a movement key (e.g. release at a table edge).
      // Resolve after landing clamp so a valid tabletop landing stays on top.
      if (this.root.position.y < prevY) this.resolveObstacleOverlap();
      if (this.isGrounded) this.onJumpDust?.(this.root.position.clone());
    }

    const emote = EMOTES.find(e => e.id === this.activeEmote);
    this.motion.movement.select(!this.isGrounded ? 'jump' : hasMove ? activeGait.id : undefined,this.motion.matrices,this.flight);
    this.motion.play(emote?.clipName ?? STANCE_TO_ACTION[this.currentStance]);
    if (this.isWalking || !this.isGrounded) {
      this.motion.local.stop();
      this.motion.cancelDress();
    }
    this.motion.setHoldPose?.(this.activeEmote === 'none' ? (this.renderer.getHoldPose?.() ?? 'none') : 'none');
    this.motion.update(delta, this.root.position.y - this.groundY, this.isWalking ? activeGait.speed : 0);
    this.renderer.update(this.motion.local.active ? this.motion.local.frame/30 : elapsed,
      this.motion.matrices, !this.isGrounded ? 2 : this.isWalking ? activeGait.speed/4 : 0,
      this.motion.capeClearance);
    return this.displacement.set(
      this.root.position.x - prevX,
      this.groundY - prevGroundY,
      this.root.position.z - prevZ
    );
  }
}
