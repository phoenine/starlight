import { cleanDyes, isCustomDye, type Dyes, type ItemDyes } from './Dyes';
import type { Look } from './LocalWardrobe';
import type { SceneId, StanceId } from '../types/wardrobe';

export type SavedLook = {
  id: string;
  name: string;
  subtitle: string;
  state: Omit<Look, 'gait'>;
  createdAt: number;
};

type LegacyDyes = {
  capePrimary?: string;
  capeTrim?: string;
  outfitPrimary?: string;
  lightAccent?: string;
};

type LegacyWardrobeState = {
  height?: number;
  stance?: string;
  cape?: string;
  hair?: string;
  mask?: string;
  outfit?: string;
  accessory?: string;
  scene?: string;
  dyes?: LegacyDyes;
};

type LegacySavedLook = {
  id?: string;
  name?: string;
  subtitle?: string;
  state?: LegacyWardrobeState;
  createdAt?: number;
};

const LEGACY_STORAGE_KEY = 'sky_wardrobe_saved_looks_v1';
const MIGRATION_FLAG_KEY = 'guangyu_v1_looks_migrated_v1';

const CAPE_MAP: Record<string, string> = {
  classic: 'CharSkyKid_Wing_ClassicOne_Orange',
  'white-gold': 'CharSkyKid_Wing_ClassicOne_White',
  butterfly: 'CharSkyKid_Wing_AP07Butterfly_01',
  bat: 'CharSkyKid_Wing_Bat',
  sakura: 'CharSkyKid_Wing_Blossom_01',
  starlight: 'CharSkyKid_Wing_AP31Starry',
};

const HAIR_MAP: Record<string, string> = {
  mushroom: 'CharSkyKid_Hair_ElderSis',
  'white-bird': 'CharSkyKid_Hair_AP05Director_01',
  'dragon-bone': 'CharSkyKid_Hair_ElderDusk',
  'twin-buns': 'CharSkyKid_Hair_TopTwoKnot',
  'bamboo-hat': 'CharSkyKid_Hair_AP03Umbrella_01',
  'long-flow': 'CharSkyKid_Hair_ShoulderLong',
  'fluffy-hood': 'CharSkyKid_Hair_AP10LongBangs_01',
};

const MASK_MAP: Record<string, string> = {
  'classic-white': 'CharSkyKid_Mask_APDefault',
  'black-face': 'CharSkyKid_Mask_AP05Musician_01',
  fox: 'CharSkyKid_Mask_AP02Fox_01',
  chibi: 'CharSkyKid_Mask_APDefault',
  'ancient-gold': 'CharSkyKid_Mask_AP08Wolf',
  butterfly: 'CharSkyKid_Mask_AP02Bird_01',
};

const OUTFIT_MAP: Record<string, string> = {
  traveler: 'CharSkyKid_Body_ClassicShortPants',
  'knight-pants': 'CharSkyKid_Body_AP08BaggyPants_01',
  overalls: 'CharSkyKid_Body_AP10Overalls_01',
  'star-robe': 'CharSkyKid_Body_AP11Ancestor_01',
  'winter-boots': 'CharSkyKid_Body_APMerchantPants_01',
};

const ACCESSORY_MAP: Record<string, { slot: string; item: string }> = {
  antlers: { slot: 'horn', item: 'CharSkyKid_Horn_Elk' },
  'flower-crown': { slot: 'hat', item: 'CharSkyKid_Horn_FlowerCrown_01' },
  scarf: { slot: 'neck', item: 'CharSkyKid_Neck_WinterScarf_01' },
  harp: { slot: 'prop', item: 'CharSkyKid_Prop_Harp' },
  'lantern-staff': { slot: 'prop', item: 'CharSkyKid_Prop_Lantern' },
};

const VALID_SCENES = new Set<SceneId>(['home', 'prairie', 'forest', 'valley', 'vault']);
const VALID_STANCES = new Set<StanceId>(['relaxed', 'confident', 'sassy', 'scholar', 'pray']);

function normalizeHex(hex: unknown): `#${string}` | null {
  if (typeof hex !== 'string') return null;
  const trimmed = hex.trim();
  if (isCustomDye(trimmed)) return trimmed.toLowerCase() as `#${string}`;
  const short = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase() as `#${string}`;
  }
  return null;
}

function buildZoneDyes(zones: number[], color: `#${string}`, depth = 85): ItemDyes {
  const out: ItemDyes = {};
  for (const z of zones) {
    out[z] = { color, depth };
  }
  return out;
}

function convertLegacyDyes(legacy: LegacyDyes | undefined, worn: Record<string, string>): Dyes {
  if (!legacy) return {};
  const raw: Dyes = {};

  const wingName = worn.wing;
  if (wingName) {
    const primary = normalizeHex(legacy.capePrimary);
    const trim = normalizeHex(legacy.capeTrim);
    const wingZones: ItemDyes = {
      ...(primary ? buildZoneDyes([0, 1, 2], primary, 86) : {}),
      ...(trim ? buildZoneDyes([3, 4, 5], trim, 86) : {}),
    };
    if (Object.keys(wingZones).length > 0) {
      raw[wingName] = wingZones;
    }
  }

  const bodyName = worn.body;
  if (bodyName) {
    const primary = normalizeHex(legacy.outfitPrimary);
    const accent = normalizeHex(legacy.capeTrim) ?? normalizeHex(legacy.lightAccent);
    const bodyZones: ItemDyes = {
      ...(primary ? buildZoneDyes([0, 1, 2, 3], primary, 86) : {}),
      ...(accent ? buildZoneDyes([4, 5, 6, 7], accent, 72) : {}),
    };
    if (Object.keys(bodyZones).length > 0) {
      raw[bodyName] = bodyZones;
    }
  }

  return cleanDyes(raw);
}

/**
 * Migrates legacy v1 presets (`sky_wardrobe_saved_looks_v1`) into the current local-wardrobe
 * `SavedLook` format while preserving each preset's cape/trim/outfit dye colors.
 */
export function migrateLegacyLooks(
  existingV2: SavedLook[],
  availableBySlot: Map<string, Set<string>>,
  defaultWorn: Record<string, string>,
): { looks: SavedLook[]; migratedCount: number } {
  try {
    if (localStorage.getItem(MIGRATION_FLAG_KEY) === '1') {
      return { looks: existingV2, migratedCount: 0 };
    }
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) {
      return { looks: existingV2, migratedCount: 0 };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(MIGRATION_FLAG_KEY, '1');
      return { looks: existingV2, migratedCount: 0 };
    }

    const pickValid = (slot: string, preferred: string | undefined, fallback?: string): string | undefined => {
      const validSet = availableBySlot.get(slot);
      if (preferred && (!validSet || validSet.has(preferred))) return preferred;
      if (fallback && (!validSet || validSet.has(fallback))) return fallback;
      return undefined;
    };

    const existingIds = new Set(existingV2.map((l) => l.id));
    const migrated: SavedLook[] = [];

    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i] as LegacySavedLook;
      if (!item || typeof item !== 'object' || !item.state) continue;
      const st = item.state;
      const id = typeof item.id === 'string' && item.id ? item.id : `legacy-${i}-${Date.now()}`;
      if (existingIds.has(id)) continue;

      const worn: Record<string, string> = {};
      const body = pickValid('body', st.outfit ? OUTFIT_MAP[st.outfit] : undefined, defaultWorn.body);
      if (body) worn.body = body;

      if (st.cape && st.cape !== 'none') {
        const wing = pickValid('wing', CAPE_MAP[st.cape], defaultWorn.wing);
        if (wing) worn.wing = wing;
      }

      const hair = pickValid('hair', st.hair ? HAIR_MAP[st.hair] : undefined, defaultWorn.hair);
      if (hair) worn.hair = hair;

      const mask = pickValid('mask', st.mask ? MASK_MAP[st.mask] : undefined, defaultWorn.mask);
      if (mask) worn.mask = mask;

      if (st.accessory && st.accessory !== 'none') {
        const mappedAcc = ACCESSORY_MAP[st.accessory];
        if (mappedAcc) {
          const accItem = pickValid(mappedAcc.slot, mappedAcc.item);
          if (accItem) worn[mappedAcc.slot] = accItem;
        }
      }

      const scene: SceneId = VALID_SCENES.has(st.scene as SceneId) ? (st.scene as SceneId) : 'home';
      const stance: StanceId = VALID_STANCES.has(st.stance as StanceId) ? (st.stance as StanceId) : 'relaxed';
      const height = typeof st.height === 'number' && Number.isFinite(st.height)
        ? Math.min(1.25, Math.max(0.7, st.height))
        : 1.0;

      const dyes = convertLegacyDyes(st.dyes, worn);
      migrated.push({
        id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `旧版方案 #${i + 1}`,
        subtitle: typeof item.subtitle === 'string' ? item.subtitle : '',
        state: { height, scene, stance, worn, dyes },
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      });
    }

    localStorage.setItem(MIGRATION_FLAG_KEY, '1');
    return {
      looks: [...existingV2, ...migrated],
      migratedCount: migrated.length,
    };
  } catch {
    return { looks: existingV2, migratedCount: 0 };
  }
}
