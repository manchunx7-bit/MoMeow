import type { CompanionSave } from './companion';
import type { GardenSave } from './garden';
import type { Needs, Settings, TypingSave } from './brain';

const KEY = 'deskpals.save.v1';

export interface SaveData {
  petId: string;
  needs: Needs;
  settings: Settings;
  companion: CompanionSave;
  typing?: TypingSave;
  garden?: GardenSave;
  x: number | null;
  savedAt: number;
}

export function load(): Partial<SaveData> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function save(data: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
