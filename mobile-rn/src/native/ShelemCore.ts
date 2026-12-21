import { NativeModules } from 'react-native';

interface ShelemCoreNativeModule {
  cardPoints(rank: number): Promise<number>;
  xpRequiredForLevel(level: number): Promise<number>;
  tableTargetScore(tierIndex: number, jokerMode: boolean): Promise<number>;
}

const nativeCore = NativeModules.ShelemCore as ShelemCoreNativeModule | undefined;

/**
 * Bridge to the compiled Rust core library (`libshelem_core.so`).
 * When running before native JNI linking is completed, JS mirrors the exact Rust formulas.
 */
export const ShelemCoreBridge = {
  async xpRequiredForLevel(level: number): Promise<number> {
    if (nativeCore) return nativeCore.xpRequiredForLevel(level);
    let req = 100;
    for (let i = 0; i < Math.max(0, Math.floor(level)); i++) {
      req = Math.floor((req * 110) / 100);
    }
    return req;
  },

  async cardPoints(rank: number): Promise<number> {
    if (nativeCore) return nativeCore.cardPoints(rank);
    if (rank === 5) return 5;
    if (rank === 10 || rank === 14) return 10;
    if (rank === 15) return 15;
    if (rank === 16) return 20;
    return 0;
  },
};
