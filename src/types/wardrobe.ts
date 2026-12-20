export type AvatarId = 'rigged-skykid' | 'sculpted-traveler' | 'sky-kid' | 'spirit' | 'frost' | 'shadow';
export type StanceId = 'relaxed' | 'confident' | 'sassy' | 'scholar' | 'pray';

export type CapeId =
  | 'none'
  | 'classic'
  | 'white-gold'
  | 'butterfly'
  | 'bat'
  | 'sakura'
  | 'starlight';

export type HairId =
  | 'mushroom'
  | 'white-bird'
  | 'dragon-bone'
  | 'twin-buns'
  | 'bamboo-hat'
  | 'long-flow'
  | 'fluffy-hood';

export type MaskId =
  | 'classic-white'
  | 'black-face'
  | 'fox'
  | 'chibi'
  | 'ancient-gold'
  | 'butterfly';

export type OutfitId =
  | 'traveler'
  | 'knight-pants'
  | 'overalls'
  | 'star-robe'
  | 'winter-boots';

export type AccessoryId =
  | 'none'
  | 'antlers'
  | 'flower-crown'
  | 'scarf'
  | 'harp'
  | 'lantern-staff';

export type SceneId =
  | 'home'
  | 'prairie'
  | 'forest'
  | 'valley'
  | 'vault';

export type CategoryTab =
  | 'character'
  | 'cape'
  | 'hair'
  | 'mask'
  | 'outfit'
  | 'accessory'
  | 'scene'
  | 'presets';

export type CameraFocus = 'full' | 'head' | 'back' | 'wide';

export interface DyeColors {
  capePrimary: string;
  capeTrim: string;
  outfitPrimary: string;
  lightAccent: string;
}

export interface WardrobeState {
  avatar: AvatarId;
  height: number; // 0.72 (chibi) to 1.24 (tall)
  stance: StanceId;
  cape: CapeId;
  hair: HairId;
  mask: MaskId;
  outfit: OutfitId;
  accessory: AccessoryId;
  scene: SceneId;
  dyes: DyeColors;
}

export interface SavedLook {
  id: string;
  name: string;
  subtitle?: string;
  state: WardrobeState;
  createdAt: number;
  builtin?: boolean;
}

export interface CatalogItem<T extends string = string> {
  id: T;
  name: string;
  subtitle: string;
  tag?: string;
  swatch?: [string, string];
  defaultCapeColor?: string;
  defaultTrimColor?: string;
  /** Optional external GLB asset path for future drop-in model upgrades */
  glbUrl?: string;
}
