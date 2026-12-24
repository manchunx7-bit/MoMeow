import type { Festival, PlantLook, Season } from '../core/season';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * 仅显示器：猫在这块屏幕上该画多大，相对猫咪窗口固定的比例。
   * Windows 上两块屏幕缩放比例不同时才有（见 platform/tauri.ts）；没有时按 1 处理。
   */
  petScale?: number;
}

/** 系统提供的文本插入光标中心，屏幕坐标。hwnd 是编辑器所属的前台窗口。 */
export interface CaretPoint {
  hwnd: number;
  x: number;
  y: number;
}

/** 全局输入快照（逻辑像素，屏幕坐标）。文本只保留最近一轮的可显示字符。 */
export interface GlobalInput {
  /** 这次快照前有真实键鼠输入，包括滚轮、重复按键和细微移动。 */
  active: boolean;
  /** 浏览器预览可能先收到键盘事件，再收到第一份鼠标位置。 */
  cursorKnown: boolean;
  /** 本次按键时的插入位置。编辑器自行绘制光标时可为空。 */
  caret: CaretPoint | null;
  x: number;
  y: number;
  /** 自上次快照以来新按下的键数（不含修饰键） */
  keys: number;
  /** 其中回车 / 退格 / 空格各几次 */
  enter: number;
  back: number;
  space: number;
  /** 本轮实际输入的可显示字符，无法从系统键盘布局解析的按键为空。 */
  text: string;
  /** 鼠标左键是否按住（用于兜底结束拖拽） */
  down: boolean;
}

/** 桌面上的一个应用窗口（逻辑像素，屏幕坐标，可见边框） */
export interface WinInfo {
  hwnd: number;
  /** 关闭键图标中心，与窗口边框使用同一套屏幕坐标。 */
  closeButton?: { x: number; y: number };
  x: number;
  y: number;
  w: number;
  h: number;
  maximized: boolean;
}

export interface DesktopWindows {
  /** 当前前台窗口（可以跳上去的候选），没有则为 null */
  fg: WinInfo | null;
  /** 正站着的那个窗口；被关闭 / 最小化 / 隐藏时为 null */
  perch: WinInfo | null;
  /** 系统层正在观察的窗口句柄。perch 为空时据此判断消失的是哪扇窗。 */
  perchTarget: number | null;
}

/** 全局快捷键：Ctrl+Alt+L 激光笔、Ctrl+Alt+F 扔小鱼干、激光笔模式下 Esc 退出 */
export type Hotkey = 'laser' | 'feed' | 'escape';

/** 特效层：off 隐藏；passive 显示但鼠标穿透（飞行的小鱼干）；laser 接管鼠标、隐藏光标 */
export type OverlayMode = 'off' | 'passive' | 'laser';

export type CupOverlayPhase = 'appear' | 'slide' | 'fall' | 'shatter';

export interface CupOverlayState {
  side: 1 | -1;
  x: number;
  y: number;
  rot: number;
  phase: CupOverlayPhase;
  progress: number;
  size?: number;
}

/** 毛线球：球心、半径、滚动角、配色序号；trail 是地上的线（扁平 x,y），anchor 是挂着时的光标端。 */
export interface YarnOverlayState {
  x: number;
  y: number;
  r: number;
  rot: number;
  color: number;
  alpha: number;
  trail: number[];
  anchor: { x: number; y: number } | null;
  size?: number;
}

/** 窗沿小花圃（屏幕逻辑坐标）。植株的 x、y 是根部，y 即窗口上沿。 */
export interface GardenVineState {
  x: number;
  y: number;
  angle: number;
  side: 1 | -1;
  leaves: number;
  /** 沿窗框外侧垂下的长度（逻辑像素，按 size 缩放前） */
  len?: number;
  /** 0~1：藤上牵牛花开了多少 */
  bloom?: number;
}

export interface GardenCloudState {
  x: number;
  y: number;
  scale: number;
  squish: number;
  rain: number;
  rainbow: number;
  /** 这一季的「浇水」：春天小雨、夏天雷阵雨、秋天一阵风、冬天飘雪（缺省小雨） */
  kind?: 'rain' | 'storm' | 'wind' | 'snow';
  /** 0~1：雷阵雨的一下闪光 */
  flash?: number;
}

/** 来窗沿做客的小动物；perched 时收着翅膀，peck 是低头啄的程度 */
export interface GardenVisitorState {
  x: number;
  y: number;
  flap: number;
  dir: 1 | -1;
  hue: number;
  kind?: 'butterfly' | 'dragonfly' | 'tit';
  perched?: boolean;
  peck?: number;
}

export type GardenParticleKind = 'petal' | 'fluff' | 'drop' | 'splash' | 'sparkle' | 'flake' | 'clump' | 'leaf' | 'ice';

export interface GardenOverlayState {
  alpha: number;
  /** scale：窗口太窄挤不下时整体缩小（缺省 1） */
  plants: { x: number; y: number; species: string; growth: number; angle: number; pop: number; puffed: boolean; seed: number; scale?: number; look?: PlantLook }[];
  /** behind：掉到窗口背后去，不从窗口内容上飘过 */
  particles: { kind: GardenParticleKind; x: number; y: number; rot: number; size: number; color: string; alpha: number; behind?: boolean }[];
  butterfly: GardenVisitorState | null;
  cloud: GardenCloudState | null;
  seed: { x: number; y: number } | null;
  vine: GardenVineState | null;
  vines?: GardenVineState[];
  /**
   * 花圃所在窗口的外框：花床不越出窗口、草叶以窗口左端为排布原点（拖窗时不闪）；
   * 两侧藤蔓以它为界裁掉伸进窗口里的部分，保证不挡窗口内容。
   */
  ledge?: Rect;
  size?: number;
  /** 猫正垂在窗沿下面：这一段的草和土让开，不挡在它前面。half 已含当前让开的程度 */
  gap?: { x: number; y: number; half: number };
  season?: Season;
  festival?: Festival | null;
  /** 彩灯轮到哪一组亮 */
  blink?: number;
  /** 窗沿上的积雪或落叶：每格 cell 宽（按 size 缩放前），厚度 0~30，每 10 是一层 */
  cover?: { cell: number; depth: number[] };
  /** 左、右窗角冰凌的长短 0~1 */
  ice?: readonly [number, number];
  /** 雷阵雨留下的小水洼 0~1 */
  wet?: number;
  /** 夏夜的萤火虫 */
  fireflies?: { x: number; y: number; glow: number }[];
}

export type HandoverStyle = 'tailPoke' | 'fishBribe' | 'highFive';

export interface HandoverOverlayState {
  id: number;
  style: HandoverStyle;
  fromId: string;
  toId: string;
  x: number;
  y: number;
  size?: number;
  dir: 1 | -1;
  time: number;
  muted: boolean;
}

export type VisitStyle = 'fishSnatch' | 'playPoke' | 'cozyLoaf';

export interface VisitOverlayState {
  id: number;
  style: VisitStyle;
  residentId: string;
  guestId: string;
  x: number;
  y: number;
  size?: number;
  dir: 1 | -1;
  time: number;
  muted: boolean;
  /** AI 陪写代码叫来的帮手（台词不同） */
  agent?: boolean;
}

/** 特效层要画的东西（屏幕逻辑坐标） */
export interface OverlayState {
  laser: boolean;
  /** size：小鱼干相对原画的大小，跟随桌宠大小 */
  fish: { x: number; y: number; rot: number; size?: number } | null;
  cup: CupOverlayState | null;
  yarn?: YarnOverlayState | null;
  /** 被猫偷走的假光标替身（纯画面，真光标不受影响） */
  heist?: { x: number; y: number; rot: number; alpha: number; size?: number } | null;
  garden?: GardenOverlayState | null;
  handover?: HandoverOverlayState | null;
  visit?: VisitOverlayState | null;
}

export type MenuAction = 'treat' | 'toggle-laser' | 'cardboard-box' | 'toggle-visible' | 'quit';

/**
 * 平台适配层：Tauri 桌面版与浏览器预览版实现同一接口，
 * 上层逻辑完全不关心自己跑在哪里。
 */
export interface Platform {
  readonly kind: 'tauri' | 'web';
  /** 窗口左上角（逻辑像素，屏幕坐标） */
  getWindowPos(): Promise<{ x: number; y: number }>;
  setWindowPos(x: number, y: number): void;
  /** 指定点所在显示器的工作区（不含任务栏） */
  getWorkArea(x: number, y: number): Promise<Rect>;
  /** 所有显示器的工作区 */
  getMonitors(): Promise<Rect[]>;
  /** 前台窗口 / 落脚窗口的变化。跟踪落脚窗口时会按高频位置快照回调。 */
  onDesktopWindows(cb: (w: DesktopWindows) => void): void;
  /** 观察起跳目标或脚下窗沿。重复设置会重新确认窗口是否存在。 */
  setPerchTarget(hwnd: number | null): void;
  setClickThrough(ignore: boolean): void;
  /** 爪尖命中后，在鼠标仍停在点击点附近时短推一次。点为窗口内逻辑坐标。 */
  swatCursor(point: { x: number; y: number }, side: -1 | 1): void;
  onGlobalInput(cb: (input: GlobalInput) => void): void;
  /** 当前的出帧节奏（帧/秒）：光标离猫远时，上报位置不必比画面更勤 */
  setCursorRate?(fps: number): void;
  onMenuAction(cb: (action: MenuAction) => void): void;
  isPetVisible(): Promise<boolean>;
  setPetVisible(visible: boolean): Promise<void>;
  /** 桌面版同时设置猫咪和特效窗口的系统截图排除标记。 */
  setPetCaptureExcluded?(enabled: boolean): Promise<void>;
  quit(): void;
  setOverlay(mode: OverlayMode): void;
  sendOverlay(state: OverlayState): void;
  /**
   * 特效层已经把某段双猫演出真正画上屏幕（key = `visit:<id>` / `handover:<id>`）。
   * 主窗口收到之前继续画自己的猫，避免特效层窗口显示较慢时出现"两边都没猫"的空帧。
   */
  onOverlayPainted(cb: (key: string) => void): void;
  onHotkey(cb: (k: Hotkey) => void): void;
}
