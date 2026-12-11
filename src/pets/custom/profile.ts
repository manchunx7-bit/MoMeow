export type CoatPattern = 'solid' | 'tabby' | 'bicolor' | 'point';

/** Portable, data-only format shared by the editor, AI providers and imports. */
export interface PetProfile {
  version: 1;
  name: string;
  pattern: CoatPattern;
  furColor: string;
  markingColor: string;
  eyeColor: string;
}

export const DEFAULT_PROFILE: PetProfile = {
  version: 1,
  name: '我的猫',
  pattern: 'tabby',
  furColor: '#cfaa84',
  markingColor: '#755342',
  eyeColor: '#96ae69',
};

export function parsePetProfile(value: unknown): PetProfile {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new Error('形象配置应为 JSON 对象。');
  const fields = value as Record<string, unknown>;
  if (fields.version !== 1) throw new Error('当前支持 version 为 1 的形象配置。');
  const name = typeof fields.name === 'string' ? fields.name.trim() : '';
  if (!name || [...name].length > 24 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name)) {
    throw new Error('名字需要 1 到 24 个字符，请写在一行内。');
  }
  const { pattern } = fields;
  if (pattern !== 'solid' && pattern !== 'tabby' && pattern !== 'bicolor' && pattern !== 'point') {
    throw new Error('花纹支持 solid、tabby、bicolor 和 point。');
  }
  function color(key: string): string {
    const color = fields[key];
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
      throw new Error(`${key} 需要六位十六进制颜色，例如 #cfaa84。`);
    }
    return color.toLowerCase();
  }
  return { version: 1, name, pattern, furColor: color('furColor'), markingColor: color('markingColor'), eyeColor: color('eyeColor') };
}
