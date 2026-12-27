import { create } from "zustand";
import type { ConnectionProfile } from "../../../shared/ipc";
import type { QbitCapabilities } from "@/lib/connection";
import {
  adoptActiveSession,
  authenticateQbit,
  clearActiveSession,
  eraseSavedConnection,
  isDemoMode,
  listSavedConnections,
  readSavedConnection,
  readSavedPassword,
  removeSavedConnection,
  saveConnection,
  setActiveSavedConnection,
} from "@/lib/qbit";
import { translateError } from "@/i18n";

interface SessionState {
  booting: boolean;
  authenticated: boolean;
  profile: ConnectionProfile | null;
  profiles: ConnectionProfile[];
  capabilities: QbitCapabilities | null;
  authError: string;
  initialize: () => Promise<void>;
  refreshProfiles: () => Promise<void>;
  login: (params: {
    id?: string;
    name?: string;
    url: string;
    username: string;
    password: string;
    bypassProxy: boolean;
    allowInvalidCerts: boolean;
  }) => Promise<void>;
  switchProfile: (id: string) => Promise<void>;
  removeProfile: (id: string) => Promise<void>;
  logout: () => void;
  forgetCredentials: () => Promise<void>;
  handleUnauthorized: () => void;
  setAuthError: (msg: string) => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  booting: true,
  authenticated: false,
  profile: null,
  profiles: [],
  capabilities: null,
  authError: "",

  setAuthError: (msg) => set({ authError: msg }),

  refreshProfiles: async () => {
    const snap = await listSavedConnections();
    const active =
      snap.profiles.find((p) => p.id === snap.activeId) || snap.profiles[0] || null;
    set({ profiles: snap.profiles, profile: active });
  },

  initialize: async () => {
    set({ booting: true, authError: "" });
    try {
      const snap = await listSavedConnections();
      const saved =
        snap.profiles.find((p) => p.id === snap.activeId) ||
        snap.profiles[0] ||
        (await readSavedConnection());
      set({ profile: saved, profiles: snap.profiles });

      if (isDemoMode) {
        const capabilities: QbitCapabilities = {
          version: "v5.1.2",
          webapiVersion: "2.11.4",
          major: 5,
        };
        adoptActiveSession({
          url: saved.url,
          username: saved.username,
          password: "demo",
          sid: "demo-sid",
          bypassProxy: true,
          allowInvalidCerts: false,
          capabilities,
        });
        set({ booting: false, authenticated: true, capabilities });
        return;
      }

      if (!saved.configured || !saved.passwordSaved) {
        set({ booting: false, authenticated: false });
        return;
      }

      const password = await readSavedPassword(saved.url, saved.username);
      if (!password) {
        set({ booting: false, authenticated: false });
        return;
      }

      const auth = await authenticateQbit({
        url: saved.url,
        username: saved.username,
        password,
        bypassProxy: saved.bypassProxy,
        allowInvalidCerts: saved.allowInvalidCerts,
      });

      adoptActiveSession({
        url: saved.url,
        username: saved.username,
        password,
        sid: auth.sid,
        bypassProxy: saved.bypassProxy,
        allowInvalidCerts: saved.allowInvalidCerts,
        capabilities: auth.capabilities,
      });

      set({
        booting: false,
        authenticated: true,
        capabilities: auth.capabilities,
        authError: "",
      });
    } catch (err) {
      set({
        booting: false,
        authenticated: false,
        authError: translateError(err),
      });
    }
  },

  login: async (params) => {
    const auth = await authenticateQbit(params);
    const saved = await saveConnection({
      id: params.id,
      name: params.name,
      url: params.url,
      username: params.username,
      password: params.password,
      bypassProxy: params.bypassProxy,
      allowInvalidCerts: params.allowInvalidCerts,
    });
    const snap = await listSavedConnections();
    adoptActiveSession({
      url: saved.url,
      username: saved.username,
      password: params.password,
      sid: auth.sid,
      bypassProxy: saved.bypassProxy,
      allowInvalidCerts: saved.allowInvalidCerts,
      capabilities: auth.capabilities,
    });
    set({
      authenticated: true,
      profile: saved,
      profiles: snap.profiles,
      capabilities: auth.capabilities,
      authError: "",
    });
  },

  switchProfile: async (id) => {
    const snap = await setActiveSavedConnection(id);
    const target = snap.profiles.find((p) => p.id === id);
    if (!target) return;
    const password = await readSavedPassword(target.url, target.username);
    if (!password) {
      clearActiveSession();
      set({
        authenticated: false,
        profile: target,
        profiles: snap.profiles,
        capabilities: null,
        authError: "",
      });
      return;
    }
    const auth = await authenticateQbit({
      url: target.url,
      username: target.username,
      password,
      bypassProxy: target.bypassProxy,
      allowInvalidCerts: target.allowInvalidCerts,
    });
    adoptActiveSession({
      url: target.url,
      username: target.username,
      password,
      sid: auth.sid,
      bypassProxy: target.bypassProxy,
      allowInvalidCerts: target.allowInvalidCerts,
      capabilities: auth.capabilities,
    });
    set({
      authenticated: true,
      profile: target,
      profiles: snap.profiles,
      capabilities: auth.capabilities,
      authError: "",
    });
  },

  removeProfile: async (id) => {
    const currentId = get().profile?.id;
    const snap = await removeSavedConnection(id);
    const nextActive =
      snap.profiles.find((p) => p.id === snap.activeId) || snap.profiles[0] || null;
    if (currentId === id) {
      clearActiveSession();
      set({
        authenticated: false,
        profile: nextActive,
        profiles: snap.profiles,
        capabilities: null,
        authError: "",
      });
    } else {
      set({ profiles: snap.profiles, profile: nextActive });
    }
  },

  logout: () => {
    clearActiveSession();
    set({ authenticated: false, capabilities: null, authError: "" });
  },

  forgetCredentials: async () => {
    const profile = get().profile;
    clearActiveSession();
    if (profile?.id) {
      const snap = await removeSavedConnection(profile.id);
      const next =
        snap.profiles.find((p) => p.id === snap.activeId) || snap.profiles[0] || null;
      set({
        authenticated: false,
        profile: next,
        profiles: snap.profiles,
        capabilities: null,
        authError: "",
      });
      return;
    }
    await eraseSavedConnection(profile?.url || "", profile?.username || "");
    const snap = await listSavedConnections();
    set({
      authenticated: false,
      profile: snap.profiles[0] || null,
      profiles: snap.profiles,
      capabilities: null,
      authError: "",
    });
  },

  handleUnauthorized: () => {
    clearActiveSession();
    set({
      authenticated: false,
      capabilities: null,
      authError: "SESSION_EXPIRED",
    });
  },
}));
