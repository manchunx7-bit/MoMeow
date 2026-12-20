import { clamp, rand, randInt } from './math';
import { GROUND_Y, PET_X, STAGE_W } from './stage';
import type { Expression, Vec2 } from '../pets/types';

export type DeskGame = 'fish' | 'cups' | 'music';
export type DeskHit = DeskGame | number;
type Phase = 'sleep' | 'warn' | 'watch' | 'show' | 'shuffle' | 'pick' | 'play' | 'reply' | 'result';

export interface DeskGesture {
  look: number;
  tilt: number;
  dip: number;
  lift: number;
  hand: number;
  tapping: number;
  eyes: Expression;
  weight: number;
}

export const invitations = ['music', 'cups', 'fish'] as const;
export const rowY = GROUND_Y - 25;
export const slotY = (i: number) => rowY - 13 - (2 - i) * 50;
export const smooth = (v: number) => {
  const k = clamp(v, 0, 1);
  return k * k * (3 - 2 * k);
};

/** One short round in the pet's existing transparent canvas, in unscaled stage coordinates. */
export class DeskPlay {
  game: DeskGame | null = null;
  phase: Phase = 'sleep';
  time = 0;
  age = 0;
  private dwell = 0;
  private exposed = 0;
  private grace = 0;
  private away = 0;
  private quiet = 0;
  offer = 0;
  side = 1;
  center = PET_X;
  gap = 78;
  pulling = false;
  progress = 0;
  private interval = 1.12;
  private feint = false;
  found = 0;
  guess = -1;
  order = [0, 1, 2];
  turns: number[] = [];
  target: number[] = [];
  notes = 0;
  note = -1;
  flash = 1;
  private played = -1;
  sound: number | null = null;
  win = false;
  reacted = false;
  lastGame: DeskGame | null = null;
  streak = 0;

  get visible() { return this.offer > 0 || !!this.game; }
  get iconX() { return PET_X + this.side * 102; }
  spot(i: number) { return this.center + (i - 1) * this.gap; }
  get size() { return Math.min(1, this.gap / 55); }
  get fishX() { return this.center + this.side * ((this.gap - 16) * (1 - this.progress) - this.gap * this.progress); }
  get currentNote() { return Math.floor((this.time - .32) / .64); }
  get ready() { return this.phase === 'result' && this.time > 1.38; }

  invite(dt: number, can: boolean, over: boolean, p: Vec2, left: number, right: number) {
    if (this.game) return;
    this.quiet = Math.max(0, this.quiet - dt);
    if (!can || this.quiet > 0) {
      this.offer = this.dwell = this.grace = this.exposed = 0;
      return;
    }
    this.dwell = over ? this.dwell + dt : 0;
    const onItem = this.offer > 0 && this.hit(p) !== null;
    if (!over && !onItem && this.offer <= 0) this.exposed = 0;
    if (this.offer > 0) this.exposed += dt;
    if ((this.dwell >= .46 && this.exposed < 3.1) || onItem) {
      if (this.offer === 0) {
        const lo = Math.max(5, left + 4), hi = Math.min(STAGE_W - 5, right - 4);
        this.center = (lo + hi) / 2;
        this.side = PET_X - lo > hi - PET_X ? -1 : 1;
        this.gap = clamp((hi - lo - 47) / 2, 40, 78);
      }
      this.grace = 1.16;
    } else this.grace -= dt;
    if (p.x < -10 || p.x > STAGE_W + 10 || p.y < 48 || p.y > GROUND_Y + 30) this.grace = 0;
    this.offer = clamp(this.offer + dt * (this.grace > 0 ? 6 : -8), 0, 1);
  }

  hit(p: Vec2): DeskHit | null {
    if (!this.game) {
      if (this.offer < .72 || this.grace <= 0) return null;
      const i = invitations.findIndex((_, k) => Math.hypot(p.x - this.iconX, p.y - slotY(k)) <= 21);
      return i < 0 ? null : invitations[i];
    }
    if (this.phase === 'result') return null;
    if (this.game === 'fish') {
      const near = Math.hypot(p.x - this.fishX, (p.y - rowY) * 1.35) <= 25;
      return near || Math.hypot(p.x - this.iconX, p.y - slotY(2)) <= 21 ? 0 : null;
    }
    if (this.phase !== 'reply' && this.phase !== 'pick') return null;
    for (let i = 0; i < 3; i++) {
      const x = this.spot(i);
      if (this.game === 'music' && Math.hypot(p.x - x, p.y - rowY) <= 23 * this.size) return i;
      if (this.game === 'cups' && Math.abs(p.x - x) <= 24 * this.size &&
          p.y <= GROUND_Y - 4 && p.y >= GROUND_Y - 6 - 44 * this.size) return i;
    }
    return null;
  }

  start(game: DeskGame) {
    this.stop();
    this.game = game;
    this.resetRound();
    if (game !== this.lastGame) this.streak = 0;
    this.lastGame = game;
    if (game === 'fish') {
      this.pulling = true;
      this.interval = rand(1.03, 1.38);
      this.phase = 'sleep';
    } else if (game === 'cups') {
      this.order = [0, 1, 2];
      this.found = randInt(0, 2);
      this.guess = -1;
      this.turns = Array.from({ length: 3 + Math.min(2, this.streak) }, () => randInt(0, 1));
      if (this.found !== 1) this.turns[0] = this.found === 0 ? 0 : 1;
      this.turns[1] = 1 - this.turns[0];
      this.phase = 'show';
    } else {
      this.target = [randInt(0, 2)];
      const length = 3 + Math.min(2, this.streak);
      for (let i = 1; i < length; i++) this.target.push((this.target[i - 1] + randInt(1, 2)) % 3);
      this.notes = 0;
      this.phase = 'play';
    }
  }

  private resetRound() {
    this.age = this.time = this.away = this.progress = 0;
    this.feint = this.reacted = this.win = false;
    this.flash = 1;
    this.played = this.note = -1;
  }

  stop() {
    this.offer = this.grace = this.dwell = this.exposed = 0;
    this.pulling = false;
    this.game = null;
    this.sound = null;
    this.quiet = .28;
  }

  private next(phase: Phase) {
    this.phase = phase;
    this.time = 0;
  }

  private result(win: boolean) {
    this.next('result');
    this.pulling = false;
    this.win = win;
    this.streak = win ? this.streak + 1 : 0;
  }

  press(i: number) {
    if (this.phase === 'result') return;
    if (this.game === 'fish') this.pulling = true;
    if (this.phase === 'pick') {
      this.guess = i;
      this.result(this.order[i] === this.found);
    } else if (this.phase === 'reply') {
      this.note = this.sound = i;
      this.flash = 0;
      if (i !== this.target[this.notes]) this.result(false);
      else if (++this.notes >= this.target.length) this.result(true);
    }
  }

  cups(i: number) {
    const a = this.turns[0];
    const dir = this.phase !== 'shuffle' ? 0 : i === a ? 1 : i === a + 1 ? -1 : 0;
    const u = smooth(this.time / .61);
    const wave = Math.sin(u * Math.PI);
    const correct = this.order[i] === this.found;
    let lift = 0;
    if (this.phase === 'show') lift = correct ? 1 - smooth((this.time - .89) / .28) : 0;
    if (this.phase === 'pick' && correct && this.time > 3.8) lift = .31 * Math.sin(this.time * 4.4) ** 4;
    if (this.phase === 'result' && (correct || i === this.guess)) {
      lift = smooth((this.time - (i === this.guess ? 0 : .37)) / .22);
    }
    return { x: this.spot(i) + dir * this.gap * u, y: GROUND_Y - 11 + dir * wave * 8,
      lift: lift * 27 * this.size, roll: dir * wave * .2, correct };
  }

  step(dt: number, p: Vec2, known: boolean) {
    this.age += dt;
    this.time += dt;
    this.flash += dt;
    const close = known && p.x > -16 && p.x < STAGE_W + 16 && p.y > 44 && p.y < GROUND_Y + 33;
    this.away = close || this.pulling ? 0 : this.away + dt;
    if (this.phase !== 'result' && (this.away > .74 || this.age > 19)) return false;
    if (this.phase === 'sleep' || this.phase === 'warn') {
      if (this.pulling) this.progress = Math.min(1, this.progress + dt / 3.15);
      if (this.progress >= 1) this.result(true);
      else if (this.phase === 'sleep' && this.time >= this.interval) this.next('warn');
      else if (this.phase === 'warn' && this.time > .55) {
        if (this.feint) { this.feint = false; this.next('sleep'); }
        else this.next('watch');
      }
    } else if (this.phase === 'watch') {
      if (this.time > .18 && this.pulling) this.result(false);
      else if (this.time > 1.03) {
        this.next('sleep');
        this.interval = rand(.93, 1.38);
        this.feint = Math.random() < .27;
      }
    } else if (this.phase === 'show' && this.time > 1.28) this.next('shuffle');
    else if (this.phase === 'shuffle' && this.time >= .61) {
      const a = this.turns.shift()!;
      [this.order[a], this.order[a + 1]] = [this.order[a + 1], this.order[a]];
      this.next(this.turns.length ? 'shuffle' : 'pick');
    } else if (this.phase === 'play') {
      const n = this.currentNote;
      if (n >= this.target.length) this.next('reply');
      else if (n >= 0 && n !== this.played && this.time >= .32 + n * .64 + .26) {
        this.played = n;
        this.note = this.sound = this.target[n];
        this.flash = 0;
      }
    }
    return !this.ready;
  }

  gesture(): DeskGesture {
    const p = this.phase;
    const result = p === 'result', t = this.time;
    const music = p === 'play' && this.currentNote >= 0 && this.currentNote < this.target.length;
    const key = music ? this.target[this.currentNote] : this.note;
    const sleep = p === 'sleep' || p === 'warn';
    const beat = music ? (t - .32) % .64 : 0;
    const lift = music ? smooth(beat / .17) * (1 - smooth((beat - .39) / .21)) : 0;
    const tap = lift * Math.sin(Math.PI * clamp((beat - .15) / .24, 0, 1));
    const look = this.game === 'fish' ? this.side * (1 - 2 * this.progress) :
      this.game === 'music' ? key < 0 ? 0 : key - 1 :
      p === 'pick' ? (this.order.indexOf(this.found) + 1) % 3 - 1 :
      p === 'shuffle' ? this.turns[0] * 2 - 1 : this.order.indexOf(this.found) - 1;
    const eyes: Expression = result ? this.win ? 'happy' : 'smug' :
      sleep ? 'asleep' : p === 'watch' ? 'hunt' : p === 'pick' ? 'smug' : 'attentive';
    const w = smooth(this.age / .23) * (result ? 1 - smooth((t - .99) / .37) : 1);
    return { look: sleep ? 0 : look, tilt: sleep ? .17 : result ? -.24 : look * .12,
      dip: sleep ? 11 + 2 * Math.sin(this.age * 3) : 5 * tap, hand: key < 1 ? -1 : 1,
      tapping: tap, lift, eyes, weight: w };
  }
}
