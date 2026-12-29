import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { build } from 'vite';

// Bundle only the pure movement/model-config code so this runs without a DOM or WebGL.
const code = `
  import * as THREE from 'three';
  import { CharacterController } from './src/character/CharacterController';
  import { getStoneFurnitureObstacles } from './src/scenes/StoneFurniture';
  import { getKenneyDecorObstacles } from './src/scenes/KenneyDecor';
  import { getExtraDecorObstacles } from './src/scenes/ExtraDecor';
  export { THREE, CharacterController, getStoneFurnitureObstacles, getKenneyDecorObstacles, getExtraDecorObstacles };
`;
const [bundle] = await build({
  configFile: false,
  logLevel: 'error',
  plugins: [{
    name: 'scene-bounds-test-entry',
    resolveId(id) { if (id.endsWith('entry')) return resolve('scene-bounds-entry.ts').replaceAll('\\', '/'); },
    load(id) { if (id.endsWith('scene-bounds-entry.ts')) return code; },
  }],
  build: { write: false, lib: { entry: 'entry', formats: ['es'], fileName: 'test' }, minify: false },
});
const load = (source) => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const {
  THREE, CharacterController, getStoneFurnitureObstacles, getKenneyDecorObstacles, getExtraDecorObstacles,
} = await load(bundle.output[0].code);

const motion = {
  matrices: {},
  movement: { select() {} },
  local: { stop() {}, active: false, frame: 0 },
  play() {}, update() {}, cancelDress() {}, dress() {}, setEmoteRate() {},
};
const renderer = { group: new THREE.Group(), update() {} };
const character = new CharacterController(renderer, motion);
const update = (seconds, direction) => {
  const frames = Math.round(seconds * 60);
  const step = new THREE.Vector3(...direction).normalize();
  for (let i = 0; i < frames; i++) character.update(i / 60, 1 / 60, step);
};

// Read the radii from the actual realm definitions so this check tracks future edits.
const sceneSource = readFileSync(resolve('src/scenes/SceneManager.ts'), 'utf8');
const radii = [...sceneSource.matchAll(/walkableRadius:\s*([0-9.]+)/g)].map((match) => Number(match[1]));
const realms = ['home', 'prairie', 'forest', 'valley', 'vault'];
assert.equal(radii.length, 5);
const oldRadii = [9.2, 3.6, 4.8, 6.2, 4.5];
for (const [index, realm] of realms.entries()) {
  const radius = radii[index];
  assert.ok(radius > oldRadii[index] * 1.8, `${realm} should be substantially larger`);
  character.setArenaRadius(radius);
  character.setObstacles([]);
  character.resetPosition();
  character.update(0, 1 / 60, undefined); // clear the previous realm's boundary-contact frame flag
  let elapsed = 0;
  while (elapsed < 30 && !character.isAtBoundary) {
    update(1 / 60, [0, 0, -1]);
    elapsed += 1 / 60;
  }
  const dist = Math.hypot(character.root.position.x, character.root.position.z);
  assert.ok(character.isAtBoundary, `${realm} should reach a real outer rim`);
  assert.ok(Math.abs(dist - radius) < 0.002, `${realm} should stop at ${radius}, got ${dist}`);
  console.info(`${realm}: radius ${oldRadii[index]} -> ${radius} m, stopped at ${dist.toFixed(3)} m`);
}

// Three seconds of brisk walking from the Prairie spawn must cross the old 3.6 m wall.
const prairieRadius = radii[1];
const prairieObstacles = [
  ...getStoneFurnitureObstacles('prairie'),
  ...getKenneyDecorObstacles('prairie'),
  ...getExtraDecorObstacles('prairie'),
];
character.setArenaRadius(prairieRadius);
character.setObstacles(prairieObstacles);
character.resetPosition(0, 0.55, 0);
const walkBefore = character.root.position.clone();
// Forward direction of the wide camera at the Prairie spawn (it is slightly offset by the sidebar).
const forward = [-0.1074, 0, -0.9942];
update(3, forward);
const walked = character.root.position.distanceTo(walkBefore);
assert.ok(walked > 4.5, `expected to cross old 3.6 m wall in 3 s, walked ${walked}`);
assert.ok(!character.isAtBoundary, '3 seconds of walking must not hit the new Prairie rim yet');
console.info(`prairie walk test: ${walked.toFixed(2)} m in 3 s (old limit 3.6 m, new ${prairieRadius} m)`);

// A circle collider stops the body at radius + body radius, and can slide when approached at an angle.
character.setArenaRadius(20);
character.setObstacles([{ x: 0, z: -2, radius: 1 }]);
character.resetPosition();
update(4, [0, 0, -1]);
assert.ok(Math.abs(character.root.position.z - (-2 + 1 + 0.28)) < 0.01, 'table collision distance');
assert.ok(!character.isAtBoundary, 'furniture contact must not trigger the outer-rim hint');
character.resetPosition(-3, 0, 0);
update(0.8, [0, 0, -1]);
assert.ok(character.root.position.x < -2.99, 'tangential slide should not get stuck on the collider');
console.info('round furniture collider: stop and tangential slide verified');

// A character can jump onto the real tables, stand still and walk off.
// Releasing the movement key just past the support margin must not leave
// the character embedded in the wider side collider on landing.
for (const realm of ['prairie', 'vault']) {
  const stone = getStoneFurnitureObstacles(realm);
  const table = stone.find((obstacle) => obstacle.radius === 1);
  assert.ok(table?.topY, realm + ' stone table');
  const obstacles = [
    ...stone,
    ...getKenneyDecorObstacles(realm),
    ...getExtraDecorObstacles(realm),
  ];
  for (const height of [0.72, 1, 1.24]) {
    for (const fps of [30, 60, 120]) {
      const label = realm + ' table ' + height + ' @ ' + fps + ' FPS';
      const flyer = new CharacterController({ group: new THREE.Group(), update() {} }, motion);
      flyer.setArenaRadius(radii[realms.indexOf(realm)]);
      flyer.setObstacles(obstacles);
      flyer.applyState({ height, stance: 'relaxed', gait: 'walk-brisk' });
      flyer.resetPosition(table.x - table.radius - 0.29, table.z);
      let t = 0;
      const tick = (dir) => flyer.update(++t / fps, 1 / fps, dir);
      const forward = new THREE.Vector3(1, 0, 0);
      const back = new THREE.Vector3(-1, 0, 0);
      const distance = () => Math.hypot(flyer.root.position.x - table.x, flyer.root.position.z - table.z);
      // Let the selected height settle before applying the same jump input.
      for (let i = 0; i < 2 * fps; i++) tick();
      flyer.triggerJump();
      let landed = false;
      for (let i = 0; i < fps; i++) {
        tick(forward);
        if (flyer.root.position.y === table.topY && flyer.getGroundHeight() === table.topY) {
          landed = true;
          break;
        }
      }
      assert.ok(landed, label + ' lands on top');
      const onTable = flyer.root.position.clone();
      for (let i = 0; i < fps / 2; i++) tick();
      assert.ok(flyer.root.position.distanceTo(onTable) < 1e-8, label + ' stays on top');
      // Walk just past the support edge, then stop before falling clear of the side collider.
      let frames = 0;
      while (distance() <= table.radius + 0.12 + 1e-8 && frames++ < 3 * fps) tick(back);
      assert.ok(distance() > table.radius + 0.12 && distance() < table.radius + 0.28,
        label + ' released inside body clearance band');
      for (let i = 0; i < fps; i++) {
        tick();
        if (flyer.root.position.y < table.topY - 0.08) {
          assert.ok(distance() >= table.radius + 0.28 - 1e-5,
            label + ' falling foot intersects side collider at ' + distance().toFixed(5) + ' m');
        }
      }
      assert.equal(flyer.root.position.y, 0, label + ' lands on floor');
      assert.equal(flyer.getGroundHeight(), 0, label + ' ground height resets');
    }
  }
}
console.info('real realm tables: land, stay and release-at-edge walk-off across 18 height/FPS cases');

// An oriented rectangular furniture top uses the same edge margin and side
// clearance. Test the side resolver with no movement while falling from it.
{
  const rotY = Math.PI / 5;
  const axis = new THREE.Vector3(Math.cos(rotY), 0, -Math.sin(rotY));
  const box = { x: 0, z: 0, radius: 1, topY: 0.78, halfW: 0.62, halfD: 0.45, rotY };
  const flyer = new CharacterController({ group: new THREE.Group(), update() {} }, motion);
  flyer.setArenaRadius(20);
  flyer.setObstacles([box]);
  flyer.applyState({ height: 1, stance: 'relaxed', gait: 'walk-brisk' });
  flyer.resetPosition(axis.x * 0.91, axis.z * 0.91);
  const tick = (dir) => flyer.update(0, 1 / 60, dir);
  const along = () => flyer.root.position.dot(axis);
  flyer.triggerJump();
  for (let i = 0; i < 60 && flyer.root.position.y !== box.topY; i++) tick(axis.clone().negate());
  assert.equal(flyer.root.position.y, box.topY, 'rotated box landing');
  for (let i = 0; i < 30; i++) tick();
  for (let i = 0; i < 180 && along() <= box.halfW + 0.12 + 1e-8; i++) tick(axis);
  assert.ok(along() > box.halfW + 0.12 && along() < box.halfW + 0.28, 'rotated box release band');
  for (let i = 0; i < 60; i++) {
    tick();
    if (flyer.root.position.y < box.topY - 0.08) {
      assert.ok(along() >= box.halfW + 0.28 - 1e-5, 'rotated box side penetration');
    }
  }
  assert.equal(flyer.root.position.y, 0, 'rotated box walk-off lands on floor');
}
console.info('oriented box top: release-at-edge walk-off');

// No furniture/shrine collider may cover either initial spawn.
for (const [index, realm] of realms.entries()) {
  const obstacles = [
    ...getStoneFurnitureObstacles(realm),
    ...getKenneyDecorObstacles(realm),
    ...getExtraDecorObstacles(realm),
  ];
  for (const obstacle of obstacles) {
    assert.ok(Math.hypot(obstacle.x, obstacle.z) < radii[index], `${realm} obstacle should be inside the arena`);
    for (const [sx, sz] of [[0, 0], [0, 0.55]]) {
      assert.ok(
        Math.hypot(obstacle.x - sx, obstacle.z - sz) > obstacle.radius + 0.28 + 0.1,
        `${realm} obstacle ${JSON.stringify(obstacle)} overlaps spawn (${sx}, ${sz})`
      );
    }
  }
  console.info(`${realm}: ${obstacles.length} collision footprints, spawn clearance OK`);
}

// Kenney Fantasy Town GLBs reference a sibling palette atlas by relative URI.
// Catch a forgotten texture copy before it silently turns the furniture grey.
for (const folder of ['nature', 'props']) {
  for (const name of readdirSync(resolve('public/models', folder)).filter((file) => file.endsWith('.glb'))) {
    const file = resolve('public/models', folder, name);
    const bytes = readFileSync(file);
    const jsonLength = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
    for (const image of gltf.images ?? []) {
      if (!image.uri || image.uri.startsWith('data:')) continue;
      const texture = resolve(dirname(file), decodeURIComponent(image.uri));
      assert.ok(existsSync(texture), `${name} is missing its external texture: ${image.uri}`);
    }
  }
}
console.info('external GLB texture references: all present');
console.info('scene bounds and collision checks passed');
