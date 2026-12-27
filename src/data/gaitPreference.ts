import { DEFAULT_GAIT, GAITS } from './catalog';
import type { GaitId } from '../types/wardrobe';

const key = 'guangyu_gait_v1';

export function loadGait(): GaitId {
  try {
    const stored = localStorage.getItem(key);
    return GAITS.find(g => g.id === stored)?.id ?? DEFAULT_GAIT;
  } catch {
    return DEFAULT_GAIT;
  }
}

export function saveGait(gait: GaitId): boolean {
  try {
    localStorage.setItem(key, gait);
    return true;
  } catch {
    return false;
  }
}
