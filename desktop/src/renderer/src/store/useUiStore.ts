import { create } from "zustand";
import type { DesktopPrefs, ThemeMode, UpdateCheckResult } from "../../../shared/ipc";
import { inElectron } from "@/lib/qbit";
import { loadLanguageSetting, saveLanguageSetting, type LanguageSetting } from "@/i18n";

export type WorkspacePage = "tasks" | "search" | "rss" | "tools" | "settings";

export interface ToastNotice {
  id: number;
  message: string;
  tone: "default" | "error";
}

export interface PendingAddIntake {
  urls?: string[];
  files?: File[];
}

const THEME_STORAGE_KEY = "orbitdown.v2.theme";
const DESKTOP_PREFS_STORAGE_KEY = "orbitdown.v2.desktopPrefs";

function readInitialTheme(): ThemeMode {
  if (typeof localStorage === "undefined") return "system";
  const v = localStorage.getItem(THEME_STORAGE_KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

function readBrowserDesktopPrefs(): DesktopPrefs {
  if (typeof localStorage === "undefined") {
    return { minimizeToTray: true, notifyOnComplete: true };
  }
  try {
    const raw = JSON.parse(localStorage.getItem(DESKTOP_PREFS_STORAGE_KEY) || "{}") as Partial<DesktopPrefs>;
    return {
      minimizeToTray: raw.minimizeToTray ?? true,
      notifyOnComplete: raw.notifyOnComplete ?? true,
    };
  } catch {
    return { minimizeToTray: true, notifyOnComplete: true };
  }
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
  desktopPrefs: DesktopPrefs;
  showAddDialog: boolean;
  showConnectionDialog: boolean;
  pendingIntake: PendingAddIntake | null;
  updateResult: UpdateCheckResult | null;
  checkingUpdate: boolean;
  toast: ToastNotice | null;

  setPage: (page: WorkspacePage) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  initTheme: () => Promise<() => void>;
  initDesktopPrefs: () => Promise<void>;
  updateDesktopPrefs: (patch: Partial<DesktopPrefs>) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setLanguage: (lang: LanguageSetting) => void;
  setShowAddDialog: (open: boolean) => void;
  setShowConnectionDialog: (open: boolean) => void;
  enqueueIntake: (intake: PendingAddIntake) => void;
  clearPendingIntake: () => void;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  notify: (message: string, tone?: "default" | "error") => void;
  dismissToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUiStore = create<UiState>((set, get) => ({
  page: "tasks",
  sidebarOpen: true,
  inspectorOpen: true,
  themeMode: readInitialTheme(),
  resolvedDark: false,
  language: loadLanguageSetting(),
  desktopPrefs: readBrowserDesktopPrefs(),
  showAddDialog: false,
  showConnectionDialog: false,
  pendingIntake: null,
  updateResult: null,
  checkingUpdate: false,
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

  initDesktopPrefs: async () => {
    if (inElectron) {
      const prefs = await window.orbitdown!.desktop.getPrefs();
      set({ desktopPrefs: prefs });
    }
  },

  updateDesktopPrefs: async (patch) => {
    if (inElectron) {
      const next = await window.orbitdown!.desktop.setPrefs(patch);
      set({ desktopPrefs: next });
      return;
    }
    const next = { ...get().desktopPrefs, ...patch };
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(next));
    }
    set({ desktopPrefs: next });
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

  enqueueIntake: (intake) =>
    set({
      pendingIntake: intake,
      showAddDialog: true,
    }),

  clearPendingIntake: () => set({ pendingIntake: null }),

  checkForUpdates: async () => {
    set({ checkingUpdate: true });
    try {
      if (inElectron) {
        const res = await window.orbitdown!.desktop.checkUpdate();
        set({ updateResult: res, checkingUpdate: false });
        return res;
      }
      const res = await fetch("https://api.github.com/repos/ZeroVoidNull/OrbitDown/releases/latest");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { tag_name?: string; html_url?: string };
      const latestVersion = (data.tag_name || "1.1.0").replace(/^v/i, "");
      const result: UpdateCheckResult = {
        currentVersion: "1.1.0",
        latestVersion,
        hasUpdate: latestVersion !== "1.1.0",
        releaseUrl: data.html_url || "https://github.com/ZeroVoidNull/OrbitDown/releases",
      };
      set({ updateResult: result, checkingUpdate: false });
      return result;
    } catch (err) {
      const fallback: UpdateCheckResult = {
        currentVersion: "1.1.0",
        latestVersion: "1.1.0",
        hasUpdate: false,
        releaseUrl: "https://github.com/ZeroVoidNull/OrbitDown/releases",
        error: err instanceof Error ? err.message : String(err),
      };
      set({ updateResult: fallback, checkingUpdate: false });
      return fallback;
    }
  },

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
