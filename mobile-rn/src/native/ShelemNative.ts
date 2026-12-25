import { t } from "../i18n";
import { NativeModules, Platform } from 'react-native';
declare const require: (id: string) => any;
// PermissionsAndroid is Android-only and is not exported by react-native-web.
// Load it lazily so the web build (react-native-web) never imports it.
const getPermissionsAndroid = (): any => {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return (require('react-native') as { PermissionsAndroid?: any }).PermissionsAndroid || null;
  } catch {
    return null;
  }
};
interface ShelemNativeModule {
  getContacts(): Promise<Array<{
    name: string;
    phone: string;
  }>>;
  getPref(key: string): Promise<string | null>;
  setPref(key: string, value: string): Promise<boolean>;
  removePref(key: string): Promise<boolean>;
  getAssetCacheDir(): Promise<string | null>;
  listCachedAssets(): Promise<string[]>;
  downloadAsset(url: string, relPath: string): Promise<boolean>;
  pingMs(url: string): Promise<number | null>;
  setSpeakerphoneOn(enabled: boolean): Promise<boolean>;
  resetAudioMode(): Promise<boolean>;
  setActiveFaceSkin(skin: string): Promise<boolean>;
  pickImage(): Promise<{ dataUrl: string; width: number; height: number }>;
  cropAvatar(options: {
    dataUrl: string;
    viewport: number;
    density: number;
    zoom: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
  }): Promise<{ dataUrl: string; width: number; height: number }>;
}
const native = NativeModules.ShelemNative as ShelemNativeModule | undefined;
export interface DeviceContact {
  name: string;
  phone: string;
}

/**
 * JS facade over the native `ShelemNative` module (contacts + SharedPreferences).
 * Safe no-ops on iOS/web or when the native module is missing.
 */
export const ShelemNative = {
  async getContacts(): Promise<DeviceContact[]> {
    if (!native || Platform.OS !== 'android') return [];
    try {
      if (Platform.Version >= 23) {
        const PermissionsAndroid = getPermissionsAndroid();
        if (!PermissionsAndroid) return [];
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS, {
          title: t("k3o1cl7"),
          message: t("kern8dx"),
          buttonPositive: t("k1ysn61c"),
          buttonNegative: t("k1nlv68w")
        });
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) return [];
      }
      return await native.getContacts();
    } catch {
      return [];
    }
  },
  async getPref(key: string): Promise<string | null> {
    if (!native) return null;
    try {
      return await native.getPref(key);
    } catch {
      return null;
    }
  },
  async setPref(key: string, value: string): Promise<void> {
    if (!native) return;
    try {
      await native.setPref(key, value);
    } catch {
      // ignore
    }
  },
  async removePref(key: string): Promise<void> {
    if (!native) return;
    try {
      await native.removePref(key);
    } catch {
      // ignore
    }
  },
  /** Absolute directory where downloaded game artwork is stored (Android only). */
  async getAssetCacheDir(): Promise<string | null> {
    if (!native || Platform.OS !== 'android') return null;
    try {
      return await native.getAssetCacheDir();
    } catch {
      return null;
    }
  },
  /** Relative paths of every artwork file already present in the local cache. */
  async listCachedAssets(): Promise<string[]> {
    if (!native || Platform.OS !== 'android') return [];
    try {
      const list = await native.listCachedAssets();
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  },
  /** Download one artwork file into the local cache. Resolves true on success. */
  async downloadAsset(url: string, relPath: string): Promise<boolean> {
    if (!native || Platform.OS !== 'android') return false;
    try {
      return (await native.downloadAsset(url, relPath)) === true;
    } catch {
      return false;
    }
  },
  /**
   * Native round-trip probe (Android): measures the request on a background
   * thread so a busy JS thread cannot inflate the reported latency.
   * Resolves the milliseconds, or null when the probe failed.
   */
  async pingMs(url: string): Promise<number | null> {
    if (!native || Platform.OS !== 'android') return null;
    try {
      const ms = await native.pingMs(url);
      return typeof ms === 'number' && isFinite(ms) && ms > 0 ? ms : null;
    } catch {
      return null;
    }
  },
  /** Route WebRTC remote voice to Android loudspeaker and ensure audible volume. */
  async setSpeakerphoneOn(enabled: boolean): Promise<void> {
    if (!native || Platform.OS !== 'android') return;
    try {
      await native.setSpeakerphoneOn(enabled);
    } catch {
      // ignore
    }
  },
  /** Restore normal Android audio routing when leaving a voice room. */
  async resetAudioMode(): Promise<void> {
    if (!native || Platform.OS !== 'android') return;
    try {
      await native.resetAudioMode();
    } catch {
      // ignore
    }
  },
  /** Updates the pre-publish native WebRTC AR eyewear skin without restarting camera. */
  async setActiveFaceSkin(skin: string): Promise<void> {
    if (!native || Platform.OS !== 'android') return;
    try {
      await native.setActiveFaceSkin(skin || 'none');
    } catch {
      // ignore
    }
  },
  /**
   * Opens the system image picker (Android) and returns the chosen picture as a
   * data URL plus its natural size. Resolves null when cancelled/unavailable.
   */
  async pickImage(): Promise<{ dataUrl: string; width: number; height: number } | null> {
    if (!native || Platform.OS !== 'android') return null;
    try {
      const res = await native.pickImage();
      return res && res.dataUrl ? res : null;
    } catch {
      return null;
    }
  },
  /** Bakes the crop editor's pan/zoom/rotation into a square avatar JPEG. */
  async cropAvatar(options: {
    dataUrl: string;
    viewport: number;
    density: number;
    zoom: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
  }): Promise<string | null> {
    if (!native || Platform.OS !== 'android') return null;
    try {
      const res = await native.cropAvatar(options);
      return res && res.dataUrl ? res.dataUrl : null;
    } catch {
      return null;
    }
  }
};
