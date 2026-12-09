import type { HandoverOverlayState, VisitOverlayState } from '../platform/types';
import type { PetRenderer, PetState } from '../pets/types';
import { HandoverPlayer } from './handover';
import { duoSeed, withSeed } from './math';
import { VisitPlayer } from './visit';

/**
 * 主窗口里的「双猫演出镜像」。
 * ------------------------------------------------------------
 * 换班、串门由全屏特效层画双猫；主窗口在开场和收尾要和特效层交接自己的那只猫。
 * 以前主窗口用另外预热的渲染器去接，姿势、朝向和特效层里的那只对不上：
 * 交接那一两帧两只猫叠在一起、然后猛地一跳，看起来就是「闪一下」。
 *
 * 这里在主窗口用和特效层完全相同的播放器、相同的随机种子模拟同一段演出（只推进不绘制），
 *   - 开场：主窗口画镜像里的在岗猫，与特效层第一帧逐像素一致，再收起自己的猫；
 *   - 收尾：直接接过镜像里那只猫的渲染器（骨骼、弹簧、眨眼计时都在同一状态），继续往下演。
 */
export interface DuoActor {
  dx: number;
  alpha: number;
  state: PetState;
}

export interface DuoPose {
  resident: PetRenderer;
  guest: PetRenderer;
  frame: { resident: DuoActor; guest: DuoActor };
}

type Scene = HandoverOverlayState | VisitOverlayState;

/** 播放器的内部方法（TypeScript 的 private 只在编译期限制，运行时可直接调用；不改播放器本身，特效层照旧用它绘制） */
interface PlayerInternals {
  cast: { id: number; resident: PetRenderer; guest: PetRenderer } | null;
  ensure(state: Scene): { id: number; resident: PetRenderer; guest: PetRenderer };
  advance(cast: { id: number; resident: PetRenderer; guest: PetRenderer }, time: number, muted: boolean): DuoPose['frame'];
}

export class DuoMirror {
  private readonly player: PlayerInternals;

  constructor(kind: 'handover' | 'visit') {
    const player = kind === 'handover' ? new HandoverPlayer() : new VisitPlayer();
    this.player = player as unknown as PlayerInternals;
  }

  /** 把镜像推进到这一帧演出时间。种子与特效层绘制这一帧时用的一致（见 overlayMain.ts）。 */
  sync(state: Scene): DuoPose {
    return withSeed(duoSeed(state.id, state.time), () => {
      const cast = this.player.ensure(state);
      const frame = this.player.advance(cast, state.time, state.muted);
      return { resident: cast.resident, guest: cast.guest, frame };
    });
  }

  /** 收尾时接过某只猫的渲染器；镜像随之清空，下一段演出重新建 */
  take(role: 'resident' | 'guest', id: number): PetRenderer | null {
    const cast = this.player.cast;
    this.player.cast = null;
    return cast && cast.id === id ? cast[role] : null;
  }

  clear() {
    this.player.cast = null;
  }
}
