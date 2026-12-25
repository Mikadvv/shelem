import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../config/env';
import { ShelemNative } from '../native/ShelemNative';
import defaultFa from './rn-fa.json';

type Pack = Record<string, string>;

const LANG_PREF_KEY = 'shelem_lang';

let packs: Record<string, Pack> = { fa: defaultFa as Pack };
let languages: string[] = ['fa'];
let currentLang = 'fa';
let defaultLang = 'fa';
let loaded = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

/**
 * Server-driven i18n. The Persian pack bundled with the app is only the offline
 * fallback; the authoritative packs are loaded from /api/i18n/rn (files under
 * .data/i18n/rn.<lang>.json on the server, editable by the owner).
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

export function getLanguage(): string {
  return currentLang;
}

export function getLanguages(): string[] {
  return languages;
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

export function setLanguage(lang: string): void {
  const next = packs[lang] ? lang : defaultLang;
  if (next === currentLang) return;
  currentLang = next;
  void ShelemNative.setPref(LANG_PREF_KEY, next);
  emit();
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
  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}/api/i18n/rn`);
    if (res.ok) {
      const data = (await res.json()) as {
        defaultLanguage?: string;
        languages?: string[];
        packs?: Record<string, Pack>;
      };
      if (data && data.packs && Object.keys(data.packs).length > 0) {
        // Merge the bundled Persian pack into the server packs so keys that
        // only exist in the shipped app (newer than the server pack) still
        // resolve instead of showing their raw key.
        const merged: Record<string, Pack> = {};
        for (const [lang, pack] of Object.entries(data.packs)) {
          merged[lang] = lang === 'fa' ? { ...(defaultFa as Pack), ...pack } : { ...pack };
        }
        packs = merged;
        if (!packs.fa) packs.fa = defaultFa as Pack;
        languages = Array.isArray(data.languages) && data.languages.length > 0
          ? data.languages.filter((l) => Boolean(packs[l]))
          : Object.keys(packs);
        defaultLang = data.defaultLanguage && packs[data.defaultLanguage] ? data.defaultLanguage : languages[0] || 'fa';
        loaded = true;
      }
    }
  } catch {
    // offline: keep the bundled fa fallback
  }
  if (savedLang && packs[savedLang]) currentLang = savedLang;
  else currentLang = defaultLang;
  emit();
}

export function useI18n(): {
  lang: string;
  languages: string[];
  setLanguage: (lang: string) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
} {
  const lang = useSyncExternalStore(subscribeI18n, getLanguage, getLanguage);
  return { lang, languages, setLanguage, t };
}
