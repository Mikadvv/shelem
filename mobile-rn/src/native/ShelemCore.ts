import { NativeModules, Platform } from 'react-native';
import { APP_CONFIG } from '../config/env';

interface ShelemCoreNativeModule {
  cardPoints(rank: number): Promise<number>;
  xpRequiredForLevel(level: number): Promise<number>;
  tableTargetScore(tierIndex: number, jokerMode: boolean): Promise<number>;
}

interface ShelemCoreWasm {
  shelem_card_points(rank: number): number;
  shelem_xp_required_for_level(level: number): number;
  shelem_table_target_score(tierIndex: number, jokerMode: number): number;
  shelem_is_full_shelem(tricksWon: number, totalTricks: number): number;
}

const nativeCore = NativeModules.ShelemCore as ShelemCoreNativeModule | undefined;

let wasmCore: ShelemCoreWasm | null = null;
let wasmLoading: Promise<ShelemCoreWasm | null> | null = null;

/**
 * Loads the compiled Rust core (WebAssembly binary) for the web build.
 * The browser never sees the engine source — only the pre-compiled `.wasm`.
 */
export async function loadShelemCore(): Promise<ShelemCoreWasm | null> {
  if (Platform.OS !== 'web') return null;
  if (wasmCore) return wasmCore;
  if (!wasmLoading) {
    wasmLoading = (async () => {
      try {
        if (typeof WebAssembly === 'undefined') return null;
        const url = `${APP_CONFIG.WEB_APP_URL}/assets/shelem_core.wasm`;
        const res = await fetch(url);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        const { instance } = await WebAssembly.instantiate(buf, {});
        wasmCore = instance.exports as unknown as ShelemCoreWasm;
        return wasmCore;
      } catch {
        return null;
      }
    })();
  }
  return wasmLoading;
}

/**
 * Bridge to the compiled Rust core library (`libshelem_core.so` on Android,
 * `shelem_core.wasm` on the web build). Falls back to JS mirrors of the exact
 * Rust formulas when the binary is unavailable.
 */
export const ShelemCoreBridge = {
  async xpRequiredForLevel(level: number): Promise<number> {
    if (nativeCore) return nativeCore.xpRequiredForLevel(level);
    const wasm = await loadShelemCore();
    if (wasm) return wasm.shelem_xp_required_for_level(Math.max(1, Math.floor(level)));
    let req = 100;
    for (let i = 0; i < Math.max(0, Math.floor(level)); i++) {
      req = Math.floor((req * 110) / 100);
    }
    return req;
  },

  async cardPoints(rank: number): Promise<number> {
    if (nativeCore) return nativeCore.cardPoints(rank);
    const wasm = await loadShelemCore();
    if (wasm) return wasm.shelem_card_points(rank);
    if (rank === 5) return 5;
    if (rank === 10 || rank === 14) return 10;
    if (rank === 15) return 15;
    if (rank === 16) return 20;
    return 0;
  },

  async tableTargetScore(tierIndex: number, jokerMode: boolean): Promise<number> {
    if (nativeCore) return nativeCore.tableTargetScore(tierIndex, jokerMode);
    const wasm = await loadShelemCore();
    if (wasm) return wasm.shelem_table_target_score(tierIndex, jokerMode ? 1 : 0);
    const table: Array<[number, number]> = [
      [400, 300],
      [650, 500],
      [900, 700],
      [1100, 900],
      [1200, 1000],
    ];
    const row = table[tierIndex];
    if (row) return jokerMode ? row[0] : row[1];
    return jokerMode ? 700 : 500;
  }
};
