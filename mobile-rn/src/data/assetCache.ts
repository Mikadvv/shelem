import { Platform } from 'react-native';
import { APP_CONFIG } from '../config/env';
import { ShelemNative } from '../native/ShelemNative';

/**
 * Local artwork cache.
 *
 * On Android the app downloads every game image once (shown by the boot
 * downloader screen) into `filesDir/assets` and then resolves `uiAsset(...)`
 * to a `file://` URI, so cards and backgrounds load instantly and offline.
 * On the web preview (react-native-web) everything keeps using the normal
 * HTTP `/assets/...` URLs.
 */

let cacheDir: string | null = null;
let cachedFiles = new Set<string>();
let cacheLoaded = false;

/** `/ui-h/h-banner.webp` or `ui-h/h-banner.png` -> `ui-h/h-banner.png` */
export function normalizeAssetKey(rel: string): string {
  let clean = (rel || '').trim().replace(/\\/g, '/');
  const q = clean.indexOf('?');
  if (q >= 0) clean = clean.slice(0, q);
  clean = clean.replace(/^\/+/, '');
  if (clean.startsWith('assets/')) clean = clean.slice('assets/'.length);
  return clean.replace(/^\/+/, '');
}

export function getRemoteAssetUri(rel: string): string {
  const key = normalizeAssetKey(rel);
  return `${APP_CONFIG.API_BASE_URL}/assets/${key}?v=5`;
}

export function getCachedAssetUri(rel: string): string | null {
  const key = normalizeAssetKey(rel);
  if (!key || !cacheLoaded || !cacheDir || !cachedFiles.has(key)) return null;
  const dir = cacheDir.replace(/\/+$/, '');
  return `file://${dir}/${key}`;
}

/** Local cached file URI when available, otherwise the server URL. */
export function resolveAssetUri(rel: string): string {
  return getCachedAssetUri(rel) || getRemoteAssetUri(rel);
}

export function isAssetCached(rel: string): boolean {
  return cacheLoaded && cachedFiles.has(normalizeAssetKey(rel));
}

export function isAssetCacheAvailable(): boolean {
  return Platform.OS === 'android' && !!cacheDir;
}

/** Re-reads the list of files saved in the local cache (cheap native call). */
export async function refreshAssetCache(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    cacheLoaded = true;
    return false;
  }
  const [dir, list] = await Promise.all([ShelemNative.getAssetCacheDir(), ShelemNative.listCachedAssets()]);
  cacheDir = dir || null;
  cachedFiles = new Set((list || []).map(normalizeAssetKey).filter(Boolean));
  cacheLoaded = true;
  return !!cacheDir;
}

export interface AssetPrepProgress {
  done: number;
  total: number;
  bytes: number;
  totalBytes: number;
}

export interface AssetPrepResult {
  ok: boolean;
  downloaded: number;
  failed: number;
  total: number;
  totalBytes: number;
  skipped?: boolean;
  error?: string;
}

interface ManifestFile {
  p: string;
  s?: number;
}

async function fetchAssetManifest(): Promise<ManifestFile[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}/assets/asset-manifest.json`, {
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('manifest HTTP ' + res.status);
    const json: unknown = await res.json();
    const files = (json as { files?: unknown })?.files;
    if (!Array.isArray(files)) throw new Error('manifest format');
    return files.filter(
      (f: unknown): f is ManifestFile =>
        !!f && typeof (f as ManifestFile).p === 'string' && (f as ManifestFile).p!.length > 0
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Web variant: downloads the artwork pack into the browser Cache Storage
 * (`shelem-assets-v4`, the same cache the service worker reads) so the boot
 * screen can show real progress and later games open instantly.
 */
async function downloadMissingAssetsWeb(opts: {
  onProgress?: (p: AssetPrepProgress) => void;
  shouldStop?: () => boolean;
  concurrency?: number;
} = {}): Promise<AssetPrepResult> {
  const onProgress = opts.onProgress || (() => {});
  const shouldStop = opts.shouldStop || (() => false);
  const empty: AssetPrepResult = { ok: true, downloaded: 0, failed: 0, total: 0, totalBytes: 0 };

  let files: ManifestFile[];
  try {
    files = await fetchAssetManifest();
  } catch (e) {
    return { ...empty, ok: false, error: e instanceof Error ? e.message : 'manifest' };
  }

  const cacheStore = (globalThis as unknown as {
    caches?: {
      open: (name: string) => Promise<{
        match: (req: string) => Promise<unknown>;
        put: (req: string, res: Response) => Promise<void>;
        keys?: () => Promise<unknown[]>;
        delete?: (req: unknown) => Promise<boolean>;
      }>;
    };
  }).caches;
  if (!cacheStore) return empty;

  let cache: Awaited<ReturnType<typeof cacheStore.open>>;
  try {
    cache = await cacheStore.open('shelem-assets-v5');
  } catch {
    return empty;
  }

  const unique: ManifestFile[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    const key = normalizeAssetKey(f.p);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push({ p: key, s: f.s });
  }

  // Drop anything the current manifest no longer lists (an older release's
  // artwork, e.g. the PNG files replaced by the WebP pack) so the cache keeps
  // holding exactly one release's worth of files.
  try {
    if (typeof cache.keys === 'function' && typeof cache.delete === 'function') {
      const allowed = new Set(unique.map((f) => getRemoteAssetUri(f.p)));
      const stale: unknown[] = [];
      for (const req of await cache.keys()) {
        const url =
          typeof req === 'string' ? req : (req as { url?: string } | undefined)?.url || '';
        if (url && !allowed.has(url)) stale.push(req);
      }
      for (const req of stale) {
        try {
          await cache.delete(req);
        } catch {
          // ignore a single failed delete
        }
      }
    }
  } catch {
    // cache.keys/delete unavailable â€” pruning is best effort only
  }

  const missing: ManifestFile[] = [];
  for (const f of unique) {
    try {
      const hit = await cache.match(getRemoteAssetUri(f.p));
      if (!hit) missing.push(f);
    } catch {
      missing.push(f);
    }
  }

  const total = missing.length;
  const totalBytes = missing.reduce((sum, f) => sum + (f.s || 0), 0);
  let done = 0;
  let failed = 0;
  let bytes = 0;
  let next = 0;
  let stopped = false;
  const concurrency = Math.max(1, Math.min(8, Math.round(opts.concurrency || 6)));
  onProgress({ done, total, bytes, totalBytes });

  const worker = async (): Promise<void> => {
    while (true) {
      if (stopped || shouldStop()) {
        stopped = true;
        return;
      }
      const idx = next++;
      if (idx >= missing.length) return;
      const f = missing[idx];
      const url = getRemoteAssetUri(f.p);
      try {
        // eslint-disable-next-line no-await-in-loop
        const res = await fetch(url);
        if (res.ok) {
          // eslint-disable-next-line no-await-in-loop
          await cache.put(url, res.clone());
          bytes += f.s || 0;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
      done += 1;
      onProgress({ done, total, bytes, totalBytes });
    }
  };

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, Math.max(1, total))) }, () => worker())
  );

  return {
    ok: failed === 0,
    downloaded: done - failed,
    failed,
    total,
    totalBytes,
    skipped: stopped || shouldStop(),
  };
}

/**
 * Downloads every artwork file that is not yet stored on the device.
 * Used by the boot downloader screen before the game UI is shown.
 */
export async function downloadMissingAssets(opts: {
  onProgress?: (p: AssetPrepProgress) => void;
  shouldStop?: () => boolean;
  concurrency?: number;
} = {}): Promise<AssetPrepResult> {
  const onProgress = opts.onProgress || (() => {});
  const shouldStop = opts.shouldStop || (() => false);
  const empty: AssetPrepResult = { ok: true, downloaded: 0, failed: 0, total: 0, totalBytes: 0 };

  if (Platform.OS === 'web') return downloadMissingAssetsWeb(opts);
  if (Platform.OS !== 'android') return empty;

  let files: ManifestFile[];
  try {
    files = await fetchAssetManifest();
  } catch (e) {
    return { ...empty, ok: false, error: e instanceof Error ? e.message : 'manifest' };
  }

  await refreshAssetCache();
  if (!cacheDir) return { ...empty, ok: false, error: 'cache-dir' };

  const unique: ManifestFile[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    const key = normalizeAssetKey(f.p);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push({ p: key, s: f.s });
  }

  const missing = unique.filter(f => !cachedFiles.has(f.p));
  const total = missing.length;
  const totalBytes = missing.reduce((sum, f) => sum + (f.s || 0), 0);
  let done = 0;
  let failed = 0;
  let bytes = 0;
  let next = 0;
  let stopped = false;
  const concurrency = Math.max(1, Math.min(8, Math.round(opts.concurrency || 6)));
  onProgress({ done, total, bytes, totalBytes });

  const worker = async (): Promise<void> => {
    while (true) {
      if (stopped || shouldStop()) {
        stopped = true;
        return;
      }
      const idx = next++;
      if (idx >= missing.length) return;
      const f = missing[idx];
      // eslint-disable-next-line no-await-in-loop
      const ok = await ShelemNative.downloadAsset(getRemoteAssetUri(f.p), f.p);
      if (ok) bytes += f.s || 0;
      else failed += 1;
      done += 1;
      onProgress({ done, total, bytes, totalBytes });
    }
  };

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, Math.max(1, total))) }, () => worker()));
  await refreshAssetCache();

  return {
    ok: failed === 0,
    downloaded: done - failed,
    failed,
    total,
    totalBytes,
    skipped: stopped || shouldStop()
  };
}
