import type { Platform } from './types';

export * from './types';

export const isTauri = () => '__TAURI_INTERNALS__' in window;

export async function createPlatform(): Promise<Platform> {
  if (isTauri()) {
    const { createTauriPlatform } = await import('./tauri');
    return createTauriPlatform();
  }
  const { createWebPlatform } = await import('./web');
  return createWebPlatform();
}
