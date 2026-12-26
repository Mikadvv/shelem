import { useSyncExternalStore } from 'react';
import type { AssetPrepProgress } from './data/assetCache';

export type BootStage = 'pending' | 'active' | 'done' | 'error';

export interface BootSnapshot {
  booting: boolean;
  authStatus: BootStage;
  configStatus: BootStage;
  assetStatus: BootStage;
  assetPrep: (AssetPrepProgress & { error?: string | null }) | null;
  assetsDone: boolean;
  /** App finished booting (session + assets ready) — ready to show the game. */
  ready: boolean;
  /** Current app route (e.g. 'LOGIN' | 'LOBBY' | 'TABLES' | 'WAITING_ROOM' | 'GAME'), used by the web shell. */
  route: string;
  retryAssets: () => void;
  skipAssets: () => void;
}

let snapshot: BootSnapshot = {
  booting: true,
  authStatus: 'active',
  configStatus: 'pending',
  assetStatus: 'pending',
  assetPrep: null,
  assetsDone: false,
  ready: false,
  route: 'LOGIN',
  retryAssets: () => {},
  skipAssets: () => {},
};

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      // ignore
    }
  });
}

export function setBootSnapshot(patch: Partial<BootSnapshot>): void {
  let changed = false;
  const next: BootSnapshot = { ...snapshot };
  for (const key of Object.keys(patch) as Array<keyof BootSnapshot>) {
    const value = patch[key];
    if (value === undefined) continue;
    if (next[key] !== value) {
      (next as unknown as Record<string, unknown>)[key] = value;
      changed = true;
    }
  }
  if (!changed) return;
  snapshot = next;
  emit();
}

export function getBootSnapshot(): BootSnapshot {
  return snapshot;
}

export function subscribeBoot(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useBootSnapshot(): BootSnapshot {
  return useSyncExternalStore(subscribeBoot, getBootSnapshot, getBootSnapshot);
}
