import * as THREE from 'three';
import type { Rig } from './LocalWardrobe';

// Model-space capsules for the two arms and thighs. The panel bones handle
// large motion. Limit corrections near the axis to avoid a sudden side flip.
const clearance = `
uniform vec3 uCapeJoints[10];
uniform float uCapeClearance;
vec3 clearSegment(vec3 p, vec3 a, vec3 b, float radius) {
  vec3 segment = b - a;
  float t = clamp(dot(p-a, segment) / max(dot(segment,segment), 0.0001), 0.0, 1.0);
  vec3 d = p - (a + t * segment);
  float dist = length(d);
  return p + d * (max(radius - dist, 0.0) / max(dist, 0.21));
}
vec3 clearCape(vec3 p) {
  vec3 v = p;
  for (int i=0; i<10; i+=5) {
    v = clearSegment(v,uCapeJoints[i],uCapeJoints[i+1],0.59);
    v = clearSegment(v,uCapeJoints[i+1],uCapeJoints[i+2],0.60);
    v = clearSegment(v,uCapeJoints[i+3],uCapeJoints[i+4],0.88);
  }
  return mix(p,v,uCapeClearance);
}
`;

export class CapeClearance {
  private readonly joints;
  private readonly positions;
  private readonly weight = { value: 0 };

  constructor(rig: Rig) {
    this.joints = ['L','R'].flatMap(side =>
      ['armRoot','elbow','hand','legRoot','knee'].map(name => {
        const i = rig.pack.bones.findIndex(b => b.name.endsWith(':'+side+'_'+name));
        if (i < 0) throw Error('缺少骨骼 '+side+'_'+name);
        const bind = new THREE.Matrix4().fromArray(rig.pack.bones[i].matrix).invert();
        return { i, origin:new THREE.Vector3().setFromMatrixPosition(bind) };
      }));
    this.positions = this.joints.map(() => new THREE.Vector3());
  }

  attach(material: THREE.ShaderMaterial, depth = false) {
    const marker = depth ? 'gl_Position = projectionMatrix' : 'vNormalW = normalize';
    if (!material.vertexShader.includes(marker)) throw Error('不能识别预览器的斗篷着色器');
    material.uniforms.uCapeJoints = { value:this.positions };
    material.uniforms.uCapeClearance = this.weight;
    material.vertexShader = clearance + material.vertexShader.replace(marker,
      'pos.xyz = clearCape(pos.xyz);\n' + marker);
  }

  update(matrices: THREE.Matrix4[], weight: number) {
    this.weight.value = weight;
    for (let j=0; j<this.joints.length; j++) {
      const { i, origin } = this.joints[j];
      this.positions[j].copy(origin).applyMatrix4(matrices[i]);
    }
  }
}
