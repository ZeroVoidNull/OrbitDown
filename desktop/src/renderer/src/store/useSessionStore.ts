import { create } from "zustand";
import type { ConnectionProfile } from "../../../shared/ipc";
import type { QbitCapabilities } from "@/lib/connection";
import {
  adoptActiveSession,
  authenticateQbit,
  clearActiveSession,
  eraseSavedConnection,
  isDemoMode,
  readSavedConnection,
  readSavedPassword,
  saveConnection,
} from "@/lib/qbit";
import { translateError } from "@/i18n";

interface SessionState {
  booting: boolean;
  authenticated: boolean;
  profile: ConnectionProfile | null;
  capabilities: QbitCapabilities | null;
  authError: string;
  initialize: () => Promise<void>;
  login: (params: {
    url: string;
    username: string;
    password: string;
    bypassProxy: boolean;
    allowInvalidCerts: boolean;
  }) => Promise<void>;
  logout: () => void;
  forgetCredentials: () => Promise<void>;
  handleUnauthorized: () => void;
  setAuthError: (msg: string) => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  booting: true,
  authenticated: false,
  profile: null,
  capabilities: null,
  authError: "",

  setAuthError: (msg) => set({ authError: msg }),

  initialize: async () => {
    set({ booting: true, authError: "" });
    try {
      const saved = await readSavedConnection();
      set({ profile: saved });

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
      url: params.url,
      username: params.username,
      password: params.password,
      bypassProxy: params.bypassProxy,
      allowInvalidCerts: params.allowInvalidCerts,
    });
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
      capabilities: auth.capabilities,
      authError: "",
    });
  },

  logout: () => {
    clearActiveSession();
    set({ authenticated: false, capabilities: null, authError: "" });
  },

  forgetCredentials: async () => {
    const profile = get().profile;
    clearActiveSession();
    await eraseSavedConnection(profile?.url || "", profile?.username || "");
    const fresh = await readSavedConnection();
    set({
      authenticated: false,
      profile: fresh,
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
