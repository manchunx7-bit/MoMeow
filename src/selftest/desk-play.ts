import { DeskPlay, rowY, slotY } from '../core/desk-play';
import { PET_X, STAGE_W } from '../core/stage';

export function checkDeskPlay(check: (name: string, passed: boolean) => void) {
  const game = new DeskPlay();
  const p = { x: PET_X, y: rowY - 27 };
  const dt = 1 / 60;
  const hover = (frames: number) => {
    for (let i = 0; i < frames; i++) game.invite(dt, true, true, p, 0, STAGE_W - 67);
  };
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) if (!game.step(dt, p, true)) return false;
    return true;
  };

  hover(18);
  check('路过时不出现入口', !game.visible);
  hover(26);
  const icon = { x: game.iconX, y: slotY(2) };
  check('靠右时入口在左侧，透明空隙不拦截点击',
    icon.x < PET_X && game.hit(icon) === 'fish' && game.hit({ x: icon.x, y: icon.y - 25 }) === null);
  hover(290);
  check('长时间悬停后收起道具', !game.visible && game.hit(icon) === null);

  game.start('fish');
  advance(137);
  check('睁眼后继续拉鱼会被抓到', game.phase === 'result' && !game.win);
  game.start('fish');
  for (let i = 0; i < 720; i++) {
    game.pulling = game.phase === 'sleep';
    if (!game.step(dt, p, true)) break;
  }
  check('闭眼时拉鱼可以赢，结束后释放按压', game.win && game.ready && !game.pulling);

  game.start('cups');
  const expected = game.turns.reduce((slot, a) => slot === a ? a + 1 : slot === a + 1 ? a : slot, game.found);
  check('交换时不接受猜杯', game.hit({ x: game.spot(expected), y: rowY }) === null);
  advance(213);
  const hit = game.hit({ x: game.spot(expected), y: rowY });
  if (typeof hit === 'number') game.press(hit);
  check('交换结束后鱼仍跟着原杯', hit === expected && game.win);

  game.start('music');
  advance(150);
  for (const key of game.target) game.press(key);
  check('正确跟拍完成一局', game.win && game.notes === 3);
  game.start('music');
  advance(185);
  game.press((game.target[0] + 1) % 3);
  check('连胜后多一拍，跟错时结算', game.target.length === 4 && !game.win && game.streak === 0);
  game.start('cups');
  let active = true;
  for (let i = 0; i < 60 && active; i++) active = game.step(dt, p, false);
  check('指针离开后结束游戏', !active);
}
