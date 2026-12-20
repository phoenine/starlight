import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { SceneId } from '../types/wardrobe';
import {
  createGlowMaterial,
  createMirrorWaterMaterial,
  createSkyDome,
  createSkyMaterial,
  createStylizedCloudMaterial,
  createStylizedGrassMaterial,
  SkyDomeUniforms,
} from '../shaders/skyShaders';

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
};

interface RealmInstance {
  group: THREE.Group;
  update: (elapsed: number, delta: number) => void;
}

export class SceneManager {
  private readonly scene: THREE.Scene;
  private readonly skyUniforms: SkyDomeUniforms;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly realms: Record<SceneId, RealmInstance>;
  private activeId: SceneId = 'home';
  private targetConfig: RealmLightingConfig = REALM_CONFIGS.home;

  // Scratch vectors/colors for zero-alloc smooth interpolation
  private tmpColor = new THREE.Color();
  private tmpVec = new THREE.Vector3();

  private contactShadow!: THREE.Mesh;

  constructor(scene: THREE.Scene) {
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

    // 3. Build all 5 Sky Realms
    this.realms = {
      home: this.buildHomeRealm(),
      prairie: this.buildPrairieRealm(),
      forest: this.buildForestRealm(),
      valley: this.buildValleyRealm(),
      vault: this.buildVaultRealm(),
    };

    for (const [id, realm] of Object.entries(this.realms)) {
      realm.group.visible = id === this.activeId;
      scene.add(realm.group);
    }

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

    this.applyLightingImmediate(REALM_CONFIGS.home);
  }

  public updateContactShadow(pos: THREE.Vector3): void {
    this.contactShadow.position.x = pos.x;
    this.contactShadow.position.z = pos.z;
    const heightFade = Math.max(0.25, 1 - pos.y * 0.48);
    this.contactShadow.scale.setScalar(heightFade);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = heightFade;
  }

  public getEnvironmentColors(id: SceneId): { zenith: string; horizon: string; ground: string } {
    const cfg = REALM_CONFIGS[id];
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
    this.targetConfig = REALM_CONFIGS[id];
  }

  public update(elapsed: number, delta: number): void {
    this.skyUniforms.uTime.value = elapsed;
    this.lerpLighting(delta);
    this.realms[this.activeId].update(elapsed, delta);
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

  // Helper: small warm glowing Sky candle
  private createCandle(height = 0.24): THREE.Group {
    const g = new THREE.Group();
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, height, 10),
      createSkyMaterial({ color: '#d9534f', rimColor: '#ffd4a3', roughness: 0.65 })
    );
    wax.position.y = height * 0.5;
    g.add(wax);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.026, 0.085, 8),
      createGlowMaterial('#ffe28a', 2.0)
    );
    flame.position.y = height + 0.05;
    flame.userData.isFlame = true;
    g.add(flame);
    return g;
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
    const flames: THREE.Object3D[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const c = this.createCandle(0.18 + (i % 2) * 0.08);
      c.position.set(Math.cos(a) * 1.62, 0, Math.sin(a) * 1.62);
      group.add(c);
      c.traverse((o) => {
        if (o.userData.isFlame) flames.push(o);
      });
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

    // Distant iconic Sky Realm Portal Stone Arches along the crescent horizon
    const archMat = createSkyMaterial({
      color: '#343857',
      rimColor: '#f5b28b',
      roughness: 0.85,
      flatShading: true,
    });
    const portalCount = 5;
    for (let i = 0; i < portalCount; i++) {
      const angle = Math.PI + (i - 2) * 0.44;
      const dist = 12.5 + Math.abs(i - 2) * 1.2;
      const portal = new THREE.Group();
      portal.position.set(Math.sin(angle) * dist, -0.08, Math.cos(angle) * dist);
      portal.lookAt(0, 0, 0);

      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 0.45), archMat);
        pillar.position.set(side * 1.05, 1.4, 0);
        portal.add(pillar);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.42, 0.58), archMat);
      lintel.position.set(0, 2.95, 0);
      portal.add(lintel);

      const portalGlow = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        createGlowMaterial('#ffe2a8', 1.65)
      );
      portalGlow.position.set(0, 1.85, 0);
      portal.add(portalGlow);

      group.add(portal);
    }

    // Floating golden twilight motes
    const motes = this.createFloatingParticles(70, '#ffe6a8', 9.5, 4.5, 0.045);
    group.add(motes.group);

    return {
      group,
      update: (elapsed) => {
        water.uniforms.uTime.value = elapsed;
        motes.update(elapsed);
        flames.forEach((f, idx) => {
          f.scale.y = 0.92 + Math.sin(elapsed * 8 + idx * 1.7) * 0.14;
        });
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
      '#fffcf7',
      '#a6cae8',
      '#fff3c9',
      new THREE.Vector3(...REALM_CONFIGS.prairie.sunDir)
    );

    // Sunlit grassy hill platform (top flat near y = 0)
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 5.6, 1.4, 28), grassMat);
    hill.position.y = -0.7;
    hill.receiveShadow = true;
    group.add(hill);

    // Subtle stone tiles at center
    const tileMat = createSkyMaterial({ color: '#e3decb', roughness: 0.78 });
    const centerStone = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.32, 0.06, 22), tileMat);
    centerStone.position.y = -0.02;
    centerStone.receiveShadow = true;
    group.add(centerStone);

    // 2,400 wind-swept stylized grass blades via InstancedMesh!
    const grassShader = createStylizedGrassMaterial();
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

    const bladeCount = 2400;
    const grassInstances = new THREE.InstancedMesh(bladeGeo, grassShader.material, bladeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bladeCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      // Ring around center stone tiles out to hill edge
      const radius = 1.15 + Math.sqrt(Math.random()) * 2.25;
      const gx = Math.cos(angle) * radius;
      const gz = Math.sin(angle) * radius;
      dummy.position.set(gx, -0.02, gz);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.25,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.25
      );
      const sc = 0.65 + Math.random() * 0.85;
      dummy.scale.set(sc, sc * (0.8 + Math.random() * 0.55), sc);
      dummy.updateMatrix();
      grassInstances.setMatrixAt(i, dummy.matrix);
    }
    grassInstances.instanceMatrix.needsUpdate = true;
    group.add(grassInstances);

    // Rolling surrounding emerald hills
    const hillCoords: [number, number, number, number][] = [
      [-8, -1.8, -9, 6.2],
      [9, -1.6, -11, 7.0],
      [-12, -2.1, -3, 5.5],
      [11, -2.0, -2, 5.0],
    ];
    for (const [x, y, z, r] of hillCoords) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), grassMat);
      m.scale.set(1.4, 0.52, 1.2);
      m.position.set(x, y, z);
      group.add(m);
    }

    // Floating cloud sea clusters & distant sky island
    const clouds: THREE.Group[] = [];
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      const ang = (i / 12) * Math.PI * 2;
      const dist = 10 + (i % 3) * 5.5;
      c.position.set(
        Math.cos(ang) * dist,
        -0.5 + (i % 4) * 1.4,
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

    // Distant floating temple island
    const floatingIsland = new THREE.Group();
    floatingIsland.position.set(4.5, 3.2, -16);
    const islandRock = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.6, 8), cliffMat);
    islandRock.rotation.x = Math.PI;
    islandRock.position.y = -1.8;
    floatingIsland.add(islandRock);
    const islandTop = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.5, 0.5, 10), grassMat);
    floatingIsland.add(islandTop);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.8, 6), tileMat);
    spire.position.y = 1.6;
    floatingIsland.add(spire);
    group.add(floatingIsland);

    // Animated golden-white Sky Butterflies!
    const butterflies: THREE.Group[] = [];
    const bfMat = createGlowMaterial('#fff2a6', 1.65);
    for (let i = 0; i < 18; i++) {
      const bf = new THREE.Group();
      const wingGeo = new THREE.PlaneGeometry(0.11, 0.14);
      const leftW = new THREE.Mesh(wingGeo, bfMat);
      leftW.position.x = -0.055;
      const rightW = new THREE.Mesh(wingGeo, bfMat);
      rightW.position.x = 0.055;
      bf.add(leftW, rightW);
      bf.userData = {
        leftW,
        rightW,
        radius: 1.4 + Math.random() * 3.6,
        speed: 0.35 + Math.random() * 0.45,
        height: 0.7 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
      };
      butterflies.push(bf);
      group.add(bf);
    }

    return {
      group,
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
          bf.rotation.y = -a;
          const flap = Math.sin(elapsed * 12 + (d.phase as number)) * 0.75;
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

    // Mossy stone forest floor
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 0.28, 24), mossMat);
    floor.position.y = -0.14;
    floor.receiveShadow = true;
    group.add(floor);

    const outerPond = new THREE.Mesh(
      new THREE.CircleGeometry(42, 48),
      createSkyMaterial({ color: '#10242d', roughness: 0.25, metalness: 0.2 })
    );
    outerPond.rotation.x = -Math.PI * 0.5;
    outerPond.position.y = -0.18;
    group.add(outerPond);

    // Towering silhouetted ancient forest trees
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.15;
      const dist = 6.2 + (i % 3) * 3.2;
      const h = 11 + (i % 4) * 3.5;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.62, h, 8),
        treeMat
      );
      trunk.position.set(Math.cos(ang) * dist, h * 0.5 - 0.5, Math.sin(ang) * dist);
      trunk.rotation.z = (Math.random() - 0.5) * 0.08;
      group.add(trunk);
    }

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

    // Ethereal glowing Sky Jellyfish floating gently in mid-air
    const jellies: THREE.Group[] = [];
    const jellyMat = createGlowMaterial('#8efaf0', 1.45, 0.72);
    const jellyCoords: [number, number, number][] = [
      [-2.8, 2.4, -3.5],
      [3.1, 2.9, -4.2],
      [0.4, 3.6, -5.8],
      [-4.2, 3.2, -6.2],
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
    const rainCount = 160;
    const rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 16;
      const ry = Math.random() * 10;
      const rz = (Math.random() - 0.5) * 16;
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

    return {
      group,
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

    // Dramatic snow-capped mountain silhouettes along horizon
    const mtnMat = createSkyMaterial({
      color: '#5c4166',
      rimColor: '#ffb578',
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
      [-16, -24, 9.5, 12],
      [-7, -28, 8.5, 14.5],
      [8, -26, 9.0, 13.5],
      [18, -22, 10.0, 11.5],
      [-22, -12, 8.0, 9.5],
      [22, -10, 8.5, 10.0],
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
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 8), poleMat);
      pole.position.set(side * 4.4, 2.1, -5.5);
      group.add(pole);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 2.1, 4, 8), flagMat);
      flag.position.set(side * 4.4 + side * 0.42, 3.0, -5.5);
      flags.push(flag);
      group.add(flag);
    }

    // Golden sunset dust motes
    const motes = this.createFloatingParticles(65, '#ffd88a', 9.0, 4.2, 0.042);
    group.add(motes.group);

    return {
      group,
      update: (elapsed) => {
        ice.uniforms.uTime.value = elapsed;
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

    // Floating circular celestial stone dais
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 1.75, 0.32, 24), stoneMat);
    dais.position.y = -0.16;
    dais.receiveShadow = true;
    group.add(dais);

    // Glowing star-wheel pattern on top
    const goldGlow = createGlowMaterial('#ffe294', 1.65);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.81, 48), goldGlow);
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.006;
    group.add(outerRing);

    const innerStarRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 0.99, 6), goldGlow);
    innerStarRing.rotation.x = -Math.PI * 0.5;
    innerStarRing.position.y = 0.006;
    group.add(innerStarRing);

    // Orbiting huge golden astronomical constellation rings
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.022, 8, 64), goldGlow);
    ringA.position.y = 1.6;
    ringA.rotation.x = Math.PI * 0.42;
    group.add(ringA);

    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(6.4, 0.018, 8, 72),
      createGlowMaterial('#8ec4ff', 1.45)
    );
    ringB.position.y = 2.0;
    ringB.rotation.x = -Math.PI * 0.36;
    ringB.rotation.y = 0.4;
    group.add(ringB);

    // Floating monolith pillars around the void
    const monoliths: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dist = 7.5 + (i % 2) * 2.5;
      const h = 2.6 + (i % 3) * 1.4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.65, h, 0.65), stoneMat);
      m.position.set(Math.cos(a) * dist, 0.5 + (i % 3) * 1.1, Math.sin(a) * dist);
      m.userData = { baseY: m.position.y, phase: i * 0.85 };
      monoliths.push(m);
      group.add(m);
    }

    // Levitating warm candles drifting around the Vault dais
    const floatCandles: THREE.Group[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = 2.5 + (i % 3) * 0.85;
      const c = this.createCandle(0.22);
      c.position.set(Math.cos(a) * r, 0.55 + (i % 4) * 0.55, Math.sin(a) * r);
      c.userData = { baseY: c.position.y, phase: i * 1.1 };
      floatCandles.push(c);
      group.add(c);
    }

    // Ascending cosmic stardust
    const stardust = this.createFloatingParticles(95, '#b8dcff', 11.0, 6.5, 0.048);
    group.add(stardust.group);

    return {
      group,
      update: (elapsed, delta) => {
        ringA.rotation.z += delta * 0.14;
        ringB.rotation.z -= delta * 0.09;
        monoliths.forEach((m) => {
          m.position.y = (m.userData.baseY as number) + Math.sin(elapsed * 0.7 + (m.userData.phase as number)) * 0.25;
        });
        floatCandles.forEach((c) => {
          c.position.y = (c.userData.baseY as number) + Math.sin(elapsed * 1.3 + (c.userData.phase as number)) * 0.18;
        });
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
    const mat = createGlowMaterial(colorHex, 1.75);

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
