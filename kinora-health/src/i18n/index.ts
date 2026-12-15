import en from "./messages/en.json";
import gu from "./messages/gu.json";
import hi from "./messages/hi.json";
import ar from "./messages/ar.json";
import fr from "./messages/fr.json";

export type Messages = Record<string, string>;

export const MESSAGES: Record<string, Messages> = { en, gu, hi, ar, fr };

export const LOCALE_NAMES: Record<string, string> = {
  en: "English",
  gu: "ગુજરાતી",
  hi: "हिन्दी",
  ar: "العربية",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
};

/** BCP-47 tags used for speech synthesis and date formatting. */
export const SPEECH_TAGS: Record<string, string> = {
  en: "en-IN",
  gu: "gu-IN",
  hi: "hi-IN",
  ar: "ar-SA",
  fr: "fr-FR",
  de: "de-DE",
  es: "es-ES",
};

export const RTL = new Set(["ar", "he", "ur", "fa"]);

export function isSupported(locale: string | undefined | null): locale is string {
  return !!locale && locale in MESSAGES;
}

export function translate(locale: string, key: string, params: Record<string, string | number> = {}): string {
  const m = MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
  return m.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

export function translator(locale: string) {
  return (key: string, params?: Record<string, string | number>) => translate(locale, key, params);
}
