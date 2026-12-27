import * as THREE from 'three';
import type { Item } from './LocalWardrobe';
import type { BackpackModelId } from '../scenes/BackpackPropModels';

export type PropMode = 'back' | 'hand' | 'ground';
export type PropKind =
  | 'umbrella'
  | 'lantern'
  | 'staff'
  | 'plush'
  | 'chair'
  | 'table'
  | 'tent'
  | 'instrument'
  | 'backpack'
  | 'generic';
export type HoldPoseStyle = 'none' | 'umbrella' | 'lantern' | 'staff' | 'plush' | 'instrument';

export type InstrumentSubkind = 'piano' | 'guitar' | 'wind' | 'harp' | 'other';

export interface PropCalibration {
  /** Straightening Euler (degrees, XYZ) applied to the raw mesh so its natural UP is +Y and FRONT is +Z. */
  straightenDeg?: [number, number, number];
  /** Extra Euler (degrees, XYZ) applied when held in hand (after straightening). */
  handTiltDeg?: [number, number, number];
  /** Extra Euler (degrees, XYZ) applied when placed on the ground (after straightening). */
  groundTiltDeg?: [number, number, number];
  /** Grip ratio along mesh height [0=bottom..1=top] for single-hand props. */
  gripRatioY?: number;
  /** Target ground height or span in metres. */
  groundSize?: number;
  /** Optional stand under placed ground prop. */
  groundStand?: 'none' | 'parasol' | 'piano' | 'rune';
}

export interface PropSpec {
  kind: PropKind;
  holdPose: HoldPoseStyle;
  instrumentSubkind?: InstrumentSubkind;
  canHold: boolean;
  canPlace: boolean;
  sittable: boolean;
  seatCount: 0 | 1 | 2;
  isBackpackProxy: boolean;
  /** Full-size scene GLB deployed on the ground for furniture & lamppost props (avoids sideways back-carry icons). */
  fallbackGlb?: 'stone_table' | 'stone_bench' | 'stone_stool' | 'wood_bench' | 'wood_stool' | 'lantern_post';
  /** Procedural or Nest-catalog 3D model deployed when unpacking a backpack-stored prop onto the ground. */
  deployedModel?: BackpackModelId;
  /** Optional theme color tint when deploying a fallback GLB furniture piece. */
  furnitureTint?: { main: string; accent?: string };
  glowColor?: string;
  hasSparkleBurst?: boolean;
  isDualSunflower?: boolean;
  calibration: PropCalibration;
}

const GENERIC_BACKPACK_MESHES = new Set([
  'Prop_Backpack',
  'Prop_BackpackFabric',
  'Prop_BackpackDefault',
]);

function pickFurnitureTint(combined: string): { main: string; accent?: string } | undefined {
  if (/Wisteria|Blossom|Bloom|Sakura/i.test(combined)) return { main: '#cbb6dc', accent: '#f7c6e0' };
  if (/Xmas|Feast|Holiday/i.test(combined)) return { main: '#b8685c', accent: '#ffe199' };
  if (/Mischief|Halloween|Dark/i.test(combined)) return { main: '#574e70', accent: '#c98aff' };
  if (/Gold/i.test(combined)) return { main: '#d9c598', accent: '#ffe182' };
  if (/Silver/i.test(combined)) return { main: '#c5cedb', accent: '#e8f3ff' };
  if (/Bronze/i.test(combined)) return { main: '#b48a6b', accent: '#ffd39e' };
  if (/Pastry|Tea|Wood|Picnic/i.test(combined)) return { main: '#cfa982', accent: '#ffe7bd' };
  return undefined;
}

function getStaffCalibration(mesh: string): PropCalibration {
  switch (mesh) {
    case 'Prop_FireworkStaff':
      return { straightenDeg: [10.5, 0, 30.7], handTiltDeg: [-14, 0, -4], gripRatioY: 0.36, groundSize: 1.5, groundStand: 'rune' };
    case 'Prop_HeartStaff':
      return { straightenDeg: [11.2, 0, 33.0], handTiltDeg: [-14, 0, -4], gripRatioY: 0.32, groundSize: 1.35, groundStand: 'rune' };
    case 'Prop_ScepterWand':
      return { straightenDeg: [10.1, 0, 30.0], handTiltDeg: [-14, 0, -4], gripRatioY: 0.32, groundSize: 1.35, groundStand: 'rune' };
    case 'Prop_MischiefBroom':
      return { straightenDeg: [-90, 0, 0], handTiltDeg: [-14, 0, -4], gripRatioY: 0.42, groundSize: 1.42, groundStand: 'rune' };
    case 'Prop_FortuneFan':
      return { straightenDeg: [0, 0, -10.3], handTiltDeg: [-10, 12, -8], gripRatioY: 0.16, groundSize: 0.58, groundStand: 'none' };
    case 'Prop_AP27ShepherdStaff':
      return { straightenDeg: [4, 0, -1.6], handTiltDeg: [-12, 0, -4], gripRatioY: 0.42, groundSize: 1.52, groundStand: 'rune' };
    case 'Prop_AP27Spear':
      return { straightenDeg: [0, 0, 0], handTiltDeg: [-12, 0, -4], gripRatioY: 0.42, groundSize: 1.52, groundStand: 'rune' };
    default:
      return { handTiltDeg: [-12, 0, -4], gripRatioY: 0.35, groundSize: 1.35, groundStand: 'rune' };
  }
}

function getInstrumentInfo(mesh: string, combined: string): { subkind: InstrumentSubkind; calibration: PropCalibration } {
  if (/Piano/i.test(combined)) {
    if (mesh === 'CharSkyKid_Prop_APPiano_01') {
      // Already horizontal in bind space (size 4.5 x 1.2 x 5.5)
      return {
        subkind: 'piano',
        calibration: {
          straightenDeg: [0, 0, 0],
          handTiltDeg: [18, 0, 0],
          groundTiltDeg: [0, 0, 0],
          groundSize: 0.78,
          groundStand: 'piano',
        },
      };
    }
    if (mesh === 'CharSkyKid_Prop_APPiano_02') {
      return {
        subkind: 'piano',
        calibration: {
          straightenDeg: [-17, 0, -2],
          handTiltDeg: [-68, 180, 0],
          groundTiltDeg: [-90, 0, 0],
          groundSize: 0.78,
          groundStand: 'piano',
        },
      };
    }
    // CharSkyKid_Prop_Piano: keys face +Z, left side ~10° higher than right -> rz:+10° levels it, rx:-90° lays keys flat UP!
    return {
      subkind: 'piano',
      calibration: {
        straightenDeg: [0, 0, 10],
        handTiltDeg: [-72, 180, 0],
        groundTiltDeg: [-90, 0, 0],
        groundSize: 0.78,
        groundStand: 'piano',
      },
    };
  }
  if (/Guitar|Ukulele|Bass|Lute|Mandolin/i.test(combined)) {
    return {
      subkind: 'guitar',
      calibration: {
        straightenDeg: [0, 0, 0],
        handTiltDeg: [8, 0, 22],
        // Stand upright vertically on the ground (neck pointing UP instead of lying sideways)
        groundTiltDeg: [0, 0, 90],
        groundSize: 0.92,
        groundStand: 'none',
      },
    };
  }
  if (/Flute|Piccolo|Horn|Bugle|Harmonica|Ocarina|Saxophone|Microphone/i.test(combined)) {
    return {
      subkind: 'wind',
      calibration: {
        straightenDeg: [0, 0, 0],
        handTiltDeg: [0, 0, 0],
        groundTiltDeg: [0, 0, 0],
        groundSize: 0.52,
        groundStand: 'none',
      },
    };
  }
  if (/Harp|Kalimba|Xylophone|Cello|Violin/i.test(combined)) {
    return {
      subkind: 'harp',
      calibration: {
        straightenDeg: [0, 0, 0],
        handTiltDeg: [10, 0, 0],
        groundTiltDeg: [0, 0, 0],
        groundSize: 0.68,
        groundStand: 'none',
      },
    };
  }
  return {
    subkind: 'other',
    calibration: {
      handTiltDeg: [8, 0, 0],
      groundSize: 0.6,
      groundStand: 'none',
    },
  };
}

function pickBackpackDeployedModel(combined: string): { model: BackpackModelId; sittable?: boolean; seatCount?: 0 | 1 | 2; glowColor?: string } | null {
  // Paintings, posters, portraits, murals & mirrors FIRST (prevents AP31PaintingBedroom -> bed or WallPosterPiano -> piano!)
  if (/Painting|Poster|Portrait|Photos|Mural|Mirror|Web|Couplet/i.test(combined)) return { model: 'nest_painting' };
  // Beds & recliners (lieable!)
  if (/Bed|Recliner/i.test(combined)) return { model: /Pirate|Ice/i.test(combined) ? 'nest_daybed' : 'nest_bed', sittable: true, seatCount: 1 };
  // Sofas & armchairs
  if (/Sofa|Loveseat/i.test(combined)) return { model: 'nest_sofa', sittable: true, seatCount: 2 };
  if (/Armchair/i.test(combined)) return { model: 'nest_armchair', sittable: true, seatCount: 1 };
  // Pillows / cushions
  if (/Pillow|Cushion|FoldedCloth/i.test(combined)) return { model: 'nest_cushion', sittable: true, seatCount: 1 };
  // Bathtubs & sinks
  if (/Bathtub|BathTub|TeaBath|Sink/i.test(combined)) return { model: 'bathtub', sittable: true, seatCount: 1 };
  // Rugs & carpets
  if (/Rug|Carpet/i.test(combined)) return { model: /Circle|HalfCircle/i.test(combined) ? 'nest_round_rug' : 'nest_rect_rug' };
  // Bonfires, braziers, stoves, ovens, fireplaces, pumpkins
  if (/Pumpkin/i.test(combined)) return { model: 'pumpkin', glowColor: '#ffaa45' };
  if (/Bonfire|Marshmallow/i.test(combined)) return { model: 'bonfire', glowColor: '#ffac57' };
  if (/Brazier|SpellFire/i.test(combined)) return { model: 'brazier', glowColor: '#ffac57' };
  if (/Stove|Oven|Fireplace/i.test(combined)) return { model: 'nest_fireplace', glowColor: '#ffae5c' };
  if (/Torch|Sparkler/i.test(combined)) return { model: 'torch', glowColor: '#ffb75e' };
  if (/Candle/i.test(combined)) return { model: 'nest_candle_cluster', glowColor: '#ffd07d' };
  if (/LightFence/i.test(combined)) return { model: 'light_fence', glowColor: '#ffd88a' };
  if (/Spotlight|Pendant|Chandelier|HangingLight|DiscoLight|WallSconce/i.test(combined)) {
    return { model: 'nest_floor_lamp', glowColor: '#ffd996' };
  }
  // Building blocks: stone bricks, cubes, cylinders, spheres, sandcastles, bounce pads
  if (/Brick|IceBlock|ChallengePlatform|CubeWide/i.test(combined)) return { model: 'brick' };
  if (/UnitCube|StoneCube|CompanionCube|PuzzleBox|PuzzleChest|PuzzleCage|StoneBox|Podium/i.test(combined)) return { model: 'cube' };
  if (/UnitCylinder|PipeBroken|BouncePad/i.test(combined)) return { model: 'cylinder' };
  if (/UnitSphere|BeachBall|Snowman|MeteorHeart/i.test(combined)) return { model: 'sphere' };
  if (/Sandcastle/i.test(combined)) return { model: 'sandcastle' };
  // Shelves, cabinets, dressers, racks, clocks
  if (/Bookshelf|Dresser|Cabinet|Drawers|Shelf|Rack|Clock/i.test(combined)) return { model: 'nest_bookshelf' };
  // Jars, vases, plants, kettles, buckets, baskets
  if (/Vase|Rose(?!Jar)/i.test(combined)) return { model: 'vase' };
  if (/Plant|Vine|Sapling|Planter/i.test(combined)) return { model: 'nest_plant' };
  if (/JarTall|Kettle|Hourglass|JuiceCup/i.test(combined)) return { model: 'jar_tall' };
  if (/Jar|Bucket|Basket|Shell/i.test(combined)) return { model: 'jar_round' };
  // Folding screens, curtains & dividers vs tents
  if (/Divider|Screen|Curtain|Window|Ceiling/i.test(combined)) return { model: 'screen_divider' };
  if (/Tent|IslandUmbrella/i.test(combined)) return { model: 'tent', sittable: /Tent/i.test(combined), seatCount: /Tent/i.test(combined) ? 1 : 0 };
  // Flags, banners, pinwheels, kites, balloons, balloon arches
  if (/BalloonArch/i.test(combined)) return { model: 'balloon_arch' };
  if (/Balloon/i.test(combined)) return { model: 'balloon' };
  if (/Pinwheel/i.test(combined)) return { model: 'pinwheel' };
  if (/BirthdayFlags|HangingFlags/i.test(combined)) return { model: 'party_flags' };
  if (/Flag|Banner|Kite|Race/i.test(combined)) return { model: 'flag' };
  // Placeable pianos & music stations
  if (/Piano|Sequencer|Music/i.test(combined)) return { model: 'piano' };
  // Cakes
  if (/Cake/i.test(combined)) return { model: 'cake' };
  // Books & bells
  if (/Book|Star|Bell/i.test(combined)) return { model: 'book_stand' };
  // Ladders vs surfboards/slides
  if (/Ladder/i.test(combined)) return { model: 'ladder' };
  if (/Surfboard|Snowboard|Slide/i.test(combined)) return { model: 'surfboard' };
  // Lemonade stand
  if (/LemonadeStand/i.test(combined)) return { model: 'tea_table', sittable: true, seatCount: 2 };
  // Plushies & animal floats
  if (/Plush|Manta|Fox|Crab|Oreo|Manatee|Figurine/i.test(combined)) {
    const isFloat = /MantaFloat/i.test(combined);
    return { model: 'plush', sittable: isFloat, seatCount: isFloat ? 1 : 0 };
  }
  return null;
}

export function classifyProp(item: Item): PropSpec {
  const mesh = item.mesh || '';
  const name = item.name || '';
  const combined = `${mesh} ${name}`;
  const isGenericBackpack = GENERIC_BACKPACK_MESHES.has(mesh);
  const isCustomBackpack = !isGenericBackpack && /(?:Backpack|Back)$/i.test(mesh);
  const isBackpackProxy = isGenericBackpack || isCustomBackpack;

  // 1. Umbrellas / Parasols
  if (!isBackpackProxy && /Umbrella|Parasol/i.test(combined)) {
    const isFoldedDownward = /AP03Umbrella|AP24Umbrella|SummerUmbrella/i.test(mesh);
    return {
      kind: 'umbrella',
      holdPose: 'umbrella',
      canHold: true,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      isDualSunflower: mesh === 'Prop_BloomSunflowerUmbrella',
      calibration: {
        straightenDeg: isFoldedDownward ? [180, 0, 0] : [0, 0, 0],
        handTiltDeg: [8, 0, -5],
        gripRatioY: 0.24,
        groundSize: isFoldedDownward ? 1.15 : 1.88,
        groundStand: 'parasol',
      },
    };
  }

  // 2. Lanterns & portable lights (skip FortunePlant / Couplet / CandleFlags / PumpkinLamp so they deploy as their true objects!)
  if (/Lantern|LightMotes|Lamp/i.test(combined) && !/Pumpkin/i.test(combined)) {
    if (isBackpackProxy) {
      return {
        kind: 'lantern',
        holdPose: 'none',
        canHold: false,
        canPlace: true,
        sittable: false,
        seatCount: 0,
        isBackpackProxy: true,
        fallbackGlb: 'lantern_post',
        glowColor: '#ffd17a',
        calibration: {},
      };
    }
    return {
      kind: 'lantern',
      holdPose: 'lantern',
      canHold: true,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      glowColor: /Moonlight|Motes/i.test(combined) ? '#bfe6ff' : '#ffd17a',
      calibration: {
        straightenDeg: mesh === 'Prop_MoonlightLantern' ? [0, 0, -11] : [0, 0, 0],
        gripRatioY: 0.92,
        groundSize: 0.54,
        groundStand: 'none',
      },
    };
  }

  // 3. Firework staffs, wands, fans, brooms, spears
  if (!isBackpackProxy && /FireworkStaff|ScepterWand|HeartStaff|ShepherdStaff|Spear|Broom|FortuneFan|Torch|Sparkler|DrumSticks|Shovel/i.test(combined)) {
    const isSparkle = /Firework|HeartStaff|Scepter|Wand|Sparkler/i.test(combined);
    return {
      kind: 'staff',
      holdPose: 'staff',
      canHold: true,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      glowColor: isSparkle ? '#ffe49e' : undefined,
      hasSparkleBurst: isSparkle,
      calibration: getStaffCalibration(mesh),
    };
  }

  // 3.5. Special icon-matched placeable landmarks & props (TreePerch, Hammock, FlowerArch, Swing, Seesaw, Boat, Picnic, Fountain, Carousel, Cauldron, Bubble, SnowGlobe, Hoop, Cannon, Ladder, Screen, FortunePlant/Flags/Couplet)
  if (/TreePerch|MischiefTree/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 1,
      isBackpackProxy,
      deployedModel: 'tree_perch',
      calibration: {},
    };
  }
  if (/Hammock/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 1,
      isBackpackProxy,
      deployedModel: 'hammock',
      calibration: {},
    };
  }
  if (/Hoop/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'hoop',
      glowColor: '#ffe499',
      calibration: {},
    };
  }
  if (/ButterflyFountain/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'fountain',
      glowColor: '#ffe082',
      calibration: {},
    };
  }
  if (/Carousel/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'carousel',
      glowColor: '#ffd685',
      calibration: {},
    };
  }
  if (/Cauldron/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'cauldron',
      glowColor: '#66ffaa',
      calibration: {},
    };
  }
  if (/BubbleMachine/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'bubble_machine',
      calibration: {},
    };
  }
  if (/SnowGlobe/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'snow_globe',
      calibration: {},
    };
  }
  if (/Marshmallow/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'bonfire',
      glowColor: '#ffac57',
      calibration: {},
    };
  }
  if (/FortunePlant/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'nest_plant', calibration: {} };
  }
  if (/FortuneCouplet/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'nest_painting', calibration: {} };
  }
  if (/FortuneCandleFlags/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'party_flags', calibration: {} };
  }
  if (/SunflowerWallShelf/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'nest_bookshelf', calibration: {} };
  }
  if (/WaterBucket|StarJar/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'jar_round', calibration: {} };
  }
  if (/Snowboard/i.test(combined)) {
    return { kind: 'generic', holdPose: 'none', canHold: false, canPlace: true, sittable: false, seatCount: 0, isBackpackProxy, deployedModel: 'surfboard', calibration: {} };
  }
  if (/FlowerArch/i.test(combined)) {
    return {
      kind: 'tent',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'flower_arch',
      glowColor: '#ffd8e6',
      calibration: {},
    };
  }
  if (/Swing/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 2,
      isBackpackProxy,
      deployedModel: 'swing',
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }
  if (/Seesaw/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 2,
      isBackpackProxy,
      deployedModel: 'seesaw',
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }
  if (/LoveBoat|Gondola/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 2,
      isBackpackProxy,
      deployedModel: 'boat',
      glowColor: '#ffd27d',
      calibration: {},
    };
  }
  if (/PicnicBlanket/i.test(combined)) {
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 2,
      isBackpackProxy,
      deployedModel: 'picnic_blanket',
      calibration: {},
    };
  }
  if (/Cannon/i.test(combined)) {
    return {
      kind: 'generic',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy,
      deployedModel: 'cannon',
      glowColor: '#ffe28a',
      calibration: {},
    };
  }

  // 4. Tables / tea sets / stalls -> Tea tables deploy rich porcelain tea set + stools; stone tables deploy stone table + stools!
  if (/Table|Tea|Desk|Stall|Counter/i.test(combined) && !/Bath/i.test(combined)) {
    const isTea = /Tea|Pastry|Blossom|Wisteria/i.test(combined);
    return {
      kind: 'table',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 2,
      isBackpackProxy,
      deployedModel: isTea ? 'tea_table' : undefined,
      fallbackGlb: isTea ? undefined : 'stone_table',
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }

  // 5. Chairs / benches / stools / pillows -> deploy matching sofa, armchair, soft cushion, bench or stool!
  if (/Chair|Stool|Bench|Seat|Sofa|Loveseat|Cushion|Pillow|Recliner/i.test(combined)) {
    if (/Pillow|Cushion/i.test(combined)) {
      return {
        kind: 'chair',
        holdPose: 'none',
        canHold: false,
        canPlace: true,
        sittable: true,
        seatCount: 1,
        isBackpackProxy,
        deployedModel: 'nest_cushion',
        furnitureTint: pickFurnitureTint(combined),
        calibration: {},
      };
    }
    if (isBackpackProxy && /Sofa|Loveseat/i.test(combined)) {
      return {
        kind: 'chair',
        holdPose: 'none',
        canHold: false,
        canPlace: true,
        sittable: true,
        seatCount: 2,
        isBackpackProxy: true,
        deployedModel: 'nest_sofa',
        furnitureTint: pickFurnitureTint(combined),
        calibration: {},
      };
    }
    if (isBackpackProxy && /Armchair/i.test(combined)) {
      return {
        kind: 'chair',
        holdPose: 'none',
        canHold: false,
        canPlace: true,
        sittable: true,
        seatCount: 1,
        isBackpackProxy: true,
        deployedModel: 'nest_armchair',
        furnitureTint: pickFurnitureTint(combined),
        calibration: {},
      };
    }
    if (isBackpackProxy && /Recliner/i.test(combined)) {
      return {
        kind: 'chair',
        holdPose: 'none',
        canHold: false,
        canPlace: true,
        sittable: true,
        seatCount: 1,
        isBackpackProxy: true,
        deployedModel: 'nest_daybed',
        furnitureTint: pickFurnitureTint(combined),
        calibration: {},
      };
    }
    const isBenchLike = /Bench|Seat|Chair/i.test(combined);
    const isWoodLike = /Wood|Picnic|Camp|Chair/i.test(combined) && !/Stone/i.test(combined);
    return {
      kind: 'chair',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 1,
      isBackpackProxy,
      fallbackGlb: isBenchLike
        ? (isWoodLike ? 'wood_bench' : 'stone_bench')
        : (isWoodLike ? 'wood_stool' : 'stone_stool'),
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }

  // 6. Tents vs folding cloth dividers!
  if (!isBackpackProxy && /Divider|Screen|Curtain/i.test(combined)) {
    return {
      kind: 'tent',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      deployedModel: 'screen_divider',
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }
  if (!isBackpackProxy && /Tent/i.test(combined)) {
    return {
      kind: 'tent',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: true,
      seatCount: 1,
      isBackpackProxy: false,
      deployedModel: 'tent',
      furnitureTint: pickFurnitureTint(combined),
      calibration: {},
    };
  }

  // 7. Plushies, toys & figurines
  if (!isBackpackProxy && /Plush|Toy|Ball|Crab|Manta|Fox|Manatee|Figurine|Bird|Popcorn|Clapboard|Trophy|Shield/i.test(combined)) {
    return {
      kind: 'plush',
      holdPose: 'plush',
      canHold: true,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      calibration: {
        handTiltDeg: [6, 0, 0],
        groundSize: 0.46,
        groundStand: 'none',
      },
    };
  }

  // 8. Musical instruments (piano, guitar, harp, flute, etc.)
  if (!isBackpackProxy && /Harp|Guitar|Piano|Flute|Horn|Bell|Drum|Dundun|Cello|Violin|Kalimba|Ukulele|Xylophone|Bugle|Harmonica|Piccolo|Cymbal|Bass|Ocarina|Voice|Handpan|Lute|Mandolin|Saxophone|Microphone|Camera/i.test(combined)) {
    const info = getInstrumentInfo(mesh, combined);
    return {
      kind: 'instrument',
      holdPose: 'instrument',
      instrumentSubkind: info.subkind,
      canHold: true,
      canPlace: true,
      sittable: false,
      seatCount: 0,
      isBackpackProxy: false,
      calibration: info.calibration,
    };
  }

  // 9. Remaining backpack-only props -> unpack into real deployed Sky 3D models wherever matched!
  if (isBackpackProxy) {
    const deployed = pickBackpackDeployedModel(combined);
    return {
      kind: 'backpack',
      holdPose: 'none',
      canHold: false,
      canPlace: true,
      sittable: !!deployed?.sittable,
      seatCount: deployed?.seatCount ?? 0,
      isBackpackProxy: true,
      deployedModel: deployed?.model,
      furnitureTint: pickFurnitureTint(combined),
      glowColor: deployed?.glowColor,
      calibration: { groundSize: 0.45, groundStand: 'none' },
    };
  }

  // 10. Other real-mesh props
  return {
    kind: 'generic',
    holdPose: 'staff',
    canHold: true,
    canPlace: true,
    sittable: false,
    seatCount: 0,
    isBackpackProxy: false,
    calibration: { handTiltDeg: [-8, 0, 0], gripRatioY: 0.3, groundSize: 0.62, groundStand: 'none' },
  };
}

/**
 * Keeps only the full open canopy & shaft of Prop_BloomSunflowerUmbrella,
 * stripping the collapsed J_umbrellaClosed geometry so it opens cleanly in hand or on ground.
 */
export function useOpenSunflower(geo: THREE.BufferGeometry, bones: { name: string; matrix: number[] }[]): void {
  const open = bones.findIndex((b) => b.name === 'J_umbrella');
  const { index, attributes } = geo;
  const { boneIndices, boneWeights } = attributes;
  if (open < 0 || !index || !boneIndices || !boneWeights) return;
  const vertices: number[] = [];
  const indices: number[] = [];
  const remap = new Map<number, number>();
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!tri.every((v) => boneIndices.getX(v) === open && boneWeights.getX(v) > 0.5)) continue;
    for (const v of tri) {
      if (!remap.has(v)) remap.set(v, vertices.push(v) - 1);
      indices.push(remap.get(v)!);
    }
  }
  if (!vertices.length) return;
  geo.setIndex(indices);
  geo.deleteAttribute('boneIndices');
  geo.deleteAttribute('boneWeights');
  for (const [key, src] of Object.entries(attributes)) {
    const dst = new THREE.Float32BufferAttribute(vertices.length * src.itemSize, src.itemSize);
    vertices.forEach((v, i) => {
      for (let k = 0; k < src.itemSize; k++) dst.setComponent(i, k, src.getComponent(v, k));
    });
    geo.setAttribute(key, dst);
  }
  geo.computeBoundingBox();
}
