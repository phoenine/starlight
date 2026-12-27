import * as THREE from 'three';
import './styles/main.css';
import { SkyEngine } from './core/SkyEngine';
import { loadGait } from './data/gaitPreference';
import { CharacterController } from './character/CharacterController';
import { loadMotion } from './character/MotionRig';
import { loadWardrobe, type Look } from './wardrobe/LocalWardrobe';
import { PortalTargetInfo, SceneManager } from './scenes/SceneManager';
import { cleanDyes, type Dyes } from './wardrobe/Dyes';
import { WardrobeUI } from './ui/WardrobeUI';
import { LocalMotionPanel } from './ui/LocalMotionPanel';
import { NestManager } from './nest/NestManager';
import { PlacedPropManager } from './scenes/PlacedPropManager';
import { displayName } from './wardrobe/displayName';
async function bootstrap() {
  const wardrobe = await loadWardrobe();
  const { renderer, slots, worn } = wardrobe;
  const [motion] = await Promise.all([loadMotion(wardrobe.rig,wardrobe.loadPack), renderer.equip(slots, worn)]);
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const engine = new SkyEngine(canvasContainer);
  const sceneManager = new SceneManager(engine.scene, wardrobe.lights);
  const nestManager = new NestManager(
    sceneManager.nestRoom,
    engine.gltfLoader,
    engine.camera,
    engine.renderer.domElement
  );
  const placedPropManager = new PlacedPropManager(engine.scene, engine.gltfLoader);
  sceneManager.setNestProviders(
    () => nestManager.getObstacles(),
    () => nestManager.getSeats()
  );
  sceneManager.setPlacedPropProviders(
    () => placedPropManager.getObstacles(),
    () => placedPropManager.getSeats()
  );
  const character = new CharacterController(renderer, motion);
  engine.scene.add(character.root);

  const dyeKey = 'guangyu_item_dyes_v1';
  let dyes: Dyes = {};
  try { dyes = cleanDyes(JSON.parse(localStorage.getItem(dyeKey) ?? '{}')); }
  catch { /* The wardrobe can also run without browser storage. */ }
  renderer.setDyes(dyes);
  let currentState: Look = { height: 1, scene: 'home', stance: 'relaxed', gait: loadGait(), worn, dyes };
  let applied = worn;
  const sparkle = '#ffe7a6';

  // Initialize character, scene & Sky IBL environment lighting
  character.applyState(currentState);
  sceneManager.setScene(currentState.scene);
  character.setArenaRadius(sceneManager.getWalkableRadius(currentState.scene));
  character.setArenaBounds(sceneManager.getWalkableBounds(currentState.scene));
  character.setObstacles(sceneManager.getSceneObstacles(currentState.scene));
  const initEnv = sceneManager.getEnvironmentColors(currentState.scene);
  engine.updateEnvironment(initEnv.zenith, initEnv.horizon, initEnv.ground);
  engine.focusCamera('full', currentState.height, character.root.position);

  // Starlight dust puff on jump takeoff & landing
  character.onJumpDust = (pos) => {
    engine.triggerSparkleBurst(sparkle, pos.y + 0.18, pos.x, pos.z);
  };

  // Keyboard controls for WASD / Arrow walking & Spacebar jumping
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (nestManager.isEditMode()) return;
    const target = e.target;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement ||
        (target instanceof HTMLInputElement && (!target.closest('.local-motion') ||
          e.code.startsWith('Arrow') || (target.type === 'checkbox' && e.code === 'Space')))) return;
    const code = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      keys.add(code);
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      character.setSprintHeld(true);
    }
    if (code === 'Space' && !e.repeat) {
      e.preventDefault();
      character.triggerJump();
    }
    if (code === 'KeyE' && !e.repeat) {
      toggleSit();
    }
    if (code === 'KeyQ' && !e.repeat) {
      cyclePropAction();
    }
    if (code === 'KeyF' && !e.repeat) {
      void togglePropPlace();
    }
    if (code === 'KeyR' && !e.repeat) {
      triggerPropSparkle();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      character.setSprintHeld(false);
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    character.setSprintHeld(false);
  });

  // Bind UI
  const ui = new WardrobeUI(uiRoot, currentState, slots, {
    localPanel: new LocalMotionPanel(motion.local, wardrobe.loadPack, () => {
      character.playEmote('none');
      motion.cancelDress();
    }),
    nestManager,
    onNestEditChange: (editing) => {
      keys.clear();
      character.setSprintHeld(false);
      if (editing) {
        character.standUp(false);
        engine.focusNestEdit(true);
      } else {
        engine.focusCamera('full', currentState.height, character.root.position);
      }
    },
    onStateChange: (next, options) => {
      const sceneChanged = next.scene !== currentState.scene;
      const changed = slots.filter(s => next.worn[s.key] !== currentState.worn[s.key]);
      const dressSlot = options?.dressSlot ?? changed[0]?.key;
      if (changed.length || options?.dressSlot) {
        void renderer.equip(slots, next.worn).then(ok => {
          if (ok) {
            applied = next.worn;
            ui.refreshDyes();
            if (dressSlot) character.dress(dressSlot);
            syncPropControls();
          }
        }).catch(error => {
          console.error(error);
          currentState = { ...currentState, worn: applied };
          ui.restoreOutfit(applied);
        });
      }
      currentState = next;
      character.applyState(next);
      if (sceneChanged) {
        if (next.scene !== 'nest' && nestManager.isEditMode()) {
          nestManager.setEditMode(false);
        }
        placedPropManager.clearAll();
        if (renderer.getPropMode() === 'ground') {
          void renderer.setPropMode('back').then(() => syncPropControls());
        }
        sceneManager.setScene(next.scene);
        character.setArenaRadius(sceneManager.getWalkableRadius(next.scene));
        character.setArenaBounds(sceneManager.getWalkableBounds(next.scene));
        character.setObstacles(sceneManager.getSceneObstacles(next.scene));
        character.resetPosition(0, next.scene === 'nest' ? 1.05 : 0, 0);
        syncPropControls();
        const env = sceneManager.getEnvironmentColors(next.scene);
        engine.updateEnvironment(env.zenith, env.horizon, env.ground);
      }
      if (options?.sparkle) {
        const p = character.root.position;
        engine.triggerSparkleBurst(sparkle, p.y + 1.05 * next.height, p.x, p.z);
      }
      if (options?.focus || sceneChanged) {
        const defaultFocus = next.scene === 'nest' ? 'full' : 'wide';
        engine.focusCamera(options?.focus ?? defaultFocus, next.height, character.root.position);
      }
    },
    zonesFor: name => renderer.zonesFor(name),
    onDyes: next => {
      currentState.dyes = next;
      renderer.setDyes(next);
      try { localStorage.setItem(dyeKey,JSON.stringify(next)); }
      catch { /* Keep the live preview if storage is unavailable. */ }
    },
    onCameraFocus: (focus) => {
      engine.focusCamera(focus, currentState.height, character.root.position);
    },
    onLightChange: mode => {
      sceneManager.setLighting(mode);
      const env = sceneManager.getEnvironmentColors(currentState.scene);
      engine.updateEnvironment(env.zenith, env.horizon, env.ground);
    },
    onExposureChange: value => { engine.renderer.toneMappingExposure = value; },
    onBloomChange: (strength) => {
      engine.setBloomStrength(strength);
    },
    onPhotoModeChange: (enabled) => {
      engine.setPhotoMode(enabled);
    },
    onPlayEmote: (emote) => {
      character.playEmote(emote);
    },
    onEmoteRateChange: (rate) => {
      character.setEmoteRate(rate);
    },
    onJump: () => {
      character.triggerJump();
    },
    onSitToggle: () => {
      toggleSit();
    },
    onPropHoldToggle: () => {
      void togglePropHold();
    },
    onPropPlaceToggle: () => {
      void togglePropPlace();
    },
    onPropSparkle: () => {
      triggerPropSparkle();
    },
    onPropClearAll: () => {
      clearAllPlacedProps();
    },
    onResetPosition: () => {
      character.resetPosition(0, currentState.scene === 'nest' ? 1.05 : 0, 0);
      engine.focusCamera('full', currentState.height, character.root.position);
    },
    onSnapshot: () => engine.captureSnapshot(),
  });

  nestManager.onLayoutChange = () => {
    if (currentState.scene === 'nest') {
      character.setObstacles(sceneManager.getSceneObstacles('nest'));
    }
  };
  nestManager.onEditorChange = (snapshot) => {
    ui.syncNestEditor(snapshot);
  };
  nestManager.onSparkle = (x, y, z) => {
    engine.triggerSparkleBurst(sparkle, y, x, z);
  };
  nestManager.onToast = (msg) => {
    ui.showToast(msg);
  };

  // A tap selects a dye region. Orbit drags, pinches and clicks on controls do not.
  const canvas = engine.renderer.domElement;
  let tap: PointerEvent | undefined;
  canvas.addEventListener('pointerdown', e => { tap = e.isPrimary && e.button===0 ? e : undefined; });
  canvas.addEventListener('pointermove', e => {
    if (tap && Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)>5) tap = undefined;
  });
  canvas.addEventListener('pointercancel', () => { tap = undefined; });
  canvas.addEventListener('pointerup', e => {
    if (tap?.pointerId!==e.pointerId) return;
    tap = undefined;
    if (nestManager.isEditMode()) return;
    ui.selectDyeZoneAt(id => renderer.pickDyeZone(engine.renderer,engine.camera,id,e.clientX,e.clientY));
  });

  character.onEmoteChange = (emote) => {
    ui.setActiveEmote(emote);
  };

  // Reusable scratch vectors for camera-relative WASD direction
  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  // Portal walk-through teleport state & seat interaction helper
  let isTeleporting = false;
  let portalCooldown = 0;

  const syncPropControls = (): void => {
    const info = renderer.getEquippedPropInfo();
    if (!info) {
      ui.setPropControls({
        hasProp: false,
        label: '',
        mode: 'back',
        canHold: false,
        canPlace: false,
        hasSparkleBurst: false,
        sittable: false,
        placedCount: placedPropManager.count,
        currentIsPlaced: false,
      });
      return;
    }
    const label = displayName(info.item).title;
    ui.setPropControls({
      hasProp: true,
      label,
      mode: info.mode,
      canHold: info.spec.canHold,
      canPlace: info.spec.canPlace,
      hasSparkleBurst: !!info.spec.hasSparkleBurst,
      sittable: info.spec.sittable,
      placedCount: placedPropManager.count,
      currentIsPlaced: placedPropManager.hasItem(info.item.name),
    });
  };

  const cyclePropAction = (): void => {
    if (isTeleporting || nestManager.isEditMode() || propActionBusy) return;
    const info = renderer.getEquippedPropInfo();
    if (!info) {
      if (placedPropManager.count > 0) clearAllPlacedProps();
      return;
    }
    if (placedPropManager.hasItem(info.item.name)) {
      // On ground -> stow back onto back
      togglePropPlace();
    } else if (info.mode === 'hand') {
      // In hand -> place onto ground
      togglePropPlace();
    } else if (info.spec.canHold) {
      // On back -> draw into hand
      togglePropHold();
    } else {
      // Non-handheld (chair/table/backpack) -> place directly onto ground
      togglePropPlace();
    }
  };

  let propActionBusy = false;

  const togglePropHold = (): void => {
    if (isTeleporting || nestManager.isEditMode() || propActionBusy) return;
    const info = renderer.getEquippedPropInfo();
    if (!info) return;
    const label = displayName(info.item).title;
    if (!info.spec.canHold) {
      ui.showToast(`「${label}」更适合放到地上使用（按 F 键摆放）`);
      return;
    }
    propActionBusy = true;
    const isStowing = info.mode === 'hand';
    character.playPropTransition(isStowing ? 'stow' : 'draw', () => {
      void (async () => {
        try {
          if (isStowing) {
            await renderer.setPropMode('back');
            ui.showToast(`已将「${label}」收至背上`);
          } else {
            if (placedPropManager.removeByItemName(info.item.name)) {
              character.setObstacles(sceneManager.getSceneObstacles(currentState.scene));
            }
            await renderer.setPropMode('hand');
            const p = character.root.position;
            engine.triggerSparkleBurst(info.spec.glowColor ?? sparkle, p.y + 1.0 * currentState.height, p.x, p.z);
            const verb = info.spec.kind === 'umbrella' ? '撑起' : info.spec.kind === 'lantern' ? '提亮' : '拿出';
            ui.showToast(`已${verb}「${label}」✦`);
          }
          syncPropControls();
        } finally {
          propActionBusy = false;
        }
      })();
    });
  };

  const togglePropPlace = (): void => {
    if (isTeleporting || nestManager.isEditMode() || propActionBusy) return;
    const info = renderer.getEquippedPropInfo();
    if (!info) {
      if (placedPropManager.count > 0) clearAllPlacedProps();
      return;
    }
    const label = displayName(info.item).title;
    const alreadyPlaced = placedPropManager.hasItem(info.item.name);
    propActionBusy = true;

    character.playPropTransition(alreadyPlaced ? 'pickup' : 'place', () => {
      void (async () => {
        try {
          if (alreadyPlaced) {
            if (character.isSitting()) character.standUp(false);
            placedPropManager.removeByItemName(info.item.name);
            await renderer.setPropMode('back');
            character.setObstacles(sceneManager.getSceneObstacles(currentState.scene));
            ui.showToast(`已收回「${label}」至背上`);
            syncPropControls();
            return;
          }
          const yaw = character.getFacingYaw();
          const placeDist = info.spec.kind === 'table' || info.spec.kind === 'tent' ? 1.85 : 1.3;
          let px = character.root.position.x + Math.sin(yaw) * placeDist;
          let pz = character.root.position.z + Math.cos(yaw) * placeDist;
          const bounds = sceneManager.getWalkableBounds(currentState.scene);
          if (bounds) {
            px = THREE.MathUtils.clamp(px, bounds.minX + 0.55, bounds.maxX - 0.55);
            pz = THREE.MathUtils.clamp(pz, bounds.minZ + 0.55, bounds.maxZ - 0.55);
          } else {
            const maxR = Math.max(1.5, sceneManager.getWalkableRadius(currentState.scene) - 0.75);
            const r = Math.hypot(px, pz);
            if (r > maxR) {
              px *= maxR / r;
              pz *= maxR / r;
            }
          }
          const py = character.getGroundHeight();
          const sourceMesh =
            info.spec.fallbackGlb || info.spec.deployedModel
              ? undefined
              : (await renderer.buildPropMeshForGround()) ?? undefined;
          const placed = await placedPropManager.place({
            itemName: info.item.name,
            label,
            spec: info.spec,
            sourceMesh,
            worldX: px,
            worldY: py,
            worldZ: pz,
            facingYaw: yaw,
          });
          if (!placed) {
            ui.showToast(`无法摆放「${label}」`);
            return;
          }
          await renderer.setPropMode('ground');
          character.setObstacles(sceneManager.getSceneObstacles(currentState.scene));
          engine.triggerSparkleBurst(info.spec.glowColor ?? sparkle, py + 0.5, px, pz);
          if (info.spec.sittable) {
            ui.showToast(`已展开摆放「${label}」· 靠近按 E 键可坐下/小憩 ✦`);
          } else if (info.spec.deployedModel || info.spec.fallbackGlb) {
            ui.showToast(`已从背包展开「${label}」放到地上 ✦`);
          } else if (info.spec.isBackpackProxy) {
            ui.showToast(`已将「${label}」收纳包放在地上`);
          } else {
            ui.showToast(`已将「${label}」放到地上 ✦`);
          }
          syncPropControls();
        } finally {
          propActionBusy = false;
        }
      })();
    });
  };

  const triggerPropSparkle = (): void => {
    const info = renderer.getEquippedPropInfo();
    if (!info || info.mode !== 'hand' || !info.spec.hasSparkleBurst) return;
    const p = character.root.position;
    const yaw = character.getFacingYaw();
    const colors = ['#ffe49e', '#ff9ec7', '#9be4ff', '#c9a6ff'];
    const burstColor = colors[Math.floor(Math.random() * colors.length)];
    engine.triggerSparkleBurst(
      burstColor,
      p.y + 2.35 * currentState.height,
      p.x + Math.sin(yaw) * 0.65,
      p.z + Math.cos(yaw) * 0.65
    );
  };

  const clearAllPlacedProps = (): void => {
    if (character.isSitting()) character.standUp(false);
    placedPropManager.clearAll();
    if (renderer.getPropMode() === 'ground') {
      void renderer.setPropMode('back').then(() => syncPropControls());
    }
    character.setObstacles(sceneManager.getSceneObstacles(currentState.scene));
    ui.showToast('已收起场景中摆放的道具');
    syncPropControls();
  };

  syncPropControls();

  const toggleCandleCluster = (candleId: string, targetPos: THREE.Vector3): void => {
    if (isTeleporting) return;
    const handPos = character.interactWithTarget(targetPos);
    const res = sceneManager.toggleCandle(
      currentState.scene,
      candleId,
      handPos,
      (burstPos) => {
        engine.triggerSparkleBurst('#ffe49e', burstPos.y, burstPos.x, burstPos.z);
      }
    );
    if (res) {
      ui.showToast(res.lit ? `已点亮「${res.label}」🕯️` : `已轻吹熄灭「${res.label}」`);
    }
  };

  const toggleSit = (): void => {
    if (isTeleporting) return;
    if (character.isSitting()) {
      character.standUp(false);
      return;
    }
    const candle = sceneManager.findNearestCandle(currentState.scene, character.root.position);
    const seat = sceneManager.findNearestSeat(currentState.scene, character.root.position);
    // Prioritize lighting unlit candles first; otherwise sit on nearby seat, or extinguish lit candle.
    if (candle && !candle.lit) {
      toggleCandleCluster(candle.id, candle.position);
      return;
    }
    if (seat) {
      character.sitOnSeat(seat);
      return;
    }
    if (candle) {
      toggleCandleCluster(candle.id, candle.position);
    }
  };

  const triggerPortalTeleport = (portal: PortalTargetInfo): void => {
    if (isTeleporting) return;
    isTeleporting = true;
    ui.setPortalHint(null);
    ui.setPortalFlash(true);

    const p0 = character.root.position;
    engine.triggerSparkleBurst(portal.color, p0.y + 1.0, p0.x, p0.z);

    window.setTimeout(() => {
      const targetScene = portal.targetScene;
      if (targetScene !== 'nest' && nestManager.isEditMode()) {
        nestManager.setEditMode(false);
      }
      placedPropManager.clearAll();
      if (renderer.getPropMode() === 'ground') {
        void renderer.setPropMode('back').then(() => syncPropControls());
      }
      currentState = { ...currentState, scene: targetScene };
      sceneManager.setScene(targetScene);
      character.setArenaRadius(sceneManager.getWalkableRadius(targetScene));
      character.setArenaBounds(sceneManager.getWalkableBounds(targetScene));
      character.setObstacles(sceneManager.getSceneObstacles(targetScene));
      // Spawn cleanly near center facing forward so you never immediately re-trigger the return portal
      character.resetPosition(0, targetScene === 'nest' ? 1.05 : 0.55, 0);
      syncPropControls();
      const env = sceneManager.getEnvironmentColors(targetScene);
      engine.updateEnvironment(env.zenith, env.horizon, env.ground);
      ui.setSceneExternal(targetScene, `穿过石门抵达「${portal.label}」✦`);
      engine.focusCamera('full', currentState.height, character.root.position);
      engine.triggerSparkleBurst(portal.color, 1.05 * currentState.height, 0, 0.55);

      window.setTimeout(() => {
        ui.setPortalFlash(false);
        portalCooldown = 1.6;
        isTeleporting = false;
      }, 140);
    }, 340);
  };

  // Main render & animation tick
  engine.onUpdate((elapsed, delta) => {
    if (portalCooldown > 0) {
      portalCooldown = Math.max(0, portalCooldown - delta);
    }

    // Compute camera-relative movement vector on XZ plane
    const editingNest = nestManager.isEditMode();
    const fwd = isTeleporting || editingNest
      ? 0
      : (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const str = isTeleporting || editingNest
      ? 0
      : (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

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
    sceneManager.updateContactShadow(character.root.position, character.getGroundHeight());
    sceneManager.updateNestCutaway(engine.camera.position, editingNest);
    sceneManager.update(elapsed, delta, character.root.position);
    placedPropManager.update(elapsed, delta);
    if (currentState.scene === 'nest') {
      nestManager.update(elapsed, delta);
    }
    sceneManager.lightCharacter(renderer, engine.camera);
    sceneManager.lightPlacedProps(placedPropManager, engine.camera);

    // Check walk-through stone portal proximity & nearby sittable/lieable furniture or candle clusters
    if (editingNest) {
      ui.setSeatState(false, false);
      ui.setPortalHint(null);
      return;
    }

    const { nearPortal, triggeredPortal } = sceneManager.evaluatePortals(character.root.position, delta);
    const nearSeat = character.isSitting()
      ? null
      : sceneManager.findNearestSeat(currentState.scene, character.root.position);
    const nearCandle = character.isSitting()
      ? null
      : sceneManager.findNearestCandle(currentState.scene, character.root.position);
    const activePosture = character.isSitting() ? character.getSeatedPosture() : nearSeat?.posture;
    ui.setSeatState(!!nearSeat, character.isSitting(), nearSeat?.label ?? character.getSeatedLabel(), activePosture);

    if (!isTeleporting && portalCooldown <= 0) {
      if (character.isSitting()) {
        const restVerb = character.getSeatedPosture() === 'lie' ? '小憩' : '休息';
        ui.setPortalHint(
          `✦ 正在「${character.getSeatedLabel() ?? '座位'}」${restVerb} · 按 E / Space 或方向键起身`,
          toggleSit
        );
      } else if (triggeredPortal) {
        triggerPortalTeleport(triggeredPortal);
      } else if (nearPortal) {
        ui.setPortalHint(`✦ 继续向前穿过石门，前往「${nearPortal.label}」`);
      } else if (nearCandle && !nearCandle.lit) {
        ui.setPortalHint(
          `✦ 按 E 键点亮「${nearCandle.label}」`,
          () => toggleCandleCluster(nearCandle.id, nearCandle.position)
        );
      } else if (nearSeat) {
        const verb = nearSeat.posture === 'lie' ? '躺上' : '坐上';
        ui.setPortalHint(`✦ 按 E 键${verb}「${nearSeat.label}」`, toggleSit);
      } else if (nearCandle && nearCandle.lit) {
        ui.setPortalHint(
          `✦ 按 E 键熄灭「${nearCandle.label}」`,
          () => toggleCandleCluster(nearCandle.id, nearCandle.position)
        );
      } else if (character.isAtBoundary) {
        ui.setPortalHint(sceneManager.getBoundaryHint(currentState.scene));
      } else {
        ui.setPortalHint(null);
      }
    }
  });

  engine.start();
}

bootstrap().catch(error => {
  console.error(error);
  const message = document.createElement('div');
  message.className = 'startup-error';
  message.textContent = '无法载入人物，请检查项目内的衣柜资源与动作文件，并通过网页服务器启动。' + String(error);
  document.body.append(message);
});
