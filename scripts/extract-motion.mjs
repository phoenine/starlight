import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Keep only the joints and animation samplers. The old body, textures and clothing
// are never served as part of the motion library.
export function motionFile(path) {
  const src = readFileSync(path);
  const end = 20 + src.readUInt32LE(12);
  const gltf = JSON.parse(src.subarray(20, end).toString());
  // Travel uses the local character packs, including the full cape rig.
  const replaced = new Set(['Walk','WalkBrisk','WalkWeary','Run','Sprint','Jump']);
  gltf.animations = gltf.animations.filter(clip=>!replaced.has(clip.name));
  const nodes = [], accessors = [], bufferViews = [], bytes = [];
  const nodeIds = new Map(), accessorIds = new Map();
  let size = 0;
  function joint(id) {
    if (nodeIds.has(id)) return nodeIds.get(id);
    const { name, translation, rotation, scale, children } = gltf.nodes[id];
    const n = { name, translation, rotation, scale };
    const index = nodes.push(n) - 1;
    nodeIds.set(id, index);
    if (children) n.children = children.map(joint);
    return index;
  }
  function track(id) {
    if (accessorIds.has(id)) return accessorIds.get(id);
    const a = gltf.accessors[id], v = gltf.bufferViews[a.bufferView];
    const start = end + 8 + (v.byteOffset || 0);
    bytes.push(src.subarray(start, start + v.byteLength));
    const bufferView = bufferViews.push({ ...v, byteOffset: size }) - 1;
    size += v.byteLength;
    const index = accessors.push({ ...a, bufferView }) - 1;
    accessorIds.set(id, index);
    return index;
  }
  const hips = joint(gltf.nodes.findIndex(n => n.name === 'Hips'));
  for (const anim of gltf.animations) {
    for (const { target } of anim.channels) target.node = joint(target.node);
    for (const s of anim.samplers) {
      s.input = track(s.input);
      s.output = track(s.output);
    }
  }
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{nodes: [hips]}],
    nodes, animations: gltf.animations, accessors, bufferViews, buffers: [{byteLength: size}] });
  const header = Buffer.from(json + ' '.repeat((4 - Buffer.byteLength(json) % 4) % 4));
  const word = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  return Buffer.concat([Buffer.from('glTF'), word(2), word(28+header.length+size), word(header.length),
    Buffer.from('JSON'), header, word(size), Buffer.from('BIN\0'), ...bytes]);
}

mkdirSync('public/motion', {recursive: true});
for (const [id, source] of [['base','sky_rigged_wardrobe'], ['extra','sky_animations']]) {
  writeFileSync('public/motion/'+id+'.glb', motionFile('public/models/'+source+'.glb'));
}
