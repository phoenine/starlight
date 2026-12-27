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
