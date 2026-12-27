import * as THREE from 'three';
import type { Item, Rig } from './LocalWardrobe';
import type { PropSpec } from './PropBehavior';

const { degToRad } = THREE.MathUtils;

/**
 * Mounts an equipped prop cleanly into the character's right hand (or cradled/played
 * between both hands for plushies & instruments) using per-prop straightened calibration.
 */
export class HandMount {
  private readonly rHandIndex: number;
  private readonly lHandIndex: number;
  private readonly chestIndex: number;
  private readonly rHandOrigin: THREE.Vector3;
  private readonly lHandOrigin: THREE.Vector3;
  private readonly chestOrigin: THREE.Vector3;
  private readonly local: THREE.Matrix4;
  private readonly spec: PropSpec;

  private readonly rPos = new THREE.Vector3();
  private readonly lPos = new THREE.Vector3();
  private readonly cPos = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly euler = new THREE.Euler();
  private readonly quat = new THREE.Quaternion();
  private readonly swayMat = new THREE.Matrix4();
  private readonly scaleVec = new THREE.Vector3(1, 1, 1);

  readonly fxGroup: THREE.Group | null = null;
  private readonly fxLight: THREE.PointLight | null = null;
  private readonly fxLocalOffset = new THREE.Vector3();

  constructor(prop: THREE.Mesh, item: Item, spec: PropSpec, rig: Rig) {
    this.spec = spec;
    const bones = rig.pack.bones;
    const findBone = (suffix: string) => bones.findIndex((b) => b.name.endsWith(suffix));
    const bindOrigin = (i: number) =>
      i >= 0
        ? new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(bones[i].matrix).invert())
        : new THREE.Vector3();

    this.rHandIndex = findBone(':R_hand');
    this.lHandIndex = findBone(':L_hand');
    this.chestIndex = findBone(':M_chest');
    this.rHandOrigin = bindOrigin(this.rHandIndex);
    this.lHandOrigin = bindOrigin(this.lHandIndex);
    this.chestOrigin = bindOrigin(this.chestIndex);

    const { local, fxOffset } = this.computeLocalTransform(prop, item, spec);
    this.local = local;
    this.fxLocalOffset.copy(fxOffset);
    prop.matrixAutoUpdate = false;

    if (spec.glowColor) {
      const fx = new THREE.Group();
      fx.name = 'HandPropGlowFx';
      const light = new THREE.PointLight(spec.glowColor, spec.kind === 'lantern' ? 1.85 : 0.9, 5.2, 1.7);
      fx.add(light);
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(spec.kind === 'lantern' ? 0.95 : 0.55, 12, 10),
        new THREE.MeshBasicMaterial({
          color: spec.glowColor,
          transparent: true,
          opacity: spec.kind === 'lantern' ? 0.36 : 0.25,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      fx.add(aura);
      this.fxGroup = fx;
      this.fxLight = light;
    }
  }

  private computeLocalTransform(
    mesh: THREE.Mesh,
    item: Item,
    spec: PropSpec
  ): { local: THREE.Matrix4; fxOffset: THREE.Vector3 } {
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    const cal = spec.calibration;

    // Step 1: Straighten the mesh using its measured calibration so UP is +Y and FRONT is +Z
    const qStraight = new THREE.Quaternion();
    if (cal.straightenDeg) {
      const [sx, sy, sz] = cal.straightenDeg;
      qStraight.setFromEuler(new THREE.Euler(degToRad(sx), degToRad(sy), degToRad(sz), 'XYZ'));
    }

    // Measure straightened bounding box
    const bb = new THREE.Box3();
    const p = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      bb.expandByPoint(p.fromBufferAttribute(posAttr, i).applyQuaternion(qStraight));
    }
    const size = bb.getSize(new THREE.Vector3());
    const center = bb.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);

    // Step 2: Extra hand-hold tilt (remember model -Z is character forward, so face-forward props add ry = PI!)
    const qHand = new THREE.Quaternion();
    const [tx, ty, tz] = cal.handTiltDeg ?? [0, 0, 0];
    const faceForwardY = spec.kind === 'plush' || spec.kind === 'instrument' ? Math.PI : 0;
    qHand.setFromEuler(new THREE.Euler(degToRad(tx), degToRad(ty) + faceForwardY, degToRad(tz), 'YXZ'));

    const qTotal = qHand.clone().multiply(qStraight);

    // Step 3: Choose scale & grip point in straightened space
    let scale = 1;
    const pivotStraight = center.clone();
    const fxOffset = new THREE.Vector3(0, 0, 0);

    if (spec.kind === 'umbrella') {
      const spanXZ = Math.max(size.x, size.z);
      const isOpenCanopy = spanXZ > 8;
      scale = isOpenCanopy ? 0.92 : 1.0;
      const ratio = cal.gripRatioY ?? 0.24;
      pivotStraight.set(center.x, bb.min.y + size.y * ratio, center.z);
    } else if (spec.kind === 'lantern') {
      scale = size.y > 0.05 ? THREE.MathUtils.clamp(4.4 / size.y, 0.55, 8.0) : 1;
      const ratio = cal.gripRatioY ?? 0.92;
      pivotStraight.set(center.x, bb.min.y + size.y * ratio, center.z);
      fxOffset.set(0, -size.y * 0.45 * scale, 0);
    } else if (spec.kind === 'staff') {
      const targetH = item.mesh === 'Prop_FortuneFan' ? 5.2 : 13.5;
      scale = size.y > 0.1 ? THREE.MathUtils.clamp(targetH / size.y, 0.75, 9.0) : 1;
      const ratio = cal.gripRatioY ?? 0.36;
      pivotStraight.set(center.x, bb.min.y + size.y * ratio, center.z);
      fxOffset.set(0, size.y * (1 - ratio) * 0.9 * scale, -0.6);
    } else if (spec.kind === 'instrument') {
      const target = spec.instrumentSubkind === 'guitar' ? 7.2 : spec.instrumentSubkind === 'piano' ? 4.4 : 4.8;
      scale = THREE.MathUtils.clamp(target / maxDim, 0.65, 2.2);
      if (spec.instrumentSubkind === 'piano') {
        // Anchor near the back-bottom edge of the keyboard so hands rest right over the keys
        pivotStraight.set(center.x, center.y, center.z);
      }
    } else if (spec.kind === 'plush') {
      scale = THREE.MathUtils.clamp(4.0 / maxDim, 0.65, 2.2);
    } else {
      scale = THREE.MathUtils.clamp(5.0 / maxDim, 0.5, 2.0);
      pivotStraight.set(center.x, bb.min.y + size.y * (cal.gripRatioY ?? 0.3), center.z);
    }

    // Pivot in final rotated & scaled space: transform pivotStraight by qHand (since pivotStraight is already in qStraight space)
    const offset = pivotStraight.clone().applyQuaternion(qHand).multiplyScalar(-scale);
    const local = new THREE.Matrix4().compose(offset, qTotal, new THREE.Vector3().setScalar(scale));
    return { local, fxOffset };
  }

  update(mesh: THREE.Mesh, matrices: THREE.Matrix4[], time: number, wind: number): void {
    if (this.rHandIndex < 0) return;
    this.rPos.copy(this.rHandOrigin).applyMatrix4(matrices[this.rHandIndex]);

    if ((this.spec.kind === 'plush' || this.spec.kind === 'instrument') && this.lHandIndex >= 0 && this.chestIndex >= 0) {
      this.lPos.copy(this.lHandOrigin).applyMatrix4(matrices[this.lHandIndex]);
      this.cPos.copy(this.chestOrigin).applyMatrix4(matrices[this.chestIndex]);
      this.anchor.copy(this.rPos).add(this.lPos).multiplyScalar(0.5);
      // Position snugly between the two inward hands right in front of the torso
      if (this.spec.instrumentSubkind === 'piano') {
        this.anchor.y -= 0.55;
        this.anchor.z -= 0.65;
      } else if (this.spec.instrumentSubkind === 'wind') {
        this.anchor.y = this.cPos.y + 1.1;
        this.anchor.z = Math.min(this.anchor.z, this.cPos.z - 2.6);
      } else {
        this.anchor.z = Math.min(this.anchor.z, this.cPos.z - 2.4);
      }
    } else {
      this.anchor.copy(this.rPos);
    }

    const swayAmp = this.spec.kind === 'lantern' ? 0.06 + wind * 0.18 : 0.02 + wind * 0.05;
    const swayX = Math.sin(time * 2.8) * swayAmp;
    const swayZ = Math.cos(time * 2.1) * swayAmp * 0.7;
    this.euler.set(swayX, 0, swayZ);
    this.quat.setFromEuler(this.euler);
    this.swayMat.compose(this.anchor, this.quat, this.scaleVec);

    mesh.matrix.multiplyMatrices(this.swayMat, this.local);
    mesh.matrixWorldNeedsUpdate = true;

    if (this.fxGroup) {
      this.fxGroup.position.copy(this.anchor).add(this.fxLocalOffset);
      if (this.fxLight) {
        this.fxLight.intensity = (this.spec.kind === 'lantern' ? 1.8 : 0.9) + Math.sin(time * 3.4) * 0.16;
      }
    }
  }

  dispose(): void {
    if (!this.fxGroup) return;
    this.fxGroup.removeFromParent();
    this.fxGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
