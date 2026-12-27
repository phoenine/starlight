export type StanceId = 'relaxed' | 'confident' | 'sassy' | 'scholar' | 'pray';
export type GaitId =
  | 'walk' | 'walk-brisk' | 'walk-weary' | 'walk-native' | 'walk-arms' | 'stagger' | 'stoop'
  | 'jog' | 'jog-open' | 'run' | 'sprint' | 'dash'
  | 'strafe-left' | 'strafe-right' | 'jog-back';
export type EmoteCategory = 'social' | 'emote' | 'dance';
export type EmoteId =
  | 'none'
  | 'sit-floor'
  | 'lie-down'
  | 'cast-light'
  | 'interact'
  | 'pick-up'
  | 'startled'
  | 'faint'
  | 'heart-hands'
  | 'peace-sign'
  | 'cheer'
  | 'flex'
  | 'dab'
  | 'crouch'
  | 'crawl'
  | 'fall'
  | 'dance-sway'
  | 'dance-slow'
  | 'dance-clap'
  | 'dance-disco'
  | 'dance-bounce'
  | 'dance-twist';

export type SceneId =
  | 'home'
  | 'prairie'
  | 'forest'
  | 'valley'
  | 'vault'
  | 'nest';

export type CameraFocus = 'full' | 'head' | 'back' | 'wide';

export interface EmoteCatalogItem {
  id: Exclude<EmoteId, 'none'>;
  name: string;
  subtitle: string;
  clipName: string;
  category: EmoteCategory;
  loop: boolean;
  clampHold?: boolean;
  source: 'Moveset' | 'KayKit';
  swatch: [string, string];
}

export interface CatalogItem<T extends string = string> {
  id: T;
  name: string;
  subtitle: string;
  tag?: string;
  swatch?: [string, string];
}
