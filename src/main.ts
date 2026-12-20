import * as THREE from 'three';
import './styles/main.css';
import { SkyEngine } from './core/SkyEngine';
import { SkyCharacter } from './character/SkyCharacter';
import { SceneManager } from './scenes/SceneManager';
import { WardrobeUI } from './ui/WardrobeUI';
import { DEFAULT_STATE } from './data/catalog';
import { WardrobeState } from './types/wardrobe';

function bootstrap(): void {
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const engine = new SkyEngine(canvasContainer);
  const sceneManager = new SceneManager(engine.scene);
  const character = new SkyCharacter();
  engine.scene.add(character.root);

  let currentState: WardrobeState = structuredClone(DEFAULT_STATE);

  // Initialize character, scene & Sky IBL environment lighting
  character.applyState(currentState, false);
  sceneManager.setScene(currentState.scene);
  const initEnv = sceneManager.getEnvironmentColors(currentState.scene);
  engine.updateEnvironment(initEnv.zenith, initEnv.horizon, initEnv.ground);
  engine.focusCamera('full', currentState.height, character.root.position);

  // Starlight dust puff on jump takeoff & landing
  character.onJumpDust = (pos) => {
    engine.triggerSparkleBurst(currentState.dyes.lightAccent, pos.y + 0.18, pos.x, pos.z);
  };

  // Keyboard controls for WASD / Arrow walking & Spacebar jumping
  const keys = new Set<string>();
  const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

  window.addEventListener('keydown', (e) => {
    if (isTyping(e.target)) return;
    const code = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      keys.add(code);
    }
    if (code === 'Space') {
      e.preventDefault();
      character.triggerJump();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => keys.clear());

  // Bind UI
  new WardrobeUI(uiRoot, currentState, {
    onStateChange: (next, options) => {
      const sceneChanged = next.scene !== currentState.scene;
      currentState = next;
      character.applyState(next, options?.sparkle ?? false);
      if (sceneChanged) {
        sceneManager.setScene(next.scene);
        const env = sceneManager.getEnvironmentColors(next.scene);
        engine.updateEnvironment(env.zenith, env.horizon, env.ground);
      }
      if (options?.sparkle) {
        const p = character.root.position;
        engine.triggerSparkleBurst(next.dyes.lightAccent, p.y + 1.05 * next.height, p.x, p.z);
      }
      if (options?.focus) {
        engine.focusCamera(options.focus, next.height, character.root.position);
      }
    },
    onCameraFocus: (focus) => {
      engine.focusCamera(focus, currentState.height, character.root.position);
    },
    onBloomChange: (strength) => {
      engine.setBloomStrength(strength);
    },
    onPhotoModeChange: (enabled) => {
      engine.setPhotoMode(enabled);
    },
    onImportLocalGlb: (file) => {
      const blobUrl = URL.createObjectURL(file);
      currentState = { ...currentState, avatar: 'sculpted-traveler' };
      void character.loadSculptedGlb(blobUrl, true).then(() => {
        character.applyState(currentState, true);
        const p = character.root.position;
        engine.triggerSparkleBurst(currentState.dyes.lightAccent, p.y + 1.05 * currentState.height, p.x, p.z);
      });
    },
    onJump: () => {
      character.triggerJump();
    },
    onResetPosition: () => {
      character.resetPosition();
      engine.focusCamera('full', currentState.height, character.root.position);
    },
    onSnapshot: () => engine.captureSnapshot(),
  });

  // Reusable scratch vectors for camera-relative WASD direction
  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  // Main render & animation tick
  engine.onUpdate((elapsed, delta) => {
    // Compute camera-relative movement vector on XZ plane
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const str = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

    moveDir.set(0, 0, 0);
    if (fwd !== 0 || str !== 0) {
      engine.camera.getWorldDirection(camForward);
      camForward.y = 0;
      if (camForward.lengthSq() > 1e-5) camForward.normalize();
      camRight.crossVectors(camForward, upAxis).normalize();
      moveDir.addScaledVector(camForward, fwd).addScaledVector(camRight, str);
      if (moveDir.lengthSq() > 1e-5) moveDir.normalize();
    }

    const disp = character.update(elapsed, delta, moveDir);
    engine.followDisplacement(disp);
    sceneManager.updateContactShadow(character.root.position);
    sceneManager.update(elapsed, delta);
  });

  engine.start();
}

bootstrap();
