import * as THREE from 'three';
import type { SceneId } from '../types/wardrobe';

export type Time = 'dawn' | 'day' | 'afternoon' | 'night';
export type LightingMode = 'auto' | Time;
export interface LightPreset {
  bg: number;
  fog: { color: number; near: number; far: number } | null;
  ambient: number;
  ambientInt: number;
  dir: number;
  dirInt: number;
  dirPos: [number,number,number];
  dir2: number;
  dir2Int: number;
}
export const realmTimes: Record<SceneId,Time> = {
  home:'afternoon', prairie:'day', forest:'dawn', valley:'afternoon', vault:'night', nest:'afternoon',
};

// Retain each realm's sky gradient, translating the wardrobe's small studio
// lighting setup to the world scale and the reversed camera axis.
export function worldLight(p: LightPreset, time: Time) {
  const night = time === 'night';
  const tint = (base: string, color: number, weight: number) => '#' +
    new THREE.Color(base).lerp(new THREE.Color(color),weight).getHexString();
  const hex = (value: number) => '#' + value.toString(16).padStart(6,'0');
  const [x,y,z] = p.dirPos;
  return {
    sky: (base: string) => tint(base, p.bg, night ? 0.94 : 0.42),
    horizon: (base: string) => tint(base, p.fog?.color ?? p.bg, night ? 0.96 : 0.53),
    config: {
      hemiSky: hex(p.ambient), hemiIntensity: p.ambientInt,
      keyPos: [-x,y,-z] as [number,number,number],
      keyColor: hex(p.dir), keyIntensity: p.dirInt,
      fillColor: hex(p.dir2), fillIntensity: p.dir2Int,
      sunColor: hex(p.dir),
      fogColor: hex(p.fog?.color ?? p.bg),
    },
    night,
  };
}