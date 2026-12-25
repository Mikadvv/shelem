import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../config/env';
import { ShelemNative } from '../native/ShelemNative';
import defaultFa from './rn-fa.json';
import defaultEn from './rn-en.json';
import defaultAr from './rn-ar.json';

type Pack = Record<string, string>;

const LANG_PREF_KEY = 'shelem_lang';
const PACK_CACHE_PREFIX = 'shelem_i18n_pack_';
const SUPPORTED_LANGS = ['fa', 'en', 'ar'] as const;

const BUNDLED_PACKS: Record<string, Pack> = {
  fa: defaultFa as Pack,
  en: defaultEn as Pack,
  ar: defaultAr as Pack,
};

let packs: Record<string, Pack> = {
  fa: { ...(defaultFa as Pack) },
  en: { ...(defaultEn as Pack) },
  ar: { ...(defaultAr as Pack) },
};
let languages: string[] = [...SUPPORTED_LANGS];
let currentLang = 'fa';
let defaultLang = 'fa';
let langLoading = false;
let loaded = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

/**
 * Server-driven i18n. Bundled packs (fa/en/ar) are offline fallbacks;
 * authoritative packs are fetched from /api/i18n/rn and /api/i18n/rn/<lang>
 * (.data/i18n/rn.<lang>.json on the server, editable without app rebuild).
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  const pack = packs[currentLang] || {};
  const fallback = packs[defaultLang] || packs.fa || {};
  let s = pack[key] ?? fallback[key] ?? key;
  if (vars) {
    s = s.replace(/\{(\w+)\}/g, (_, k: string) =>
      Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : `{${k}}`
    );
  }
  return s;
}

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Formats numbers using the active language's digit set (fa / ar / en). */
export function formatDigits(value: string | number): string {
  const str = String(value);
  if (currentLang === 'en') return str;
  const table = currentLang === 'ar' ? AR_DIGITS : FA_DIGITS;
  return str.replace(/\d/g, (d) => table[Number(d)] ?? d);
}

export function getLanguage(): string {
  return currentLang;
}

export function getLanguages(): string[] {
  return languages;
}

export function isLangLoading(): boolean {
  return langLoading;
}

export function getDefaultLanguage(): string {
  return defaultLang;
}

export function getPacks(): Record<string, Pack> {
  return packs;
}

export function subscribeI18n(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

async function fetchSinglePackFromServer(lang: string): Promise<Pack | null> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}/api/i18n/rn/${encodeURIComponent(lang)}`, {
      cache: 'no-cache',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { pack?: Pack };
    if (data && data.pack && typeof data.pack === 'object') {
      return data.pack;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Immediately switches language and downloads the latest pack from the server. */
export async function switchLanguage(lang: string): Promise<boolean> {
  const target = (lang || 'fa').toLowerCase().trim();
  if (!target) return false;

  // Apply cached/bundled pack instantly so the UI feels responsive
  if (!packs[target] && BUNDLED_PACKS[target]) {
    packs[target] = { ...BUNDLED_PACKS[target] };
  }
  if (packs[target]) {
    currentLang = target;
    void ShelemNative.setPref(LANG_PREF_KEY, target);
    emit();
  }

  langLoading = true;
  emit();
  try {
    // Try restoring cached server pack first if offline fallback hasn't loaded one
    const remote = await fetchSinglePackFromServer(target);
    if (remote) {
      const base = BUNDLED_PACKS[target] || {};
      packs[target] = { ...base, ...remote };
      if (!languages.includes(target)) languages = [...languages, target];
      currentLang = target;
      void ShelemNative.setPref(LANG_PREF_KEY, target);
      void ShelemNative.setPref(`${PACK_CACHE_PREFIX}${target}`, JSON.stringify(remote)).catch(() => {});
      return true;
    }
    const cachedRaw = await ShelemNative.getPref(`${PACK_CACHE_PREFIX}${target}`).catch(() => null);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as Pack;
        if (parsed && typeof parsed === 'object') {
          packs[target] = { ...(BUNDLED_PACKS[target] || {}), ...parsed };
          currentLang = target;
        }
      } catch {
        // ignore corrupt cache
      }
    }
    return Boolean(packs[target]);
  } finally {
    langLoading = false;
    emit();
  }
}

export function setLanguage(lang: string): void {
  void switchLanguage(lang);
}

/** Fetches the language packs from the server and applies the persisted language. */
export async function loadI18n(): Promise<void> {
  if (loaded) return;
  let savedLang: string | null = null;
  try {
    savedLang = await ShelemNative.getPref(LANG_PREF_KEY);
  } catch {
    savedLang = null;
  }

  // Hydrate any locally cached pack for the user's saved language first
  if (savedLang && SUPPORTED_LANGS.includes(savedLang as (typeof SUPPORTED_LANGS)[number])) {
    try {
      const cachedRaw = await ShelemNative.getPref(`${PACK_CACHE_PREFIX}${savedLang}`);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as Pack;
        if (parsed && typeof parsed === 'object') {
          packs[savedLang] = { ...(BUNDLED_PACKS[savedLang] || {}), ...parsed };
        }
      }
    } catch {
      // ignore
    }
    currentLang = savedLang;
  }

  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}/api/i18n/rn`, { cache: 'no-cache' });
    if (res.ok) {
      const data = (await res.json()) as {
        defaultLanguage?: string;
        languages?: string[];
        packs?: Record<string, Pack>;
      };
      if (data && data.packs && Object.keys(data.packs).length > 0) {
        const merged: Record<string, Pack> = {
          fa: { ...(defaultFa as Pack) },
          en: { ...(defaultEn as Pack) },
          ar: { ...(defaultAr as Pack) },
        };
        for (const [lang, pack] of Object.entries(data.packs)) {
          const base = BUNDLED_PACKS[lang] || {};
          merged[lang] = { ...base, ...pack };
          void ShelemNative.setPref(`${PACK_CACHE_PREFIX}${lang}`, JSON.stringify(pack)).catch(() => {});
        }
        packs = merged;
        const langSet = new Set<string>([
          ...SUPPORTED_LANGS,
          ...(Array.isArray(data.languages) ? data.languages : []),
          ...Object.keys(packs),
        ]);
        languages = Array.from(langSet).filter((l) => Boolean(packs[l]));
        defaultLang =
          data.defaultLanguage && packs[data.defaultLanguage] ? data.defaultLanguage : 'fa';
        loaded = true;
      }
    }
  } catch {
    // offline: keep bundled/cached fallbacks
  }

  if (savedLang && packs[savedLang]) currentLang = savedLang;
  else currentLang = defaultLang;
  emit();
}

export function useI18n(): {
  lang: string;
  languages: string[];
  langLoading: boolean;
  setLanguage: (lang: string) => void;
  switchLanguage: (lang: string) => Promise<boolean>;
  formatDigits: (value: string | number) => string;
  t: (key: string, vars?: Record<string, string | number>) => string;
} {
  const lang = useSyncExternalStore(subscribeI18n, getLanguage, getLanguage);
  const loading = useSyncExternalStore(subscribeI18n, isLangLoading, isLangLoading);
  return { lang, languages, langLoading: loading, setLanguage, switchLanguage, formatDigits, t };
}
