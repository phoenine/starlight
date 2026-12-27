import { worldLight, realmTimes, type LightPreset, type Time, type LightingMode } from './Lighting';
import type { OutfitRenderer } from '../wardrobe/LocalWardrobe';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SceneId } from '../types/wardrobe';
import {
  createAirborneGlow,
  createGlowMaterial,
  createMirrorWaterMaterial,
  createSkyDome,
  createSkyMaterial,
  createStylizedCloudMaterial,
  createStylizedGrassMaterial,
  enhanceGlbSkyMaterial,
  SkyDomeUniforms,
} from '../shaders/skyShaders';
import { mountNatureScenery } from './NatureProps';
import {
  getStoneFurnitureObstacles,
  getStoneFurnitureSeats,
  mountStoneFurniture,
  PRAIRIE_GRASS_CLEARINGS,
  type SceneObstacle,
  type SceneSeat,
} from './StoneFurniture';
import {
  getKenneyDecorObstacles,
  getKenneyDecorSeats,
  mountKenneyDecor,
  mountWaterLilies,
  updateKenneyDecor,
} from './KenneyDecor';
import { getExtraDecorObstacles, getExtraDecorSeats, mountExtraDecor } from './ExtraDecor';
import type { ArenaBounds } from '../character/CharacterController';
import { buildNestRoom, NEST_WALK_BOUNDS, type NestRoomHandle } from '../nest/NestRoom';
import { createStylizedFlame, type FlameAnimator } from '../nest/FlameEffect';
import { getNestTextures } from '../nest/NestTextures';
import {
  buildSculptedCandleGroup,
  REALM_CANDLES,
  RealmCandleSystem,
  type CandleInteractInfo,
} from './CandleClusters';

interface RealmLightingConfig {
  zenith: string;
  mid: string;
  horizon: string;
  nadir: string;
  sunDir: [number, number, number];
  sunColor: string;
  sunSize: number;
  cloudColor: string;
  cloudOpacity: number;
  starIntensity: number;
  fogColor: string;
  fogDensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
}

const REALM_CONFIGS: Record<SceneId, RealmLightingConfig> = {
  home: {
    zenith: '#16204d',
    mid: '#4b477d',
    horizon: '#f2a179',
    nadir: '#192140',
    sunDir: [-0.28, 0.24, -0.92],
    sunColor: '#ffdfa8',
    sunSize: 0.048,
    cloudColor: '#ffd2b8',
    cloudOpacity: 0.45,
    starIntensity: 0.85,
    fogColor: '#4c466e',
    fogDensity: 0.015,
    keyColor: '#ffd8ad',
    keyIntensity: 1.35,
    keyPos: [3.2, 5.2, 4.0],
    fillColor: '#8ea8ff',
    fillIntensity: 0.52,
    hemiSky: '#98a6e8',
    hemiGround: '#433852',
    hemiIntensity: 0.58,
  },
  prairie: {
    zenith: '#3c8bd6',
    mid: '#7ec8eb',
    horizon: '#fff0cc',
    nadir: '#a4d9a0',
    sunDir: [0.35, 0.46, -0.82],
    sunColor: '#fff6d6',
    sunSize: 0.06,
    cloudColor: '#ffffff',
    cloudOpacity: 0.65,
    starIntensity: 0.0,
    fogColor: '#cde8f2',
    fogDensity: 0.012,
    keyColor: '#fff0cc',
    keyIntensity: 1.42,
    keyPos: [4.2, 6.8, 3.6],
    fillColor: '#96dcff',
    fillIntensity: 0.45,
    hemiSky: '#a8dcf2',
    hemiGround: '#598c58',
    hemiIntensity: 0.62,
  },
  forest: {
    zenith: '#0c1f2e',
    mid: '#1b4759',
    horizon: '#3c858c',
    nadir: '#0b1b24',
    sunDir: [0.15, 0.55, -0.82],
    sunColor: '#9cf5ea',
    sunSize: 0.032,
    cloudColor: '#569ca1',
    cloudOpacity: 0.32,
    starIntensity: 0.25,
    fogColor: '#1f4e5c',
    fogDensity: 0.025,
    keyColor: '#a8f2eb',
    keyIntensity: 1.25,
    keyPos: [2.5, 6.2, 3.8],
    fillColor: '#50c9c3',
    fillIntensity: 0.62,
    hemiSky: '#68c4c9',
    hemiGround: '#163038',
    hemiIntensity: 0.58,
  },
  valley: {
    zenith: '#4c2b5e',
    mid: '#c45b68',
    horizon: '#ffba6e',
    nadir: '#4a304d',
    sunDir: [-0.15, 0.16, -0.97],
    sunColor: '#ffe08a',
    sunSize: 0.085,
    cloudColor: '#ffc999',
    cloudOpacity: 0.52,
    starIntensity: 0.2,
    fogColor: '#b5676d',
    fogDensity: 0.014,
    keyColor: '#ffcb85',
    keyIntensity: 1.45,
    keyPos: [3.6, 4.5, 4.2],
    fillColor: '#d28dff',
    fillIntensity: 0.52,
    hemiSky: '#f0a884',
    hemiGround: '#594263',
    hemiIntensity: 0.58,
  },
  vault: {
    zenith: '#090b24',
    mid: '#181c4d',
    horizon: '#333170',
    nadir: '#07081a',
    sunDir: [0.0, 0.62, -0.78],
    sunColor: '#ffe7a3',
    sunSize: 0.035,
    cloudColor: '#484994',
    cloudOpacity: 0.2,
    starIntensity: 1.45,
    fogColor: '#151842',
    fogDensity: 0.017,
    keyColor: '#ffe4a8',
    keyIntensity: 1.35,
    keyPos: [2.8, 5.8, 4.0],
    fillColor: '#7d8eff',
    fillIntensity: 0.68,
    hemiSky: '#7d89e8',
    hemiGround: '#1b193d',
    hemiIntensity: 0.55,
  },
  nest: {
    zenith: '#252e5c',
    mid: '#6e5880',
    horizon: '#f7ba8c',
    nadir: '#2c253d',
    sunDir: [0.18, 0.3, -0.93],
    sunColor: '#ffe5b0',
    sunSize: 0.062,
    cloudColor: '#ffe0c4',
    cloudOpacity: 0.58,
    starIntensity: 0.35,
    fogColor: '#6d5872',
    fogDensity: 0.008,
    keyColor: '#ffe2b8',
    keyIntensity: 1.32,
    keyPos: [2.4, 5.4, -3.2],
    fillColor: '#ffd4a6',
    fillIntensity: 0.56,
    hemiSky: '#ffe3c4',
    hemiGround: '#6b5344',
    hemiIntensity: 0.68,
  },
};

export interface PortalTargetInfo {
  targetScene: SceneId;
  label: string;
  color: string;
}

interface PortalInstance extends PortalTargetInfo {
  position: THREE.Vector3;
  triggerRadius: number;
  curtainUniforms: {
    uTime: { value: number };
    uBoost: { value: number };
    uColor: { value: THREE.Color };
  };
  haloMesh: THREE.Mesh;
}

interface RealmInstance {
  group: THREE.Group;
  walkableRadius: number;
  portals: PortalInstance[];
  update: (elapsed: number, delta: number) => void;
}

export class SceneManager {
  private readonly scene: THREE.Scene;
  private readonly skyUniforms: SkyDomeUniforms;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly realms: Record<SceneId, RealmInstance>;
  private readonly candleSystems: Partial<Record<SceneId, RealmCandleSystem>> = {};
  public readonly nestRoom: NestRoomHandle;
  private nestObstaclesProvider?: () => SceneObstacle[];
  private nestSeatsProvider?: () => SceneSeat[];
  private placedObstaclesProvider?: () => SceneObstacle[];
  private placedSeatsProvider?: () => SceneSeat[];
  private readonly gltfLoader = new GLTFLoader();
  private readonly portalTemplatePromise: Promise<THREE.Group | null>;
  private activeId: SceneId = 'home';
  private targetConfig: RealmLightingConfig = REALM_CONFIGS.home;

  // Scratch vectors/colors for zero-alloc smooth interpolation
  private tmpColor = new THREE.Color();
  private tmpVec = new THREE.Vector3();

  private surfaceTint = new THREE.Color();
  private targetTint = new THREE.Color();
  private lightMode: LightingMode = 'auto';
  private keyTint = new THREE.Color();
  private fillTint = new THREE.Color();
  private skyTint = new THREE.Color();
  private contactShadow!: THREE.Mesh;

  constructor(scene: THREE.Scene, private presets: Record<Time,LightPreset>) {
    this.scene = scene;

    // 1. Atmospheric Sky Dome
    const dome = createSkyDome();
    this.skyUniforms = dome.uniforms;
    scene.add(dome.mesh);

    // 2. Sculpted 3-Point Sky Lighting
    this.hemiLight = new THREE.HemisphereLight('#98a6e8', '#433852', 0.95);
    scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#ffd8ad', 1.9);
    this.keyLight.position.set(3.2, 5.2, 4.0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.camera.left = -4;
    this.keyLight.shadow.camera.right = 4;
    this.keyLight.shadow.camera.top = 4;
    this.keyLight.shadow.camera.bottom = -4;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.035;
    scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#8ea8ff', 0.95);
    this.fillLight.position.set(-4.2, 3.0, -3.5);
    scene.add(this.fillLight);

    // 3. Preload shared sculpted Sky Portal Arch GLB once for all realms
    this.portalTemplatePromise = this.gltfLoader
      .loadAsync('/models/landmark_home_portal.glb')
      .then((gltf) => {
        const template = gltf.scene;
        template.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            // Avoid shadow-map self-shadowing acne on distant decimated stone portals
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                enhanceGlbSkyMaterial(m as THREE.MeshStandardMaterial, '#f5b28b');
              }
            }
          }
        });
        return template;
      })
      .catch((err) => {
        console.warn('[SceneManager] Could not load landmark_home_portal.glb:', err);
        return null;
      });

    // 4. Build all Sky Realms + Indoor Nest Room
    this.nestRoom = buildNestRoom(this.surfaceTint);
    this.realms = {
      home: this.buildHomeRealm(),
      prairie: this.buildPrairieRealm(),
      forest: this.buildForestRealm(),
      valley: this.buildValleyRealm(),
      vault: this.buildVaultRealm(),
      nest: this.buildNestRealm(),
    };

    for (const [id, realm] of Object.entries(this.realms)) {
      realm.group.visible = id === this.activeId;
      scene.add(realm.group);
    }

    // Optional curated CC0 tree dressing. Loads asynchronously; the procedural
    // scenes above remain the instant fallback and the character stage is untouched.
    const forestFallback = this.realms.forest.group.getObjectByName('ForestFallbackTrunks');
    void mountNatureScenery(this.realms.forest.group, 'forest', this.gltfLoader).then((loaded) => {
      // The textured grove replaces the simple trunk silhouettes when available.
      if (loaded && forestFallback) forestFallback.visible = false;
    });
    void mountNatureScenery(this.realms.prairie.group, 'prairie', this.gltfLoader);
    for (const id of Object.keys(this.realms) as SceneId[]) {
      void mountStoneFurniture(this.realms[id].group, id, this.gltfLoader);
      void mountKenneyDecor(this.realms[id].group, id, this.gltfLoader);
      void mountExtraDecor(this.realms[id].group, id, this.gltfLoader);
      if (id !== 'nest') {
        this.candleSystems[id] = new RealmCandleSystem(this.realms[id].group, REALM_CANDLES[id]);
      }
    }
    void mountWaterLilies(this.realms.home.group, this.gltfLoader);

    // Soft radial ambient-occlusion contact shadow right under character's feet
    const contactCanvas = document.createElement('canvas');
    contactCanvas.width = 128;
    contactCanvas.height = 128;
    const ctx = contactCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(10, 12, 26, 0.52)');
    grad.addColorStop(0.55, 'rgba(10, 12, 26, 0.22)');
    grad.addColorStop(1, 'rgba(10, 12, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const contactTex = new THREE.CanvasTexture(contactCanvas);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
      })
    );
    this.contactShadow.rotation.x = -Math.PI * 0.5;
    this.contactShadow.position.y = 0.004;
    scene.add(this.contactShadow);

    this.setLighting('auto');
    this.surfaceTint.copy(this.targetTint);
    this.applyLightingImmediate(this.targetConfig);
  }

  public updateContactShadow(pos: THREE.Vector3, groundY = 0): void {
    this.contactShadow.position.x = pos.x;
    this.contactShadow.position.y = groundY + 0.005;
    this.contactShadow.position.z = pos.z;
    const heightAboveGround = Math.max(0, pos.y - groundY);
    const heightFade = Math.max(0.25, 1 - heightAboveGround * 0.48);
    this.contactShadow.scale.setScalar(heightFade);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = heightFade;
  }

  public getEnvironmentColors(id: SceneId): { zenith: string; horizon: string; ground: string } {
    const cfg = id === this.activeId ? this.targetConfig : REALM_CONFIGS[id];
    return {
      zenith: cfg.zenith,
      horizon: cfg.horizon,
      ground: cfg.hemiGround,
    };
  }

  public setScene(id: SceneId): void {
    if (this.activeId === id) return;
    this.realms[this.activeId].group.visible = false;
    this.activeId = id;
    this.realms[this.activeId].group.visible = true;
    this.setLighting(this.lightMode);
  }

  public setLighting(mode: LightingMode) {
    this.lightMode = mode;
    const base = REALM_CONFIGS[this.activeId];
    const time = mode === 'auto' ? realmTimes[this.activeId] : mode;
    const preset = this.presets[time];
    const light = worldLight(preset, time);
    this.targetTint.set(preset.dir).multiplyScalar(preset.dirInt * 0.48)
      .add(this.tmpColor.set(preset.ambient).multiplyScalar(preset.ambientInt)).addScalar(0.075);
    this.targetConfig = {
      ...base, ...light.config,
      zenith: light.sky(base.zenith), mid: light.sky(base.mid),
      horizon: light.horizon(base.horizon), nadir: light.sky(base.nadir),
      cloudColor: light.horizon(base.cloudColor),
      fogDensity: base.fogDensity * (preset.fog ? 1.3 : 1),
      starIntensity: light.night ? 1.4 : time === 'day' ? 0 : base.starIntensity,
    };
  }

  public lightCharacter(renderer: OutfitRenderer, camera: THREE.Camera) {
    // Shader normals are view-space. Convert the scene key light to that frame.
    this.tmpVec.copy(this.keyLight.position).negate().transformDirection(camera.matrixWorldInverse);
    this.keyTint.copy(this.keyLight.color).multiplyScalar(this.keyLight.intensity);
    this.fillTint.copy(this.fillLight.color).multiplyScalar(this.fillLight.intensity);
    this.skyTint.copy(this.hemiLight.color).multiplyScalar(this.hemiLight.intensity).addScalar(0.13);
    renderer.light(this.tmpVec, this.keyTint, this.fillTint, this.skyTint);
  }

  public lightPlacedProps(
    placed: { light: (dir: THREE.Vector3, key: THREE.Color, fill: THREE.Color, ambient: THREE.Color) => void },
    camera: THREE.Camera
  ) {
    this.tmpVec.copy(this.keyLight.position).negate().transformDirection(camera.matrixWorldInverse);
    this.keyTint.copy(this.keyLight.color).multiplyScalar(this.keyLight.intensity);
    this.fillTint.copy(this.fillLight.color).multiplyScalar(this.fillLight.intensity);
    this.skyTint.copy(this.hemiLight.color).multiplyScalar(this.hemiLight.intensity).addScalar(0.13);
    placed.light(this.tmpVec, this.keyTint, this.fillTint, this.skyTint);
  }

  public getWalkableRadius(id: SceneId = this.activeId): number {
    return this.realms[id].walkableRadius;
  }

  public getWalkableBounds(id: SceneId = this.activeId): ArenaBounds | null {
    return id === 'nest' ? NEST_WALK_BOUNDS : null;
  }

  public setNestProviders(
    getObstacles: () => SceneObstacle[],
    getSeats: () => SceneSeat[]
  ): void {
    this.nestObstaclesProvider = getObstacles;
    this.nestSeatsProvider = getSeats;
  }

  public setPlacedPropProviders(
    getObstacles: () => SceneObstacle[],
    getSeats: () => SceneSeat[]
  ): void {
    this.placedObstaclesProvider = getObstacles;
    this.placedSeatsProvider = getSeats;
  }

  public updateNestCutaway(cameraPos: THREE.Vector3, editMode: boolean): void {
    if (this.activeId === 'nest') {
      this.nestRoom.updateCutaway(cameraPos, editMode);
    }
  }

  public getSceneObstacles(id: SceneId = this.activeId): SceneObstacle[] {
    const placed = this.placedObstaclesProvider ? this.placedObstaclesProvider() : [];
    if (id === 'nest') {
      return [...(this.nestObstaclesProvider ? this.nestObstaclesProvider() : []), ...placed];
    }
    return [...getStoneFurnitureObstacles(id), ...getKenneyDecorObstacles(id), ...getExtraDecorObstacles(id), ...placed];
  }

  public getSceneSeats(id: SceneId = this.activeId): SceneSeat[] {
    const placed = this.placedSeatsProvider ? this.placedSeatsProvider() : [];
    if (id === 'nest') {
      return [...(this.nestSeatsProvider ? this.nestSeatsProvider() : []), ...placed];
    }
    return [...getStoneFurnitureSeats(id), ...getKenneyDecorSeats(id), ...getExtraDecorSeats(id), ...placed];
  }

  public findNearestSeat(id: SceneId, pos: THREE.Vector3): SceneSeat | null {
    let best: SceneSeat | null = null;
    let bestDist = Infinity;
    for (const seat of this.getSceneSeats(id)) {
      const dist = Math.hypot(pos.x - seat.x, pos.z - seat.z);
      if (dist <= seat.interactRadius && dist < bestDist) {
        best = seat;
        bestDist = dist;
      }
    }
    return best;
  }

  public findNearestCandle(id: SceneId, pos: THREE.Vector3): CandleInteractInfo | null {
    return this.candleSystems[id]?.findNearest(pos) ?? null;
  }

  public toggleCandle(
    id: SceneId,
    candleId: string,
    handPos?: THREE.Vector3,
    onIgniteBurst?: (pos: THREE.Vector3) => void
  ): { lit: boolean; label: string } | null {
    return this.candleSystems[id]?.toggleById(candleId, handPos, onIgniteBurst) ?? null;
  }

  /** Short in-world explanation shown only while the player pushes the outer rim. */
  public getBoundaryHint(id: SceneId = this.activeId): string {
    switch (id) {
      case 'home':
        return '✦ 星潮浅滩到此为止 · 更远处仍是倒映星空的深水';
      case 'prairie':
        return '✦ 草坡边缘 · 云海就在脚边';
      case 'forest':
        return '✦ 苔地尽头 · 再往里就是幽暗密林';
      case 'valley':
        return '✦ 冰湖边界 · 再往前就是雪峰深谷';
      case 'vault':
        return '✦ 星台边缘 · 前方是禁阁的深空';
      case 'nest':
        return '✦ 小屋墙边 · 点击右上角「布置」可自由摆放家具';
    }
  }

  private buildNestRealm(): RealmInstance {
    const group = this.nestRoom.group;
    const returnPortal = this.createInteractivePortal({
      targetScene: 'home',
      label: '遇境 · 暮色星海',
      shortLabel: '返回遇境',
      color: '#ffe0a3',
      position: this.nestRoom.portalPosition.clone(),
      lookAt: new THREE.Vector3(0, 0, 0),
      scale: 0.72,
      triggerRadius: 0.88,
    });
    group.add(returnPortal.holder);
    const indoorRadius = 4.5;
    return {
      group,
      walkableRadius: indoorRadius,
      portals: [returnPortal.instance],
      update: (elapsed, delta) => {
        this.nestRoom.update(elapsed, delta);
      },
    };
  }

  /**
   * Checks character proximity to interactive stone portals in the active realm,
   * smoothly boosts the portal's light veil as you approach, and returns triggered/near portals.
   */
  public evaluatePortals(
    charPos: THREE.Vector3,
    delta: number
  ): { nearPortal: PortalTargetInfo | null; triggeredPortal: PortalTargetInfo | null } {
    const portals = this.realms[this.activeId].portals;
    let nearPortal: PortalTargetInfo | null = null;
    let nearDist = Infinity;
    let triggeredPortal: PortalTargetInfo | null = null;

    for (const p of portals) {
      const dist = Math.hypot(charPos.x - p.position.x, charPos.z - p.position.z);
      const proximity = THREE.MathUtils.clamp(1 - (dist - p.triggerRadius) / 2.6, 0, 1);
      p.curtainUniforms.uBoost.value = THREE.MathUtils.lerp(
        p.curtainUniforms.uBoost.value,
        proximity,
        Math.min(1, delta * 7)
      );
      const haloScale = 1 + proximity * 0.14;
      p.haloMesh.scale.set(haloScale, haloScale, 1);

      if (dist < p.triggerRadius) {
        triggeredPortal = p;
      } else if (dist < p.triggerRadius + 2.2 && dist < nearDist) {
        nearDist = dist;
        nearPortal = p;
      }
    }

    return { nearPortal, triggeredPortal };
  }

  public update(elapsed: number, delta: number, charPos?: THREE.Vector3): void {
    this.skyUniforms.uTime.value = elapsed;
    this.lerpLighting(delta);
    const active = this.realms[this.activeId];
    for (const p of active.portals) {
      p.curtainUniforms.uTime.value = elapsed;
    }
    updateKenneyDecor(this.activeId, elapsed);
    this.candleSystems[this.activeId]?.update(elapsed, delta, charPos);
    active.update(elapsed, delta);
  }

  private createPortalLabelSprite(text: string, accentHex: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 128);
    // Frosted pill backdrop
    const x = 36;
    const y = 24;
    const w = 440;
    const h = 80;
    const r = 40;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = 'rgba(14, 18, 38, 0.72)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accentHex;
    ctx.stroke();

    ctx.font = '600 34px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff8e8';
    ctx.fillText(`✦ ${text}`, 256, 65);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.35, 0.58, 1);
    return sprite;
  }

  private createInteractivePortal(config: {
    targetScene: SceneId;
    label: string;
    shortLabel: string;
    color: string;
    position: THREE.Vector3;
    lookAt: THREE.Vector3;
    scale?: number;
    triggerRadius?: number;
  }): { holder: THREE.Group; instance: PortalInstance } {
    const scale = config.scale ?? 1.0;
    const holder = new THREE.Group();
    holder.position.copy(config.position);
    holder.lookAt(config.lookAt.x, config.position.y, config.lookAt.z);

    // Lightweight primitive arch shown immediately until sculpted GLB resolves
    const archMat = createSkyMaterial({
      color: '#343857',
      rimColor: '#f5b28b',
      roughness: 0.85,
      flatShading: true,
    });
    const fallbackArch = new THREE.Group();
    fallbackArch.scale.setScalar(scale);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 0.45), archMat);
      pillar.position.set(side * 1.05, 1.4, 0);
      fallbackArch.add(pillar);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.42, 0.58), archMat);
    lintel.position.set(0, 2.95, 0);
    fallbackArch.add(lintel);
    holder.add(fallbackArch);

    // Mount sculpted stone arch asynchronously
    void this.portalTemplatePromise.then((template) => {
      if (!template) return;
      const clone = template.clone(true);
      clone.scale.setScalar(scale);
      holder.add(clone);
      fallbackArch.visible = false;
    });

    // Shimmering walk-through light veil inside the stone arch opening
    const curtainUniforms = {
      uTime: { value: 0 },
      uBoost: { value: 0 },
      uColor: { value: new THREE.Color(config.color) },
    };
    const curtainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: curtainUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uBoost;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          // Soft arch-shaped mask
          vec2 p = vUv * 2.0 - 1.0;
          float archTop = p.y > 0.15 ? length(vec2(p.x, (p.y - 0.15) / 0.85)) : abs(p.x);
          float edge = smoothstep(1.0, 0.55, archTop);
          float bottomFade = smoothstep(0.0, 0.18, vUv.y);
          float wave1 = sin(vUv.y * 14.0 - uTime * 2.6 + sin(vUv.x * 6.0) * 0.8) * 0.5 + 0.5;
          float wave2 = sin(vUv.x * 10.0 + uTime * 1.4) * 0.5 + 0.5;
          float shimmer = 0.42 + wave1 * 0.36 + wave2 * 0.22;
          float core = smoothstep(0.95, 0.0, length(vec2(p.x * 0.85, p.y * 0.65)));
          vec3 col = mix(uColor, vec3(1.0, 0.98, 0.92), core * (0.45 + uBoost * 0.35));
          float alpha = edge * bottomFade * (0.28 + uBoost * 0.36) * shimmer;
          gl_FragColor = vec4(col * (1.25 + uBoost * 0.85), alpha);
        }
      `,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1.42 * scale, 2.52 * scale), curtainMat);
    curtain.position.set(0, 1.48 * scale, 0);
    holder.add(curtain);

    // Floating crystal gem near top of arch
    const portalGlow = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16 * scale, 0),
      createGlowMaterial(config.color, 1.75)
    );
    portalGlow.position.set(0, 2.48 * scale, 0);
    holder.add(portalGlow);

    // Glowing ground threshold halo right at the doorway
    const haloMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.76 * scale, 0.92 * scale, 36),
      createGlowMaterial(config.color, 1.35, 0.58)
    );
    haloMesh.rotation.x = -Math.PI * 0.5;
    haloMesh.position.set(0, 0.09, 0.15);
    holder.add(haloMesh);

    // Floating realm destination nameplate above arch
    const labelSprite = this.createPortalLabelSprite(config.shortLabel, config.color);
    labelSprite.position.set(0, 3.92 * scale, 0);
    holder.add(labelSprite);

    const instance: PortalInstance = {
      targetScene: config.targetScene,
      label: config.label,
      color: config.color,
      position: config.position.clone(),
      triggerRadius: config.triggerRadius ?? 1.15 * scale,
      curtainUniforms,
      haloMesh,
    };

    return { holder, instance };
  }

  private applyLightingImmediate(cfg: RealmLightingConfig): void {
    this.skyUniforms.uZenith.value.set(cfg.zenith);
    this.skyUniforms.uMid.value.set(cfg.mid);
    this.skyUniforms.uHorizon.value.set(cfg.horizon);
    this.skyUniforms.uNadir.value.set(cfg.nadir);
    this.skyUniforms.uSunDir.value.set(...cfg.sunDir).normalize();
    this.skyUniforms.uSunColor.value.set(cfg.sunColor);
    this.skyUniforms.uSunSize.value = cfg.sunSize;
    this.skyUniforms.uCloudColor.value.set(cfg.cloudColor);
    this.skyUniforms.uCloudOpacity.value = cfg.cloudOpacity;
    this.skyUniforms.uStarIntensity.value = cfg.starIntensity;

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.set(cfg.fogColor);
    fog.density = cfg.fogDensity;

    this.keyLight.color.set(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity;
    this.keyLight.position.set(...cfg.keyPos);
    this.fillLight.color.set(cfg.fillColor);
    this.fillLight.intensity = cfg.fillIntensity;
    this.hemiLight.color.set(cfg.hemiSky);
    this.hemiLight.groundColor.set(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
  }

  private lerpLighting(delta: number): void {
    const t = Math.min(1, delta * 3.2);
    this.surfaceTint.lerp(this.targetTint, t);
    const cfg = this.targetConfig;

    const lerpCol = (target: THREE.Color, hex: string) => {
      this.tmpColor.set(hex);
      target.lerp(this.tmpColor, t);
    };

    lerpCol(this.skyUniforms.uZenith.value, cfg.zenith);
    lerpCol(this.skyUniforms.uMid.value, cfg.mid);
    lerpCol(this.skyUniforms.uHorizon.value, cfg.horizon);
    lerpCol(this.skyUniforms.uNadir.value, cfg.nadir);
    lerpCol(this.skyUniforms.uSunColor.value, cfg.sunColor);
    lerpCol(this.skyUniforms.uCloudColor.value, cfg.cloudColor);

    this.tmpVec.set(...cfg.sunDir).normalize();
    this.skyUniforms.uSunDir.value.lerp(this.tmpVec, t).normalize();
    this.skyUniforms.uSunSize.value = THREE.MathUtils.lerp(this.skyUniforms.uSunSize.value, cfg.sunSize, t);
    this.skyUniforms.uCloudOpacity.value = THREE.MathUtils.lerp(this.skyUniforms.uCloudOpacity.value, cfg.cloudOpacity, t);
    this.skyUniforms.uStarIntensity.value = THREE.MathUtils.lerp(this.skyUniforms.uStarIntensity.value, cfg.starIntensity, t);

    const fog = this.scene.fog as THREE.FogExp2;
    lerpCol(fog.color, cfg.fogColor);
    fog.density = THREE.MathUtils.lerp(fog.density, cfg.fogDensity, t);

    lerpCol(this.keyLight.color, cfg.keyColor);
    this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, cfg.keyIntensity, t);
    this.tmpVec.set(...cfg.keyPos);
    this.keyLight.position.lerp(this.tmpVec, t);

    lerpCol(this.fillLight.color, cfg.fillColor);
    this.fillLight.intensity = THREE.MathUtils.lerp(this.fillLight.intensity, cfg.fillIntensity, t);

    lerpCol(this.hemiLight.color, cfg.hemiSky);
    lerpCol(this.hemiLight.groundColor, cfg.hemiGround);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, cfg.hemiIntensity, t);
  }

  // Helper: warm glowing Sky candle with stylized GLSL teardrop flame & rising sparks
  private createCandle(height = 0.24, seed = 0): { group: THREE.Group; flameAnimator: FlameAnimator } {
    const g = new THREE.Group();
    const tex = getNestTextures();
    const waxMat = createSkyMaterial({ color: '#d45147', rimColor: '#ffd4a3', roughness: 0.56 });
    if (tex) {
      waxMat.map = tex.stone.map;
      waxMat.bumpMap = tex.stone.bumpMap;
      waxMat.bumpScale = 0.008;
    }
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, height, 14), waxMat);
    wax.position.y = height * 0.5;
    g.add(wax);

    const wick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0035, 0.0035, 0.022, 6),
      new THREE.MeshBasicMaterial({ color: '#2b201c' })
    );
    wick.position.y = height + 0.008;
    g.add(wick);

    const flame = createStylizedFlame({
      height: 0.135,
      radius: 0.038,
      turbulence: 0.85,
      sparkCount: 4,
      sparkRise: 0.48,
      sparkSpread: 0.095,
      haloScale: 2.9,
      seed,
    });
    flame.position.y = height + 0.012;
    g.add(flame);
    return { group: g, flameAnimator: flame.userData.flameAnimator as FlameAnimator };
  }

  // ═══════════════════════════════════════════════════════════
  // 1. 遇境 · 暮色星海 (Home — Twilight Mirror Shore)
  // ═══════════════════════════════════════════════════════════
  private buildHomeRealm(): RealmInstance {
    const group = new THREE.Group();
    const stoneMat = createSkyMaterial({
      color: '#5f637a',
      rimColor: '#ffd9b8',
      roughness: 0.78,
      flatShading: true,
    });

    // Central Friendship Star-Chart Stone Dais (low shallow wet-stone rim for mirror reflection!)
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.05, 0.14, 36), stoneMat);
    dais.position.y = -0.07;
    dais.receiveShadow = true;
    group.add(dais);

    // Glowing carved star-chart concentric rings on dais
    const runeMat = createGlowMaterial('#ffe4a3', 1.45, 0.85);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.47, 48), runeMat);
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.005;
    group.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.875, 36), runeMat);
    innerRing.rotation.x = -Math.PI * 0.5;
    innerRing.position.y = 0.005;
    group.add(innerRing);

    // 6 warm candles ringing the edge of the star dais + warm local bounce light
    const candleFlames: FlameAnimator[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const { group: c, flameAnimator } = this.createCandle(0.18 + (i % 2) * 0.08, i * 1.9 + 0.7);
      c.position.set(Math.cos(a) * 1.62, 0, Math.sin(a) * 1.62);
      group.add(c);
      candleFlames.push(flameAnimator);
    }
    const candleGlow = new THREE.PointLight('#ffcf85', 1.35, 6.5, 1.8);
    candleGlow.position.set(0, 0.55, 0.65);
    group.add(candleGlow);

    // Real-Time Planar Mirror Reflection Water (reflects character, cape, candles & twilight sky!)
    const mirrorReflector = new Reflector(new THREE.CircleGeometry(36, 48), {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x9aa4c2,
    });
    mirrorReflector.rotation.x = -Math.PI * 0.5;
    mirrorReflector.position.y = -0.055;
    group.add(mirrorReflector);

    // Translucent shimmering Sky ripple overlay on top of the real-time Reflector
    const water = createMirrorWaterMaterial({
      tint: this.surfaceTint,
      deepColor: '#1b244a',
      shallowColor: '#394670',
      reflectionColor: '#f2a47e',
      sunColor: '#ffe0a8',
      sunDir: new THREE.Vector3(...REALM_CONFIGS.home.sunDir),
      rippleScale: 0.85,
      baseOpacity: 0.46,
    });
    const waterPlane = new THREE.Mesh(new THREE.CircleGeometry(58, 64), water.material);
    waterPlane.rotation.x = -Math.PI * 0.5;
    waterPlane.position.y = -0.048;
    group.add(waterPlane);

    // The mirror shallow is now wide enough for a real stroll. A faint star-tide
    // line with small beacon crystals makes its outer edge readable instead of
    // feeling like an invisible stop.
    const tideMat = createGlowMaterial('#b8b5ff', 1.15, 0.32);
    tideMat.depthWrite = false;
    tideMat.blending = THREE.AdditiveBlending;
    const tideRing = new THREE.Mesh(new THREE.RingGeometry(18.02, 18.28, 128), tideMat);
    tideRing.rotation.x = -Math.PI * 0.5;
    tideRing.position.y = -0.026;
    group.add(tideRing);

    const tideBeacons = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.075, 0),
      createGlowMaterial('#ffe7ae', 1.25),
      20
    );
    const tideDummy = new THREE.Object3D();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      tideDummy.position.set(Math.cos(a) * 18.4, 0.26 + (i % 2) * 0.08, Math.sin(a) * 18.4);
      tideDummy.scale.setScalar(0.85 + (i % 3) * 0.16);
      tideDummy.updateMatrix();
      tideBeacons.setMatrixAt(i, tideDummy.matrix);
    }
    tideBeacons.instanceMatrix.needsUpdate = true;
    group.add(tideBeacons);

    // 4 interactive sculpted Sky Realm Portal Stone Arches along a balanced northern crescent
    const homePortalSpecs: {
      targetScene: SceneId;
      label: string;
      shortLabel: string;
      color: string;
      angle: number;
      dist: number;
    }[] = [
      { targetScene: 'prairie', label: '云野 · 浮光晴空', shortLabel: '云野', color: '#8ee4ff', angle: Math.PI - 0.66, dist: 11.0 },
      { targetScene: 'forest', label: '雨林 · 荧光秘境', shortLabel: '雨林', color: '#67f0d2', angle: Math.PI - 0.22, dist: 11.4 },
      { targetScene: 'valley', label: '霞谷 · 落日冰原', shortLabel: '霞谷', color: '#ffa86b', angle: Math.PI + 0.22, dist: 11.4 },
      { targetScene: 'vault', label: '禁阁 · 星河穹顶', shortLabel: '禁阁', color: '#c4a3ff', angle: Math.PI + 0.66, dist: 11.0 },
    ];
    const portals: PortalInstance[] = [];
    for (const spec of homePortalSpecs) {
      const pos = new THREE.Vector3(Math.sin(spec.angle) * spec.dist, -0.06, Math.cos(spec.angle) * spec.dist);
      const { holder, instance } = this.createInteractivePortal({
        targetScene: spec.targetScene,
        label: spec.label,
        shortLabel: spec.shortLabel,
        color: spec.color,
        position: pos,
        lookAt: new THREE.Vector3(0, 0, 0),
        scale: 1.0,
        triggerRadius: 1.18,
      });
      group.add(holder);
      portals.push(instance);
    }

    // Floating golden twilight motes
    const motes = this.createFloatingParticles(70, '#ffe6a8', 17.0, 5.0, 0.045);
    group.add(motes.group);

    return {
      group,
      walkableRadius: 18.0,
      portals,
      update: (elapsed, delta) => {
        water.uniforms.uTime.value = elapsed;
        tideMat.opacity = 0.29 + Math.sin(elapsed * 0.75) * 0.05;
        motes.update(elapsed);
        for (const anim of candleFlames) {
          anim.update(elapsed, delta);
        }
        candleGlow.intensity = 1.32 + Math.sin(elapsed * 6.5) * 0.09 + Math.cos(elapsed * 11.2) * 0.04;
      },
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 2. 云野 · 浮光晴空 (Daylight Prairie)
  // ═══════════════════════════════════════════════════════════
  private buildPrairieRealm(): RealmInstance {
    const group = new THREE.Group();
    const grassMat = createSkyMaterial({
      color: '#6ec47c',
      rimColor: '#e8ffb8',
      roughness: 0.82,
      flatShading: true,
    });
    const cliffMat = createSkyMaterial({
      color: '#b8c4b8',
      rimColor: '#fff5d6',
      roughness: 0.85,
      flatShading: true,
    });
    const cloudMat = createStylizedCloudMaterial(
      this.surfaceTint,
      '#fffcf7',
      '#a6cae8',
      '#fff3c9',
      new THREE.Vector3(...REALM_CONFIGS.prairie.sunDir)
    );

    // Sunlit grassy meadow (top flat near y = 0). The old stage was only 3.4 m
    // in radius; the meadow is now broad enough for a proper walk between hills.
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 11.8, 1.5, 48), grassMat);
    hill.position.y = -0.75;
    hill.receiveShadow = true;
    group.add(hill);

    // Subtle stone tiles at center
    const tileMat = createSkyMaterial({ color: '#e3decb', roughness: 0.78 });
    const centerStone = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.32, 0.06, 22), tileMat);
    centerStone.position.y = -0.02;
    centerStone.receiveShadow = true;
    group.add(centerStone);

    // 5,200 wind-swept stylized grass blades via one InstancedMesh (one draw call).
    const grassShader = createStylizedGrassMaterial(this.surfaceTint);
    const bladeGeo = new THREE.PlaneGeometry(0.065, 0.34, 1, 3);
    bladeGeo.translate(0, 0.17, 0);
    // Taper blade tip
    const bPos = bladeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const y = bPos.getY(i);
      const t = y / 0.34;
      bPos.setX(i, bPos.getX(i) * (1 - t * 0.85));
    }
    bladeGeo.computeVertexNormals();

    const bladeCount = 5200;
    const grassInstances = new THREE.InstancedMesh(bladeGeo, grassShader.material, bladeCount);
    const dummy = new THREE.Object3D();
    let grassPlaced = 0;
    let grassAttempts = 0;
    while (grassPlaced < bladeCount && grassAttempts < bladeCount * 4) {
      grassAttempts++;
      const angle = Math.random() * Math.PI * 2;
      // Ring around center stone tiles out to hill edge
      const radius = 1.15 + Math.sqrt(Math.random()) * 7.8;
      const gx = Math.cos(angle) * radius;
      const gz = Math.sin(angle) * radius;
      if (PRAIRIE_GRASS_CLEARINGS.some((c) => Math.hypot(gx - c.x, gz - c.z) < c.radius)) {
        continue;
      }
      dummy.position.set(gx, -0.02, gz);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.25,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.25
      );
      const sc = 0.72 + Math.random() * 0.88;
      dummy.scale.set(sc, sc * (0.8 + Math.random() * 0.55), sc);
      dummy.updateMatrix();
      grassInstances.setMatrixAt(grassPlaced, dummy.matrix);
      grassPlaced++;
    }
    grassInstances.count = grassPlaced;
    grassInstances.instanceMatrix.needsUpdate = true;
    group.add(grassInstances);

    // Rolling surrounding emerald hills now form a wider bowl beyond the meadow.
    const hillCoords: [number, number, number, number][] = [
      [-15, -2.4, -15, 7.2],
      [15.5, -2.2, -16, 8.0],
      [-20, -2.8, -4, 7.0],
      [20, -2.5, -3, 7.0],
    ];
    for (const [x, y, z, r] of hillCoords) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), grassMat);
      m.scale.set(1.4, 0.52, 1.2);
      m.position.set(x, y, z);
      group.add(m);
    }

    // Floating cloud sea clusters & distant sky island
    const clouds: THREE.Group[] = [];
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Group();
      const ang = (i / 16) * Math.PI * 2;
      const dist = 18 + (i % 4) * 5.2;
      c.position.set(
        Math.cos(ang) * dist,
        -0.8 + (i % 4) * 1.5,
        Math.sin(ang) * dist - 4
      );
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(1.1 + (p % 2) * 0.55, 12, 10),
          cloudMat
        );
        puff.position.set((p - 1.5) * 1.05, Math.sin(p) * 0.35, (p % 2) * 0.4);
        puff.scale.set(1.25, 0.72, 1.0);
        c.add(puff);
      }
      c.userData.baseY = c.position.y;
      c.userData.phase = i * 0.9;
      clouds.push(c);
      group.add(c);
    }

    // Distant floating temple island (primitive fallback upgraded asynchronously by sculpted GLB!)
    const floatingIsland = new THREE.Group();
    floatingIsland.position.set(4.5, 3.3, -15.5);
    const fallbackIsland = new THREE.Group();
    const islandRock = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.6, 8), cliffMat);
    islandRock.rotation.x = Math.PI;
    islandRock.position.y = -1.8;
    fallbackIsland.add(islandRock);
    const islandTop = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.5, 0.5, 10), grassMat);
    fallbackIsland.add(islandTop);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.8, 6), tileMat);
    spire.position.y = 1.6;
    fallbackIsland.add(spire);
    floatingIsland.add(fallbackIsland);
    group.add(floatingIsland);

    void this.gltfLoader.loadAsync('/models/landmark_prairie_temple.glb').then((gltf) => {
      const temple = gltf.scene;
      temple.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              enhanceGlbSkyMaterial(m as THREE.MeshStandardMaterial, '#fff0c8');
            }
          }
        }
      });
      temple.rotation.y = -0.28;
      floatingIsland.add(temple);
      fallbackIsland.visible = false;
    }).catch((err) => {
      console.warn('[SceneManager] Could not load landmark_prairie_temple.glb:', err);
    });

    // Both wings hinge on the same inner edge, with a rounded forewing
    // and a smaller hindwing. Share the silhouette across the flock.
    const butterflies: THREE.Group[] = [];
    const bfMat = createAirborneGlow('#fff2a6', 1.35);
    const wing = new THREE.Shape();
    wing.moveTo(0, 0.012);
    wing.bezierCurveTo(0.026, 0.054, 0.091, 0.081, 0.077, 0.033);
    wing.quadraticCurveTo(0.071, 0.006, 0.042, -0.003);
    wing.bezierCurveTo(0.076, -0.026, 0.035, -0.077, 0.012, -0.036);
    wing.lineTo(0, -0.013);
    wing.closePath();
    const wingGeo = new THREE.ShapeGeometry(wing, 6);
    for (let i = 0; i < 18; i++) {
      const bf = new THREE.Group();
      bf.name = 'PrairieButterfly';
      const leftW = new THREE.Mesh(wingGeo, bfMat);
      leftW.scale.x = -1;
      const rightW = new THREE.Mesh(wingGeo, bfMat);
      bf.add(leftW, rightW);
      bf.userData = {
        leftW,
        rightW,
        radius: 2.4 + Math.random() * 7.2,
        speed: 0.35 + Math.random() * 0.45,
        height: 0.7 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
      };
      butterflies.push(bf);
      group.add(bf);
    }

    // Return-to-Home stone portal perched cleanly on the grassy hill edge
    const returnPortal = this.createInteractivePortal({
      targetScene: 'home',
      label: '遇境 · 暮色星海',
      shortLabel: '返回遇境',
      color: '#ffe2a8',
      position: new THREE.Vector3(-3.6, -0.04, -6.2),
      lookAt: new THREE.Vector3(0, 0, 0),
      scale: 0.86,
      triggerRadius: 1.05,
    });
    group.add(returnPortal.holder);

    return {
      group,
      walkableRadius: 8.8,
      portals: [returnPortal.instance],
      update: (elapsed) => {
        grassShader.uniforms.uTime.value = elapsed;
        clouds.forEach((c) => {
          c.position.y = (c.userData.baseY as number) + Math.sin(elapsed * 0.5 + (c.userData.phase as number)) * 0.25;
        });
        floatingIsland.position.y = 3.2 + Math.sin(elapsed * 0.65) * 0.28;
        butterflies.forEach((bf) => {
          const d = bf.userData;
          const a = elapsed * (d.speed as number) + (d.phase as number);
          bf.position.set(
            Math.cos(a) * (d.radius as number),
            (d.height as number) + Math.sin(elapsed * 1.8 + (d.phase as number)) * 0.25,
            Math.sin(a) * (d.radius as number)
          );
          bf.rotation.set(-0.45, -a, -0.22, 'YXZ');
          const flap = 0.48 + Math.sin(elapsed * 9 + (d.phase as number)) * 0.46;
          (d.leftW as THREE.Mesh).rotation.y = flap;
          (d.rightW as THREE.Mesh).rotation.y = -flap;
        });
      },
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 3. 雨林 · 荧光秘境 (Hidden Forest)
  // ═══════════════════════════════════════════════════════════
  private buildForestRealm(): RealmInstance {
    const group = new THREE.Group();
    const mossMat = createSkyMaterial({
      color: '#254a4d',
      rimColor: '#7af0e2',
      roughness: 0.85,
      flatShading: true,
    });
    const treeMat = createSkyMaterial({
      color: '#152c36',
      rimColor: '#5ad1cc',
      roughness: 0.9,
      flatShading: true,
    });

    // Mossy stone forest clearing expanded from 2.6 m into a 10.4 m moss terrace.
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 12.6, 0.42, 48), mossMat);
    floor.position.y = -0.21;
    floor.receiveShadow = true;
    group.add(floor);
    const mossEdgeMat = createGlowMaterial('#67e7d2', 1.0, 0.22);
    mossEdgeMat.depthWrite = false;
    mossEdgeMat.blending = THREE.AdditiveBlending;
    const mossEdgeRing = new THREE.Mesh(new THREE.RingGeometry(9.62, 9.7, 128), mossEdgeMat);
    mossEdgeRing.rotation.x = -Math.PI * 0.5;
    mossEdgeRing.position.y = 0.011;
    group.add(mossEdgeRing);

    const outerPond = new THREE.Mesh(
      new THREE.CircleGeometry(50, 64),
      createSkyMaterial({ color: '#10242d', roughness: 0.25, metalness: 0.2 })
    );
    outerPond.rotation.x = -Math.PI * 0.5;
    outerPond.position.y = -0.18;
    group.add(outerPond);

    // Towering silhouetted ancient forest trees. These simple trunks are only
    // the immediate fallback; the textured Quaternius grove hides them on load.
    const fallbackTrunks = new THREE.Group();
    fallbackTrunks.name = 'ForestFallbackTrunks';
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.15;
      const dist = 14 + (i % 3) * 3.2;
      const h = 15 + (i % 4) * 3.5;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.62, h, 8),
        treeMat
      );
      trunk.position.set(Math.cos(ang) * dist, h * 0.5 - 0.5, Math.sin(ang) * dist);
      trunk.rotation.z = (Math.random() - 0.5) * 0.08;
      fallbackTrunks.add(trunk);
    }
    group.add(fallbackTrunks);

    // Bioluminescent glowing forest mushrooms around the clearing
    const capGlowMat = createGlowMaterial('#6cf5dc', 1.55);
    const stemMat = createSkyMaterial({ color: '#c4e6e0', roughness: 0.65 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = 1.9 + (i % 3) * 0.32;
      const mGroup = new THREE.Group();
      const s = 0.6 + (i % 3) * 0.32;
      mGroup.position.set(Math.cos(a) * r, -0.02, Math.sin(a) * r);
      mGroup.scale.setScalar(s);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.28, 8), stemMat);
      stem.position.y = 0.14;
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        capGlowMat
      );
      cap.position.y = 0.24;
      mGroup.add(stem, cap);
      group.add(mGroup);
    }

    // Smaller mooncaps scattered through the rest of the clearing. Both parts
    // are instanced, so 48 extra glow accents cost only two draw calls.
    const fieldCount = 48;
    const fieldCaps = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.18, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55),
      capGlowMat,
      fieldCount
    );
    const fieldStems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.04, 0.06, 0.28, 7),
      stemMat,
      fieldCount
    );
    const fieldDummy = new THREE.Object3D();
    for (let i = 0; i < fieldCount; i++) {
      const angle = i * 2.399963 + 0.4;
      const radius = 3.2 + Math.sqrt((i + 0.5) / fieldCount) * 5.2;
      const s = 0.38 + (i % 5) * 0.075;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      fieldDummy.position.set(x, -0.02 + 0.24 * s, z);
      fieldDummy.rotation.set(0, angle, 0);
      fieldDummy.scale.setScalar(s);
      fieldDummy.updateMatrix();
      fieldCaps.setMatrixAt(i, fieldDummy.matrix);
      fieldDummy.position.y = -0.02 + 0.14 * s;
      fieldDummy.updateMatrix();
      fieldStems.setMatrixAt(i, fieldDummy.matrix);
    }
    fieldCaps.instanceMatrix.needsUpdate = true;
    fieldStems.instanceMatrix.needsUpdate = true;
    fieldCaps.frustumCulled = false;
    fieldStems.frustumCulled = false;
    group.add(fieldCaps, fieldStems);

    // Ethereal glowing Sky Jellyfish floating gently in mid-air
    const jellies: THREE.Group[] = [];
    const jellyMat = createGlowMaterial('#8efaf0', 1.45, 0.72);
    const jellyCoords: [number, number, number][] = [
      [-2.8, 2.6, -3.5],
      [3.1, 2.9, -4.2],
      [0.4, 3.6, -7.4],
      [6.0, 3.2, -2.0],
    ];
    jellyCoords.forEach(([x, y, z], idx) => {
      const j = new THREE.Group();
      j.position.set(x, y, z);
      const bell = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        jellyMat
      );
      j.add(bell);
      for (let t = 0; t < 4; t++) {
        const ta = (t / 4) * Math.PI * 2;
        const tentacle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.004, 0.65, 6),
          jellyMat
        );
        tentacle.position.set(Math.cos(ta) * 0.16, -0.32, Math.sin(ta) * 0.16);
        j.add(tentacle);
      }
      j.userData = { baseY: y, phase: idx * 1.4 };
      jellies.push(j);
      group.add(j);
    });

    // Animated falling rain streaks
    const rainCount = 320;
    const rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 28;
      const ry = Math.random() * 10;
      const rz = (Math.random() - 0.5) * 28;
      rainPositions[i * 6] = rx;
      rainPositions[i * 6 + 1] = ry;
      rainPositions[i * 6 + 2] = rz;
      rainPositions[i * 6 + 3] = rx - 0.06;
      rainPositions[i * 6 + 4] = ry - 0.48;
      rainPositions[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: '#a8f0eb', transparent: true, opacity: 0.36 })
    );
    group.add(rainLines);

    // Return-to-Home stone portal in the misty forest clearing
    const returnPortal = this.createInteractivePortal({
      targetScene: 'home',
      label: '遇境 · 暮色星海',
      shortLabel: '返回遇境',
      color: '#ffe2a8',
      position: new THREE.Vector3(-3.8, -0.02, -6.3),
      lookAt: new THREE.Vector3(0, 0, 0),
      scale: 0.9,
      triggerRadius: 1.08,
    });
    group.add(returnPortal.holder);

    return {
      group,
      walkableRadius: 9.7,
      portals: [returnPortal.instance],
      update: (elapsed, delta) => {
        jellies.forEach((j) => {
          const p = elapsed * 1.3 + (j.userData.phase as number);
          j.position.y = (j.userData.baseY as number) + Math.sin(p) * 0.25;
          const pulse = 1 + Math.sin(p * 1.6) * 0.08;
          j.scale.set(pulse, 1 / pulse, pulse);
        });

        const pos = rainGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = pos.getY(i * 2) - delta * 9.5;
          if (y < 0) y = 9.5 + Math.random() * 1.5;
          pos.setY(i * 2, y);
          pos.setY(i * 2 + 1, y - 0.48);
        }
        pos.needsUpdate = true;
      },
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 4. 霞谷 · 落日冰原 (Valley of Triumph)
  // ═══════════════════════════════════════════════════════════
  private buildValleyRealm(): RealmInstance {
    const group = new THREE.Group();

    // Real-Time Planar Reflection Frozen Ice Lake in Valley of Triumph!
    const iceReflector = new Reflector(new THREE.CircleGeometry(34, 48), {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0xc9b4cf,
    });
    iceReflector.rotation.x = -Math.PI * 0.5;
    iceReflector.position.y = -0.035;
    group.add(iceReflector);

    // Reflective sunset frozen ice lake overlay
    const ice = createMirrorWaterMaterial({
      tint: this.surfaceTint,
      deepColor: '#4c3e6b',
      shallowColor: '#9e8bb5',
      reflectionColor: '#ffba73',
      sunColor: '#ffe8a3',
      sunDir: new THREE.Vector3(...REALM_CONFIGS.valley.sunDir),
      rippleScale: 0.22,
      baseOpacity: 0.44,
    });
    const icePlane = new THREE.Mesh(new THREE.CircleGeometry(56, 64), ice.material);
    icePlane.rotation.x = -Math.PI * 0.5;
    icePlane.position.y = -0.028;
    group.add(icePlane);

    // Subtle frosted crystal center ring (flush with ice so reflections show right around feet!)
    const goldRing = new THREE.Mesh(
      new THREE.RingGeometry(1.65, 1.72, 48),
      createGlowMaterial('#ffd580', 1.45)
    );
    goldRing.rotation.x = -Math.PI * 0.5;
    goldRing.position.y = 0.004;
    group.add(goldRing);

    // A frost-gold skater's line marks the safe edge of the greatly enlarged ice.
    const iceEdgeMat = createGlowMaterial('#ffd38a', 1.0, 0.28);
    iceEdgeMat.depthWrite = false;
    iceEdgeMat.blending = THREE.AdditiveBlending;
    const iceEdgeRing = new THREE.Mesh(new THREE.RingGeometry(15.38, 15.5, 128), iceEdgeMat);
    iceEdgeRing.rotation.x = -Math.PI * 0.5;
    iceEdgeRing.position.y = 0.006;
    group.add(iceEdgeRing);

    // Twelve three-crystal frost clusters trace the skating boundary. All 36
    // shards share one geometry/material through a single InstancedMesh.
    const crystalCount = 36;
    const crystals = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.18, 0),
      createGlowMaterial('#b7dcff', 1.3),
      crystalCount
    );
    const crystalDummy = new THREE.Object3D();
    for (let i = 0; i < crystalCount; i++) {
      const cluster = Math.floor(i / 3);
      const a = (cluster / 12) * Math.PI * 2 + 0.22 + (i % 3 - 1) * 0.045;
      const r = 13.35 + (cluster % 3) * 0.72 + (i % 3 === 2 ? 0.25 : 0);
      const s = 0.62 + ((cluster + i) % 4) * 0.2;
      crystalDummy.position.set(Math.cos(a) * r, 0.17 * s, Math.sin(a) * r);
      crystalDummy.scale.set(s * 0.72, s, s * 0.72);
      crystalDummy.rotation.y = a * 1.7;
      crystalDummy.updateMatrix();
      crystals.setMatrixAt(i, crystalDummy.matrix);
    }
    crystals.instanceMatrix.needsUpdate = true;
    crystals.frustumCulled = false;
    group.add(crystals);

    // Dramatic snow-capped mountain silhouettes along horizon
    const mtnMat = createSkyMaterial({
      color: '#766285',
      rimColor: '#ffc08a',
      roughness: 0.85,
      flatShading: true,
    });
    const snowMat = createSkyMaterial({
      color: '#ffe3d6',
      rimColor: '#fff2cc',
      roughness: 0.65,
      flatShading: true,
    });

    const peaks: [number, number, number, number][] = [
      [-26, -60, 10.0, 8.5],
      [-12, -68, 9.5, 10.5],
      [10, -66, 10.0, 10.0],
      [28, -58, 10.5, 8.5],
      [-45, -42, 8.5, 7.0],
      [45, -40, 8.5, 7.5],
    ];
    for (const [x, z, r, h] of peaks) {
      const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtnMat);
      mtn.position.set(x, h * 0.5 - 0.5, z);
      group.add(mtn);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.36, h * 0.36, 7), snowMat);
      cap.position.set(x, h * 0.82 - 0.5, z);
      group.add(cap);
    }

    // Iconic Valley fluttering crimson-gold banners framing the arena
    const poleMat = createSkyMaterial({ color: '#47364f', roughness: 0.7 });
    const flagMat = createSkyMaterial({
      color: '#d95d57',
      rimColor: '#ffd485',
      side: THREE.DoubleSide,
    });
    const flags: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.8, 8), poleMat);
      pole.position.set(side * 10.6, 2.7, -11.7);
      group.add(pole);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.8, 4, 8), flagMat);
      flag.position.set(side * 10.6 + side * 0.55, 4.15, -11.7);
      flags.push(flag);
      group.add(flag);
    }

    // Golden sunset dust motes
    const motes = this.createFloatingParticles(65, '#ffd88a', 15.0, 5.2, 0.042);
    group.add(motes.group);

    // Return-to-Home stone portal on the frozen sunset lake (centered on northern axis)
    const returnPortal = this.createInteractivePortal({
      targetScene: 'home',
      label: '遇境 · 暮色星海',
      shortLabel: '返回遇境',
      color: '#ffe2a8',
      position: new THREE.Vector3(0, -0.04, -10.6),
      lookAt: new THREE.Vector3(0, 0, 0),
      scale: 0.96,
      triggerRadius: 1.12,
    });
    group.add(returnPortal.holder);

    return {
      group,
      walkableRadius: 15.5,
      portals: [returnPortal.instance],
      update: (elapsed) => {
        ice.uniforms.uTime.value = elapsed;
        iceEdgeMat.opacity = 0.25 + Math.sin(elapsed * 0.8) * 0.05;
        motes.update(elapsed);
        flags.forEach((f, idx) => {
          f.rotation.y = Math.sin(elapsed * 2.5 + idx) * 0.25;
        });
      },
    };
  }

  // ═══════════════════════════════════════════════════════════
  // 5. 禁阁 · 星河穹顶 (Vault of Knowledge)
  // ═══════════════════════════════════════════════════════════
  private buildVaultRealm(): RealmInstance {
    const group = new THREE.Group();
    const stoneMat = createSkyMaterial({
      color: '#252954',
      rimColor: '#99a8ff',
      roughness: 0.65,
      flatShading: true,
    });

    // Floating circular celestial plaza, expanded from a 2.15 m dais to a
    // 9.4 m sanctuary platform with enough room to wander beneath the star rings.
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 8.3, 0.55, 56), stoneMat);
    dais.position.y = -0.275;
    dais.receiveShadow = true;
    group.add(dais);

    // Glowing star-wheel pattern on top
    const goldGlow = createGlowMaterial('#ffe294', 1.65);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.81, 48), goldGlow);
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.006;
    group.add(outerRing);

    const plazaRingMat = createGlowMaterial('#ffe294', 1.3, 0.8);
    const plazaMidRing = new THREE.Mesh(new THREE.RingGeometry(5.84, 5.9, 96), plazaRingMat);
    plazaMidRing.rotation.x = -Math.PI * 0.5;
    plazaMidRing.position.y = 0.006;
    group.add(plazaMidRing);
    const plazaBoundaryRing = new THREE.Mesh(new THREE.RingGeometry(8.68, 8.82, 128), plazaRingMat);
    plazaBoundaryRing.rotation.x = -Math.PI * 0.5;
    plazaBoundaryRing.position.y = 0.006;
    group.add(plazaBoundaryRing);

    const innerStarRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 0.99, 6), goldGlow);
    innerStarRing.rotation.x = -Math.PI * 0.5;
    innerStarRing.position.y = 0.006;
    group.add(innerStarRing);

    // Orbiting huge golden astronomical constellation rings
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.032, 8, 96), goldGlow);
    ringA.position.y = 3.2;
    ringA.rotation.x = Math.PI * 0.42;
    group.add(ringA);

    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(14.4, 0.025, 8, 112),
      createGlowMaterial('#8ec4ff', 1.45)
    );
    ringB.position.y = 3.6;
    ringB.rotation.x = -Math.PI * 0.36;
    ringB.rotation.y = 0.4;
    group.add(ringB);

    // Floating monolith pillars ring the enlarged plaza outside its edge.
    const monoliths: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 12.0 + (i % 3) * 1.45;
      const h = 4.2 + (i % 3) * 1.9;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, h, 0.85), stoneMat);
      m.position.set(Math.cos(a) * dist, h * 0.5 + 0.2 + (i % 3) * 0.22, Math.sin(a) * dist);
      m.userData = { baseY: m.position.y, phase: i * 0.85 };
      monoliths.push(m);
      group.add(m);
    }

    // Levitating warm candles & mini candle clusters drifting around the Vault dais
    const floatCandles: THREE.Group[] = [];
    const vaultFlames: FlameAnimator[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = 9.7 + (i % 3) * 1.0;
      let c: THREE.Group;
      if (i % 3 === 0) {
        const built = buildSculptedCandleGroup('cluster', true, i * 3.1 + 2.1);
        c = built.group;
        for (const sub of built.subCandles) vaultFlames.push(sub.animator);
      } else {
        const single = this.createCandle(0.22, i * 1.6 + 2.1);
        c = single.group;
        vaultFlames.push(single.flameAnimator);
      }
      c.position.set(Math.cos(a) * r, 0.55 + (i % 4) * 0.55, Math.sin(a) * r);
      c.userData = { baseY: c.position.y, phase: i * 1.1 };
      floatCandles.push(c);
      group.add(c);
    }

    // Ascending cosmic stardust
    const stardust = this.createFloatingParticles(95, '#b8dcff', 17.5, 8.0, 0.048);
    group.add(stardust.group);

    // Return-to-Home portal on an inlaid plinth at the back of the star plaza.
    const portalPad = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.45, 0.1, 24), stoneMat);
    portalPad.position.set(0, 0.04, -6.25);
    portalPad.receiveShadow = true;
    group.add(portalPad);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 4.5), stoneMat);
    bridge.position.set(0, 0.02, -3.75);
    bridge.receiveShadow = true;
    group.add(bridge);

    const returnPortal = this.createInteractivePortal({
      targetScene: 'home',
      label: '遇境 · 暮色星海',
      shortLabel: '返回遇境',
      color: '#ffe2a8',
      position: new THREE.Vector3(0, 0.075, -6.32),
      lookAt: new THREE.Vector3(0, 0, 0),
      scale: 0.9,
      triggerRadius: 1.08,
    });
    group.add(returnPortal.holder);

    return {
      group,
      walkableRadius: 8.8,
      portals: [returnPortal.instance],
      update: (elapsed, delta) => {
        ringA.rotation.z += delta * 0.14;
        ringB.rotation.z -= delta * 0.09;
        monoliths.forEach((m) => {
          m.position.y = (m.userData.baseY as number) + Math.sin(elapsed * 0.7 + (m.userData.phase as number)) * 0.25;
        });
        floatCandles.forEach((c) => {
          c.position.y = (c.userData.baseY as number) + Math.sin(elapsed * 1.3 + (c.userData.phase as number)) * 0.18;
        });
        for (const anim of vaultFlames) {
          anim.update(elapsed, delta);
        }
        stardust.update(elapsed);
      },
    };
  }

  // Reusable glowing floating light motes helper
  private createFloatingParticles(
    count: number,
    colorHex: string,
    spreadXZ: number,
    heightSpan: number,
    size: number
  ): { group: THREE.Group; update: (elapsed: number) => void } {
    const group = new THREE.Group();
    const geo = new THREE.OctahedronGeometry(size, 0);
    const mat = createAirborneGlow(colorHex, 1.75);
    mat.side = THREE.FrontSide;

    const items: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; speed: number; phase: number }[] = [];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      const bx = (Math.random() - 0.5) * spreadXZ * 2;
      const by = 0.25 + Math.random() * heightSpan;
      const bz = (Math.random() - 0.5) * spreadXZ * 2;
      mesh.position.set(bx, by, bz);
      mesh.scale.setScalar(0.5 + Math.random() * 0.9);
      group.add(mesh);
      items.push({
        mesh,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speed: 0.4 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
      });
    }

    return {
      group,
      update: (elapsed) => {
        for (const it of items) {
          const t = elapsed * it.speed + it.phase;
          it.mesh.position.x = it.baseX + Math.sin(t) * 0.25;
          it.mesh.position.y = ((it.baseY + elapsed * 0.18 * it.speed) % (heightSpan + 0.4)) + 0.15;
          it.mesh.position.z = it.baseZ + Math.cos(t * 0.8) * 0.25;
          it.mesh.rotation.y = t * 1.4;
        }
      },
    };
  }
}
