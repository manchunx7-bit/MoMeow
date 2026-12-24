import { sumi } from '../sumi';
import { SUMI_COAT, cardboardThemeFromCoat, type Coat, type CoatMarkings, type Ramp } from '../sumi/coat';
import { SumiRenderer } from '../sumi/renderer';
import type { PetDefinition } from '../types';
import type { PetProfile } from './profile';

export const CUSTOM_PET_ID = 'custom';

function shade(hex: string, amount: number): string {
  const color = parseInt(hex.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const channel = (color >> shift) & 255;
    const target = amount > 0 ? 255 : 0;
    return Math.round(channel + (target - channel) * Math.abs(amount)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

const rgb = (hex: string) => parseInt(hex.slice(1), 16);
const furRamp = (hex: string): Ramp => [rgb(shade(hex, 0.25)), rgb(hex), rgb(shade(hex, -0.3))];

function markingsFor({ pattern, markingColor: color }: PetProfile): CoatMarkings | undefined {
  if (pattern === 'tabby') {
    return {
      tabby: { style: 'mackerel', color, softColor: color + 'bb' },
      legs: { kind: 'bands', color },
      tail: { kind: 'rings', color, tipColor: color },
    };
  }
  if (pattern === 'bicolor') {
    return {
      face: { kind: 'bicolor', mode: 'whiteBlaze', color, shade: shade(color, -0.08), peakY: -12 },
      body: { kind: 'tuxedo', color },
      legs: { kind: 'socks', color, height: 0.44 },
    };
  }
}

/** Build all views (sitting, walking, props and the cardboard game) from the same palette. */
export function createCustomPet(profile: PetProfile): PetDefinition {
  const { furColor: fur, markingColor: marking, eyeColor: eyes, pattern } = profile;
  const point = pattern === 'point';
  const paw = point || pattern === 'bicolor' ? marking : fur;
  const tail = point ? marking : fur;
  const base = rgb(fur);
  const dark = ((base >> 16) * 299 + ((base >> 8) & 255) * 587 + (base & 255) * 114) < 108000;
  const line = dark ? shade(fur, 0.55) : shade(fur, -0.68);
  const coat: Coat = {
    ...SUMI_COAT,
    rimLight: dark ? SUMI_COAT.rimLight : undefined,
    body: { front: furRamp(fur), side: furRamp(shade(fur, -0.04)) },
    torso: [shade(fur, -0.18), fur, shade(fur, 0.22)],
    underside: ['rgba(255,255,255,0.03)', 'rgba(255,255,255,0.30)', 'rgba(255,255,255,0.08)'],
    crownSheen: 'rgba(255,255,255,0.18)',
    build: { ...SUMI_COAT.build, eyeSparkle: 'soft' },
    legs: {
      foreNear: [fur, shade(fur, -0.08), shade(paw, -0.12)],
      hindNear: [shade(fur, -0.06), shade(fur, -0.14), shade(paw, -0.15)],
      far: [shade(fur, -0.24), shade(fur, -0.3), shade(paw, -0.32)],
    },
    legLine: line + '68',
    toeLine: { near: line + '90', far: line + '60' },
    pawLine: line + '80',
    feet: { front: furRamp(paw), side: furRamp(shade(paw, -0.07)) },
    tail: { seated: rgb(tail), seatedRoot: rgb(shade(tail, -0.15)), side: furRamp(tail) },
    points: point ? { mask: [marking, marking + 'b8', marking + '00'], maskRadius: 40, ear: marking, stockings: marking } : undefined,
    markings: markingsFor(profile),
    lid: point ? marking : fur,
    lidEdge: shade(point ? marking : fur, -0.4),
    eyeLine: line,
    iris: [shade(eyes, 0.64), eyes, shade(eyes, -0.46)],
    irisAccent: shade(eyes, 0.52),
    mouthLine: line,
    whisker: dark ? 'rgba(255,255,255,0.72)' : 'rgba(81,66,68,0.58)',
    edgeShade: dark ? 0.05 : 0.18,
    accessory: { ...SUMI_COAT.accessory, kind: 'none' },
  };
  return {
    ...sumi,
    id: CUSTOM_PET_ID,
    name: profile.name,
    nameEn: '',
    species: '自定义猫咪',
    tagline: '你设计的猫咪搭子。',
    accent: eyes,
    cardboardTheme: cardboardThemeFromCoat(coat),
    createRenderer: () => new SumiRenderer(coat),
  };
}
