import * as THREE from 'three';
import type { Item } from './LocalWardrobe';

type Surface = { mesh: THREE.Mesh; map?: Int32Array };
const { clamp, degToRad } = THREE.MathUtils;
const midY = 9.4;

// Sample the back in bind space once on equip. Keep the triangle's skin
// weights so the attachment follows the cloth without a raycast every frame.
function sampleBack(part: Surface, y: number) {
  const { geometry, position: offset } = part.mesh;
  const { position, boneWeights, boneIndices } = geometry.attributes;
  if (!part.map || !boneWeights || !boneIndices) return;
  const ray = new THREE.Ray(new THREE.Vector3(0,y,5).sub(offset),new THREE.Vector3(0,0,-1));
  const tri = new THREE.Triangle(), hit = new THREE.Vector3(), bary = new THREE.Vector3();
  const index = (i: number) => geometry.index ? geometry.index.getX(i) : i;
  const count = geometry.index?.count ?? position.count;
  let best = -Infinity, face = -1;
  for (let i=0; i<count; i+=3) {
    tri.a.fromBufferAttribute(position,index(i));
    tri.b.fromBufferAttribute(position,index(i+1));
    tri.c.fromBufferAttribute(position,index(i+2));
    if (ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit) && hit.z>best) {
      best = hit.z;
      face = i;
      tri.getBarycoord(hit,bary);
    }
  }
  if (face<0 || best < -0.3) return;
  const weights = new Map<number,number>();
  let total = 0;
  for (let j=0; j<3; j++) {
    const v = index(face+j);
    for (let k=0; k<4; k++) {
      const bone = part.map[boneIndices.getComponent(v,k)];
      const w = bary.getComponent(j)*boneWeights.getComponent(v,k);
      if (bone<0 || w<=0) continue;
      weights.set(bone,(weights.get(bone) ?? 0)+w);
      total += w;
    }
  }
  if (!weights.size) return;
  const origin = ray.origin.clone().setZ(best);
  const point = new THREE.Vector3(), tmp = new THREE.Vector3();
  return (matrices: THREE.Matrix4[], invChest: THREE.Matrix4) => {
    point.set(0,0,0);
    for (const [bone,w] of weights) point.addScaledVector(tmp.copy(origin).applyMatrix4(matrices[bone]),w);
    return point.divideScalar(total).add(offset).applyMatrix4(invChest);
  };
}

// The sunflower mesh contains two disconnected poses. In the source bind
// pose the folded flower is scaled to 0.001 and the open umbrella is visible.
// Recover the folded geometry in its own joint space before fitting the mount.
export function useFoldedSunflower(geo: THREE.BufferGeometry, bones: {name:string; matrix:number[]}[]) {
  const closed = bones.findIndex(b => b.name === 'J_umbrellaClosed');
  const { index, attributes } = geo;
  const { boneIndices, boneWeights } = attributes;
  if (closed<0 || !index || !boneIndices || !boneWeights) throw Error('向阳花伞缺少收伞骨骼');
  const vertices: number[] = [], indices: number[] = [];
  const remap = new Map<number,number>();
  for (let i=0; i<index.count; i+=3) {
    const triangle = [index.getX(i),index.getX(i+1),index.getX(i+2)];
    if (!triangle.every(v => boneIndices.getX(v)===closed && boneWeights.getX(v)>0.99)) continue;
    for (const v of triangle) {
      if (!remap.has(v)) remap.set(v,vertices.push(v)-1);
      indices.push(remap.get(v)!);
    }
  }
  if (!vertices.length) throw Error('向阳花伞没有可用的收伞网格');
  // Source buffers are cached by the preview. Only transform fresh copies.
  geo.setIndex(indices);
  geo.deleteAttribute('boneIndices');
  geo.deleteAttribute('boneWeights');
  for (const [key,src] of Object.entries(attributes)) {
    const dst = new THREE.Float32BufferAttribute(vertices.length*src.itemSize,src.itemSize);
    vertices.forEach((v,i) => {
      for (let k=0; k<src.itemSize; k++) dst.setComponent(i,k,src.getComponent(v,k));
    });
    geo.setAttribute(key,dst);
  }
  geo.applyMatrix4(new THREE.Matrix4().fromArray(bones[closed].matrix));
  geo.rotateX(degToRad(10));
  geo.computeBoundingBox();
  const scale = 5.8/geo.boundingBox!.getSize(new THREE.Vector3()).x;
  geo.scale(scale,scale,scale);
  geo.center();
}

// These meshes already contain the staff's diagonal. Align its shaft in
// the plane of the back, then apply the current slope of the cape separately.
function propTransform(mesh: THREE.Mesh, item: Item) {
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const size = geo.boundingBox!.getSize(new THREE.Vector3());
  const extent = Math.max(size.x,size.y,size.z);
  let scale = item.offsets?.propScale || 1;
  if (scale<1 && extent<3) scale *= 15;
  const [x,y,z] = item.offsets?.propRot ?? [0,0,0];
  const orientation = new THREE.Euler(degToRad(x),degToRad(y),degToRad(z));
  switch (item.mesh) {
    case 'Prop_FortuneFan':
      // The fan is already spread in XY. Keep the tassel pointing down.
      orientation.set(0,0,degToRad(-13));
      break;
    case 'Prop_BloomSunflowerUmbrella':
      orientation.set(0,0,0);
      break;
    case 'Prop_ScepterWand': case 'Prop_HeartStaff': case 'Prop_FireworkStaff':
      orientation.set(degToRad(10),0,degToRad(-22));
      break;
    case 'Prop_MischiefBroom':
      orientation.set(0,Math.PI/2,degToRad(40),'ZYX');
      break;
    case 'Prop_Backpack': case 'Prop_BackpackFabric':
      // Shared carry proxy. The scale and rotation refer to the deployed furniture.
      scale = 1;
      orientation.set(0,0,0);
      break;
  }
  const q = new THREE.Quaternion().setFromEuler(orientation);
  const pos = geo.attributes.position;
  const bounds = new THREE.Box3(), p = new THREE.Vector3();
  for (let i=0; i<pos.count; i++) bounds.expandByPoint(p.fromBufferAttribute(pos,i).applyQuaternion(q));
  const center = bounds.getCenter(new THREE.Vector3());
  // Some placeables only have a full-size, deployed mesh.
  bounds.getSize(size);
  scale = Math.min(scale, 11/size.x, 14/size.y, 5/size.z);
  // Measure the contact face, ignoring protrusions outside the shoulders.
  let depth = Infinity;
  for (let i=0; i<pos.count; i++) {
    p.fromBufferAttribute(pos,i).applyQuaternion(q).sub(center).multiplyScalar(scale);
    const outside = Math.max(0,Math.abs(p.x)-1.3,Math.abs(p.y)-1.7);
    depth = Math.min(depth,p.z+outside*0.55);
  }
  center.multiplyScalar(-scale);
  center.z += 0.06-depth;
  return new THREE.Matrix4().compose(center,q,new THREE.Vector3().setScalar(scale));
}

export class BackMount {
  private readonly hasCape: boolean;
  private readonly lower;
  private readonly upper;
  private readonly local;
  private readonly invChest = new THREE.Matrix4();
  private readonly plane = new THREE.Matrix4();

  constructor(prop: THREE.Mesh, item: Item, body: Surface, wing?: Surface) {
    this.hasCape = !!wing;
    this.lower = sampleBack(wing ?? body,midY-1);
    this.upper = sampleBack(wing ?? body,midY+1);
    this.local = propTransform(prop,item);
    prop.matrixAutoUpdate = false;
  }

  update(mesh: THREE.Mesh, matrices: THREE.Matrix4[], chest: number) {
    this.invChest.copy(matrices[chest]).invert();
    const lo = this.lower?.(matrices,this.invChest);
    const hi = this.upper?.(matrices,this.invChest);
    // Follow the same patch as the cape lifts. Extrapolating its depth
    // at a fixed height would detach the prop when the cloth turns horizontal.
    let y = midY, z = this.hasCape ? 1.4 : 0.5;
    let angle = this.hasCape ? -0.29 : -0.06;
    if (lo && hi) {
      angle = clamp(Math.atan2(hi.z-lo.z,Math.max(0.01,hi.y-lo.y)),-1.3,0.2);
      y = clamp((lo.y+hi.y)*0.5,midY-0.6,midY+1.5);
      z = (lo.z+hi.z)*0.5;
    } else if (lo || hi) {
      const ref = (lo ?? hi)!;
      z = ref.z+Math.tan(angle)*(midY-ref.y);
    }
    this.plane.makeRotationX(angle).setPosition(0,y,clamp(z,0.35,3.4));
    mesh.matrix.multiplyMatrices(matrices[chest],this.plane).multiply(this.local);
    mesh.matrixWorldNeedsUpdate = true;
  }
}
