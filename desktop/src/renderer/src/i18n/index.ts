import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enApp from "./en.json";
import zhApp from "./zh-CN.json";
import enPrefs from "@shared/locales/preferences.en.json";
import zhPrefs from "@shared/locales/preferences.zh-CN.json";
import type { QbitApiError } from "@/lib/qbit";

export type LanguageSetting = "system" | "en" | "zh-CN";

const LANG_STORAGE_KEY = "orbitdown.v2.language";

export function detectSystemLanguage(): "en" | "zh-CN" {
  if (typeof navigator === "undefined") return "en";
  const lang = (navigator.language || "en").toLowerCase();
  return lang.startsWith("zh") ? "zh-CN" : "en";
}

export function loadLanguageSetting(): LanguageSetting {
  if (typeof localStorage === "undefined") return "system";
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  if (stored === "en" || stored === "zh-CN" || stored === "system") return stored;
  return "system";
}

export function resolveLanguage(setting: LanguageSetting): "en" | "zh-CN" {
  return setting === "system" ? detectSystemLanguage() : setting;
}

export function saveLanguageSetting(setting: LanguageSetting): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(LANG_STORAGE_KEY, setting);
  }
  const resolved = resolveLanguage(setting);
  void i18n.changeLanguage(resolved);
  if (typeof document !== "undefined") {
    document.documentElement.lang = resolved;
  }
}

const initialSetting = loadLanguageSetting();
const initialLang = resolveLanguage(initialSetting);

void i18n.use(initReactI18next).init({
  resources: {
    en: {
      translation: { ...enApp, prefs: enPrefs },
    },
    "zh-CN": {
      translation: { ...zhApp, prefs: zhPrefs },
    },
  },
  lng: initialLang,
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

if (typeof document !== "undefined") {
  document.documentElement.lang = initialLang;
}

export function translateError(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const apiErr = err as QbitApiError;
    const key = `errors.${apiErr.code}`;
    const msg = i18n.t(key, { detail: apiErr.detail || "" });
    if (msg && msg !== key) return msg;
  }
  if (err instanceof Error && err.message) return err.message;
  return i18n.t("errors.ERR_UNKNOWN");
}

export default i18n;
