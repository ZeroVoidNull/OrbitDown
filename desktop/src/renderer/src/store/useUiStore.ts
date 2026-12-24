import { create } from "zustand";
import type { ThemeMode } from "../../../shared/ipc";
import { inElectron } from "@/lib/qbit";
import { loadLanguageSetting, saveLanguageSetting, type LanguageSetting } from "@/i18n";

export type WorkspacePage = "tasks" | "search" | "rss" | "tools" | "settings";

export interface ToastNotice {
  id: number;
  message: string;
  tone: "default" | "error";
}

const THEME_STORAGE_KEY = "orbitdown.v2.theme";

function readInitialTheme(): ThemeMode {
  if (typeof localStorage === "undefined") return "system";
  const v = localStorage.getItem(THEME_STORAGE_KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

function applyDomTheme(isDark: boolean): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark);
}

interface UiState {
  page: WorkspacePage;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  themeMode: ThemeMode;
  resolvedDark: boolean;
  language: LanguageSetting;
  showAddDialog: boolean;
  showConnectionDialog: boolean;
  toast: ToastNotice | null;

  setPage: (page: WorkspacePage) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  initTheme: () => Promise<() => void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setLanguage: (lang: LanguageSetting) => void;
  setShowAddDialog: (open: boolean) => void;
  setShowConnectionDialog: (open: boolean) => void;
  notify: (message: string, tone?: "default" | "error") => void;
  dismissToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUiStore = create<UiState>((set) => ({
  page: "tasks",
  sidebarOpen: true,
  inspectorOpen: true,
  themeMode: readInitialTheme(),
  resolvedDark: false,
  language: loadLanguageSetting(),
  showAddDialog: false,
  showConnectionDialog: false,
  toast: null,

  setPage: (page) => set({ page }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),

  initTheme: async () => {
    const mode = readInitialTheme();
    if (inElectron) {
      const isDark = await window.orbitdown!.theme.setMode(mode);
      applyDomTheme(isDark);
      set({ themeMode: mode, resolvedDark: isDark });
      return window.orbitdown!.theme.onSystemDarkChanged((dark) => {
        applyDomTheme(dark);
        set({ resolvedDark: dark });
      });
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const compute = () => (mode === "system" ? mq.matches : mode === "dark");
    const update = () => {
      const dark = compute();
      applyDomTheme(dark);
      set({ resolvedDark: dark });
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  },

  setThemeMode: async (mode) => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
    if (inElectron) {
      const isDark = await window.orbitdown!.theme.setMode(mode);
      applyDomTheme(isDark);
      set({ themeMode: mode, resolvedDark: isDark });
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const isDark = mode === "system" ? mq.matches : mode === "dark";
    applyDomTheme(isDark);
    set({ themeMode: mode, resolvedDark: isDark });
  },

  setLanguage: (lang) => {
    saveLanguageSetting(lang);
    set({ language: lang });
  },

  setShowAddDialog: (open) => set({ showAddDialog: open }),
  setShowConnectionDialog: (open) => set({ showConnectionDialog: open }),

  notify: (message, tone = "default") => {
    clearTimeout(toastTimer);
    const id = Date.now();
    set({ toast: { id, message, tone } });
    toastTimer = setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s));
    }, 3600);
  },
  dismissToast: () => {
    clearTimeout(toastTimer);
    set({ toast: null });
  },
}));
