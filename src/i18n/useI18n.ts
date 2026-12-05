import { useCallback, useSyncExternalStore } from 'react';
import { translations, type Language, type TranslationDictionary } from './translations';

const STORAGE_KEY = 'ktrqd-language';

function readInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'vi';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'vi') return stored;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'vi';
}

let currentLanguage: Language = readInitialLanguage();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Language {
  return currentLanguage;
}

export function getLanguage(): Language {
  return currentLanguage;
}

export function setLanguage(lang: Language): void {
  if (currentLanguage === lang) return;
  currentLanguage = lang;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage access errors
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

export function getTranslations(lang: Language = currentLanguage): TranslationDictionary {
  return translations[lang];
}

export function formatStepCounter(template: string, current: number, total: number): string {
  return template
    .replace('{current}', String(current))
    .replace('{total}', String(total));
}

export function useI18n() {
  const language = useSyncExternalStore(subscribe, getSnapshot, () => 'vi' as Language);
  const t = translations[language];

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'vi' ? 'en' : 'vi');
  }, [language]);

  return {
    language,
    setLanguage,
    toggleLanguage,
    t,
  };
}
