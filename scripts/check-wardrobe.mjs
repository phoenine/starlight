import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { provider, wardrobeRoot as root } from './localWardrobe.mjs';

const code = `
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
  export { THREE, GLTFLoader };
  export { cleanDyes, dyeHex } from './src/wardrobe/Dyes';
  export { displayName } from './src/wardrobe/displayName';
  export { MotionRig } from './src/character/MotionRig';
  export { GAITS } from './src/data/catalog';
  export { packs } from './src/data/localMotions';
  export { CharacterController } from './src/character/CharacterController';
  export { OutfitRenderer, packLoader } from './src/wardrobe/LocalWardrobe';
`;
const [bundle] = await build({
  configFile: false, logLevel:'error',
  plugins:[{name:'test-entry',resolveId(id){if(id.endsWith('entry'))return resolve('test-entry.ts').replaceAll('\\','/')},
    load(id){if(id.endsWith('test-entry.ts'))return code}}],
  build: {write:false,lib:{entry:'entry',formats:['es'],fileName:'test'},minify:false}
});
const load = source => import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const { THREE, GLTFLoader, MotionRig, CharacterController, OutfitRenderer, packLoader, displayName, cleanDyes, dyeHex, packs, GAITS } = await load(bundle.output[0].code);
const api = (await load(provider(root))).createProvider(THREE, async path =>
  new Response(readFileSync(resolve(root,path))));
const rig = await api.rig();
const files = await Promise.all(['base','extra'].map(async file => {
  const bytes = readFileSync('public/motion/'+file+'.glb');
  const scene = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  scene.scene.traverse(node=>assert(!node.isMesh));
  return scene;
}));
const clips = files.flatMap(file => file.animations);
assert(!clips.some(c=>['Walk','WalkBrisk','WalkWeary','Run','Sprint','Jump'].includes(c.name)));
const loadPack = packLoader(api,rig);
const motion = new MotionRig(rig, files[0].scene, clips, await loadPack('GroundState'),await loadPack('GroundAct'));
const renderer = new OutfitRenderer(api, rig);
const controller = new CharacterController(renderer,motion);
const {slots} = JSON.parse(readFileSync(resolve(root,'data/outfitdefs.min.json')));
const worn = {};
for (const slot of slots) {
  slot.items = slot.items.filter(i => !i.none && i.meshFile && !/^(NPC_|CharSkyNPC_)/.test(i.name) && !/^CharSkyNPC_/.test(i.mesh || ''));
  const item = slot.items.find(i=>i.isDefault);
  if (item) worn[slot.key] = item.name;
}
await renderer.equip(slots,worn);
const nameKinds = {};
for (const {items} of slots) for (const item of items) {
  const name = displayName(item);
  assert.match(name.title,/\p{Script=Han}/u,item.name);
  assert.notEqual(name.kind,'unknown',item.name);
  nameKinds[name.kind] = (nameKinds[name.kind] ?? 0) + 1;
}
console.info('Chinese names',nameKinds);
const deer = displayName(slots.find(s=>s.key==='mask').items.find(i=>i.name==='CharSkyKid_Mask_AP21Deer'));
assert.equal(deer.title,'神鹿面具');
for (const word of ['九色鹿面具','九色鹿季','ap21deer']) assert(deer.search.includes(word));

// Compare the animation sent to the renderer with the actual preview pack.
// Both ends have a 100 ms transition, the middle must match all bones exactly.
const wing = renderer.group.getObjectByName('wing');
const nativeWing = await api.loadMeshParsed(slots.find(s=>s.key==='wing').items.find(i=>i.isDefault).meshFile);
const map = api.buildBoneMapping(nativeWing.skeletonBones, rig.pack);
const tip = rig.pack.bones.findIndex(b=>b.name.endsWith(':L_WingSTip'));
const texOffset = map.indexOf(tip)*16;
assert(texOffset>=0);
const player = motion.local;
const stand = rig.sample(70);
let frames = 0;
for (const id of ['GroundState','GroundAct','Add','PlayerAct']) {
  const track = await loadPack(id);
  assert.equal(await loadPack(id),track);
  assert(track.ranges.every(([a,b])=>a>=track.first && b<=track.last && a<=b));
  assert.equal(track.last-track.first+1,track.frameCount);
  const labels = new Set(), intervals = new Set();
  for (const group of Object.values(packs[id].groups)) {
    assert(group.length > 0);
    for (const [label, start, end] of group) {
      assert(!labels.has(label) && !intervals.has(start+','+end), label);
      labels.add(label);
      intervals.add(start+','+end);
      player.select(track,start,end);
      assert.equal(player.playing,start !== end,label);
      if (start !== end) {
        const first = track.sample(start).slice();
        const middle = track.sample(Math.floor((start+end)/2));
        assert(middle.some((v,i)=>Math.abs(v-first[i])>1e-4),label+' has no motion');
      }
    }
  }
  console.info(id, labels.size, 'motion presets checked');
  player.select(track,track.first,track.last,false);
  for (let f=track.first;f<=track.last;f++) {
    player.seek(f);
    motion.update(0);
    for (const m of motion.matrices) assert(m.elements.every(Number.isFinite));
    frames++;
  }
  assert.deepEqual(rig.sample(70),stand);
  if (id === 'Add') {
    const hip = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(rig.pack.bones[0].matrix).invert());
    assert(hip.applyMatrix4(motion.matrices[0]).y > 4,'additive pack collapsed');
  }
}
player.select(rig,320,322);
player.loop = true;
player.rate = 0.5;
for (const frame of [320,321,322,320]) {
  controller.update(0,2/30);
  assert.equal(player.frame,frame);
  assert.deepEqual(wing.material.userData.boneData.slice(texOffset,texOffset+16),rig.sample(frame).slice(tip*16,tip*16+16));
}
player.rate = 1;
player.loop = false;
player.seek(321);
controller.update(0,1/30);
assert.equal(player.frame,321);
player.toggle();
controller.update(0,2/30);
assert.equal(player.frame,322);
assert(!player.playing);
controller.update(0,1/60,new THREE.Vector3(1,0,0));
assert(!player.active);
controller.resetPosition();
player.select(rig,320,322);
controller.triggerJump();
assert(!player.active);
controller.resetPosition();
console.info(frames,'local frames, native cape, additive pose, playback and interruption passed');
let checked=0;
for (const key of [...slots.map(s=>s.key),'wing']) {
  const random = Math.random;
  let start, length;
  try {
    Math.random = () => checked === slots.length ? 0.75 : 0.25;
    [start, length] = rig.dressRange(key);
    controller.dress(key);
  } finally { Math.random = random; }
  for (let f=0;f<length;f++) {
    controller.update(f/30,1/30);
    assert(motion.matrices.every(m=>m.elements.every(Number.isFinite)), key);
    if (f<4 || f>length-4) continue;
    const frame = rig.sample(start+f);
    for (let i=0;i<frame.length;i++) {
      assert.equal(motion.matrices[i>>4].elements[i%16],frame[i],key+' frame '+f+' component '+i);
    }
    const {boneData} = wing.material.userData;
    assert.deepEqual(boneData.slice(texOffset,texOffset+16),frame.slice(tip*16,tip*16+16));
    assert.equal(wing.material.uniforms.uCapeClearance.value,0);
  }
  checked++;
}
const advance = frames => { for(let i=0;i<frames;i++) controller.update(i/60,1/60); };
controller.dress('hair');
advance(12);
controller.dress('mask');
advance(12);
assert.equal(motion.capeClearance,0);
controller.triggerJump();
advance(10);
assert.equal(motion.capeClearance,1);
assert(controller.root.position.y>0);
controller.dress('body');
advance(10);
assert.equal(motion.capeClearance,1);
advance(55);
const chest = rig.pack.bones.findIndex(b=>b.name.endsWith(':M_chest'));
const relative = () => motion.matrices[chest].clone().invert().multiply(motion.matrices[tip]);
const idle = relative();
controller.playEmote('heart-hands');
advance(70);
assert(relative().elements.some((v,i)=>Math.abs(v-idle.elements[i])>0.3));
controller.playEmote('none');
advance(70);
console.info(checked,'dress sequences, cape animation, rapid change and jump interrupt passed');
for (const clip of clips) {
  motion.play(clip.name);
  for (let i=0;i<24;i++){
    motion.update(clip.duration/24);
    assert(motion.matrices.every(m=>m.elements.every(Number.isFinite)),clip.name);
  }
}
const direction = new THREE.Vector3(1,0,0);
// Test the rendered joints, including the foot trajectory in world space.
const nativeStates = await loadPack('GroundState');
const joint = name => {
  const i = rig.pack.bones.findIndex(b=>b.name.endsWith(':'+name));
  const origin = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(rig.pack.bones[i].matrix).invert());
  return () => origin.clone().applyMatrix4(motion.matrices[i]);
};
const leftFoot = joint('L_foot'), rightFoot = joint('R_foot');
const leftToe = joint('L_toe'), rightToe = joint('R_toe');
const leftHand = joint('L_hand'), rightHand = joint('R_hand'), head = joint('M_neckTop');
const face = rig.pack.bones.findIndex(b=>b.name.endsWith(':M_head'));
const gaze = new THREE.Vector3();
const scale = renderer.group.scale.x;
for (const [gait,speed] of [['walk',1.24],['walk-weary',0.94],['walk-brisk',1.55]]) {
  controller.resetPosition(0,0,Math.PI/2);
  controller.applyState({height:1,stance:'relaxed',gait});
  const dt = 4.9*scale/speed/20;
  const contacts = [[],[]];
  for (let i=1;i<=80;i++) {
    controller.update(i*dt,dt,direction);
    if (i<=40) continue;
    // In bind space the face points down -Z. Only the weary walk should
    // look at the ground, including when the arms reach full swing.
    gaze.set(0,0,-1).transformDirection(motion.matrices[face]);
    const pitch = THREE.MathUtils.radToDeg(Math.asin(gaze.y));
    assert(gait==='walk-weary' ? pitch < -10 : Math.abs(pitch)<5, gait+' gaze '+pitch);
    const l = leftToe(), r = rightToe();
    assert(Math.min(l.y,r.y)<0.32 || Math.min(leftFoot().y,rightFoot().y)<0.83,gait+' both feet airborne');
    const phase = i%20;
    if (phase>=4 && phase<=18) {
      const side = i<60 ? 0 : 1;
      contacts[side].push(controller.root.position.x - (side ? l : r).z*scale);
    }
    if (i===60 || i===80) {
      const reference = nativeStates.sample(i===60 ? 1170 : 1160);
      for (const j of [0,2,3,119,120]) {
        assert(motion.matrices[j].elements.every((v,k)=>Math.abs(v-reference[16*j+k])<0.0001),gait+' joint '+j);
      }
    }
  }
  const slip = Math.max(...contacts.map(p=>Math.max(...p)-Math.min(...p)));
  assert(slip<0.025,gait+' toe slide '+slip);
  console.info(gait,'planted toe drift',slip.toFixed(4));
}
for (const [gait,start,rate] of [['run',240,1.12],['sprint',26,1.05]]) {
  controller.resetPosition();
  controller.applyState({height:1,stance:'relaxed',gait});
  for (let i=0;i<12;i++) controller.update(i/60,1/(30*rate),direction);
  const reference = nativeStates.sample(start+12);
  for (const i of [0,2,3,19,tip,114,120]) {
    assert(motion.matrices[i].elements.every((v,k)=>Math.abs(v-reference[16*i+k])<0.0001),gait+' joint '+i);
  }
}
// Each raw travel clip lives in the gait picker only. The shared floor
// offset may translate a whole clip but must not change its articulation.
const previews = Object.values(packs.GroundState.groups).flat();
const offsets = {'strafe-left':-Math.PI/2,'strafe-right':Math.PI/2,'jog-back':Math.PI};
const forward = new THREE.Vector3(0,0,1);
for (const {id:gait,groundStart,speed,timeScale} of GAITS) {
  if (groundStart===undefined) continue;
  assert(!previews.some(([,start])=>start===groundStart),gait+' duplicated in preview');
  controller.resetPosition();
  controller.applyState({height:1,stance:'relaxed',gait});
  const fps = [1160,1180].includes(groundStart) ? 10*speed/(4.9*scale) : 30*timeScale;
  for (let i=1;i<=40;i++) {
    controller.update(i/fps,1/fps,forward);
    if (i!==30 && i!==40) continue;
    const sample = nativeStates.sample(groundStart+i%20);
    const delta = new THREE.Matrix4().fromArray(sample).invert().premultiply(motion.matrices[0]);
    for (const j of [3,19,tip,114,120]) {
      const expected = new THREE.Matrix4().fromArray(sample,j*16).premultiply(delta);
      assert(motion.matrices[j].elements.every((v,k)=>Math.abs(v-expected.elements[k])<0.0001),gait+' joint '+j);
    }
  }
  assert(Math.abs(controller.root.position.z-40*speed/fps)<0.001,gait+' travel');
  const yaw = controller.root.children[0].rotation.y;
  assert(Math.cos(yaw-(offsets[gait]??0))>0.999,gait+' facing');
}
console.info(GAITS.length,'local gaits checked for movement and facing');
for (const fps of [30,60,120]) {
  controller.resetPosition();
  advance(15);
  controller.triggerJump();
  let peak = 0, ticks = 0;
  do {
    controller.update(ticks/fps,1/fps);
    peak = Math.max(peak,controller.root.position.y);
    assert(Math.max(leftHand().y,rightHand().y)<head().y,'overhead gesture during jump');
    assert(++ticks<fps,'jump did not finish');
  } while (controller.root.position.y>0);
  assert(Math.abs(peak-0.959)<0.005);
  assert(Math.abs(ticks/fps-0.711)<1/fps);
  assert(Math.min(leftToe().y,rightToe().y)<0.4,'feet still tucked on landing');
}
console.info('Jump timing, posture and landing at 30/60/120 FPS passed');
controller.applyState({height:1,stance:'relaxed',gait:'walk'});
controller.resetPosition();
for (let i=0;i<60;i++)controller.update(i/60,1/60,direction);
assert(Math.abs(controller.root.position.x-1.24)<0.001);
controller.setSprintHeld(true);
controller.triggerJump();
for(let i=0;i<20;i++)controller.update(1+i/60,1/60,direction);
assert(controller.root.position.y>0.75);
assert(Math.abs(controller.root.position.x-(1.24+5.35/3))<0.001);
await renderer.equip(slots,{...worn, prop:slots.find(s=>s.key==='prop').items[0].name});
assert(controller.root.position.y>0.75);
for(let i=0;i<50;i++)controller.update(2+i/60,1/60);
assert.equal(controller.root.position.y,0);
console.info(clips.length,'clips, movement, jump, airborne change and landing passed');
// A staff's origin is near its handle. Check the actual shaft in chest
// coordinates, including reusing the same prop after removing a cape.
const staff = 'CharSkyKid_Prop_ScepterWand';
const xmas = 'CharSkyKid_Wing_Xmas';
const chestSpace = mesh => motion.matrices[chest].clone().invert().multiply(mesh.matrix);
const shaft = () => new THREE.Vector3(1.1,2.3,-0.3)
  .applyMatrix4(chestSpace(renderer.group.getObjectByName('prop')));
await renderer.equip(slots,{...worn,wing:xmas,prop:staff});
advance(45);
const resting = shaft();
assert(Math.abs(resting.x)<0.35 && Math.abs(resting.y-9.4)<0.65);
assert(resting.z>1.3 && resting.z<2.1);
controller.triggerJump();
advance(20);
assert(shaft().z>resting.z+0.45);
advance(90);
assert(shaft().distanceTo(resting)<0.1);
await renderer.equip(slots,{...worn,wing:undefined,prop:staff});
advance(5);
assert(shaft().z>0.4 && shaft().z<1.05);
console.info('Staff alignment, cape lift and removal passed');
// A centered pivot alone cannot distinguish a flat back piece from an
// edge-on fan or a deployed umbrella. Measure the actual worn geometry.
for (const prop of ['CharSkyKid_Prop_FortuneFan','CharSkyKid_Prop_BloomSunflowerUmbrella']) {
  for (const wing of [xmas,undefined]) {
    await renderer.equip(slots,{...worn,wing,prop});
    advance(12);
    const mesh = renderer.group.getObjectByName('prop');
    const local = chestSpace(mesh);
    const pos = mesh.geometry.attributes.position;
    const points = Array.from({length:pos.count},(_,i) =>
      new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(local));
    const box = new THREE.Box3().setFromPoints(points);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    assert(size.x>4 && size.x<6.2 && size.y>4 && size.y<6,prop+' outline');
    assert(size.z<2.9 && Math.abs(center.x)<0.3 && Math.abs(center.y-9.4)<0.7,prop+' mount');
    if (prop.endsWith('FortuneFan')) {
      assert(points.filter(v=>v.y<center.y-1.5).every(v=>Math.abs(v.x)<0.7),'tassel down');
      assert(points.some(v=>v.x>2.5 && v.y>center.y),'fan open above pivot');
    } else {
      assert(!mesh.geometry.attributes.boneIndices,'only folded flower should remain');
      // The disk faces out and the green calyx sits on the character side.
      const core = [];
      for (let i=0;i<pos.count;i++) {
        if (Math.hypot(pos.getX(i),pos.getY(i))<0.55) core.push(pos.getZ(i));
      }
      assert(core.length && core.reduce((s,v)=>s+v,0)/core.length < -0.25);
      assert(new THREE.Vector3(0,0,1).transformDirection(local).z>0.85);
    }
  }
}
console.info('Fan and folded sunflower outlines with and without cape passed');
const savedColors = {[worn.body]:{0:{color:'粉',depth:24},2:{color:'#68A1fc',depth:63}}};
const roundTrip = cleanDyes(JSON.parse(JSON.stringify(savedColors)));
assert.deepEqual(roundTrip,savedColors);
assert.equal(dyeHex(roundTrip[worn.body][2].color),'#68A1fc');
for (const color of ['#12345','#ff0000ff','invalid','toString',null]) {
  assert.deepEqual(cleanDyes({[worn.body]:{0:{color,depth:24}}}),{});
}
const failures = [];
let count = 0, mounts = 0, dyeItems = 0;
const log = console.log;
console.log = () => {};
for (const slot of slots) {
  for (const item of slot.items) {
    try {
      await renderer.equip(slots,{...worn,prop:slot.key==='wing' ? staff : undefined,[slot.key]:item.name});
      controller.update(3,1/60);
      const mesh = renderer.group.getObjectByName(slot.key);
      assert(mesh?.geometry.attributes.position.count > 0);
      assert(mesh.matrix.elements.every(Number.isFinite));
      if (['body','hat','horn','wing'].includes(slot.key)) {
        const ids = renderer.zonesFor(item.name);
        assert(ids.length>=2 && ids.length<=8, 'not enough dye zones');
        const [a,b] = ids;
        const colors = mesh.material.uniforms.uDyes.value;
        renderer.setDyes({[item.name]:{[a]:{color:'粉',depth:24}}});
        assert.equal(colors[a].w,0.24);
        assert(colors.every((c,i)=>i===a || c.w===0),'paint escaped selected zone');
        const first = colors[a].clone();
        renderer.setDyes({[item.name]:{[a]:{color:'粉',depth:24},[b]:{color:'青',depth:34}}});
        assert(colors[a].equals(first) && colors[b].w===0.34);
        const custom = {color:'#68A1fc',depth:63};
        renderer.setDyes({[item.name]:{[a]:{color:'粉',depth:24},[b]:custom}});
        const expected = new THREE.Color(custom.color).multiplyScalar(0.63);
        assert(colors[a].equals(first) && colors[b].equals(new THREE.Vector4(expected.r,expected.g,expected.b,0.63)));
        renderer.setDyes({});
        assert(colors.every(c=>c.w===0),'dye reset failed');
        dyeItems++;
      }
      if (slot.key==='wing') {
        const v = shaft();
        assert(Math.abs(v.x)<0.35 && Math.abs(v.y-9.4)<1.5 && v.z>0.3 && v.z<3.5);
      }
      if (slot.key==='prop' && item.name!=='CharSkyKid_Prop_AP27Projector') {
        assert.equal(mesh.matrixAutoUpdate,false);
        const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(chestSpace(mesh));
        assert(Math.abs(center.x)<2 && Math.abs(center.y-9.4)<3 && center.z>0.5 && center.z<6);
        if (['Prop_Backpack','Prop_BackpackFabric'].includes(item.mesh)) {
          assert(Math.abs(mesh.matrix.getMaxScaleOnAxis()-1)<0.01);
        }
        mounts++;
      }
      count++;
    } catch (e) { failures.push([item.name,e.message]); }
  }
}
console.log = log;
console.info(dyeItems,'items checked for independent dye zones and reset');
console.info(mounts,'rigid back mounts checked');
console.info(count,'items loaded, failures:',failures.length,failures.slice(0,8));
assert.equal(failures.length,0);
