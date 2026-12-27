import type { Needs, Settings } from '../core/brain';
import type { CompanionPanelState } from '../core/companion';
import type { BedId } from '../core/bed';
import type { Season, SeasonSetting } from '../core/season';
import type { AccessoryId, Activity, Expression, PetState, TreasureId, TrickId } from '../pets/types';
import type { PetProfile } from '../pets/custom/profile';
import type { OverlayMode } from '../platform/types';

export const idleChoices = [
  [15, '15 秒'],
  [30, '30 秒'],
  [60, '1 分钟'],
  [180, '3 分钟'],
  [300, '5 分钟'],
] as const;
export type PetAction =
  | TrickId
  | 'stroke'
  | 'treat'
  | 'laser'
  | 'yarn'
  | 'legLick'
  | 'bellyUp'
  | 'gardenPlant'
  | 'gardenWater'
  | 'gardenPick'
  | 'gardenClear'
  | 'cupPush'
  | 'fishing'
  | 'cardboardBox'
  | 'threatClose'
  | 'focus'
  | 'ticketCelebrate'
  | 'sleep'
  | 'nest'
  | 'wake'
  | 'perch'
  | 'return'
  | 'show'
  | 'hide';
export type BooleanSetting = Exclude<keyof Settings, 'volume' | 'idleBeforeRoam' | 'size' | 'season' | 'bed'>;
export type PanelCommand =
  | { type: 'read' }
  | { type: 'act'; action: PetAction }
  | { type: 'set'; key: BooleanSetting; value: boolean }
  | { type: 'set'; key: 'volume' | 'idleBeforeRoam' | 'size'; value: number }
  | { type: 'set'; key: 'season'; value: SeasonSetting }
  | { type: 'set'; key: 'bed'; value: BedId }
  | { type: 'pet'; id: string }
  | { type: 'customPet'; profile: PetProfile }
  | { type: 'equip'; id: AccessoryId | null }
  | { type: 'treasure'; id: TreasureId | null };

export interface PanelState extends Pick<PetState, 'wardrobe' | 'earFlower'> {
  petId: string;
  customPet: PetProfile | null;
  activity: Activity;
  expression: Expression;
  mode: OverlayMode;
  visible: boolean;
  needs: Needs;
  settings: Settings;
  /** 正待在猫窝里 */
  nested: boolean;
  /** 窗沿花圃当下的季节 */
  season: Season;
  /** 按日期算是哪一季 */
  today: Season;
  companion: CompanionPanelState;
  focusMode: boolean;
  focusRemaining: number;
}
export interface PanelReply {
  state: PanelState;
  notice?: string;
  desktop?: TrickId | 'followMouse' | 'treat' | 'laser' | 'yarn' | 'legLick' | 'bellyUp' | 'garden' | 'perch' | 'threatClose' | 'cardboardBox' | 'cupPush' | 'fishing' | 'handover';
}
export type RequestPanel = (command: PanelCommand) => Promise<PanelReply>;
export interface PanelMessage {
  id: string;
  command: PanelCommand;
}
export type PanelAnswer = { id: string; reply: PanelReply } | { id: string; error: string };
export const resting = (activity: Activity) => activity === 'sleep' || activity === 'loaf' || activity === 'nest';
