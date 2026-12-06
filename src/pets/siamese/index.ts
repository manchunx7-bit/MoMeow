import type { PetDefinition } from '../types';
import { SIAMESE_KITTEN, cardboardThemeFromCoat } from '../sumi/coat';
import { stridePixels } from '../sumi/gait';
import { SumiRenderer } from '../sumi/renderer';
import { createSumiVoice } from '../sumi/voice';

/**
 * 奶团子 Mochi
 * 蓝眼睛的暹罗小奶猫，戴宝蓝小领结，头顶一撮呆毛。
 * 人设：黏人又话痨 —— 和傲娇的墨丸正好相反，喜欢就直说，一会儿不理它就要凑过来叽叽喳喳。
 * 与墨丸共用骨架和全部动作，外观由 SIAMESE_KITTEN（毛色 + 幼猫比例）决定。
 */
export const siamese: PetDefinition = {
  id: 'siamese',
  name: '奶团子',
  nameEn: 'Mochi',
  species: '暹罗猫',
  tagline: '蓝眼睛的暹罗小奶猫，黏人又话痨，一会儿不理它就要来找你。',
  accent: '#62c3f5',
  cardboardTheme: cardboardThemeFromCoat(SIAMESE_KITTEN),
  stridePixels,
  personality: {
    curiosity: 0.85,
    playfulness: 0.85,
    clinginess: 0.95,
    tsundere: 0.12,
    sleepiness: 0.6,
    chattiness: 0.9,
    walkSpeed: 58,
  },
  createRenderer: () => new SumiRenderer(SIAMESE_KITTEN),
  // 小奶猫的叫声高一点；领结不会响，所以没有铃铛声
  createVoice: (engine) => createSumiVoice(engine, { pitch: 1.12, bell: false }),
  lines: {
    greetMorning: ['早安早安！团子等你好久啦～', '起床啦？先摸摸团子再干活嘛', '早上好喵～今天也要一起加油！'],
    greetNoon: ['中午啦，你吃饭了吗？团子饿饿…', '午安喵～要不要一起眯一会儿？'],
    greetEvening: ['你回来啦！团子好想你～', '晚上好喵，今天辛苦啦'],
    greetNight: ['这么晚还在呀…团子陪着你', '嘘…夜里要小声说话喵'],
    idle: ['喵呜～', '你在干嘛呀？给团子看看', '团子的呆毛今天翘得很好看吧', '（歪头）', '想被摸摸…', '小领结有没有歪？', '团子可以坐你旁边吗？'],
    lateNight: ['好晚了喵…眼睛要累坏的', '团子都困了，你也睡嘛', '再熬夜，团子就趴你键盘上啦'],
    petted: ['呼噜呼噜～最喜欢你了', '再摸摸，再摸摸～', '这里这里，下巴也要！', '团子要化掉了喵…'],
    pettedLong: ['嘿嘿…团子的毛要被摸乱啦', '好啦好啦，团子去玩一会儿再回来～', '呼…摸得团子有点晕乎乎'],
    poke: ['喵？', '叫团子吗？', '嗯嗯？我在！', '干嘛呀～'],
    nuzzlePoke: ['嘿嘿，被发现啦'],
    pokeAnnoyed: ['唔…戳太多次啦', '团子要小小生气了喵！', '轻一点嘛…'],
    angry: ['哈——！', '嘶！不许欺负团子！', '哼，团子生气了！'],
    sulk: ['团子不理你了…就一小会儿', '（背过身）', '哄哄团子就好了…', '给小鱼干就原谅你'],
    tailTouched: ['呀！尾巴痒痒的！', '尾巴不可以啦～'],
    dragged: ['哇哇哇——飞起来了！', '放团子下来嘛…', '喵呜呜？！'],
    dropped: ['呼，平安落地～', '团子稳稳的！', '吓到团子了…'],
    sleep: ['团子困了…', '就睡一下下…', 'Zzz…'],
    wake: ['哈啊～睡饱啦！', '你还在！太好了喵～'],
    wakeGrumpy: ['唔…谁叫醒团子的…', '团子正梦到大鱼呢…'],
    startled: ['！！', '吓、吓到团子了！', '刚才那是什么？！'],
    huntStart: ['（屁股扭扭）', '团子要出击了…', '别动别动…'],
    pounceHit: ['抓到啦！', '团子好厉害对不对？', '嘿嘿，跑不掉的～'],
    pounceMiss: ['诶？刚刚还在的…', '再来一次！', '是它太快了喵'],
    typingStart: ['在打字吗？团子陪你！', '工作加油喵～', '啪嗒啪嗒，团子也想按'],
    typingLong: ['专注 25 分钟啦！起来伸个懒腰嘛', '喝口水吧，团子帮你看着屏幕', '休息一下眼睛喵，团子陪你'],
    wantAttention: ['你好久没理团子了…', '看看团子嘛～', '喵～喵～喵～（拼命招手）', '团子在这里！'],
    treat: ['小鱼干！谢谢谢谢！', '最最最喜欢你了喵！', '好香好香～'],
    bored: ['好无聊喵…陪团子玩嘛', '我们玩激光笔好不好？', '团子想扑东西…'],
    perchUp: ['嘿咻！团子爬上来啦', '这里看得好清楚～', '团子来陪你看屏幕！'],
    cupInnocent: ['团子只是在看风景呀。', '咦？杯杯怎么下去了？'],
    perchIdle: ['从上面看你好可爱喵', '你的窗口暖暖的', '（尾巴晃呀晃）', '团子在这里守着你～'],
    jumpDown: ['团子下去啦～', '嘿！'],
    knockedOff: ['哇呀呀——别晃啦！', '团子被甩下来了喵…', '地震啦？！'],
    windowGone: ['诶？窗口不见了？', '喵呜！团子掉下来了！'],
    peekBoo: ['哇！吓到你了吧～', '嘿嘿，团子藏得好不好？', '找到团子啦！'],
    newScreen: ['这边也好好玩！', '团子来探险啦～', '新地方！'],
    laserStart: ['红点！红点！', '喵？！那是什么！', '（眼睛亮了）'],
    laserChase: ['等等团子！', '别跑别跑！', '这次一定抓到！', '喵喵喵喵！'],
    laserLook: ['咦？', '…去哪儿了？', '明明按住了呀'],
    laserTired: ['跑、跑不动了喵…', '红点好厉害…（呼哧呼哧）', '团子歇一下下…'],
    laserEnd: ['红点走了吗？', '还想玩…'],
    treatSpot: ['鱼！', '是给团子的吗？！', '（眼睛闪闪）'],
    treatCatch: ['接住啦！！', '团子是接鱼小能手！', '空中接鱼，满分喵！'],
    treatMiss: ['没关系，掉地上的也好吃！', '团子自己走过去吃～', '嘿嘿，下次一定接住'],
    facepaw: ['删删删…团子不敢看', '（捂眼睛）', '没关系，慢慢来喵'],
    typingPause: ['卡住了吗？', '在想什么呀？', '（歪头看你）'],
    closeThreat: ['再不摸团子，团子可要按这个叉叉啦？', '存好了吗喵？团子的爪子离叉叉好近哦…', '再忙下去，团子就要帮你关掉休息啦！'],
    fishCatch: ['钓到啦！团子钓到小鱼干啦！', '你看你看，是团子钓的哦～'],
    fishTreasure: ['团子钓到星星啦！', '漂流瓶里会不会有故事呢？'],
    fishJunk: ['咦…是只虫虫，还给你吧', '团子不要 bug，扔回去～'],
    fishMiss: ['哼，是你在拽对不对！', '团子还以为是大鱼呢…'],
  },
};
