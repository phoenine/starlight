import * as THREE from 'three';
import type { SceneId } from '../types/wardrobe';
import { createGlowMaterial, createSkyMaterial } from '../shaders/skyShaders';
import { createStylizedFlame, type FlameAnimator } from '../nest/FlameEffect';
import { getNestTextures } from '../nest/NestTextures';

export type CandleStyle = 'single' | 'cluster' | 'cake';

export interface CandlePlacementSpec {
  id: string;
  label: string;
  style: CandleStyle;
  x: number;
  y: number;
  z: number;
  rotY?: number;
  initialLit: boolean;
  /** Whether a warm PointLight should illuminate nearby surfaces when lit. */
  hasLight?: boolean;
}

export interface CandleInteractInfo {
  id: string;
  label: string;
  lit: boolean;
  position: THREE.Vector3;
  interactRadius: number;
}

interface SubCandle {
  flameGroup: THREE.Group;
  animator: FlameAnimator;
  /** Local delay before this sub-candle ignites during cascading wave. */
  cascadeDelay: number;
  /** 0 = unlit, 1 = fully lit; animates smoothly with elastic ignition flare. */
  animProgress: number;
  igniting: boolean;
  extinguishing: boolean;
  delayTimer: number;
  worldTipOffset: THREE.Vector3;
}

interface LiveCandleCluster {
  spec: CandlePlacementSpec;
  group: THREE.Group;
  subCandles: SubCandle[];
  lit: boolean;
  light?: THREE.PointLight;
  targetLightIntensity: number;
  beacon?: THREE.Mesh;
  rippleRing?: THREE.Mesh;
  rippleAge: number;
  interactRadius: number;
}

interface FlyingSpark {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  age: number;
  duration: number;
  onArrive: () => void;
}

/** Curated scenic candle placements across all 5 outdoor realms (lit welcoming + unlit ignitable). */
export const REALM_CANDLES: Record<Exclude<SceneId, 'nest'>, readonly CandlePlacementSpec[]> = {
  home: [
    // Iconic unlit Sky candle cake to the right-front of the dais
    { id: 'home-cake-1', label: '大蜡烛堆', style: 'cake', x: 2.85, y: -0.04, z: 1.95, initialLit: false, hasLight: true },
    // Small clusters framing the benches & portal promenade (mix of lit & unlit)
    { id: 'home-cl-1', label: '星滩烛簇', style: 'cluster', x: -2.95, y: -0.04, z: 1.65, rotY: 0.4, initialLit: false, hasLight: true },
    { id: 'home-cl-2', label: '浅滩烛簇', style: 'cluster', x: -3.8, y: -0.04, z: -2.9, rotY: 1.1, initialLit: true, hasLight: true },
    { id: 'home-cl-3', label: '暮色烛簇', style: 'cluster', x: 3.8, y: -0.04, z: -2.9, rotY: -0.8, initialLit: false, hasLight: true },
    { id: 'home-cl-4', label: '石盆烛簇', style: 'cluster', x: 1.7, y: -0.04, z: -5.4, rotY: 2.1, initialLit: true },
    // Lone candles near stone basin & waterside
    { id: 'home-s-1', label: '孤烛', style: 'single', x: -1.65, y: -0.04, z: -5.4, initialLit: false },
    { id: 'home-s-2', label: '孤烛', style: 'single', x: 1.45, y: -0.04, z: 3.3, initialLit: false },
  ],
  prairie: [
    // Iconic candle cake in the sunny meadow
    { id: 'pr-cake-1', label: '云野大蜡烛堆', style: 'cake', x: 2.65, y: 0, z: -2.45, initialLit: false, hasLight: true },
    // Clusters near stone table, flower stall & wood bench
    { id: 'pr-cl-1', label: '草坡烛簇', style: 'cluster', x: -2.25, y: 0, z: 1.75, rotY: 0.6, initialLit: false, hasLight: true },
    { id: 'pr-cl-2', label: '花摊烛簇', style: 'cluster', x: 3.85, y: 0, z: -0.35, rotY: -0.5, initialLit: true, hasLight: true },
    { id: 'pr-cl-3', label: '长凳烛簇', style: 'cluster', x: 1.55, y: 0, z: 3.75, rotY: 1.8, initialLit: false },
    { id: 'pr-cl-4', label: '门前烛簇', style: 'cluster', x: -1.65, y: 0, z: -4.2, rotY: 0.2, initialLit: true },
    // Single candle on top of the stone table & meadow rim
    { id: 'pr-s-1', label: '石桌红蜡', style: 'single', x: -3.6, y: 0.966, z: -0.4, initialLit: true },
    { id: 'pr-s-2', label: '孤烛', style: 'single', x: -4.95, y: 0, z: -1.85, initialLit: false },
  ],
  forest: [
    // Rain Forest: mostly unlit shelter candles waiting to warm the misty glade!
    { id: 'fo-cake-1', label: '雨林庇护大蜡', style: 'cake', x: -2.55, y: 0, z: -1.65, initialLit: false, hasLight: true },
    { id: 'fo-cl-1', label: '长凳烛簇', style: 'cluster', x: 3.55, y: 0, z: 2.55, rotY: -0.6, initialLit: false, hasLight: true },
    { id: 'fo-cl-2', label: '长凳烛簇', style: 'cluster', x: -3.55, y: 0, z: 2.55, rotY: 0.8, initialLit: true, hasLight: true },
    { id: 'fo-cl-3', label: '苔木烛簇', style: 'cluster', x: 3.9, y: 0, z: -2.3, rotY: 2.3, initialLit: false, hasLight: true },
    { id: 'fo-cl-4', label: '树桩烛簇', style: 'cluster', x: -4.5, y: 0, z: 0.3, rotY: 1.2, initialLit: false },
    { id: 'fo-s-1', label: '秘林孤烛', style: 'single', x: 1.9, y: 0, z: -3.4, initialLit: false },
    { id: 'fo-s-2', label: '秘林孤烛', style: 'single', x: -1.85, y: 0, z: 3.35, initialLit: false },
  ],
  valley: [
    // Valley of Triumph: warm sunset candles framing the ice rink & benches
    { id: 'va-cake-1', label: '霞谷大蜡烛堆', style: 'cake', x: -3.2, y: -0.018, z: -2.1, initialLit: false, hasLight: true },
    { id: 'va-cl-1', label: '石盆烛簇', style: 'cluster', x: 2.6, y: -0.018, z: -2.4, rotY: 0.5, initialLit: true, hasLight: true },
    { id: 'va-cl-2', label: '冰原烛簇', style: 'cluster', x: 3.4, y: -0.018, z: 2.2, rotY: -0.9, initialLit: false, hasLight: true },
    { id: 'va-cl-3', label: '冰原烛簇', style: 'cluster', x: -3.5, y: -0.018, z: 2.6, rotY: 1.4, initialLit: false, hasLight: true },
    { id: 'va-s-1', label: '孤烛', style: 'single', x: -1.65, y: -0.018, z: -6.2, initialLit: true },
    { id: 'va-s-2', label: '孤烛', style: 'single', x: 1.65, y: -0.018, z: -6.2, initialLit: false },
  ],
  vault: [
    // Vault of Knowledge: ceremonial starlight candles & unlit shrine cake
    { id: 'vt-cake-1', label: '禁阁大蜡烛堆', style: 'cake', x: 2.55, y: 0.008, z: 2.15, initialLit: false, hasLight: true },
    { id: 'vt-cl-1', label: '星台烛簇', style: 'cluster', x: -2.65, y: 0.008, z: 2.35, rotY: 0.7, initialLit: false, hasLight: true },
    { id: 'vt-cl-2', label: '星盆烛簇', style: 'cluster', x: 2.25, y: 0.008, z: -2.55, rotY: -0.4, initialLit: true, hasLight: true },
    { id: 'vt-cl-3', label: '长凳烛簇', style: 'cluster', x: 4.55, y: 0.008, z: 1.65, rotY: 1.9, initialLit: false },
    { id: 'vt-s-1', label: '石桌红蜡', style: 'single', x: -3.4, y: 0.974, z: -1.2, initialLit: true },
    { id: 'vt-s-2', label: '星台孤烛', style: 'single', x: -4.45, y: 0.008, z: 1.85, initialLit: false },
  ],
};

interface StickLayout {
  x: number;
  z: number;
  height: number;
  radius: number;
  tiltX?: number;
  tiltZ?: number;
}

const SINGLE_STICKS: StickLayout[] = [
  { x: 0, z: 0, height: 0.24, radius: 0.044 },
];

const CLUSTER_STICKS: StickLayout[] = [
  { x: 0.0, z: 0.0, height: 0.34, radius: 0.052, tiltX: 0.02, tiltZ: -0.02 },
  { x: -0.095, z: 0.055, height: 0.24, radius: 0.044, tiltX: 0.04, tiltZ: 0.05 },
  { x: 0.095, z: 0.045, height: 0.21, radius: 0.042, tiltX: 0.03, tiltZ: -0.05 },
  { x: -0.015, z: -0.095, height: 0.27, radius: 0.046, tiltX: -0.04, tiltZ: 0.02 },
];

const CAKE_STICKS: StickLayout[] = [
  // Tall chunky central pillar
  { x: 0, z: 0, height: 0.48, radius: 0.072 },
  // Inner-mid ring (3 medium-tall candles)
  { x: -0.14, z: 0.06, height: 0.37, radius: 0.056, tiltZ: 0.03 },
  { x: 0.14, z: 0.05, height: 0.35, radius: 0.055, tiltZ: -0.03 },
  { x: 0.0, z: -0.15, height: 0.39, radius: 0.058, tiltX: -0.03 },
  // Outer step ring (4 shorter candles)
  { x: -0.11, z: -0.13, height: 0.27, radius: 0.048, tiltX: -0.04, tiltZ: 0.04 },
  { x: 0.12, z: -0.12, height: 0.25, radius: 0.046, tiltX: -0.03, tiltZ: -0.04 },
  { x: -0.11, z: 0.16, height: 0.23, radius: 0.045, tiltX: 0.04, tiltZ: 0.03 },
  { x: 0.1, z: 0.16, height: 0.28, radius: 0.049, tiltX: 0.04, tiltZ: -0.03 },
];

function createWaxMaterial(colorHex: string): THREE.MeshStandardMaterial {
  const tex = getNestTextures();
  const mat = createSkyMaterial({ color: colorHex, rimColor: '#ffd8a8', roughness: 0.56 });
  if (tex) {
    mat.map = tex.stone.map;
    mat.bumpMap = tex.stone.bumpMap;
    mat.bumpScale = 0.008;
  }
  return mat;
}

/**
 * Reusable sculpted candle-cluster builder (usable both in outdoor realms & Nest furniture).
 */
export function buildSculptedCandleGroup(
  style: CandleStyle,
  initialLit: boolean,
  seedBase = 1
): { group: THREE.Group; subCandles: SubCandle[] } {
  const group = new THREE.Group();
  const tex = getNestTextures();
  const waxRed = createWaxMaterial('#cc473d');
  const waxDeep = createWaxMaterial('#b53b34');
  const waxPool = createWaxMaterial('#df6557');
  const stoneMat = createSkyMaterial({ color: '#cfc6b8', rimColor: '#ffe0b5', roughness: 0.84 });
  if (tex) {
    stoneMat.map = tex.stone.map;
    stoneMat.bumpMap = tex.stone.bumpMap;
    stoneMat.bumpScale = 0.02;
  }
  const wickMat = new THREE.MeshBasicMaterial({ color: '#241b17' });

  let baseY = 0;
  if (style === 'cake') {
    // Carved stone ceremonial pedestal + glowing gold inlay + melted wax puddle
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.09, 16), stoneMat);
    plinth.position.y = 0.045;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.012, 8, 28),
      createGlowMaterial('#ffe29c', 1.25)
    );
    goldRing.rotation.x = Math.PI * 0.5;
    goldRing.position.y = 0.088;
    group.add(goldRing);

    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.032, 20), waxPool);
    puddle.position.y = 0.1;
    group.add(puddle);
    baseY = 0.105;
  } else if (style === 'cluster') {
    // Small stone saucer + organic wax puddle
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.042, 14), stoneMat);
    saucer.position.y = 0.021;
    saucer.receiveShadow = true;
    group.add(saucer);

    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.185, 0.024, 16), waxPool);
    puddle.position.y = 0.048;
    group.add(puddle);
    baseY = 0.052;
  } else {
    // Tiny melted wax pool around base of single candle
    const puddle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.018, 12), waxPool);
    puddle.position.y = 0.009;
    group.add(puddle);
    baseY = 0.012;
  }

  const sticks = style === 'cake' ? CAKE_STICKS : style === 'cluster' ? CLUSTER_STICKS : SINGLE_STICKS;
  const subCandles: SubCandle[] = [];

  sticks.forEach((s, idx) => {
    const holder = new THREE.Group();
    holder.position.set(s.x, baseY, s.z);
    if (s.tiltX) holder.rotation.x = s.tiltX;
    if (s.tiltZ) holder.rotation.z = s.tiltZ;

    // Main tapered candle stick
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(s.radius * 0.86, s.radius, s.height, 14),
      idx % 2 === 0 ? waxRed : waxDeep
    );
    stick.position.y = s.height * 0.5;
    stick.castShadow = true;
    stick.receiveShadow = true;
    holder.add(stick);

    // Melted wax lip collar & 2 wax drip beads on sides
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(s.radius * 0.82, s.radius * 0.14, 7, 14),
      waxPool
    );
    lip.rotation.x = Math.PI * 0.5;
    lip.position.y = s.height - s.radius * 0.06;
    holder.add(lip);

    for (let d = 0; d < 2; d++) {
      const da = seedBase + idx * 1.7 + d * 2.4;
      const dripLen = s.height * (0.24 + d * 0.15);
      const drip = new THREE.Mesh(
        new THREE.CapsuleGeometry(s.radius * 0.13, dripLen, 4, 6),
        waxPool
      );
      drip.position.set(
        Math.cos(da) * s.radius * 0.86,
        s.height - dripLen * 0.52 - 0.015,
        Math.sin(da) * s.radius * 0.86
      );
      holder.add(drip);
    }

    // Charred black wick
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.024, 6), wickMat);
    wick.position.y = s.height + 0.009;
    holder.add(wick);

    // Stylized GLSL Flame + rising sparks
    const isMain = idx === 0;
    const flameH = style === 'cake' && isMain ? 0.175 : 0.115 + (s.height / 0.45) * 0.04;
    const flameR = flameH * 0.3;
    const sparkCount = style === 'cake' ? (isMain ? 7 : idx < 4 ? 3 : 0) : style === 'cluster' ? (isMain ? 5 : 2) : 4;

    const flameGroup = createStylizedFlame({
      height: flameH,
      radius: flameR,
      turbulence: style === 'cake' ? 0.95 : 0.82,
      sparkCount,
      sparkRise: flameH * 3.4,
      sparkSpread: flameR * 2.6,
      haloScale: style === 'cake' && isMain ? 3.2 : 2.7,
      seed: seedBase + idx * 2.13,
    });
    flameGroup.position.y = s.height + 0.014;
    flameGroup.visible = initialLit;
    flameGroup.scale.setScalar(initialLit ? 1 : 0.001);
    holder.add(flameGroup);

    const animator = flameGroup.userData.flameAnimator as FlameAnimator;
    delete flameGroup.userData.flameAnimator;

    subCandles.push({
      flameGroup,
      animator,
      cascadeDelay: idx * 0.075,
      animProgress: initialLit ? 1 : 0,
      igniting: false,
      extinguishing: false,
      delayTimer: 0,
      worldTipOffset: new THREE.Vector3(s.x, baseY + s.height + 0.05, s.z),
    });

    group.add(holder);
  });

  return { group, subCandles };
}

export class RealmCandleSystem {
  private readonly clusters: LiveCandleCluster[] = [];
  private readonly sparks: FlyingSpark[] = [];
  private readonly sparkGroup = new THREE.Group();
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.052, 0);

  constructor(private readonly parentGroup: THREE.Group, specs: readonly CandlePlacementSpec[]) {
    this.parentGroup.add(this.sparkGroup);

    specs.forEach((spec, idx) => {
      const { group, subCandles } = buildSculptedCandleGroup(spec.style, spec.initialLit, idx * 4.3 + 1.1);
      group.position.set(spec.x, spec.y, spec.z);
      if (spec.rotY) group.rotation.y = spec.rotY;

      // Subtle warm PointLight for key clusters
      let light: THREE.PointLight | undefined;
      const targetLightIntensity = spec.style === 'cake' ? 1.55 : spec.style === 'cluster' ? 1.05 : 0.65;
      if (spec.hasLight) {
        light = new THREE.PointLight('#ffcb78', spec.initialLit ? targetLightIntensity : 0, spec.style === 'cake' ? 7.2 : 5.2, 1.7);
        light.position.set(0, spec.style === 'cake' ? 0.68 : 0.48, 0);
        group.add(light);
      }

      // Hovering golden ignition prompt beacon shown when player approaches an unlit cluster
      const beaconMat = createGlowMaterial('#ffe59e', 1.65, 0.0);
      beaconMat.transparent = true;
      beaconMat.depthWrite = false;
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), beaconMat);
      beacon.position.set(0, spec.style === 'cake' ? 0.86 : spec.style === 'cluster' ? 0.62 : 0.46, 0);
      beacon.visible = !spec.initialLit;
      group.add(beacon);

      // Expanding golden ground light-ripple ring triggered on ignition
      const rippleMat = createGlowMaterial('#ffe49c', 1.55, 0.0);
      rippleMat.transparent = true;
      rippleMat.depthWrite = false;
      rippleMat.blending = THREE.AdditiveBlending;
      const rippleRing = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), rippleMat);
      rippleRing.rotation.x = -Math.PI * 0.5;
      rippleRing.position.y = 0.03;
      rippleRing.visible = false;
      group.add(rippleRing);

      this.parentGroup.add(group);
      this.clusters.push({
        spec,
        group,
        subCandles,
        lit: spec.initialLit,
        light,
        targetLightIntensity,
        beacon,
        rippleRing,
        rippleAge: 99,
        interactRadius: spec.style === 'cake' ? 1.85 : spec.style === 'cluster' ? 1.65 : 1.45,
      });
    });
  }

  public findNearest(charPos: THREE.Vector3): CandleInteractInfo | null {
    let best: LiveCandleCluster | null = null;
    let bestScore = Infinity;
    for (const c of this.clusters) {
      const dist = Math.hypot(charPos.x - c.spec.x, charPos.z - c.spec.z);
      if (dist > c.interactRadius) continue;
      // Strongly prefer unlit candles when both a lit and unlit cluster are in range
      const score = dist + (c.lit ? 0.65 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) return null;
    return {
      id: best.spec.id,
      label: best.spec.label,
      lit: best.lit,
      position: new THREE.Vector3(best.spec.x, best.spec.y, best.spec.z),
      interactRadius: best.interactRadius,
    };
  }

  /**
   * Ignites (with flying heart-fire spark + cascading flame wave + golden ripple)
   * or extinguishes the target candle cluster.
   */
  public toggleById(
    id: string,
    handWorldPos?: THREE.Vector3,
    onIgniteBurst?: (pos: THREE.Vector3) => void
  ): { lit: boolean; label: string } | null {
    const cluster = this.clusters.find((c) => c.spec.id === id);
    if (!cluster) return null;

    if (!cluster.lit) {
      cluster.lit = true;
      const targetPos = new THREE.Vector3(
        cluster.spec.x,
        cluster.spec.y + (cluster.spec.style === 'cake' ? 0.55 : 0.34),
        cluster.spec.z
      );

      const triggerCascade = () => {
        cluster.rippleAge = 0;
        if (cluster.rippleRing) cluster.rippleRing.visible = true;
        for (const sub of cluster.subCandles) {
          sub.igniting = true;
          sub.extinguishing = false;
          sub.delayTimer = sub.cascadeDelay;
        }
        onIgniteBurst?.(targetPos);
      };

      if (handWorldPos) {
        this.launchSpark(handWorldPos, targetPos, triggerCascade);
      } else {
        triggerCascade();
      }
      return { lit: true, label: cluster.spec.label };
    }

    // Extinguish smoothly
    cluster.lit = false;
    for (const sub of cluster.subCandles) {
      sub.igniting = false;
      sub.extinguishing = true;
      sub.delayTimer = sub.cascadeDelay * 0.45;
    }
    return { lit: false, label: cluster.spec.label };
  }

  private launchSpark(start: THREE.Vector3, end: THREE.Vector3, onArrive: () => void): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffe8a8').multiplyScalar(2.1),
      toneMapped: false,
      transparent: true,
      opacity: 0.96,
    });
    const mesh = new THREE.Mesh(this.sparkGeo, mat);
    mesh.position.copy(start);
    this.sparkGroup.add(mesh);
    this.sparks.push({
      mesh,
      start: start.clone(),
      end: end.clone(),
      age: 0,
      duration: 0.24,
      onArrive,
    });
  }

  public update(elapsed: number, delta: number, charPos?: THREE.Vector3): void {
    // 1. Update arcing heart-fire sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += delta;
      const t = Math.min(1, sp.age / sp.duration);
      const ease = 1 - (1 - t) * (1 - t);
      sp.mesh.position.lerpVectors(sp.start, sp.end, ease);
      // Graceful upward parabolic arc from character's hand to wicks
      sp.mesh.position.y += Math.sin(t * Math.PI) * 0.34;
      sp.mesh.rotation.y += delta * 9;
      sp.mesh.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.5);

      if (t >= 1) {
        this.sparkGroup.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        sp.onArrive();
      }
    }

    // 2. Update every candle cluster's cascading ignition, flames, ripple & unlit proximity beacon
    for (const c of this.clusters) {
      let litWeightSum = 0;

      for (const sub of c.subCandles) {
        if (sub.igniting) {
          if (sub.delayTimer > 0) {
            sub.delayTimer -= delta;
          } else {
            sub.flameGroup.visible = true;
            sub.animProgress = Math.min(1, sub.animProgress + delta * 3.6);
            // Lively elastic flare on ignition (0.05 -> 1.42 -> 1.0)
            const p = sub.animProgress;
            const scale = p < 0.55
              ? THREE.MathUtils.lerp(0.05, 1.42, p / 0.55)
              : THREE.MathUtils.lerp(1.42, 1.0, (p - 0.55) / 0.45);
            sub.flameGroup.scale.setScalar(scale);
            if (p >= 1) sub.igniting = false;
          }
        } else if (sub.extinguishing) {
          if (sub.delayTimer > 0) {
            sub.delayTimer -= delta;
          } else {
            sub.animProgress = Math.max(0, sub.animProgress - delta * 4.5);
            sub.flameGroup.scale.setScalar(Math.max(0.001, sub.animProgress));
            if (sub.animProgress <= 0) {
              sub.flameGroup.visible = false;
              sub.extinguishing = false;
            }
          }
        }

        if (sub.flameGroup.visible) {
          sub.animator.update(elapsed, delta);
        }
        litWeightSum += sub.animProgress;
      }

      const avgLit = c.subCandles.length ? litWeightSum / c.subCandles.length : 0;

      // Smooth warm PointLight swell & candle flicker
      if (c.light) {
        const flicker = 0.93 + Math.sin(elapsed * 7.8 + c.spec.x * 2.5) * 0.06 + Math.cos(elapsed * 12.6 + c.spec.z) * 0.03;
        c.light.intensity = c.targetLightIntensity * avgLit * flicker;
      }

      // Expanding golden ground ripple wave on ignition
      if (c.rippleRing && c.rippleAge < 0.75) {
        c.rippleAge += delta;
        const rp = Math.min(1, c.rippleAge / 0.75);
        const eased = 1 - Math.pow(1 - rp, 3);
        const maxScale = c.spec.style === 'cake' ? 3.8 : 2.6;
        c.rippleRing.scale.setScalar(1 + eased * maxScale);
        (c.rippleRing.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.72;
        if (rp >= 1) c.rippleRing.visible = false;
      }

      // Hovering golden diamond beacon above unlit clusters when player approaches
      if (c.beacon) {
        if (c.lit) {
          c.beacon.visible = false;
        } else {
          const dist = charPos ? Math.hypot(charPos.x - c.spec.x, charPos.z - c.spec.z) : 99;
          const proximity = THREE.MathUtils.clamp(1 - (dist - 1.2) / 3.2, 0, 1);
          c.beacon.visible = proximity > 0.02;
          if (c.beacon.visible) {
            const baseH = c.spec.style === 'cake' ? 0.86 : c.spec.style === 'cluster' ? 0.62 : 0.46;
            c.beacon.position.y = baseH + Math.sin(elapsed * 3.4 + c.spec.x) * 0.06;
            c.beacon.rotation.y = elapsed * 2.1;
            (c.beacon.material as THREE.MeshBasicMaterial).opacity = proximity * (0.55 + Math.sin(elapsed * 5) * 0.2);
          }
        }
      }
    }
  }
}
