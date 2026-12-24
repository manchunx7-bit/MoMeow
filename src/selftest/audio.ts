import { AudioEngine } from '../core/audio/engine';
import { KNOCK_AT } from '../core/tricks';
import { createSumiVoice } from '../pets/sumi/voice';

type Check = (name: string, ok: boolean, details?: string) => void;
const SR = 32000;

function rms(buffer: AudioBuffer, from: number, to: number) {
  const frames = buffer.getChannelData(0).subarray(Math.floor(from * SR), Math.floor(to * SR));
  return Math.sqrt(frames.reduce((sum, sample) => sum + sample * sample, 0) / frames.length);
}

/** Use the same purr take twice so its natural inhale/exhale doesn't affect the gain comparison. */
async function renderPurr(change: boolean) {
  const ctx = new OfflineAudioContext(1, SR * 3, SR);
  const voice = createSumiVoice(new AudioEngine(ctx));
  await voice.setLoop('purr', 1);
  const changeAt = (time: number, level: number) => ctx.suspend(time).then(async () => {
    await voice.setLoop('purr', level);
    await ctx.resume();
  });
  const changes = change ? [changeAt(0.6, 0.35), changeAt(1.8, 0)] : [];
  const [buffer] = await Promise.all([ctx.startRendering(), ...changes]);
  return buffer;
}

export async function checkAudio(check: Check) {
  const ctx = new OfflineAudioContext(1, SR * 2, SR);
  const engine = new AudioEngine(ctx);
  const voice = createSumiVoice(engine);
  const started: AudioBuffer[] = [];
  const start = engine.startSample.bind(engine);
  engine.startSample = (buffer, options) => {
    started.push(buffer);
    return start(buffer, options);
  };

  for (const transition of ['mute', 'hide'] as const) {
    const pending = [voice.play('question'), voice.setLoop('purr', 1)];
    if (transition === 'mute') { engine.setEnabled(false); engine.setEnabled(true); }
    else { engine.suspend(); engine.resume(); }
    await Promise.all(pending);
    check(`${transition}：正在解码的短叫和呼噜不会在恢复后补播`, started.length === 0);
  }
  const pendingPurr = voice.setLoop('purr', 1);
  voice.setLoop('purr', 0);
  await pendingPurr;
  check('摸头后立即松手，迟到的呼噜不启动', started.length === 0);

  await Promise.all([voice.play('greet'), voice.play('babble'), voice.play('hiss'), voice.play('hiss')]);
  check('同一帧打招呼、气泡及两次哈气，只排入一声哈气', started.length === 1 && voice.vocalizing);
  engine.stopAll();
  started.length = 0;
  for (let index = 0; index < 7; index++) {
    await voice.play('meow');
    engine.stopAll();
  }
  check('普通喵叫每轮三种录音，跨轮也不连播同一段', new Set(started.slice(0, 3)).size === 3 &&
    started.length === 7 && started.every((buf, i) => !i || buf !== started[i - 1]));
  for (const key of ['treatRustle', 'foodCall', 'mrrp', 'preyChirp', 'boxRustle'] as const) {
    started.length = 0;
    for (let take = 0; take < 2; take++) {
      await voice.play(key);
      engine.stopAll();
    }
    check(`${key} 的两种片段均可解码播放`, new Set(started).size === 2);
  }
  started.length = 0;
  await Promise.all(Array.from({ length: 12 }, () => voice.play('step')));
  check('一帧十二次脚步请求只触发一次', started.length === 1);
  const foot = await ctx.startRendering();
  check('肉垫有可听的起音，收尾处静默', rms(foot, 0, 0.16) > 0.002 && rms(foot, 0.4, 1.9) < 0.00005);

  const knocks = new OfflineAudioContext(1, SR * 6, SR);
  const fish = createSumiVoice(new AudioEngine(knocks));
  const queued = KNOCK_AT.map(at => knocks.suspend(at).then(async () => {
    void fish.play('woodfish');
    await new Promise(resolve => setTimeout(resolve));
    await knocks.resume();
  }));
  const [wood] = await Promise.all([knocks.startRendering(), ...queued]);
  check('木鱼连敲时每一下都有起音，敲完安静下来', KNOCK_AT.every(at =>
    rms(wood, at, at + 0.05) > 0.01 && rms(wood, at, at + 0.05) > 1.5 * rms(wood, at - 0.05, at)) && rms(wood, 5.7, 6) < 0.00005,
    KNOCK_AT.map(at => rms(wood, at, at + 0.05).toFixed(3)).join(' '));

  for (const [key, dur] of [['soul', 1.1], ['clatter', 0.35], ['hack', 0.15]] as const) {
    const booth = new OfflineAudioContext(1, SR * 2, SR);
    const queued = booth.suspend(0.2).then(async () => {
      void createSumiVoice(new AudioEngine(booth)).play(key);
      await new Promise(resolve => setTimeout(resolve));
      await booth.resume();
    });
    const [sound] = await Promise.all([booth.startRendering(), queued]);
    const peak = sound.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    check(key + ' 有声、不过响，结束后安静', rms(sound, 0.2, 0.2 + dur) > 0.004 && peak < 0.5 && rms(sound, 1.7, 2) < 0.00005,
      `rms ${rms(sound, 0.2, 0.2 + dur).toFixed(3)} 峰值 ${peak.toFixed(3)}`);
  }

  const [full, fading] = await Promise.all([renderPurr(false), renderPurr(true)]);
  const ratio = rms(fading, 1.15, 1.65) / rms(full, 1.15, 1.65);
  check('同一条呼噜从摸头降到趴卧音量', ratio > 0.26 && ratio < 0.47, `振幅比 ${ratio.toFixed(2)}`);
  check('停止呼噜后淡出至静默', rms(full, 2.3, 2.8) > 0.006 && rms(fading, 2.3, 2.8) < 0.00005);
}
