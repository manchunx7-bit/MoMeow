import { BEDS, isBedId } from '../core/bed';
import { isSeasonSetting, seasonOf } from '../core/season';
import type { Brain } from '../core/brain';
import { ACCESSORY_META, TREASURE_META } from '../core/companion';
import type { World } from '../core/world';
import type { Platform } from '../platform/types';
import { getCustomProfile, getPet, storeCustomProfile } from '../pets/registry';
import { CUSTOM_PET_ID } from '../pets/custom/definition';
import { SIZE_MAX, SIZE_MIN } from '../platform/zoom';
import { idleChoices, type PanelReply, type PetAction, type RequestPanel } from './model';

type Result = Omit<PanelReply, 'state'>;

/** Runs in the pet window. The panel never writes its own copy of the save. */
export function createPanelController(
  getPetId: () => string,
  brain: Brain,
  world: World,
  platform: Platform,
  applySettings: () => void,
  persist: () => void,
  /** 换角色：触发摸鱼换班演出并热切换桌宠 */
  switchPet: (id: string) => void,
): RequestPanel {
  async function interact(action: PetAction, visible: boolean): Promise<Result> {
    const name = getPet(getPetId()).name;
    if (action === 'ticketCelebrate') {
      if (visible) brain.celebrateTicket();
      return {};
    }
    if (action === 'show' || action === 'hide') {
      if (action === 'hide' && brain.propsActive)
        return { notice: `等这轮游戏结束，再收起${name}吧。` };
      await platform.setPetVisible(action === 'show');
      return { notice: action === 'show' ? `${name}回到桌面了。` : `已收起${name}，随时可以叫它回来。` };
    }
    if (!visible) await platform.setPetVisible(true);
    if (brain.focusMode && action !== 'focus')
      return { notice: '陪学进行中，先结束这一轮再玩吧。' };
    if (action === 'return') brain.setFollowMouse(false);
    else if (action !== 'stroke' && !await brain.stopFollowingForAction()) return { notice: `等${name}站稳后再试一次吧。` };
    switch (action) {
      case 'stroke':
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，想和它玩可以先叫醒它。' };
        return { notice: brain.strokeHead() ? '呼噜呼噜……左边也摸一下。' : `等${name}忙完这一小会儿吧。` };
      case 'treat':
        if (brain.propsActive)
          return { notice: brain.laserOn ? '先结束追光，再给它小鱼干吧。' : `还有一条小鱼干等着${name}呢。` };
        brain.feed();
        return { desktop: 'treat' };
      case 'gardenPlant':
      case 'gardenWater':
      case 'gardenPick': {
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        const kind = action === 'gardenPlant' ? 'plant' : action === 'gardenWater' ? 'water' : 'pick';
        const result = brain.gardenNow(kind);
        if (result === 'ok') return { desktop: 'garden' };
        const winter = brain.season === 'winter', autumn = brain.season === 'autumn';
        const notices = {
          busy: `等${name}忙完这一小会儿吧。`,
          noWindow: kind === 'plant'
            ? `把一扇普通窗口放在前台，上沿留点空间，它要在那儿${winter ? '堆雪' : autumn ? '种秋天的小东西' : '种花'}。`
            : '把花圃所在的那扇窗口放到前台吧。',
          cramped: `把花圃移到屏幕里，给窗沿上方留一点空间，${name}就能过去了。`,
          full: `这扇窗的上沿已经${winter ? '堆' : '种'}满啦，换一扇窗试试。`,
          empty: winter ? '窗沿上还没有雪猫，先堆一只吧。' : autumn ? '窗沿上还空着，先种一棵吧。' : '窗沿上还没有花，先种一棵吧。',
          noBloom: winter ? '蜡梅和红果还没长好，再陪它一会儿吧。' : autumn ? '菊花和枫叶还没长好，再陪它一会儿吧。' : '还没有开好的花，再陪它一会儿就开了。',
          noPick: winter ? '雪猫可舍不得拆。再堆几次，等窗沿上长出蜡梅或红果再来摘。' : '南瓜太沉，戴不上。等菊花或枫叶长好再来摘。',
          watered: winter ? '刚下过雪啦，过一会儿再来。' : autumn ? '风刚停，过一会儿再吹。' : '刚浇过水啦，过一会儿再浇。',
        } as const;
        return { notice: notices[result] };
      }
      case 'gardenClear': {
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        const result = brain.gardenClear();
        const winter = brain.season === 'winter', cover = winter ? '积雪' : '落叶';
        const planted = brain.gardenInfo.plants > 0;
        const notices = {
          swept: planted ? `${cover}扫下去啦。再点一次，会把种着的也一起收走。` : `${cover}扫下去啦，窗沿干干净净。`,
          ok: brain.season === 'spring' || brain.season === 'summer' ? '花瓣散开啦，窗沿已经清扫干净。' : '都收好啦，窗沿已经清扫干净。',
          busy: `等${name}忙完这一小会儿吧。`,
          empty: '窗沿上干干净净的，没有要扫的。',
        } as const;
        return { notice: notices[result] };
      }
      case 'bubblegum':
      case 'knead':
      case 'groove':
      case 'starMagic':
      case 'woodenFish':
      case 'soulOut':
      case 'tableFlip':
      case 'hairballFortune':
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        return brain.trickNow(action) ? { desktop: action } : { notice: `等${name}忙完这一小会儿吧。` };
      case 'chinUp':
      case 'airDry':
      case 'tightrope':
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        return brain.trickNow(action) ? { desktop: action }
          : { notice: '把一扇没有最大化的普通窗口放在前台，上沿和下面都留点空间。' };
      case 'legLick':
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        return brain.legLickNow() ? { desktop: 'legLick' } : { notice: `等${name}忙完这一小会儿吧。` };
      case 'bellyUp':
        if (brain.state.activity === 'sleep') return { notice: '它睡得正香，先叫醒它吧。' };
        return brain.bellyUpNow() ? { desktop: 'bellyUp' } : { notice: `等${name}忙完这一小会儿吧。` };
      case 'yarn':
        if (brain.propsActive)
          return { notice: brain.laserOn ? '先结束追光，再拿出毛线球吧。' : `等${name}忙完手上这一出，再给它毛线球。` };
        return brain.yarnNow() ? { desktop: 'yarn' } : { notice: `等${name}站稳，再拿出毛线球吧。` };
      case 'laser':
        brain.setLaser(!brain.laserOn);
        return brain.laserOn ? { desktop: 'laser' } : { notice: '激光笔收好啦。' };
      case 'threatClose':
        if (!brain.settings.roam || !brain.settings.perch) return { notice: '先开启自由活动和跳上窗口。' };
        if (brain.threatCloseNow()) return { desktop: 'threatClose' };
        return { notice: '等它站稳，把一扇普通窗口放在前台，右上角留出空间。' };
      case 'cupPush':
        return brain.cupPushNow() ? { desktop: 'cupPush' } : { notice: '试试打开一扇普通窗口，并在上沿留点空间。' };
      case 'fishing':
        return brain.fishingNow() ? { desktop: 'fishing' } : { notice: '找一扇大一点的窗口，它要把鱼线垂到窗面上。' };
      case 'focus': {
        const wasOn = brain.focusMode;
        if (!brain.toggleFocusMode()) return { notice: '等它结束手头动作，再开启陪学模式吧。' };
        return { notice: wasOn ? '陪学模式收好啦。' : '陪学模式开始，猫会戴上眼镜安静陪你。' };
      }
      case 'cardboardBox':
        if (brain.cardboardBoxNow()) return { desktop: 'cardboardBox' };
        if (brain.cardboardBoxState) return { notice: `这只纸箱里已经有${name}了。` };
        return { notice: `等${name}醒着站在任务栏上，再给它一个纸箱。` };
      case 'sleep':
        if (brain.propsActive) return { notice: '等这轮游戏结束，再哄它睡吧。' };
        brain.forceSleep();
        return { notice: brain.state.activity === 'sleep' ? `嘘，${name}睡着了。从它身下轻轻往上拖鼠标，可以给它盖条小毯子。` : `等${name}站稳，再哄它睡吧。` };
      case 'nest':
        if (brain.state.nest) return { notice: `${name}已经窝在${BEDS[brain.state.nest.bed].name}里了。` };
        if (brain.propsActive) return { notice: '等这轮游戏结束，再哄它睡吧。' };
        return { notice: brain.nestNow() ? `铺好${BEDS[brain.settings.bed ?? 'cloud'].name}啦，轻轻摸它也不会醒。`
          : world.onLedge ? `这段窗沿放不下猫窝，让${name}先回任务栏吧。` : `等${name}忙完这一小会儿吧。` };
      case 'wake':
        brain.wake();
        return {};
      case 'perch':
        if (world.onLedge) return { notice: `${name}已经在窗沿上了。` };
        return brain.perchNow()
          ? { desktop: 'perch' }
          : { notice: '试试打开一扇普通窗口，并在上沿留点空间。' };
      case 'return':
        await world.resetPosition();
        brain.dropFromSky();
        return { notice: `${name}回到任务栏了。` };
    }
  }
  return async (command) => {
    let visible = await platform.isPetVisible();
    let result: Result = {};
    if (command.type === 'act') {
      result = await interact(command.action, visible);
      visible = await platform.isPetVisible();
      persist();
    } else if (command.type === 'pet' || command.type === 'customPet') {
      const savedCustom = command.type === 'customPet';
      const id = savedCustom ? CUSTOM_PET_ID : command.id;
      if (savedCustom) storeCustomProfile(command.profile);
      const pet = getPet(id);
      if (pet.id !== id) throw new Error('没有这个角色');
      if (id !== getPetId()) {
        if (brain.propsActive) {
          result = { notice: savedCustom ? '形象已保存，游戏结束后可在「换个搭子」里选择。' : '等这轮游戏结束，再换角色吧。' };
        } else if (world.inFlight || world.dragging) {
          result = { notice: savedCustom ? '形象已保存，猫咪落地后可在「换个搭子」里选择。' : '等它落地站稳再换班吧。' };
        } else {
          if (!visible) {
            await platform.setPetVisible(true);
            visible = true;
          }
          switchPet(id);
          result = { desktop: 'handover', notice: `${pet.name}来接班啦～` };
        }
      } else if (savedCustom) {
        if (!visible) {
          await platform.setPetVisible(true);
          visible = true;
        }
        switchPet(id);
        result = { notice: `${pet.name}的形象已更新。` };
      }
    } else if (command.type === 'equip') {
      if (!brain.equipAccessory(command.id)) throw new Error('这件小饰品还没有解锁');
      persist();
      result = { notice: command.id ? `已戴上${ACCESSORY_META[command.id].label}。` : '已摘下小饰品。' };
    } else if (command.type === 'treasure') {
      if (!brain.setDisplayedTreasure(command.id)) throw new Error('这个宝物还没有钓到过');
      persist();
      result = { notice: command.id ? `已把「${TREASURE_META[command.id].label}」摆在脚边。` : '已收起脚边小摆件。' };
    } else if (command.type === 'set') {
      const { key, value } = command;
      if (key === 'volume' && typeof value === 'number' && Number.isFinite(value)) {
        brain.settings.volume = Math.max(0, Math.min(1, value));
      } else if (key === 'size' && typeof value === 'number' && Number.isFinite(value)) {
        brain.settings.size = Math.round(Math.max(SIZE_MIN, Math.min(SIZE_MAX, value)) * 100) / 100;
      } else if (key === 'season' && isSeasonSetting(value)) {
        brain.setSeason(value);
      } else if (key === 'bed' && isBedId(value)) {
        brain.setBed(value);
        // 换了新窝就去试睡；它正忙着的话，下次睡觉再用。
        const trying = !!brain.state.nest || (visible && !brain.settings.followMouse && brain.nestNow());
        result = { notice: trying ? `换上${BEDS[value].name}，${getPet(getPetId()).name}这就试睡。` : `换上${BEDS[value].name}啦，下次睡觉就用它。` };
      } else if (key === 'idleBeforeRoam' && idleChoices.some(([seconds]) => seconds === value)) {
        brain.settings.idleBeforeRoam = value;
      } else if (key === 'followMouse' && typeof value === 'boolean') {
        if (value && brain.focusMode) {
          result = { notice: '陪学进行中，先结束这一轮再跟随鼠标吧。' };
        } else if (value && !brain.canStartFollowing) {
          result = { notice: '等它忙完、站稳后再开启跟随吧。' };
        } else {
          if (value && !visible) {
            await platform.setPetVisible(true);
            visible = true;
          }
          brain.setFollowMouse(value);
          result = value ? { desktop: 'followMouse' } : { notice: '已停止跟随鼠标。' };
        }
      } else if (key === 'hideInScreenshots' && typeof value === 'boolean') {
        if (!platform.setPetCaptureExcluded) {
          result = { notice: '请在桌面版中设置截图时隐藏猫咪。' };
        } else {
          try {
            await platform.setPetCaptureExcluded(value);
            brain.settings.hideInScreenshots = value;
          } catch (error) {
            result = { notice: typeof error === 'string' ? error : '系统未能更改截图设置，请再试一次。' };
          }
        }
      } else if (
        typeof value === 'boolean' &&
        ['quiet', 'roam', 'perch', 'muteChat', 'sound', 'babble'].includes(key)
      ) {
        brain.settings[key] = value;
        // 用户只需要一个开关，细分行为由系统联动：散步包含跳窗沿，声音包含气泡轻声应答。
        if (key === 'roam') brain.settings.perch = value;
        if (key === 'sound') brain.settings.babble = value;
      } else {
        throw new Error('设置值不受支持');
      }
      applySettings();
      persist();
    }
    const activity = brain.state.walkStretch !== undefined ? 'stretch' : brain.state.activity;
    const { expression } = brain.state;
    return {
      ...result,
      state: {
        activity,
        expression,
        wardrobe: brain.state.wardrobe,
        earFlower: brain.state.earFlower,
        petId: getPetId(),
        customPet: getCustomProfile(),
        visible,
        mode: brain.overlayMode,
        needs: { ...brain.needs },
        settings: { ...brain.settings },
        nested: !!brain.state.nest,
        season: brain.season,
        today: seasonOf(new Date()),
        companion: brain.companionState,
        focusMode: brain.focusMode,
        focusRemaining: brain.focusRemaining,
      },
    };
  };
}
