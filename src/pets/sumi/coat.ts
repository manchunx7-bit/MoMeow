import type { CardboardTheme } from '../types';

/**
 * 毛色配置：同一副猫骨架，换一套 Coat 就是另一个品种。
 * 颜色用 0xRRGGBB 的地方，会在正面（坐姿）与侧身（走路）两套明暗之间插值。
 */

/** 三段渐变：高光 → 中间 → 暗部 */
export type Ramp = readonly [number, number, number];

/** 体型与五官比例。默认值就是墨丸。 */
export interface Build {
  /** 头相对身体的缩放（以头心为中心，下巴位置保持不变） */
  headScale: number;
  /** 正面坐姿的躯干高度、宽度倍率 */
  bodyH: number;
  bodyW: number;
  /** 眼睛大小倍率、左右分开的角度、上下偏移（正值往下） */
  eyeSize: number;
  eyeSpread: number;
  eyeY: number;
  /** 瞳孔常态放大量，圆瞳更显幼 */
  pupilBias: number;
  /** 水光眼：上缘压暗、下缘反光、多颗高光 */
  glossyEyes: boolean;
  /** 颊毛蓬度倍率 */
  cheekFluff: number;
  /** 胸前一撮浅色奶毛 */
  chestTuft: boolean;
  /** 耳朵里的白色绒毛 */
  earTufts: boolean;
  /** 头顶的一小撮呆毛 */
  cowlick: boolean;
  /** 常驻淡淡腮红 0~1 */
  blushBase: number;
  /** 常态眼皮的开合量在这以下的部分忽略（让眼睛保持正圆） */
  lidRest: number;
  /**
   * 正面坐姿的腿：
   *  pads  —— 旧画法，底下并排四个爪子
   *  legs  —— 前腿立柱：两条前腿立在中间，后脚缩小退到后面
   *  mochi —— 团子坐：不画后脚，只在胸口下露出两颗小前爪，大腿靠身体两侧的鼓包暗示
   *  lines —— 线条腿（参考 KuroCat 2D）：前腿只用 4 条渐隐的线暗示，后脚藏在身体后面从两侧鼓出
   *  hug   —— 环抱（参考 KuroCat 3D）：手臂从侧腹绕到并拢的前爪，后脚更大更扁、贴地向外
   */
  seat: 'pads' | 'legs' | 'mochi' | 'lines' | 'hug';
  /** 爪子大小倍率 */
  pawScale: number;
  /** 鼻子和嘴的整体缩放 */
  muzzleScale: number;
  /** 耳朵高度倍率 */
  earScale: number;
  /** 尾巴粗细倍率 */
  tailWidth: number;
  /** 胸前奶毛大小倍率 */
  bibScale: number;
  /** 脸型宽高比（>1 更宽圆包子脸，<1 更窄俊俏） */
  headAspect: number;
  /** 下颊腮帮鼓度 0~0.18 */
  jowlFluff: number;
  /** 长毛蓬松云朵轮廓（布偶） */
  fluffyContour: boolean;
  /** 立体 ω 小面包嘴套鼓包 */
  muzzlePuff: boolean;
  /** 耳根宽度（弧度半宽，默认 0.48） */
  earWidth: number;
  /** 耳尖圆钝度 0~1（1 = 泰迪圆耳） */
  earRound: number;
  /** 耳朵在头骨上的张开角（默认 0.59） */
  earSpread: number;
  /** 耳尖聪明毛（狸花） */
  earLynxTuft: boolean;
  /** 一侧耳朵俏皮微歪（奶牛猫） */
  earCrooked: number;
  /** 眼型风格 */
  eyeStyle: 'round' | 'almond' | 'cozy' | 'doll' | 'goofy';
  /** 常态柔和压眼皮（眯眼惬意感） */
  lidBias: number;
  /** 瞳孔大小倍率 */
  pupilScale: number;
  /** 外眼角小睫毛（三花） */
  lashes: boolean;
  /** 梨形胖肚鼓度（坐姿更宽、走路带小肚腩） */
  bodyPear: number;
  /** 环绕脖颈的长毛大围脖（布偶） */
  mane: boolean;
  /** 呆毛风格 */
  cowlickStyle: 'single' | 'wild';
  /** 尾巴轮廓风格 */
  tailStyle: 'normal' | 'thick' | 'sleek' | 'plume';
  /** 常态温柔/高冷眼皮倾角：>0 外挑高冷/傲娇，<0 微垂慵懒 */
  slantBias: number;
  /** 常态闭嘴造型：标准 w / 满足笑弧 / 冷淡抿平 / 傲娇露小尖牙 */
  mouthRest: 'w' | 'smile' | 'flat' | 'fang';
  /** 常态不自觉露出的小粉舌头量 0~1 */
  blepRest: number;
  /** 正面发呆时的微歪头角度（弧度） */
  headTiltBias: number;
  /** 常态耳朵松弛/竖立偏置：>0 松弛外展，<0 机警直立 */
  earRestBias: number;
  /** 呆傻微斗鸡/偏焦眼神强度 0~1 */
  goofyGaze: number;
  /** 待机呼吸节奏倍率（<1 更慢更沉稳慵懒） */
  breathRate: number;
  /** 眼神高光加成：'soft' 清亮温润 / 'star' 梦幻星光 / 'moon' 一弯新月 / 'heart' 小爱心 */
  eyeSparkle: 'none' | 'soft' | 'star' | 'moon' | 'heart';
  /** 嘴套胡须垫上的可爱小雀斑 */
  freckles: boolean;
  /** 腮红内的柔和斜向绒毛小短线 */
  blushHatch: boolean;
  /** 外眼角睫毛风格（会覆盖旧的 lashes 开关） */
  lashStyle: 'none' | 'delicate' | 'winged';
  /** 蝴蝶结后方垂下的两条小飘带 */
  bowTails: boolean;
}

export const DEFAULT_BUILD: Build = {
  headScale: 1, bodyH: 1, bodyW: 1, eyeSize: 1, eyeSpread: 0.44, eyeY: 0, pupilBias: 0, glossyEyes: false,
  cheekFluff: 1, chestTuft: false, earTufts: false, cowlick: false, blushBase: 0, lidRest: 0, seat: 'pads', pawScale: 1, muzzleScale: 1,
  earScale: 1, tailWidth: 1, bibScale: 1,
  headAspect: 1, jowlFluff: 0, fluffyContour: false, muzzlePuff: false,
  earWidth: 0.48, earRound: 0, earSpread: 0.59, earLynxTuft: false, earCrooked: 0,
  eyeStyle: 'round', lidBias: 0, pupilScale: 1, lashes: false,
  bodyPear: 0, mane: false, cowlickStyle: 'single', tailStyle: 'normal',
  slantBias: 0, mouthRest: 'w', blepRest: 0, headTiltBias: 0, earRestBias: 0, goofyGaze: 0, breathRate: 1, eyeSparkle: 'none',
  freckles: false, blushHatch: false, lashStyle: 'none', bowTails: false,
};

export interface CoatMarkings {
  /** 每只猫独有的小细节，见 signature.ts */
  charms?: {
    /** 毛里的星光与胸前月牙（墨丸） */
    stardust?: boolean;
    /** 奶油色肚皮（大橘） */
    belly?: string;
    /** 嘴角的一粒米（大橘） */
    riceGrain?: boolean;
    /** 颧骨上的创可贴（虎仔） */
    bandAid?: boolean;
    /** 珍珠额饰（泡芙） */
    browGem?: boolean;
    /** 臀侧的心形毛斑（布丁） */
    heart?: readonly [string, string];
  };
  face?:
    | {
        kind: 'bicolor';
        mode: 'whiteBlaze' | 'colorCap';
        bangs?: 'v' | 'heart';
        color: string;
        shade?: string;
        peakY: number;
        spread?: number;
        softness?: number;
        /** 帽沿淌下几滴焦糖（布丁） */
        drips?: boolean;
      }
    | {
        kind: 'calico';
        leftColor: string;
        leftShade?: string;
        rightColor: string;
        rightShade?: string;
        calicoTabby?: string;
      }
    | {
        kind: 'tuxedoQuirky';
        color: string;
        shade?: string;
        peakY: number;
        smudge?: boolean;
      };
  tabby?: {
    crown?: 'petals' | 'tiger' | 'marble';
    color: string;
    softColor?: string;
    style: 'mackerel' | 'classic' | 'capOnly';
    forehead?: number;
    eyeliner?: boolean;
    eyeRings?: string;
    muzzlePad?: string;
    /** 斑纹浓度 0~1；不设时用各部位原来的柔和浓度 */
    strength?: number;
  };
  body?:
    | { kind: 'tuxedo'; color: string; chestWidth?: number }
    | { kind: 'saddle'; color: string; shade?: string; frontShoulder?: number }
    | { kind: 'calico'; orange: string; dark: string; calicoTabby?: string };
  /** 侧身时近侧大腿上的一块色斑 [上, 下]（三花） */
  haunch?: readonly [string, string];
  legs?:
    | { kind: 'bands'; color: string }
    | { kind: 'socks'; color: string; height?: number };
  tail?:
    | { kind: 'rings'; color: string; tipColor?: string }
    | { kind: 'tip'; color: string }
    | { kind: 'calico'; orange: string; dark: string };
}

export interface Coat {
  /** 深色毛在深色桌面上的冷色轮廓光。 */
  rimLight?: string;
  build?: Partial<Build>;
  /** 胸前奶毛颜色 */
  bib?: string;
  /** 腿与身体之间折痕的阴影色（浅色猫用暖棕，深色猫默认黑） */
  crease?: string;
  /** 线条腿的线色（深色猫用浅灰，浅色猫用暖棕） */
  legLine?: string;
  /** 头、正面躯干、坐姿脚掌的径向渐变；front 为正面，side 为侧身 */
  body: { front: Ramp; side: Ramp };
  /** 侧身躯干：背 → 腹的线性渐变 */
  torso: readonly [string, string, string];
  /** 侧身腹底的一束反光 */
  underside: readonly [string, string, string];
  /** 正面躯干左上的柔光 */
  sheen: string;
  /** 侧身腿：根 → 中 → 脚。近侧前腿、近侧后腿、远侧 */
  legs: { foreNear: readonly [string, string, string]; hindNear: readonly [string, string, string]; far: readonly [string, string, string] };
  /** 侧身脚趾缝 */
  toeLine: { near: string; far: string };
  /** 坐姿前爪上的趾缝 */
  pawLine: string;
  /** 尾巴：坐姿纯色（seatedRoot 存在时从尾尖渐变到尾根）；侧身为 尖 → 中 → 根 */
  tail: { seated: number; seatedRoot?: number; side: Ramp };
  /** 坐姿脚掌颜色（不设则与身体相同） */
  feet?: { front: Ramp; side: Ramp };
  /** 重点色（暹罗）：面罩、耳朵、尾巴的深色 */
  points?: {
    /** 面罩以口鼻为中心，向外渐隐 */
    mask: readonly [string, string, string];
    maskRadius: number;
    maskWidth?: number;
    /** 'butterfly'：边缘清楚的蝶形面罩，护住额头和两颊的奶油色 */
    shape?: 'butterfly';
    /** 耳廓颜色 */
    ear: string;
    /** 设了就只染耳尖：从耳尖到这个比例处渐隐（0~1） */
    earFade?: number;
    /** 正面坐姿时，躯干下缘透出的前腿深色；'none' 不画 */
    stockings: string;
  };
  earRim: string;
  innerEar: readonly [string, string];
  /** 上眼睑，应与眼周毛色一致 */
  lid: string;
  lidEdge: string;
  /** 笑眼的弧线 */
  eyeLine: string;
  /** 睁眼时的上眼线，默认与 lidEdge 相同 */
  linerColor?: string;
  rightIris?: readonly [string, string, string];
  iris: readonly [string, string, string];
  pupil: string;
  nose: string;
  mouthLine: string;
  mouthIn: string;
  tongue: string;
  whisker: string;
  bean: string;
  /** 浅色猫在白色标题栏上需要一圈淡淡的轮廓阴影 */
  edgeShade: number;
  /** 水光眼叠加色调（默认冷蓝） */
  gloss?: { top: string; glow: string; rim: string };
  /** 耳内绒毛颜色 */
  earTuftColor?: string;
  /** 左右耳独立颜色覆盖 [左耳, 右耳] */
  earColors?: readonly [string, string];
  /** 头顶呆毛独立颜色 */
  cowlickColor?: string;
  /** 头顶/耳边特色装饰物 */
  headProp?: 'tangerine' | 'sakura';
  /** 头顶与脸颊的丝绒轮廓柔光 */
  crownSheen?: string;
  /** 鼻子底部的立体暗部色调 */
  noseShade?: string;
  /** 虹膜下缘月牙反光色调 */
  irisAccent?: string;
  /** 项圈织物工艺纹理 */
  collarStyle?: 'plain' | 'stitched' | 'velvet' | 'cord';
  /** 斑纹、双色开脸、三花色块等花色配置 */
  markings?: CoatMarkings;
  accessory: {
    kind: 'bell' | 'bow' | 'silkBow' | 'crookedBow' | 'bandana' | 'heroScarf' | 'riceBib' | 'scarf' | 'pearl' | 'koban' | 'fishTag' | 'none';
    band: string;
    bandShade: string;
    /** 铃铛：高光、主色、暗部、线；领结/围巾/配饰主色表 */
    trim: readonly [string, string, string, string];
  };
}

export const SUMI_COAT: Coat = {
  markings: { charms: { stardust: true } },
  // 线条腿（参考 KuroCat）：前腿用渐隐的线暗示，后脚藏在身体后面（其他画法见 Build.seat）
  build: {
    seat: 'lines', eyeSparkle: 'moon', eyeY: 1.6, lidRest: 0.11, pupilBias: 0.16,
    headScale: 1.035, eyeSize: 1.07, eyeSpread: 0.46, cheekFluff: 0.72,
    earRound: 0.38, earRestBias: -0.04, muzzlePuff: true, freckles: true, blushBase: 0.18,
  },
  rimLight: 'rgba(168,183,237,0.36)',
  crownSheen: 'rgba(150,158,248,0.30)',
  body: { front: [0x545480, 0x272741, 0x151524], side: [0x484868, 0x302f47, 0x212134] },
  torso: ['#454466', '#313048', '#272638'],
  underside: ['rgba(95,82,104,0.08)', 'rgba(110,95,119,0.38)', 'rgba(104,88,114,0.18)'],
  sheen: 'rgba(187,196,221,0.11)',
  legs: {
    foreNear: ['#36334a', '#2e2b40', '#302d43'],
    hindNear: ['#3a3750', '#2f2c42', '#312e45'],
    far: ['#262436', '#211f30', '#232133'],
  },
  toeLine: { near: 'rgba(22,17,27,0.60)', far: 'rgba(20,16,24,0.32)' },
  pawLine: 'rgba(255,255,255,0.13)',
  tail: { seated: 0x45446a, seatedRoot: 0x1e1f30, side: [0x4a4870, 0x302e46, 0x292838] },
  earRim: 'rgba(157,157,185,0.27)',
  innerEar: ['#e5a5ad', 'rgba(176,101,127,0.67)'],
  lid: '#1d1c26',
  lidEdge: '#34323f',
  eyeLine: '#e5b36b',
  iris: ['#fff5b2', '#ffb637', '#994722'],
  irisAccent: 'rgba(255,237,168,0.76)',
  pupil: '#0a0a0d',
  nose: '#f1a0ac',
  noseShade: '#c87489',
  mouthLine: 'rgba(225,208,216,0.80)',
  mouthIn: '#3d0d18',
  tongue: '#ff7d98',
  whisker: 'rgba(235,235,245,0.6)',
  bean: '#f7a3b8',
  edgeShade: 0,
  collarStyle: 'stitched',
  accessory: { kind: 'bell', band: '#d8394c', bandShade: 'rgba(143,31,45,1)', trim: ['#fff1b0', '#f6c94e', '#b8862a', '#6e4a10'] },
};

/** 海豹重点色：奶油身体 + 深棕面罩、耳、爪、尾 + 蓝眼 */
export const SIAMESE_SEAL: Coat = {
  body: { front: [0xfffaf1, 0xf3e6d2, 0xd9c09f], side: [0xfaf0e1, 0xeddcc3, 0xd8bf9e] },
  torso: ['#dcc3a2', '#ead9c0', '#f6ecdc'],
  underside: ['rgba(255,252,246,0.05)', 'rgba(255,252,246,0.55)', 'rgba(255,252,246,0.2)'],
  sheen: 'rgba(255,255,255,0.35)',
  legs: {
    foreNear: ['#e3cdb0', '#8a6650', '#4a3228'],
    hindNear: ['#dcc3a2', '#8a6650', '#4a3228'],
    far: ['#b89c80', '#5e4234', '#3a271f'],
  },
  toeLine: { near: 'rgba(20,10,6,0.55)', far: 'rgba(20,10,6,0.35)' },
  pawLine: 'rgba(255,235,215,0.22)',
  tail: { seated: 0x4a3228, side: [0x3f2a21, 0x5a3f31, 0x9c7c62] },
  feet: { front: [0x7a5a48, 0x4a3228, 0x2e1e18], side: [0x6e5040, 0x4a3228, 0x33221b] },
  points: {
    mask: ['rgba(62,40,30,0.97)', 'rgba(92,64,48,0.72)', 'rgba(140,105,80,0)'],
    maskRadius: 40,
    ear: '#4a3228',
    stockings: 'rgba(84,58,44,0.85)',
  },
  earRim: 'rgba(160,120,95,0.30)',
  innerEar: ['#b88078', 'rgba(150,100,92,0.45)'],
  lid: '#5b3f31',
  lidEdge: '#3a271f',
  eyeLine: '#9fd8ff',
  iris: ['#eaf8ff', '#6fc0f4', '#2463b8'],
  pupil: '#0b1020',
  nose: '#c9848c',
  mouthLine: 'rgba(250,236,222,0.75)',
  mouthIn: '#3d0d18',
  tongue: '#ff7d98',
  whisker: 'rgba(255,255,255,0.75)',
  bean: '#e8a3ad',
  edgeShade: 0.22,
  accessory: { kind: 'bow', band: '#2f5fa8', bandShade: 'rgba(24,52,98,1)', trim: ['#7fb2f0', '#3a72c4', '#1f4a8a', '#1a3c70'] },
};

/** 蓝重点色：更柔和的灰蓝重点 + 冰白身体 */
export const SIAMESE_BLUE: Coat = {
  ...SIAMESE_SEAL,
  body: { front: [0xffffff, 0xf1eee9, 0xcfc8c0], side: [0xfbf9f5, 0xebe6df, 0xcdc5bc] },
  torso: ['#cfc7bf', '#e5e0d9', '#f5f2ee'],
  legs: {
    foreNear: ['#ddd6ce', '#8a8a98', '#596071'],
    hindNear: ['#d3cbc2', '#8a8a98', '#596071'],
    far: ['#aaa3a0', '#6c6e7c', '#474c5a'],
  },
  tail: { seated: 0x5d6475, side: [0x525868, 0x6c7282, 0xa4a2a8] },
  feet: { front: [0x8a909e, 0x5d6475, 0x40454f], side: [0x7d8392, 0x5d6475, 0x434856] },
  points: {
    mask: ['rgba(78,86,104,0.95)', 'rgba(108,116,134,0.68)', 'rgba(150,152,165,0)'],
    maskRadius: 40,
    ear: '#5d6475',
    stockings: 'rgba(100,106,122,0.8)',
  },
  earRim: 'rgba(170,175,190,0.30)',
  innerEar: ['#c49098', 'rgba(170,120,128,0.45)'],
  lid: '#6a7182',
  lidEdge: '#454b59',
  nose: '#c99aa2',
  accessory: { kind: 'bow', band: '#d9677e', bandShade: 'rgba(150,50,72,1)', trim: ['#ffc2cf', '#e8798f', '#b04a63', '#8c3a50'] },
};

/**
 * 幼猫暹罗（奶团子）：大头短身、低位大圆眼、小而淡的奶茶面罩、
 * 耳尖和爪尖染色、胸前奶毛、头顶呆毛、常驻淡腮红。
 */
export const SIAMESE_KITTEN: Coat = {
  ...SIAMESE_SEAL,
  build: {
    headScale: 1.12, bodyH: 0.88, bodyW: 1.08, eyeSize: 1.14, eyeSpread: 0.455, eyeY: 2.5, pupilBias: 0.24, glossyEyes: true,
    cheekFluff: 0.85, chestTuft: true, earTufts: true, cowlick: true, blushBase: 0.50, lidRest: 0.22, seat: 'lines', pawScale: 1.12, muzzleScale: 0.92,
    earScale: 1.05, earWidth: 0.54, earSpread: 0.65, earRound: 0.35, headTiltBias: -0.055,
    blushHatch: true, bowTails: true,
  },
  crownSheen: 'rgba(255,254,250,0.48)',
  bib: 'rgba(255,253,248,0.97)',
  crease: 'rgba(110,72,48,0.34)',
  legLine: 'rgba(128,92,70,0.5)',
  body: { front: [0xfffcf5, 0xf6ead8, 0xe0c9a8], side: [0xfdf6ea, 0xf1e3cd, 0xdcc5a5] },
  torso: ['#e6d0b2', '#f0e2cc', '#faf3e6'],
  sheen: 'rgba(255,255,255,0.45)',
  legs: {
    foreNear: ['#f0e2cc', '#c9a586', '#8a6450'],
    hindNear: ['#e6d0b2', '#c9a586', '#8a6450'],
    far: ['#cdb497', '#a88468', '#6e4e3e'],
  },
  toeLine: { near: 'rgba(80,50,36,0.45)', far: 'rgba(80,50,36,0.3)' },
  pawLine: 'rgba(255,240,225,0.45)',
  tail: { seated: 0x7a5646, seatedRoot: 0xe9d6bb, side: [0x6e4c3d, 0xa07c64, 0xe2cdb0] },
  feet: { front: [0xf1e2cc, 0xa5745d, 0x815242], side: [0xe8d5bb, 0xc4a284, 0x9a785f] },
  points: {
    mask: ['rgba(96,56,44,0.94)', 'rgba(118,74,58,0.80)', 'rgba(160,112,86,0)'],
    maskRadius: 40, maskWidth: 1.22,
    shape: 'butterfly',
    ear: '#5b362d',
    stockings: 'rgba(96,56,44,0.62)',
  },
  earRim: 'rgba(255,255,255,0.18)',
  innerEar: ['#f2a6b4', 'rgba(240,160,175,0.5)'],
  lid: '#ead8bf',
  lidEdge: '#4a2a22',
  eyeLine: '#ffe3d0',
  iris: ['#d5ffff', '#55d3eb', '#1651a2'],
  irisAccent: 'rgba(182,238,255,0.62)',
  gloss: {
    top: 'rgba(12,32,84,0.34)',
    glow: 'rgba(196,244,255,0.58)',
    rim: 'rgba(18,52,118,0.42)',
  },
  pupil: '#0d1430',
  nose: '#ffc0b8',
  noseShade: '#c6677a',
  mouthLine: 'rgba(250,222,210,0.88)',
  whisker: 'rgba(255,255,255,0.85)',
  bean: '#f59fb2',
  edgeShade: 0.11,
  accessory: { kind: 'silkBow', band: '#3f7fd2', bandShade: 'rgba(24,52,98,1)', trim: ['#a9d3fb', '#5c9be6', '#2f63b4', '#234f97'] },
};

function hexToRgbTuple(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return '255, 204, 61';
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

const rgbHex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;

/** 从角色毛色生成纸箱暗算时的局部（耳、眼、尾、爪）配色。 */
export function cardboardThemeFromCoat(coat: Coat): CardboardTheme {
  const pupilBias = coat.build?.pupilBias ?? 0;
  const eyeGlow = hexToRgbTuple(coat.iris[1]);
  const rightEye = coat.rightIris && { glow: hexToRgbTuple(coat.rightIris[1]), iris: coat.rightIris };
  const earSides = coat.earColors;
  if (coat.edgeShade === 0) {
    // 黑猫：耳、尾、手臂沿用墨丸的暗色；穿白袜的（如奶牛猫）探出来的爪子用脚掌颜色。
    const feet = coat.feet?.front;
    // 墨丸的毛带一点夜空的靛蓝，纸箱里露出来的部分跟着偏过去
    const night = !!coat.markings?.charms?.stardust;
    return {
      ear: night ? ['#3a3856', '#1c1d2e'] : ['#383242', '#1d1c26'],
      earSides,
      earRim: 'rgba(185, 175, 205, 0.28)',
      innerEar: coat.innerEar[0],
      eyeGlow,
      rightEye,
      iris: coat.iris,
      pupil: coat.pupil,
      pupilBias,
      tail: night ? ['#34325a', '#1a1a2a'] : ['#2a2433', '#181620'],
      tailRim: 'rgba(185, 175, 205, 0.30)',
      arm: night ? ['#1c1d2e', '#32304a'] : ['#1d1c26', '#332d3b'],
      paw: feet ? rgbHex(feet[1]) : night ? '#232238' : '#24202c',
      toe: feet ? rgbHex(feet[2]) : night ? '#2c2a44' : '#2d2836',
      pawRim: 'rgba(185, 175, 205, 0.25)',
      bean: coat.bean,
    };
  }
  return {
    ear: [coat.points?.ear ?? coat.legs.foreNear[2], coat.legs.foreNear[0]],
    earSides,
    earRim: 'rgba(92, 66, 52, 0.32)',
    innerEar: coat.innerEar[0],
    eyeGlow,
    rightEye,
    iris: coat.iris,
    pupil: coat.pupil,
    pupilBias,
    tail: [rgbHex(coat.tail.side[2]), rgbHex(coat.tail.side[0])],
    tailRim: 'rgba(255, 250, 240, 0.42)',
    arm: [coat.legs.foreNear[0], coat.legs.foreNear[2]],
    paw: coat.legs.foreNear[2],
    toe: coat.points?.ear ?? coat.legs.foreNear[2],
    pawRim: 'rgba(92, 66, 52, 0.32)',
    bean: coat.bean,
  };
}
