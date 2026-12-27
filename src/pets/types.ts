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
import type { BedId } from '../core/bed';

export interface Vec2 {
  x: number;
  y: number;
}

/** 大脑当前在做的事（通用行为集合，渲染器自行决定如何演绎） */
export type Activity =
  | 'idle' // 坐着发呆，期间穿插小动作
  | 'trick' // 坐稳后表演一小段解压动作
  | 'walk' // 在任务栏上散步
  | 'loaf' // 揣手手趴着
  | 'sleep' // 睡觉
  | 'nest' // 猫窝撑开，踩踩奶、打个哈欠，再蜷下去睡
  | 'groom' // 舔爪洗脸
  | 'legLick' // 坐着把一条后腿举过头顶舔毛；被你撞见会僵住
  | 'garden' // 在窗沿上种花、浇水、摘花
  | 'heist' // 隐藏彩蛋：鼠标停着时偷偷叼走一个"假光标替身"拖去角落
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
  | 'cupPush' // 在窗口上慢动作把水杯推下去
  | 'cardboardBox' // 钻进纸箱，等着拍开你的光标
  | 'chase' // 追激光红点 / 追飞过来的小鱼干：冲刺、急刹、转圈
  | 'facepaw' // 双爪捂脸（你狂按退格时）
  | 'threatClose' // 蹲在窗口右上角，举爪威胁关闭键
  | 'fishing' // 坐在窗沿上，把鱼线垂到窗面上钓鱼
  | 'ledgeHang' // 滑出窗沿边缘，双爪扒边悬空蹬腿等人救（连续救 3 次后会淡定盯光标）
  | 'bellyUp'; // 翻过来露肚皮诱惑你摸；挠肚皮触发抱住光标替身连环兔子蹬，第二次起还会睁一只眼反钓鱼执法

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
  | 'resettle' // 换个支撑爪
  | 'dream' // 睡梦中的小动作
  | 'listen' // 散步中侧耳
  | 'tailFlick'
  | 'blep' // 吐舌头
  | 'meow' // 张嘴喵一声
  | 'headTilt'
  | 'shake' // 抖毛
  | 'nod' // 跟着打字节奏点一下头
  | 'stamp'; // 回车：抬爪"盖章"

/** 额头接触。放松与手势强弱各自衰减，所以手停下来也能贴着。 */
export interface HeadPet {
  /** 手离开头顶后的秒数，短暂移开也可接回同一次抚摸。 */
  away?: number;
  settle: number; // 0..1，从抬眼到完全放松
  side: number;   // -1..1，鼠标在额头的左侧或右侧
  sweep: number;  // -1..1，指腹划过皮毛的方向
  push: number;   // -1..1，向上梳或向下压
  rub: number;    // 0..1，实际轻挠速度
}

export type LedgePrankPhase = 'appear' | 'walk' | 'stare' | 'push1' | 'pause' | 'push2' | 'push3' | 'peek';

/** 窗沿恶作剧的姿态进度，供角色渲染器把挑衅、推杯和探头演出来。 */
export interface LedgePrankState {
  phase: LedgePrankPhase;
  progress: number;
  paw: 1 | -1;
  /** 当前陶杯靠近猫的一侧，舞台坐标。 */
  tip: Vec2 | null;
  peek: number;
}

/** 窗沿钓鱼的阶段：走到窗口角、坐下垂腿掏竿、扬竿、抛竿、等鱼、咬钩、扬起、甩到身后，以及虫子 / 空钩 / 收竿和起身。 */
export type FishingPhase =
  | 'walk' | 'ready' | 'windup' | 'cast' | 'wait' | 'bite' | 'yank' | 'fly' | 'inspect' | 'toss' | 'stare' | 'reel' | 'getup';
/** 钓上来的东西：小鱼干、一只 bug，或者空钩。 */
export type TreasureId = 'wetSlipper' | 'driftBottle' | 'glowStar' | 'octopus' | 'otherCatTail';
export type FishingPrize = 'fish' | 'bug' | 'none' | TreasureId;

export type AccessoryId =
  | 'christmasHat' | 'roundGlasses' | 'heartGlasses' | 'crown' | 'beret' | 'flowerCrown' | 'witchHat'
  | 'knitBeanie' | 'reindeerAntlers' | 'halo' | 'topHat' | 'partyHat' | 'monocle' | 'headphones' | 'rubberDuck'
  | 'strawHat' | 'sunglasses' | 'starCharm' | 'sleepCap' | 'festivalBow'
  | 'hardHat'
  | 'workBadge';
export interface WardrobeState {
  item: AccessoryId | 'focusGlasses' | null;
}

/** 钓鱼的进度与舞台坐标，供角色渲染器在同一帧里画出鱼竿、鱼线、浮漂和钓上来的东西。 */
export interface FishingState {
  phase: FishingPhase;
  /** 当前阶段已进行的秒数和 0~1 进度 */
  time: number;
  progress: number;
  /** 鱼线垂在猫的哪一侧 */
  side: 1 | -1;
  prize: FishingPrize;
  /** 这次空钩是不是你点浮漂捉弄出来的 */
  poked: boolean;
  /** 浮漂下沉量：0 浮着，轻啄约 0.38，真咬钩到 1 整个没入水中 */
  dip: number;
  /** 水面上浮漂的位置 */
  float: Vec2;
  /** 钓上来的东西落在身后窗沿上的位置（猫转身后，与「吃」动作里小鱼干的位置一致） */
  land: Vec2;
  /** 虫子被拍回水里的位置 */
  splash: Vec2;
}

export type TrickId = 'bubblegum' | 'knead' | 'groove' | 'starMagic' | 'woodenFish' | 'soulOut' | 'tableFlip' | 'hairballFortune' |
  'chinUp' | 'airDry' | 'tightrope';

export interface PetState {
  time: number;
  /** 正待在猫窝里。side 为 1 时头朝左；time 是当前阶段已过的秒数。 */
  nest?: { bed: BedId; side: 1 | -1; phase: 'enter' | 'asleep' | 'wake'; time: number };
  activity: Activity;
  /** 当前行为已持续的秒数 */
  activityTime: number;
  /** 收脚和回正不占用表演时间。wall 是脚底中心到较近一侧屏幕边的舞台像素。 */
  trick?: {
    id: TrickId;
    time: number;
    /** 泡泡被戳破、灵魂被点到、引体向上被托一把、夹子被点开的时刻 */
    poppedAt?: number;
    headroom?: number;
    wall?: number;
    /** 朝向这一侧还能放多宽的道具（舞台像素） */
    room?: number;
    /** 毛球签抽到第几条，以及重抽的次数和时刻 */
    fortune?: number;
    redraws?: number;
    redrawnAt?: number;
    /** 晾猫时窗口带出的摆角，或走钢丝时身体歪的角度。向右歪为正（弧度）。 */
    sway?: number;
    /** 先崩开的是哪一侧的夹子 */
    pin?: 1 | -1;
    /** 走钢丝：走了多少步（一个整数是左右各一步）、往哪边走、摔下去的时刻 */
    step?: number;
    heading?: 1 | -1;
    fellAt?: number;
  } | null;
  deskGesture?: import('../core/desk-play').DeskGesture | null;
  expression: Expression;
  /** 朝向：1 右，-1 左 */
  facing: 1 | -1;
  /** 在画布坐标中注视的点；null 表示自由发呆 */
  lookAt: Vec2 | null;
  /** 举爪时爪尖的悬停点（舞台坐标），抬眼看人时爪子仍对准原处。 */
  closeThreatTip?: Vec2;
  /** 工作时眼神跟随；0 正常注视，1 停笔时轻轻抬眼，其他动作使用 null。 */
  workGaze: number | null;
  /** 步速（逻辑像素/秒，带朝向）。平时是水平速度，桌面跟随时是沿路径的速度。 */
  moveSpeed: number;
  /** 仅在桌面跟随期间存在。行进方向的竖直分量，向上为 -1，向下为 1。 */
  follow?: {
    vertical: number;
    /** 起跑前压低身子的那一下。 */
    crouch?: boolean;
    play?: import('../core/follow-play').FollowGesture;
  };
  /** 散步途中伸展的秒数。负值为减速收步，缺省为普通步态。 */
  walkStretch?: number;
  /** 鼻尖向纸箱探出的力度，两拍之间会收回。 */
  boxSniff?: number;
  /** 离地高度（像素），驱动跳跃/扑击 */
  airborne: number;
  /** 被拎着时窗口速度，用于身体摆荡 */
  dragVelocity: Vec2;
  /** 正在呼噜 */
  purring: boolean;
  /** 0~1 害羞腮红 */
  blush: number;
  headPet: HeadPet | null;
  /** 蹭脸时贴向光标的力度、转身经过正面的程度（均为 0~1） */
  nuzzle: { press: number; turn: number } | null;
  /** 正站在某个应用窗口的顶边上（尾巴可以垂下去） */
  ledge: boolean;
  /** 窗沿消失后的踩空进度（0～1），普通跳跃和拖拽为 null。 */
  windowSlip: number | null;
  /** 预计接地前剩余秒数，仅用于普通下落和扑跳。 */
  touchdownIn?: number;
  /** 窗沿推水杯动作的分段姿态。 */
  ledgePrank: LedgePrankState | null;
  /** 窗沿钓鱼；不在钓鱼时为 null */
  fishing: FishingState | null;
  /** 别在耳边的小花（花的品种 id），没有时为空 */
  earFlower?: string | null;
  /** 跳跃的分段进度：crouch 蓄力，air 腾空（t=0.5 为实际最高点，rise 从 1 经 0 降到 -1），land 从触地开始缓冲。 */
  leap?: { stage: 'crouch' | 'air' | 'land'; t: number; rise: number } | null;
  /** 举腿舔毛：side 举哪条腿，lift 0~1 腿举起的程度，lickTime 舔的节拍时钟，freeze 0~1 被撞见僵住的程度 */
  legLick?: { side: 1 | -1; lift: number; lickTime: number; freeze: number } | null;
  /** 睡着时盖的小毛毯：cover 0（堆在脚边）~ 1（盖到下巴），tucked 表示已经盖好，color 为配色序号。 */
  blanket?: { cover: number; color: number; tucked: boolean } | null;
  /** 当前衣橱外观，留空时使用角色原始造型。 */
  wardrobe?: WardrobeState;
  /** 最近钓到并摆在脚边的小宝物。 */
  displayTreasure?: TreasureId | null;
  /** 完成一轮陪学后短暂飘出的金色小鱼干奖励。 */
  focusReward?: number;
  /** 换班动作演出：抬爪、拍尾、抛鱼或双爪击掌。 */
  handoverSwat?: {
    side: 1 | -1;
    reach: number;
    lift: number;
    reachX?: number;
    liftY?: number;
    reachY?: number;
    lean?: number;
    crouch?: number;
    bean?: number;
  } | null;
  /** 探头：-1 躲在左边缘外，1 躲在右边缘外，0 不在探头 */
  peek: number;
  /** 0~1 急刹滑铲 */
  skid: number;
  /** 原地转圈追红点 */
  spin: boolean;
  /** 0~1 打着字的时候坐着打瞌睡（头一点一点往下掉） */
  doze: number;
  /** 窗沿冲浪：lean (-1..1) 反向配平倾角，slip (0..1) 脚底相对打滑强度 */
  ledgeSurf?: { lean: number; slip: number } | null;
  /** 窗沿挂边：side (-1 左边 / 1 右边)，time 悬挂秒数，urgency (0..1) 快抓不住的程度，calm 连续获救 3 次后的信任淡定态，climb (0..1) 爬回窗沿进度 */
  ledgeHang?: { side: 1 | -1; time: number; urgency: number; calm: boolean; climb: number } | null;
  /** 空中翻正反射：progress (0..1)，dir 翻转方向，phase 分段（仰翻 / 扭身翻正 / 四爪准备落地） */
  airRighting?: { progress: number; dir: 1 | -1; phase: 'invert' | 'twist' | 'brace' } | null;
  /** 肚皮陷阱：翻肚皮诱惑、挠肚皮进度、抱光标替身兔子蹬、舔毛装无辜与反钓鱼识破 */
  bellyTrap?: {
    side: 1 | -1;
    roll: number;
    phase: 'invite' | 'rub' | 'kick' | 'lick' | 'busted' | 'out';
    rub: number;
    baiting: boolean;
    peekEye: -1 | 0 | 1;
    kickT: number;
    fakeCursor: { x: number; y: number; rot: number; alpha: number } | null;
  } | null;
}

export type HitZone = 'head' | 'body' | 'tail' | 'belly' | 'gum' | 'soul' | 'slip' | 'lift' | 'pin' | 'nudge';

export interface PetAnchors {
  /** 头顶（气泡、Zzz 的起点） */
  headTop: Vec2;
  head: Vec2;
  mouth: Vec2;
}

export interface PetRenderer {
  /** 睡着盖毯子：光标所在高度对应毯子能拉到哪（0 脚边 ~ 1 下巴）。不在毯子左右范围内、或还没趴稳时返回 null。 */
  blanketReach?(point: Vec2): number | null;
  /** 可蹭脸的角色给出舒适的水平距离、可触及的舞台高度和当前朝向那侧的颊毛位置。 */
  readonly nuzzle?: { reach: number; minY: number; maxY: number; cheek: Vec2 };
  /** 额头内返回归一化的左右位置，已贴住时容许皮毛随动作移动。 */
  crownAt?(point: Vec2, holding: boolean): number | null;
  /** 举爪威胁关闭键时，脚底中心到悬爪的水平距离（舞台像素）。身体越宽站得越远，爪子才不会落在自己肚皮上。 */
  readonly closePawGap?: number;
  /** 0 站着 ~ 1 坐着。从坐姿起步时，大脑等它侧过身站起来再迈步，免得坐着滑出去。 */
  readonly sitting?: number;
  /** 已经转到正面。从走路接坐着用爪子的动作时，等它转正再出爪。 */
  readonly facingFront?: boolean;
  /** 身体仍在转向、收脚或卧下时，主循环继续按动作帧率绘制。 */
  readonly poseInMotion?: boolean;
  /** 短暂的眨眼、抖耳、甩尾等，离座时允许降帧。 */
  readonly gestureInMotion?: boolean;
  /** 本帧在落脚面上实际走过的有向距离。展廊可用速度模拟移动的地面。 */
  update(dt: number, state: PetState, groundDx?: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  hitTest(x: number, y: number): HitZone | null;
  trigger(t: PetTrigger, impactSpeed?: number): void;
  /** 仅在打字互动的爪垫接触目标这一帧有效，坐标相对舞台。 */
  readonly pawContact?: (Vec2 & { kind: 'stamp' | 'swat' }) | null;
  /** 伸爪去拍画布坐标 (x, y) 处的东西 */
  swat(x: number, y: number, movingTarget?: Vec2): void;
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
  | 'nest' // 踩着窝准备睡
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
  | 'cupInnocent' // 杯子落地时装无辜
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
  | 'typingPause' // 你打着打着停下来想事情
  | 'closeThreat' // 举爪威胁关闭键
  | 'fishCatch' // 钓上小鱼干
  | 'fishJunk' // 钓上来一只 bug
  | 'fishTreasure' // 钓上来趣味彩蛋
  | 'fishMiss' // 被你点浮漂骗了，扬竿扑空
  | 'yarnSpot' // 看到毛线球
  | 'yarnPlay' // 拍毛线球玩得正起劲
  | 'yarnTangle' // 把自己缠住了，嘴硬
  | 'yarnHug' // 玩累了抱着毛线球趴下
  | 'blanketTuck' // 睡着时被盖上小毯子，迷迷糊糊嘟囔一句
  | 'legLickCaught' // 举着腿舔毛被你撞见，僵住后嘴硬
  | 'heistGuard' // 把假光标拖到角落，得意地守着
  | 'heistCaught' // 偷光标被抓包，呸地吐出来
  | 'gardenPlant' // 种下一棵小嫩芽
  | 'gardenPick' // 摘一朵花别在耳边
  | 'autumnPlant' // 秋天种下一棵（菊花、南瓜或枫树苗）
  | 'autumnPick' // 秋天摘一朵菊花或一片枫叶
  | 'snowPlant' // 冬天在窗沿上堆雪
  | 'snowPick' // 冬天摘一枝蜡梅或红果
  | 'agentStart' // AI 陪写代码：你刚把任务交给 AI
  | 'agentWaiting' // AI 停下来等你批准
  | 'agentDone' // AI 干完了一段较长的活
  | 'agentFish' // AI 干得久：坐下钓鱼等它
  | 'agentNag' // 等批准太久：要推杯子了
  | 'agentFail' // AI 跑的命令连着失败
  | 'agentFixed' // 连续失败后终于跑通
  | 'agentCommit' // 给 AI 的提交盖章
  | 'agentPush' // AI 推送了代码
  | 'agentInstall' // AI 在装依赖或编译
  | 'agentCompact' // AI 在压缩上下文
  | 'agentDoneFail'; // AI 收工了，但最后一条命令是失败的

export type Lines = Record<LineKey, readonly string[]>;

/** 大脑会请求播放的音效（由各 IP 的 voice 决定具体怎么发声） */
export type SoundKey =
  | 'greet' // 打招呼
  | 'meow' // 普通叫声
  | 'question' // 疑问的短叫 "mrrp?"
  | 'mrrp' // 被摸到时闭着嘴的短颤音
  | 'foodCall' // 盯着人手里的小鱼干催一声
  | 'preyChirp' // 刚瞧见猎物时短促的啾声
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
  | 'treatRustle' // 打开零食袋
  | 'boxRustle' // 纸箱盖弯折、扣回
  | 'swat'
  | 'skid' // 急刹时爪子在地上滑
  | 'jingle' // 铃铛
  | 'sparkle'
  | 'babble' // 说话时的"喵语"
  | 'pop'
  | 'woodfish' // 敲木鱼
  | 'soul' // 灵魂飘出来的「呜～」
  | 'clatter' // 小木桌砸在地上
  | 'hack' // 咳毛球
  | 'cupTap' // 轻推陶瓷水杯
  | 'shatter'; // 水杯落地碎裂

export type LoopKey = 'purr';

export interface PlayOptions {
  /** 0~1，例如落地冲击力 */
  intensity?: number;
}

export interface PetVoice {
  /** 在录音解码并排入播放后完成，便于离线试听。 */
  play(key: SoundKey, opts?: PlayOptions): void | Promise<void>;
  /** 循环音（如呼噜）的强度，0 = 停止 */
  setLoop(key: LoopKey, level: number, warmth?: number): void | Promise<void>;
  /** 叫声是否正在发出（用于避免说话声和叫声叠在一起） */
  readonly vocalizing: boolean;
}

export interface CardboardTheme {
  ear: readonly [string, string];
  /** 左右耳不同色的猫（如三花一橘一黑）按 [屏幕左耳, 右耳] 覆盖。 */
  earSides?: readonly [string, string];
  earRim: string;
  innerEar: string;
  eyeGlow: string;
  rightEye?: { glow: string; iris: readonly [string, string, string] };
  iris: readonly [string, string, string];
  pupil: string;
  pupilBias: number;
  tail: readonly [string, string];
  tailRim: string;
  arm: readonly [string, string];
  paw: string;
  toe: string;
  pawRim: string;
  bean: string;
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
  /** 纸箱暗算时探出的耳、眼、尾、爪配色（缺省使用墨丸默认配色）。 */
  cardboardTheme?: CardboardTheme;
  createRenderer(): PetRenderer;
  createVoice(engine: AudioEngine): PetVoice;
}
