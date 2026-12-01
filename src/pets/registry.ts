import { siamese } from './siamese';
import { sumi } from './sumi';
import type { PetDefinition } from './types';

/**
 * 宠物 IP 注册表。新增角色：在 src/pets/<id>/ 下实现 PetDefinition，然后加到这里。
 */
export const PETS: Record<string, PetDefinition> = {
  [sumi.id]: sumi,
  [siamese.id]: siamese,
};

export const DEFAULT_PET = sumi.id;

export function getPet(id: string | null | undefined): PetDefinition {
  return (id && PETS[id]) || PETS[DEFAULT_PET];
}
