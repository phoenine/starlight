import * as THREE from 'three';

// Draw just the tapped pixel with the real bone, cape and wind transforms.
// Other layers write zero so a tap on hair cannot paint a hat behind it.
export function installPick(mat: THREE.ShaderMaterial, dyeable: boolean) {
  mat.uniforms.uDyePick = {value:0};
  const pick = `
    if (uDyePick!=0) {
      if (alpha<max(0.1,uAlphaTest)) discard;
      int id = ${dyeable ? 'uDyePick==1 ? dyeZone() : -1' : '-1'};
      gl_FragColor = vec4(float(id+1)/255.0,0.0,0.0,1.0);
      return;
    }
  `;
  mat.fragmentShader = 'uniform int uDyePick;\n'+mat.fragmentShader
    .replace('if (uForceDesat == 1) {',pick+'if (uForceDesat == 1) {');
}

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
export function pickZone(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera,
  meshes: Mesh[], selected: Mesh, clientX: number, clientY: number) {
  const rect = renderer.domElement.getBoundingClientRect();
  const x = (clientX-rect.left)/rect.width*2-1;
  const y = 1-(clientY-rect.top)/rect.height*2;
  const view = camera.clone();
  const crop = new THREE.Matrix4().makeScale(rect.width,rect.height,1)
    .setPosition(-x*rect.width,-y*rect.height,0);
  view.projectionMatrix.premultiply(crop);
  view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  for (const mesh of meshes) {
    const copy = new THREE.Mesh(mesh.geometry,mesh.material);
    copy.frustumCulled = false;
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(mesh.matrixWorld);
    mesh.material.uniforms.uDyePick.value = mesh===selected ? 1 : 2;
    scene.add(copy);
  }
  const previous = renderer.getRenderTarget();
  const target = new THREE.WebGLRenderTarget(1,1);
  const pixel = new Uint8Array(4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(scene,view);
    renderer.readRenderTargetPixels(target,0,0,1,1,pixel);
    return pixel[0]-1;
  } finally {
    for (const mesh of meshes) mesh.material.uniforms.uDyePick.value = 0;
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}
