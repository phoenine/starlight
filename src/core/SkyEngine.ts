import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CameraFocus } from '../types/wardrobe';

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

interface SparkleParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class SkyEngine {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly controls: OrbitControls;
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;
  public readonly gltfLoader: GLTFLoader;

  private readonly pmremGenerator: THREE.PMREMGenerator;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  private container: HTMLElement;
  private clock = new THREE.Clock();
  private animFrameId = 0;
  private updateCallbacks: ((elapsed: number, delta: number) => void)[] = [];

  // Smooth camera transition
  private cameraAnimActive = false;
  private camStartPos = new THREE.Vector3();
  private camStartTarget = new THREE.Vector3();
  private camEndPos = new THREE.Vector3();
  private camEndTarget = new THREE.Vector3();
  private camAnimProgress = 0;
  private camAnimDuration = 0.72;

  private photoMode = false;
  private lastFocus: CameraFocus = 'full';
  private lastCharHeight = 1.0;
  private anchor = new THREE.Vector3();

  // Sparkle burst effect on outfit swap
  private sparkleGroup = new THREE.Group();
  private sparkles: SparkleParticle[] = [];
  private sparkleGeo = new THREE.OctahedronGeometry(0.036, 0);

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#353963', 0.015);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 180);
    this.camera.position.set(0.35, 1.58, 4.35);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.58;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Post-processing with selective dreamy Bloom (threshold > 1.0 so ONLY true emissive light glows!)
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.22, // strength — soft dreamy halo without blowing out white hair/sky
      0.55, // radius
      1.05  // threshold — strictly above LDR 1.0 so white surfaces never white-out
    );
    // A single non-finite HDR sample can spread across the frame through
    // the bloom blur pyramid. Test the exponent bits directly since ANGLE
    // can optimize away isnan() on Windows even for HDR texture samples.
    const highPass = this.bloomPass.materialHighPassFilter;
    highPass.fragmentShader = highPass.fragmentShader.replace(
      'float v = luminance( texel.xyz );',
      `uvec4 exponentBits = floatBitsToUint(texel) & uvec4(0x7f800000u);
       if (any(equal(exponentBits, uvec4(0x7f800000u)))) texel = vec4(0.0);
       float v = luminance( texel.xyz );`
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.05, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.85;
    this.controls.maxDistance = 13.5;
    this.controls.minPolarAngle = Math.PI * 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this.controls.rotateSpeed = 0.72;
    this.controls.update();

    // Stop camera auto-transition if user manually grabs the view
    this.controls.addEventListener('start', () => {
      this.cameraAnimActive = false;
    });

    this.gltfLoader = new GLTFLoader();
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.scene.add(this.sparkleGroup);

    window.addEventListener('resize', this.handleResize);
  }

  public onUpdate(cb: (elapsed: number, delta: number) => void): void {
    this.updateCallbacks.push(cb);
  }

  public start(): void {
    const loop = () => {
      this.animFrameId = requestAnimationFrame(loop);
      const delta = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.getElapsedTime();

      this.updateCameraTransition(delta);
      this.updateSparkles(delta);

      for (const cb of this.updateCallbacks) {
        cb(elapsed, delta);
      }

      this.controls.update();
      this.composer.render();
    };
    loop();
  }

  public setPhotoMode(enabled: boolean): void {
    this.photoMode = enabled;
    this.focusCamera(this.lastFocus, this.lastCharHeight, this.anchor);
  }

  public focusNestEdit(sidebarVisible = true): void {
    const isDesktopSidebar = sidebarVisible && window.innerWidth > 900;
    const xShift = isDesktopSidebar ? 0.65 : 0;
    this.camStartPos.copy(this.camera.position);
    this.camStartTarget.copy(this.controls.target);
    this.camEndPos.set(xShift, 6.15, 7.55);
    this.camEndTarget.set(xShift, 0.55, -0.35);
    this.camAnimProgress = 0;
    this.cameraAnimActive = true;
  }

  public followDisplacement(deltaPos: THREE.Vector3): void {
    if (deltaPos.lengthSq() < 1e-8) return;
    if (this.cameraAnimActive) {
      this.camStartPos.add(deltaPos);
      this.camEndPos.add(deltaPos);
      this.camStartTarget.add(deltaPos);
      this.camEndTarget.add(deltaPos);
    }
    this.camera.position.add(deltaPos);
    this.controls.target.add(deltaPos);
    this.anchor.add(deltaPos);
  }

  public focusCamera(focus: CameraFocus, characterHeight = 1.0, anchor?: THREE.Vector3): void {
    if (anchor) this.anchor.copy(anchor);
    this.lastFocus = focus;
    this.lastCharHeight = characterHeight;
    const h = characterHeight;
    const ax = anchor ? anchor.x : 0;
    const az = anchor ? anchor.z : 0;

    // Offset target slightly toward the right sidebar on desktop so the character is visually
    // centered in the unobstructed left viewport; dead-center in Photo Mode!
    const isDesktopSidebar = !this.photoMode && window.innerWidth > 900;
    // Keep the dye target above the bottom wardrobe on narrow screens.
    const bottomPanel = !this.photoMode && !isDesktopSidebar;
    const {clientWidth:w,clientHeight:vh} = this.container;
    if (bottomPanel) this.camera.setViewOffset(w,vh,0,vh*0.19,w,vh);
    else this.camera.clearViewOffset();
    const xShift = isDesktopSidebar ? 0.52 : 0;
    const xShiftBack = isDesktopSidebar ? -0.52 : 0;
    const xShiftHead = isDesktopSidebar ? 0.30 : 0;

    const presets: Record<CameraFocus, CameraPreset> = {
      full: {
        pos: new THREE.Vector3(ax + 0.42 + xShift, 1.48 * h + 0.12, az + 4.25),
        target: new THREE.Vector3(ax + xShift, 0.98 * h, az),
      },
      head: {
        pos: new THREE.Vector3(ax + 0.24 + xShiftHead, 1.56 * h + 0.06, az + 2.30),
        target: new THREE.Vector3(ax + xShiftHead, 1.42 * h, az),
      },
      back: {
        pos: new THREE.Vector3(ax - 0.95 + xShiftBack, 1.52 * h + 0.12, az - 3.75),
        target: new THREE.Vector3(ax + xShiftBack, 1.04 * h, az),
      },
      wide: {
        pos: new THREE.Vector3(ax + 0.95 + xShift * 1.25, 2.15, az + 8.8),
        target: new THREE.Vector3(ax + xShift * 1.25, 1.05 * h, az),
      },
    };

    const preset = presets[focus];
    if (bottomPanel) preset.pos.sub(preset.target).multiplyScalar(1.5).add(preset.target);
    this.camStartPos.copy(this.camera.position);
    this.camStartTarget.copy(this.controls.target);
    this.camEndPos.copy(preset.pos);
    this.camEndTarget.copy(preset.target);
    this.camAnimProgress = 0;
    this.cameraAnimActive = true;
  }

  public setBloomStrength(strength: number): void {
    this.bloomPass.strength = strength;
  }

  /**
   * Emits a gentle rising burst of starlight motes around the character on item change.
   */
  public triggerSparkleBurst(colorHex = '#ffe7a6', centerY = 1.1, centerX = 0, centerZ = 0): void {
    const baseColor = new THREE.Color(colorHex).multiplyScalar(1.7);
    const count = 24;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: baseColor,
        toneMapped: false,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.sparkleGeo, mat);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radius = 0.25 + Math.random() * 0.42;
      mesh.position.set(
        centerX + Math.cos(angle) * radius,
        centerY + (Math.random() - 0.5) * 0.7,
        centerZ + Math.sin(angle) * radius
      );
      const scale = 0.5 + Math.random() * 0.9;
      mesh.scale.setScalar(scale);
      this.sparkleGroup.add(mesh);

      this.sparkles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * (0.28 + Math.random() * 0.35),
          0.55 + Math.random() * 0.85,
          Math.sin(angle) * (0.28 + Math.random() * 0.35)
        ),
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
      });
    }
  }

  /**
   * Renders a crisp current frame and returns a PNG data URL for Photo Mode download.
   */
  public captureSnapshot(): string {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  /**
   * Generates a soft Sky-tinted PMREM IBL environment map matching the current realm
   * so PBR models (including Blender/Hunyuan 3D GLBs) receive realistic atmospheric bounce light.
   */
  public updateEnvironment(zenithHex: string, horizonHex: string, groundHex: string): void {
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(10, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(zenithHex) },
        uHorizon: { value: new THREE.Color(horizonHex) },
        uGround: { value: new THREE.Color(groundHex) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vPos;
        void main() {
          float h = vPos.y;
          vec3 col = h >= 0.0
            ? mix(uHorizon, uZenith, smoothstep(0.0, 0.75, h))
            : mix(uHorizon, uGround, smoothstep(0.0, -0.55, h));
          gl_FragColor = vec4(col * 0.55, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const nextRT = this.pmremGenerator.fromScene(envScene, 0.04);
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
    }
    this.currentEnvRT = nextRT;
    this.scene.environment = nextRT.texture;
    this.scene.environmentIntensity = 0.48;
    domeGeo.dispose();
    domeMat.dispose();
  }

  /**
   * Extension hook: load an external .glb cosmetic/character asset into any slot.
   */
  public async loadGlbAsset(url: string): Promise<THREE.Group> {
    const gltf = await this.gltfLoader.loadAsync(url);
    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return gltf.scene;
  }

  private updateCameraTransition(delta: number): void {
    if (!this.cameraAnimActive) return;
    this.camAnimProgress = Math.min(1, this.camAnimProgress + delta / this.camAnimDuration);
    // Smooth ease-out cubic
    const t = 1 - Math.pow(1 - this.camAnimProgress, 3);
    this.camera.position.lerpVectors(this.camStartPos, this.camEndPos, t);
    this.controls.target.lerpVectors(this.camStartTarget, this.camEndTarget, t);
    if (this.camAnimProgress >= 1) {
      this.cameraAnimActive = false;
    }
  }

  private updateSparkles(delta: number): void {
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const p = this.sparkles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.sparkleGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.sparkles.splice(i, 1);
        continue;
      }
      const progress = p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, delta);
      p.vel.multiplyScalar(0.96);
      p.mesh.rotation.y += delta * 4.5;
      p.mesh.rotation.x += delta * 2.5;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 1 - progress * progress;
      p.mesh.scale.setScalar((1 - progress * 0.65) * 0.9);
    }
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.focusCamera(this.lastFocus,this.lastCharHeight,this.anchor);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    if (this.currentEnvRT) this.currentEnvRT.dispose();
    this.pmremGenerator.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
