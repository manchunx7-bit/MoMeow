import { invoke } from '@tauri-apps/api/core';
import { parsePetProfile, type PetProfile } from './profile';

interface Submission {
  revision: string;
  source: string;
  error?: string;
}

interface Receipt {
  status: 'saved' | 'applied' | 'error';
  message: string;
}

/** Run in the pet window, even when the settings panel has never been opened. */
export function startChatPetReceiver(apply: (profile: PetProfile) => boolean) {
  let revision: string | undefined;
  let draft: PetProfile | undefined;
  let receipt: Receipt | undefined;
  let acknowledged = false;

  async function poll() {
    let delay = 1500;
    try {
      const submission = await invoke<Submission | null>('read_chat_pet');
      if (!submission) {
        revision = undefined;
        draft = undefined;
        receipt = undefined;
        return;
      }
      if (submission.revision !== revision) {
        revision = submission.revision;
        acknowledged = false;
        draft = undefined;
        try {
          if (submission.error) throw new Error(submission.error);
          draft = parsePetProfile(JSON.parse(submission.source));
          receipt = { status: 'saved', message: `已收到「${draft.name}」的形象，当前互动结束后会自动应用。` };
        } catch (error) {
          const message = error instanceof SyntaxError ? '请提交完整的 UTF-8 JSON 形象文件。'
            : error instanceof Error ? error.message : '无法读取形象文件。';
          receipt = { status: 'error', message };
        }
      }
      if (draft && receipt?.status === 'saved') {
        try {
          if (apply(draft)) {
            receipt = { status: 'applied', message: `「${draft.name}」已设为当前桌宠。` };
            acknowledged = false;
          }
        } catch (error) {
          receipt = { status: 'error', message: error instanceof Error ? error.message : '无法应用形象。' };
          acknowledged = false;
        }
      }
      if (receipt && !acknowledged) {
        acknowledged = await invoke<boolean>('ack_chat_pet', { revision, ...receipt });
      }
    } catch {
      // A temporary filesystem or IPC failure can be retried without replaying an applied change.
      delay = 4000;
    } finally {
      window.setTimeout(poll, delay);
    }
  }
  void poll();
}
