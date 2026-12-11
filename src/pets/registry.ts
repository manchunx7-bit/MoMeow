import { calico } from './calico';
import { createCustomPet, CUSTOM_PET_ID } from './custom/definition';
import { parsePetProfile, type PetProfile } from './custom/profile';
import { lihua } from './lihua';
import { orange } from './orange';
import { orangeWhite } from './orangeWhite';
import { ragdoll } from './ragdoll';
import { shorthair } from './shorthair';
import { siamese } from './siamese';
import { sumi } from './sumi';
import { tuxedo } from './tuxedo';
import type { PetDefinition } from './types';

/**
 * 宠物 IP 注册表。新增角色：在 src/pets/<id>/ 下实现 PetDefinition，然后加到这里。
 */
export const PETS: Record<string, PetDefinition> = {
  [sumi.id]: sumi,
  [siamese.id]: siamese,
  [orange.id]: orange,
  [lihua.id]: lihua,
  [shorthair.id]: shorthair,
  [calico.id]: calico,
  [tuxedo.id]: tuxedo,
  [ragdoll.id]: ragdoll,
  [orangeWhite.id]: orangeWhite,
};

export const DEFAULT_PET = sumi.id;

// The pet, menu and overlay each have their own JS context on desktop. Read the
// shared origin's current value even when a window has been hidden since an edit.
const CUSTOM_KEY = 'deskpals.customPet.v1';
let cachedRaw: string | null = null;
let custom: { profile: PetProfile; pet: PetDefinition } | null = null;

function readCustom() {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      custom = null;
      if (raw) {
        const profile = parsePetProfile(JSON.parse(raw));
        custom = { profile, pet: createCustomPet(profile) };
      }
    }
  } catch {
    // A missing or invalid profile leaves all built-in pets available.
    custom = null;
    cachedRaw = null;
  }
  return custom;
}

export function getCustomProfile(): PetProfile | null {
  return readCustom()?.profile ?? null;
}

export function storeCustomProfile(value: unknown): void {
  const profile = parsePetProfile(value);
  const raw = JSON.stringify(profile);
  try {
    localStorage.setItem(CUSTOM_KEY, raw);
  } catch {
    throw new Error('形象未能保存到设备，请检查本地存储空间后再试。');
  }
  // Preserve renderer identity on repeated saves of an unchanged profile.
  if (cachedRaw !== raw) {
    custom = { profile, pet: createCustomPet(profile) };
    cachedRaw = raw;
  }
}

export function getPet(id: string | null | undefined): PetDefinition {
  if (id === CUSTOM_PET_ID) return readCustom()?.pet ?? PETS[DEFAULT_PET];
  return id && Object.prototype.hasOwnProperty.call(PETS, id) ? PETS[id] : PETS[DEFAULT_PET];
}
