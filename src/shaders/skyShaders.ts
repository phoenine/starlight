import * as THREE from 'three';

export interface RimMaterialOptions {
  color: THREE.ColorRepresentation;
  rimColor?: THREE.ColorRepresentation;
  rimPower?: number;
  rimStrength?: number;
  roughness?: number;
  metalness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  flatShading?: boolean;
}

/**
 * Stylized Sky-inspired material: soft matte PBR + luminous Fresnel rim light
 * so low-poly silhouettes feel handcrafted, airy, and radiant.
 */
export function createSkyMaterial(options: RimMaterialOptions): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: options.color,
    roughness: options.roughness ?? 0.68,
    metalness: options.metalness ?? 0.06,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    flatShading: options.flatShading ?? false,
  });

  const rimColor = new THREE.Color(options.rimColor ?? '#fff2d6');
  const rimPower = options.rimPower ?? 2.8;
  const rimStrength = options.rimStrength ?? 0.24;

  const uniforms = {
    uRimColor: { value: rimColor },
    uRimPower: { value: rimPower },
    uRimStrength: { value: rimStrength },
  };

  mat.userData.skyUniforms = uniforms;
  mat.customProgramCacheKey = () => 'sky-rim-standard-v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `vec3 skyViewDir = normalize(vViewPosition);
        float skyFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), skyViewDir)), 0.0, 1.0), uRimPower);
        gl_FragColor.rgb += uRimColor * skyFresnel * uRimStrength;
        #include <tonemapping_fragment>`
      );
  };

  return mat;
}

export interface CapeShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uRimColor: { value: THREE.Color };
  uRimPower: { value: number };
  uRimStrength: { value: number };
  uStarry: { value: number };
  uTrimColor: { value: THREE.Color };
}

/**
 * Cape material with gentle vertex wind billow + Fresnel glow + optional starry twinkle.
 * Cape meshes are authored with collar at y = 0 and hem down to y ≈ -0.95.
 */
export function createCapeMaterial(options: {
  color: THREE.ColorRepresentation;
  rimColor: THREE.ColorRepresentation;
  trimColor: THREE.ColorRepresentation;
  transparent?: boolean;
  opacity?: number;
  starry?: boolean;
  windStrength?: number;
}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: options.color,
    roughness: 0.62,
    metalness: 0.08,
    side: THREE.DoubleSide,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  });

  const uniforms: CapeShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: options.windStrength ?? 1.0 },
    uRimColor: { value: new THREE.Color(options.rimColor) },
    uRimPower: { value: 2.2 },
    uRimStrength: { value: options.starry ? 0.65 : 0.45 },
    uStarry: { value: options.starry ? 1.0 : 0.0 },
    uTrimColor: { value: new THREE.Color(options.trimColor) },
  };

  mat.userData.capeUniforms = uniforms;
  mat.customProgramCacheKey = () => 'sky-cape-wind-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocalPos = position;
        float hemWeight = smoothstep(-0.08, -0.95, position.y);
        float waveA = sin(uTime * 2.1 + position.x * 4.5 + position.y * 3.0);
        float waveB = cos(uTime * 1.45 - position.z * 3.8 + position.y * 2.4);
        transformed.z -= (0.042 * waveA + 0.024 * waveB) * hemWeight * uWindStrength;
        transformed.x += (0.018 * waveB) * hemWeight * uWindStrength;
        transformed.y += 0.01 * sin(uTime * 1.8 + position.x * 3.0) * hemWeight * uWindStrength;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;
        uniform float uStarry;
        uniform vec3 uTrimColor;
        varying vec3 vLocalPos;

        float capeHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `vec3 capeViewDir = normalize(vViewPosition);
        float capeFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), capeViewDir)), 0.0, 1.0), uRimPower);
        float hemGlow = smoothstep(-0.62, -0.95, vLocalPos.y) * 0.22;
        gl_FragColor.rgb += uRimColor * capeFresnel * uRimStrength;
        gl_FragColor.rgb += uTrimColor * hemGlow;
        if (uStarry > 0.5) {
          vec2 st = floor(vec2(vLocalPos.x * 16.0, vLocalPos.y * 16.0));
          vec2 f = fract(vec2(vLocalPos.x * 16.0, vLocalPos.y * 16.0)) - 0.5;
          float r = capeHash(st);
          if (r > 0.84) {
            float d = length(f);
            float twinkle = 0.55 + 0.45 * sin(uTime * 3.2 + r * 40.0);
            float star = smoothstep(0.24, 0.02, d) * twinkle;
            gl_FragColor.rgb += uTrimColor * star * 1.9;
          }
        }
        #include <tonemapping_fragment>`
      );
  };

  return mat;
}

/**
 * Pure glowing accent material tuned to trigger UnrealBloomPass selectively.
 */
export function createGlowMaterial(
  color: THREE.ColorRepresentation,
  intensity = 1.65,
  opacity = 1
): THREE.MeshBasicMaterial {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({
    color: c,
    toneMapped: false,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
}

/**
 * Enhances an imported PBR MeshStandardMaterial (from Blender / Hunyuan 3D GLB) with
 * Sky-style warm-cool shadow lifting & subtle Fresnel rim radiance while preserving all PBR maps!
 */
export function enhanceGlbSkyMaterial(
  mat: THREE.MeshStandardMaterial,
  rimColorHex: THREE.ColorRepresentation = '#ffe8b8'
): void {
  mat.roughness = Math.max(mat.roughness, 0.58);
  mat.envMapIntensity = 0.55;

  const uniforms = {
    uRimColor: { value: new THREE.Color(rimColorHex) },
    uShadowTint: { value: new THREE.Color('#4a558c') },
  };
  mat.userData.glbSkyUniforms = uniforms;
  mat.customProgramCacheKey = () => 'sky-glb-pbr-enhance-v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uShadowTint = uniforms.uShadowTint;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform vec3 uShadowTint;`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `vec3 glbViewDir = normalize(vViewPosition);
        vec3 glbN = normalize(normal);
        float glbFresnel = pow(1.0 - clamp(abs(dot(glbN, glbViewDir)), 0.0, 1.0), 2.5);
        // Lift dark shadows slightly with dreamy cool-blue Sky ambient bounce
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        gl_FragColor.rgb += uShadowTint * (1.0 - smoothstep(0.0, 0.35, lum)) * 0.14;
        // Soft sunlit edge rim (subtle so bright surfaces stay crisp)
        gl_FragColor.rgb += uRimColor * glbFresnel * 0.20;
        #include <tonemapping_fragment>`
      );
  };
  mat.needsUpdate = true;
}

/**
 * Stylized wind-swept grass shader for Daylight Prairie (InstancedMesh).
 */
export function createStylizedGrassMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: { uTime: { value: number } };
} {
  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vHeight;
      varying float vWave;
      void main() {
        vHeight = uv.y;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float wave = sin(uTime * 2.1 + worldPos.x * 0.85 + worldPos.z * 0.65)
                   + cos(uTime * 1.4 - worldPos.x * 0.45 + worldPos.z * 0.9) * 0.5;
        vWave = wave * 0.5 + 0.5;
        float bend = uv.y * uv.y;
        worldPos.x += wave * 0.095 * bend;
        worldPos.z += wave * 0.05 * bend;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vHeight;
      varying float vWave;
      void main() {
        vec3 rootCol = vec3(0.18, 0.44, 0.26);
        vec3 midCol  = vec3(0.34, 0.64, 0.35);
        vec3 tipCol  = vec3(0.62, 0.78, 0.42);
        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.6, vHeight));
        col = mix(col, tipCol, smoothstep(0.55, 1.0, vHeight));
        col += vec3(0.08, 0.10, 0.04) * vWave * vHeight;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { material, uniforms };
}

/**
 * Stylized subsurface-scattering (SSS) billowing cloud shader for Prairie & Home.
 */
export function createStylizedCloudMaterial(
  baseColor: THREE.ColorRepresentation = '#fff9f2',
  shadowColor: THREE.ColorRepresentation = '#a8c6e8',
  sunRimColor: THREE.ColorRepresentation = '#fff1c9',
  sunDir: THREE.Vector3 = new THREE.Vector3(0.35, 0.46, -0.82)
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseColor) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uSunRimColor: { value: new THREE.Color(sunRimColor) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uShadowColor;
      uniform vec3 uSunRimColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(cameraPosition - vWorldPos);
        vec3 l = normalize(uSunDir);
        // Wrap lighting so clouds look fluffy and never harsh
        float wrap = clamp((dot(n, l) + 0.55) / 1.55, 0.0, 1.0);
        vec3 col = mix(uShadowColor, uBaseColor, smoothstep(0.0, 1.0, wrap));
        // Forward-scattered golden/warm rim glow
        float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.2);
        float sunGlow = pow(max(dot(-v, l), 0.0), 3.0) * 0.5 + 0.5;
        col += uSunRimColor * fresnel * sunGlow * 0.48;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export interface SkyDomeUniforms {
  uTime: { value: number };
  uZenith: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uNadir: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSunSize: { value: number };
  uCloudColor: { value: THREE.Color };
  uCloudOpacity: { value: number };
  uStarIntensity: { value: number };
}

/**
 * Atmospheric multi-stop gradient sky dome with glowing sun/moon, stylized clouds, and twinkling stars.
 */
export function createSkyDome(): { mesh: THREE.Mesh; uniforms: SkyDomeUniforms } {
  const uniforms: SkyDomeUniforms = {
    uTime: { value: 0 },
    uZenith: { value: new THREE.Color('#19214d') },
    uMid: { value: new THREE.Color('#4d4b7d') },
    uHorizon: { value: new THREE.Color('#f2a47e') },
    uNadir: { value: new THREE.Color('#1b2240') },
    uSunDir: { value: new THREE.Vector3(-0.35, 0.28, -0.89).normalize() },
    uSunColor: { value: new THREE.Color('#ffe2ad') },
    uSunSize: { value: 0.045 },
    uCloudColor: { value: new THREE.Color('#ffd4b8') },
    uCloudOpacity: { value: 0.42 },
    uStarIntensity: { value: 0.7 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uNadir;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunSize;
      uniform vec3 uCloudColor;
      uniform float uCloudOpacity;
      uniform float uStarIntensity;

      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p *= 2.05;
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // 4-stop smooth atmospheric gradient
        vec3 col = uHorizon;
        if (h >= 0.0) {
          float tMid = smoothstep(0.0, 0.34, h);
          float tZen = smoothstep(0.22, 0.88, h);
          col = mix(uHorizon, uMid, tMid);
          col = mix(col, uZenith, tZen);
        } else {
          col = mix(uHorizon, uNadir, smoothstep(0.0, -0.45, h));
        }

        // Sun / Moon disc & atmospheric halo (clamped softly so bright skies stay dreamy)
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunDisc = smoothstep(1.0 - uSunSize * 0.14, 1.0 - uSunSize * 0.04, sunDot);
        float sunHalo = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 70.0) * 0.45;
        col += uSunColor * (sunHalo + sunDisc * 0.85);

        // Stylized painted clouds drifting across upper sky
        if (h > 0.015 && uCloudOpacity > 0.01) {
          vec2 cloudUV = dir.xz / (h + 0.24) * 1.15;
          cloudUV.x += uTime * 0.016;
          cloudUV.y += uTime * 0.006;
          float n = fbm(cloudUV);
          float cloudMask = smoothstep(0.46, 0.76, n) * smoothstep(0.015, 0.22, h) * smoothstep(0.85, 0.28, h);
          col = mix(col, uCloudColor, cloudMask * uCloudOpacity);
        }

        // Twinkling procedural starfield in upper sky
        if (h > 0.08 && uStarIntensity > 0.01) {
          vec2 starUV = vec2(atan(dir.x, dir.z) * 18.0, asin(clamp(h, -1.0, 1.0)) * 36.0);
          vec2 cell = floor(starUV);
          vec2 local = fract(starUV) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.945) {
            float d = length(local);
            float twinkle = 0.55 + 0.45 * sin(uTime * 2.4 + rnd * 90.0);
            float star = smoothstep(0.22, 0.02, d) * twinkle * smoothstep(0.08, 0.35, h);
            col += vec3(1.0, 0.97, 0.90) * star * uStarIntensity * 1.45;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(85, 48, 32), material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export interface WaterUniforms {
  uTime: { value: number };
  uDeepColor: { value: THREE.Color };
  uShallowColor: { value: THREE.Color };
  uReflectionColor: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uRippleScale: { value: number };
}

/**
 * Shimmering water/ice overlay shader layered cleanly over a real-time Planar Reflector
 * so both live character reflections AND gentle Sky ripples/sun sparkles shine together!
 */
export function createMirrorWaterMaterial(options: {
  deepColor: THREE.ColorRepresentation;
  shallowColor: THREE.ColorRepresentation;
  reflectionColor: THREE.ColorRepresentation;
  sunColor: THREE.ColorRepresentation;
  sunDir: THREE.Vector3;
  rippleScale?: number;
  baseOpacity?: number;
}): { material: THREE.ShaderMaterial; uniforms: WaterUniforms } {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(options.deepColor) },
    uShallowColor: { value: new THREE.Color(options.shallowColor) },
    uReflectionColor: { value: new THREE.Color(options.reflectionColor) },
    uSunDir: { value: options.sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(options.sunColor) },
    uRippleScale: { value: options.rippleScale ?? 1.0 },
  };
  const baseOpacity = options.baseOpacity ?? 0.54;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...(uniforms as unknown as Record<string, THREE.IUniform>),
      uBaseOpacity: { value: baseOpacity },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uReflectionColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uRippleScale;
      uniform float uBaseOpacity;

      varying vec3 vWorldPos;

      void main() {
        float dist = length(vWorldPos.xz);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        // Gentle concentric & cross ripples
        float r1 = sin(dist * 2.6 - uTime * 1.45) * 0.5 + 0.5;
        float r2 = sin(vWorldPos.x * 1.9 + vWorldPos.z * 1.5 + uTime * 1.15) * 0.5 + 0.5;
        float ripple = (r1 * 0.6 + r2 * 0.4) * uRippleScale;

        vec3 n = normalize(vec3(
          (r2 - 0.5) * 0.08 * uRippleScale,
          1.0,
          (r1 - 0.5) * 0.08 * uRippleScale
        ));

        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5);
        vec3 baseWater = mix(uShallowColor, uDeepColor, smoothstep(2.0, 22.0, dist));
        vec3 col = mix(baseWater, uReflectionColor, clamp(fresnel * 0.72 + 0.12, 0.0, 0.85));

        // Shimmering specular sunlight/moonlight path
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 68.0) * 1.35;
        float broadGlow = pow(max(dot(n, halfVec), 0.0), 12.0) * 0.28;
        col += uSunColor * (spec + broadGlow);

        // Soft shoreline foam/light ring near stone dais
        float shoreRing = smoothstep(2.85, 2.25, dist) * smoothstep(1.85, 2.18, dist);
        col += uReflectionColor * shoreRing * (0.34 + 0.2 * ripple);

        // Keep inner reflection clear so the live Reflector shows the character's mirror silhouette!
        float innerClarity = mix(uBaseOpacity * 0.72, uBaseOpacity * 1.25, smoothstep(2.5, 16.0, dist));
        float alpha = clamp(innerClarity + spec * 0.35 + shoreRing * 0.25, 0.0, 0.94);
        alpha *= smoothstep(56.0, 22.0, dist);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return { material, uniforms };
}
