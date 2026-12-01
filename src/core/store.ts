import type { Needs, Settings } from './brain';

const KEY = 'deskpals.save.v1';

export interface SaveData {
  petId: string;
  needs: Needs;
  settings: Settings;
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
  } catch {
    /* 存储不可用时忽略 */
  }
}
