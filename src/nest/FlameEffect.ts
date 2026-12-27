import * as THREE from 'three';

export interface FlameOptions {
  /** Flame height in metres. */
  height: number;
  /** Maximum flame radius in metres. */
  radius: number;
  /** Organic sway & licking intensity (0.6 = calm candle, 1.4 = roaring hearth). */
  turbulence?: number;
  /** Number of rising golden ember sparks (0 to disable). */
  sparkCount?: number;
  /** Vertical travel distance of rising sparks in metres. */
  sparkRise?: number;
  /** Horizontal spread radius of sparks. */
  sparkSpread?: number;
  /** Halo glow radius multiplier relative to height. */
  haloScale?: number;
  /** Deterministic phase offset so adjacent flames never dance identically. */
  seed?: number;
}

export interface FlameAnimator {
  update: (elapsed: number, delta: number) => void;
}

let sharedTeardropGeo: THREE.LatheGeometry | null = null;
let sharedHaloTex: THREE.CanvasTexture | null = null;
let sharedSparkTex: THREE.CanvasTexture | null = null;

function getTeardropGeometry(): THREE.LatheGeometry {
  if (!sharedTeardropGeo) {
    // Smooth teardrop profile anchored at y = 0 (wick), widest near y = 0.28, fine tip at y = 1.0
    const pts: THREE.Vector2[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = Math.sin(Math.pow(t, 0.72) * Math.PI) * Math.pow(1 - t, 0.48) * 1.15;
      pts.push(new THREE.Vector2(Math.max(0.0001, r), t));
    }
    sharedTeardropGeo = new THREE.LatheGeometry(pts, 18);
    sharedTeardropGeo.computeVertexNormals();
  }
  return sharedTeardropGeo;
}

function getHaloTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (!sharedHaloTex) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
    g.addColorStop(0.24, 'rgba(255, 214, 130, 0.62)');
    g.addColorStop(0.58, 'rgba(255, 146, 62, 0.22)');
    g.addColorStop(1, 'rgba(255, 100, 30, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    sharedHaloTex = new THREE.CanvasTexture(canvas);
    sharedHaloTex.colorSpace = THREE.SRGBColorSpace;
  }
  return sharedHaloTex;
}

function getSparkTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (!sharedSparkTex) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 252, 232, 1.0)');
    g.addColorStop(0.35, 'rgba(255, 198, 96, 0.85)');
    g.addColorStop(0.75, 'rgba(255, 118, 42, 0.25)');
    g.addColorStop(1, 'rgba(255, 90, 20, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    sharedSparkTex = new THREE.CanvasTexture(canvas);
    sharedSparkTex.colorSpace = THREE.SRGBColorSpace;
  }
  return sharedSparkTex;
}

function createFlameShaderMaterial(turbulence: number, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uTurb: { value: turbulence },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uTurb;
      uniform float uSeed;
      varying float vHeight;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vHeight = clamp(position.y, 0.0, 1.0);
        vec3 pos = position;

        // Smooth anchored sway — zero drift at wick (y=0), expressive dance at tip (y=1)
        float h2 = vHeight * vHeight;
        float swayX = sin(uTime * 5.1 + uSeed + vHeight * 4.4) * 0.16
                    + cos(uTime * 8.6 + uSeed * 1.9 - vHeight * 6.2) * 0.08;
        float swayZ = cos(uTime * 4.7 + uSeed * 2.3 + vHeight * 4.0) * 0.14
                    + sin(uTime * 7.9 + uSeed * 1.3 - vHeight * 5.8) * 0.07;

        pos.x += swayX * h2 * uTurb;
        pos.z += swayZ * h2 * uTurb;

        // Gentle breathing stretch & flickering lick ripples
        float breath = 1.0 + sin(uTime * 6.4 + uSeed) * 0.075 * uTurb
                           + cos(uTime * 11.3 + uSeed * 2.1) * 0.035 * uTurb;
        pos.y *= breath;

        float ripple = sin(uTime * 10.5 - vHeight * 9.0 + uSeed * 3.1) * 0.07 * uTurb * vHeight;
        pos.xz *= (1.0 + ripple);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uTurb;
      uniform float uSeed;
      varying float vHeight;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        v += 0.58 * noise(p);
        v += 0.28 * noise(p * 2.1 + vec2(1.7, 3.2));
        v += 0.14 * noise(p * 4.3 - vec2(2.4, 1.1));
        return v;
      }

      void main() {
        // Rising flame turbulence
        vec2 nUv = vec2(vUv.x * 3.0 + uSeed, vHeight * 2.8 - uTime * (2.5 + uTurb * 0.9));
        float n = fbm(nUv);

        // Soft volumetric view-angle fade so flame never looks like a hard geometric cone
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float coreDensity = pow(clamp(ndv, 0.0, 1.0), 0.72);

        // Organic licking erosion near tip
        float tipMask = smoothstep(1.0, 0.28, vHeight + (n - 0.5) * 0.34 * uTurb);
        float baseMask = smoothstep(0.0, 0.12, vHeight);

        // Authentic Sky candlefire color ramp: subtle cool blue wick -> incandescent white-gold -> honey amber -> coral tip
        vec3 blueBase = vec3(0.45, 0.62, 1.35);
        vec3 hotCore  = vec3(2.25, 2.12, 1.72);
        vec3 midAmber = vec3(1.85, 1.12, 0.36);
        vec3 tipCoral = vec3(1.45, 0.42, 0.12);

        float heat = clamp(coreDensity * (1.12 - vHeight * 0.78) + (n - 0.48) * 0.28, 0.0, 1.0);
        vec3 col = mix(tipCoral, midAmber, smoothstep(0.12, 0.55, heat));
        col = mix(col, hotCore, smoothstep(0.52, 0.92, heat));
        col = mix(blueBase, col, smoothstep(0.02, 0.18, vHeight));

        float flicker = 0.92 + 0.12 * sin(uTime * 11.0 + uSeed * 2.0) * uTurb;
        float alpha = clamp(coreDensity * tipMask * baseMask * (0.78 + n * 0.35), 0.0, 1.0);
        gl_FragColor = vec4(col * flicker, alpha * 0.95);
      }
    `,
  });
}

/**
 * Creates a rich, multi-layered stylized Sky flame (GLSL dancing teardrop + inner hot core
 * + pulsing golden halo sprite + rising floating ember sparks).
 * Registers a `FlameAnimator` on `group.userData.flameAnimator`.
 */
export function createStylizedFlame(options: FlameOptions): THREE.Group {
  const {
    height,
    radius,
    turbulence = 0.8,
    sparkCount = 6,
    sparkRise = height * 3.2,
    sparkSpread = radius * 2.4,
    haloScale = 2.4,
    seed = Math.random() * 20,
  } = options;

  const group = new THREE.Group();
  const geo = getTeardropGeometry();

  // 1. Outer dancing volumetric teardrop shell
  const outerMat = createFlameShaderMaterial(turbulence, seed);
  const outerMesh = new THREE.Mesh(geo, outerMat);
  outerMesh.scale.set(radius, height, radius);
  outerMesh.renderOrder = 3;
  group.add(outerMesh);

  // 2. Bright incandescent inner core
  const innerMat = createFlameShaderMaterial(turbulence * 0.55, seed + 4.2);
  const innerMesh = new THREE.Mesh(geo, innerMat);
  innerMesh.scale.set(radius * 0.55, height * 0.66, radius * 0.55);
  innerMesh.position.y = height * 0.04;
  innerMesh.renderOrder = 4;
  group.add(innerMesh);

  // 3. Soft pulsing radial halo sprite
  const haloTex = getHaloTexture();
  let haloSprite: THREE.Sprite | null = null;
  const baseHaloSize = height * haloScale;
  if (haloTex) {
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: '#ffdf9e',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.y = height * 0.42;
    haloSprite.scale.set(baseHaloSize, baseHaloSize, 1);
    haloSprite.renderOrder = 2;
    group.add(haloSprite);
  }

  // 4. Rising floating ember sparks
  let sparkPosAttr: THREE.BufferAttribute | null = null;
  const sparkMeta: { progress: number; speed: number; angle: number; drift: number }[] = [];
  if (sparkCount > 0) {
    const positions = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
      const progress = i / sparkCount;
      const angle = seed + i * 2.39996;
      const drift = (0.35 + ((i * 37) % 10) * 0.065) * sparkSpread;
      sparkMeta.push({
        progress,
        speed: 0.38 + ((i * 23) % 7) * 0.065,
        angle,
        drift,
      });
      positions[i * 3] = Math.cos(angle) * drift * progress;
      positions[i * 3 + 1] = height * 0.4 + progress * sparkRise;
      positions[i * 3 + 2] = Math.sin(angle) * drift * progress;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkPosAttr = new THREE.BufferAttribute(positions, 3);
    sparkGeo.setAttribute('position', sparkPosAttr);

    const sparkTex = getSparkTexture();
    const sparkMat = new THREE.PointsMaterial({
      map: sparkTex,
      color: '#ffd478',
      size: Math.max(0.032, radius * 0.72),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      sizeAttenuation: true,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.renderOrder = 5;
    group.add(sparks);
  }

  const animator: FlameAnimator = {
    update(elapsed: number, delta: number) {
      outerMat.uniforms.uTime.value = elapsed;
      innerMat.uniforms.uTime.value = elapsed;

      if (haloSprite) {
        const pulse = 1 + Math.sin(elapsed * 7.4 + seed) * 0.09 + Math.cos(elapsed * 12.1 + seed * 1.4) * 0.04;
        haloSprite.scale.set(baseHaloSize * pulse, baseHaloSize * pulse, 1);
        (haloSprite.material as THREE.SpriteMaterial).opacity = 0.42 + (pulse - 1) * 0.65;
      }

      if (sparkPosAttr) {
        for (let i = 0; i < sparkMeta.length; i++) {
          const m = sparkMeta[i];
          m.progress = (m.progress + delta * m.speed) % 1;
          const p = m.progress;
          const swirl = m.angle + elapsed * 1.8 + p * 3.5;
          const spread = m.drift * Math.sin(p * Math.PI * 0.85);
          sparkPosAttr.setXYZ(
            i,
            Math.cos(swirl) * spread,
            height * 0.35 + p * sparkRise,
            Math.sin(swirl) * spread
          );
        }
        sparkPosAttr.needsUpdate = true;
      }
    },
  };

  group.userData.flameAnimator = animator;
  return group;
}

/**
 * Multi-tongue cozy hearth fire with pulsing glowing ember bed & rising embers.
 */
export function createHearthFire(seed = 1.7): THREE.Group {
  const group = new THREE.Group();

  // Pulsing glowing charcoal/ember bed beneath the logs
  const emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff6a22').multiplyScalar(1.45),
    transparent: true,
    opacity: 0.82,
    toneMapped: false,
  });
  const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.04, 14), emberMat);
  emberBed.position.set(0, 0.16, 0.04);
  group.add(emberBed);

  // Three layered flames (tall main tongue + two lively side tongues)
  const mainFlame = createStylizedFlame({
    height: 0.46,
    radius: 0.16,
    turbulence: 1.25,
    sparkCount: 16,
    sparkRise: 0.92,
    sparkSpread: 0.28,
    haloScale: 2.3,
    seed,
  });
  mainFlame.position.set(0, 0.2, 0.04);
  group.add(mainFlame);

  const leftFlame = createStylizedFlame({
    height: 0.31,
    radius: 0.11,
    turbulence: 1.35,
    sparkCount: 0,
    haloScale: 1.4,
    seed: seed + 3.7,
  });
  leftFlame.position.set(-0.14, 0.19, 0.06);
  group.add(leftFlame);

  const rightFlame = createStylizedFlame({
    height: 0.28,
    radius: 0.1,
    turbulence: 1.35,
    sparkCount: 0,
    haloScale: 1.4,
    seed: seed + 7.4,
  });
  rightFlame.position.set(0.14, 0.19, 0.05);
  group.add(rightFlame);

  const subAnimators = [
    mainFlame.userData.flameAnimator as FlameAnimator,
    leftFlame.userData.flameAnimator as FlameAnimator,
    rightFlame.userData.flameAnimator as FlameAnimator,
  ];
  // Clear child animator handles so parent traversal updates each sub-flame strictly once.
  delete mainFlame.userData.flameAnimator;
  delete leftFlame.userData.flameAnimator;
  delete rightFlame.userData.flameAnimator;
  group.userData.flameAnimator = {
    update(elapsed: number, delta: number) {
      for (const a of subAnimators) a.update(elapsed, delta);
      const glow = 1.25 + Math.sin(elapsed * 4.5 + seed) * 0.25;
      emberMat.color.set('#ff6a22').multiplyScalar(glow);
    },
  } satisfies FlameAnimator;

  return group;
}
