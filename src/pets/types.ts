/**
 * 宠物 IP 契约
 * ------------------------------------------------------------
 * 通用层（大脑 / 世界 / 粒子 / 气泡）只依赖这里的接口；
 * 每个 IP（黑猫墨丸、以后的其他角色）只需实现：
 *   1. PetRenderer —— 怎么"画"和"动"（程序化动画 + 弹簧物理）
 *   2. Personality —— 性格参数，影响大脑的行为选择
 *   3. Lines       —— 台词库
 */

import type { AudioEngine } from '../core/audio/engine';

export interface Vec2 {
  x: number;
  y: number;
}

/** 大脑当前在做的事（通用行为集合，渲染器自行决定如何演绎） */
export type Activity =
  | 'idle' // 坐着发呆，期间穿插小动作
  | 'walk' // 在任务栏上散步
  | 'loaf' // 揣手手趴着
  | 'sleep' // 睡觉
  | 'groom' // 舔爪洗脸
  | 'stretch' // 伸懒腰
  | 'yawn' // 打哈欠
  | 'petted' // 被撸
  | 'nuzzle' // 假装路过，拿脸颊蹭光标
  | 'typing' // 陪你打字
  | 'hunt' // 盯上鼠标，压低身子准备扑
  | 'pounce' // 扑！
  | 'startled' // 被吓到炸毛
  | 'angry' // 生气哈气
  | 'sulk' // 傲娇赌气，背过脸去
  | 'dragged' // 被拎起来
  | 'falling' // 被松手后下落 / 从窗口上掉下来
  | 'eat' // 吃零食
  | 'prepLeap' // 压低身子、盯准目标，准备起跳
  | 'leap' // 纵身一跃（跳上窗口 / 跳下来 / 跳到更高的屏幕）
  | 'peek' // 躲在屏幕边缘外，探出半个脑袋偷看
  | 'chase' // 追激光红点 / 追飞过来的小鱼干：冲刺、急刹、转圈
  | 'facepaw'; // 双爪捂脸（你狂按退格时）

/** 表情（渲染器把它映射到眼睛、嘴巴、耳朵、胡须等） */
export type Expression =
  | 'neutral'
  | 'attentive' // 睁眼陪伴，耳朵略朝前
  | 'happy' // ^ ^
  | 'blissful' // 眯眼享受
  | 'love' // 爱心瞳孔
  | 'sleepy'
  | 'asleep'
  | 'surprised'
  | 'curious'
  | 'hunt' // 瞳孔放大
  | 'angry'
  | 'smug' // 傲娇半眯眼
  | 'sad';

/** 一次性动画触发器 */
export type PetTrigger =
  | 'hop' // 原地小跳
  | 'land' // 落地挤压
  | 'tap' // 打字拍爪
  | 'slowBlink' // 放松时慢慢眨一下眼
  | 'earTwitch'
  | 'tailFlick'
  | 'blep' // 吐舌头
  | 'meow' // 张嘴喵一声
  | 'headTilt'
  | 'shake' // 抖毛
  | 'nod' // 跟着打字节奏点一下头
  | 'stamp'; // 回车：抬爪"盖章"

export interface PetState {
  time: number;
  activity: Activity;
  /** 当前行为已持续的秒数 */
  activityTime: number;
  expression: Expression;
  /** 朝向：1 右，-1 左 */
  facing: 1 | -1;
  /** 在画布坐标中注视的点；null 表示自由发呆 */
  lookAt: Vec2 | null;
  /** 工作时眼神跟随；0 正常注视，1 停笔时轻轻抬眼，其他动作使用 null。 */
  workGaze: number | null;
  /** 水平移动速度（逻辑像素/秒，带方向），驱动走路循环 */
  moveSpeed: number;
  /** 离地高度（像素），驱动跳跃/扑击 */
  airborne: number;
  /** 被拎着时窗口速度，用于身体摆荡 */
  dragVelocity: Vec2;
  /** 正在呼噜 */
  purring: boolean;
  /** 0~1 害羞腮红 */
  blush: number;
  /** 蹭脸时贴向光标的力度、转身经过正面的程度（均为 0~1） */
  nuzzle: { press: number; turn: number } | null;
  /** 正站在某个应用窗口的顶边上（尾巴可以垂下去） */
  ledge: boolean;
  /** 窗沿消失后的踩空进度（0～1），普通跳跃和拖拽为 null。 */
  windowSlip: number | null;
  /** 探头：-1 躲在左边缘外，1 躲在右边缘外，0 不在探头 */
  peek: number;
  /** 0~1 急刹滑铲 */
  skid: number;
  /** 原地转圈追红点 */
  spin: boolean;
  /** 0~1 打着字的时候坐着打瞌睡（头一点一点往下掉） */
  doze: number;
}

export type HitZone = 'head' | 'body' | 'tail';

export interface PetAnchors {
  /** 头顶（气泡、Zzz 的起点） */
  headTop: Vec2;
  head: Vec2;
  mouth: Vec2;
}

export interface PetRenderer {
  /** 可蹭脸的角色给出舒适的水平距离、可触及的舞台高度和当前朝向那侧的颊毛位置。 */
  readonly nuzzle?: { reach: number; minY: number; maxY: number; cheek: Vec2 };
  /** 本帧在落脚面上实际走过的水平距离。展廊可用速度模拟移动的地面。 */
  update(dt: number, state: PetState, groundDx?: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  hitTest(x: number, y: number): HitZone | null;
  trigger(t: PetTrigger): void;
  /** 伸爪去拍画布坐标 (x, y) 处的东西 */
  swat(x: number, y: number): void;
  readonly anchors: PetAnchors;
}

/** 性格参数，全部 0~1 */
export interface Personality {
  /** 好奇心：爱散步、爱盯着鼠标 */
  curiosity: number;
  /** 贪玩：爱扑鼠标 */
  playfulness: number;
  /** 黏人：亲密度低时会主动找你 */
  clinginess: number;
  /** 傲娇：被撸久了会翻脸、被戳会赌气 */
  tsundere: number;
  /** 嗜睡 */
  sleepiness: number;
  /** 话痨 */
  chattiness: number;
  /** 散步速度（逻辑像素/秒） */
  walkSpeed: number;
}

export type LineKey =
  | 'greetMorning'
  | 'greetNoon'
  | 'greetEvening'
  | 'greetNight'
  | 'idle'
  | 'lateNight'
  | 'petted'
  | 'pettedLong' // 撸太久，傲娇翻脸
  | 'poke'
  | 'nuzzlePoke'
  | 'pokeAnnoyed'
  | 'angry'
  | 'sulk'
  | 'tailTouched'
  | 'dragged'
  | 'dropped'
  | 'sleep'
  | 'wake'
  | 'wakeGrumpy'
  | 'startled'
  | 'huntStart'
  | 'pounceHit'
  | 'pounceMiss'
  | 'typingStart'
  | 'typingLong'
  | 'wantAttention'
  | 'treat'
  | 'bored'
  | 'perchUp' // 跳上窗口
  | 'perchIdle' // 在窗口上闲聊
  | 'jumpDown' // 从窗口上跳下来
  | 'knockedOff' // 被甩下来
  | 'windowGone' // 窗口没了
  | 'peekBoo' // 从屏幕边缘跳出来吓你
  | 'newScreen' // 到了另一块屏幕
  | 'laserStart' // 红点出现
  | 'laserChase' // 追红点时
  | 'laserLook' // 扑到红点，抬爪一看没了
  | 'laserTired' // 跑累了
  | 'laserEnd' // 红点消失
  | 'treatSpot' // 看到你手里的鱼
  | 'treatCatch' // 凌空接住
  | 'treatMiss' // 没接住，装作若无其事
  | 'facepaw' // 你狂按退格
  | 'typingPause'; // 你打着打着停下来想事情

export type Lines = Record<LineKey, readonly string[]>;

/** 大脑会请求播放的音效（由各 IP 的 voice 决定具体怎么发声） */
export type SoundKey =
  | 'greet' // 打招呼
  | 'meow' // 普通叫声
  | 'question' // 疑问的短叫 "mrrp?"
  | 'happy' // 开心的颤音
  | 'annoyed' // 不满的咕噜
  | 'hiss' // 哈气
  | 'yowl' // 受惊尖叫
  | 'complain' // 被拎起来时的抱怨长叫
  | 'chatter' // 盯猎物时下巴打颤
  | 'yawn'
  | 'snore'
  | 'jump'
  | 'land'
  | 'step'
  | 'tap'
  | 'lick'
  | 'crunch'
  | 'swat'
  | 'skid' // 急刹时爪子在地上滑
  | 'jingle' // 铃铛
  | 'sparkle'
  | 'babble' // 说话时的"喵语"
  | 'pop';

export type LoopKey = 'purr';

export interface PlayOptions {
  /** 0~1，例如落地冲击力 */
  intensity?: number;
}

export interface PetVoice {
  /** 在录音解码并排入播放后完成，便于离线试听。 */
  play(key: SoundKey, opts?: PlayOptions): void | Promise<void>;
  /** 循环音（如呼噜）的强度，0 = 停止 */
  setLoop(key: LoopKey, level: number): void | Promise<void>;
  /** 叫声是否正在发出（用于避免说话声和叫声叠在一起） */
  readonly vocalizing: boolean;
}

export interface PetDefinition {
  id: string;
  name: string;
  nameEn: string;
  species: string;
  /** 一句话人设 */
  tagline: string;
  personality: Personality;
  /** 稳定运动时，一个完整的四脚循环走过多少逻辑像素。 */
  stridePixels(activity: Activity, speed: number): number;
  lines: Lines;
  /** 粒子主题色 */
  accent: string;
  createRenderer(): PetRenderer;
  createVoice(engine: AudioEngine): PetVoice;
}
