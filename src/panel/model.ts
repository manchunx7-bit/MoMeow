import type { Needs, Settings } from '../core/brain';
import type { Activity, Expression } from '../pets/types';
import type { OverlayMode } from '../platform/types';

export const idleChoices = [
  [15, '15 秒'],
  [30, '30 秒'],
  [60, '1 分钟'],
  [180, '3 分钟'],
  [300, '5 分钟'],
] as const;
export type PetAction =
  'stroke' | 'treat' | 'laser' | 'cupPush' | 'fishing' | 'cardboardBox' | 'threatClose' | 'sleep' | 'wake' | 'perch' | 'return' | 'show' | 'hide';
export type BooleanSetting = Exclude<keyof Settings, 'volume' | 'idleBeforeRoam' | 'size'>;
export type PanelCommand =
  | { type: 'read' }
  | { type: 'act'; action: PetAction }
  | { type: 'set'; key: BooleanSetting; value: boolean }
  | { type: 'set'; key: 'volume' | 'idleBeforeRoam' | 'size'; value: number }
  | { type: 'pet'; id: string };

export interface PanelState {
  petId: string;
  activity: Activity;
  expression: Expression;
  mode: OverlayMode;
  visible: boolean;
  needs: Needs;
  settings: Settings;
}
export interface PanelReply {
  state: PanelState;
  notice?: string;
  desktop?: 'treat' | 'laser' | 'perch' | 'threatClose' | 'cardboardBox' | 'cupPush' | 'fishing' | 'handover';
}
export type RequestPanel = (command: PanelCommand) => Promise<PanelReply>;
export interface PanelMessage {
  id: string;
  command: PanelCommand;
}
export type PanelAnswer = { id: string; reply: PanelReply } | { id: string; error: string };
export const resting = (activity: Activity) => activity === 'sleep' || activity === 'loaf';
