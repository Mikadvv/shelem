import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { AppLanguage } from '../types/shelem';
import { AppStrings, formatTemplate, getStrings, localizeDigits } from './strings';

interface I18nContextValue {
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  setLang: (lang: AppLanguage) => void;
  s: AppStrings;
  fmt: (template: string, vars: Record<string, string | number>) => string;
  num: (value: string | number) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'fa',
  dir: 'rtl',
  setLang: () => undefined,
  s: getStrings('fa'),
  fmt: formatTemplate,
  num: (v) => localizeDigits(v, 'fa'),
});

interface I18nProviderProps {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  children: React.ReactNode;
}

export function I18nProvider({ lang, setLang, children }: I18nProviderProps) {
  const dir: 'rtl' | 'ltr' = lang === 'en' ? 'ltr' : 'rtl';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      dir,
      setLang,
      s: getStrings(lang),
      fmt: (template, vars) => formatTemplate(template, vars),
      num: (v) => localizeDigits(v, lang),
    }),
    [lang, dir, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
