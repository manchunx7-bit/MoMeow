import { easeInOut, invLerp } from '../../core/math';
import type { PetState } from '../types';

function pulse(t: number, start: number, peak: number, release: number, end: number) {
  return easeInOut(invLerp(start, peak, t)) * (1 - easeInOut(invLerp(release, end, t)));
}

/** 动作时钟控制表演，眼睛、耳朵和颈部各自的弹簧负责接手与收势。 */
export class Emotion {
  private curiousTime = 0;
  private side = 1;
  listen = 0;
  tilt = 0;
  glance = 0;
  turnBack = 0;
  flinch = 0;
  recover = 0;
  hiss = 0;
  nudge = 0;

  update(dt: number, s: PetState) {
    const a = s.activity, t = s.activityTime;
    const curious = a === 'idle' && s.expression === 'curious' && s.workGaze == null &&
      !s.headPet && !s.doze && !s.handoverSwat;
    if (curious && !this.curiousTime) this.side = s.facing;
    this.curiousTime = curious ? this.curiousTime + dt : 0;
    this.listen = pulse(this.curiousTime, 0, 0.12, 0.48, 1.32);
    this.tilt = this.side * pulse(this.curiousTime, 0.14, 0.47, 1.05, 1.68);

    // 赌气时朝向与光标相反。先偷瞄，再让半边脸跟过来。
    this.glance = a === 'sulk' ? pulse(t, 1.04, 1.18, 2.01, 2.23) + pulse(t, 3.53, 3.68, 3.95, 4.22) : 0;
    this.turnBack = a === 'sulk' ? pulse(t, 1.23, 1.61, 1.92, 2.27) : 0;
    this.flinch = a === 'startled' ? pulse(t, 0, 0.09, 0.28, 0.57) : 0;
    this.recover = a === 'startled' ? pulse(t, 0.44, 0.77, 1.06, 1.30) : 0;
    this.hiss = a === 'angry' ? pulse(t, 0, 0.17, 0.4, 0.83) + 0.77 * pulse(t, 0.86, 1.04, 1.16, 1.65) : 0;
    this.nudge = a === 'petted' ? (s.headPet?.settle ?? 1) * pulse(t, 0.25, 0.68, 0.94, 1.49) : 0;
  }
}
