import type {
  ConnectionProfile,
  ConnectionStoreSnapshot,
  QbitErrorCode,
  QbitIpcResponse,
  SaveConnectionInput,
} from "../../../shared/ipc";
import {
  detectQbitCapabilities,
  normalizeConnectionUrl,
  type QbitCapabilities,
} from "./connection";
import { handleDemoRequest } from "./demo";

export class QbitApiError extends Error {
  constructor(
    public readonly code: QbitErrorCode,
    public readonly status: number,
    public readonly detail?: string,
  ) {
    super(detail || code);
    this.name = "QbitApiError";
  }
}

export const inElectron =
  typeof window !== "undefined" && typeof window.orbitdown !== "undefined";

export const isDemoMode =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("demo") === "1";

const BROWSER_CONN_KEY = "orbitdown.v2.connection";
const BROWSER_PASS_KEY = "orbitdown.v2.password";

let demoStore: ConnectionStoreSnapshot = {
  activeId: "demo-lan",
  profiles: [
    {
      id: "demo-lan",
      name: "Home NAS",
      configured: true,
      url: "http://192.168.1.10:8080",
      username: "admin",
      passwordSaved: true,
      bypassProxy: true,
      allowInvalidCerts: false,
    },
  ],
};

// Active session runtime state
let activeUrl = "";
let activeUsername = "";
let activePassword = "";
let activeSid = "";
let activeBypassProxy = true;
let activeAllowInvalidCerts = false;
let activeCapabilities: QbitCapabilities = {
  version: "v5.0.0",
  webapiVersion: "2.11.0",
  major: 5,
};
let reloginInFlight: Promise<boolean> | null = null;

export interface AuthSessionResult {
  sid: string;
  capabilities: QbitCapabilities;
}

export function getActiveCapabilities(): QbitCapabilities {
  return activeCapabilities;
}

export function isSessionActive(): boolean {
  return Boolean(activeUrl);
}

export function adoptActiveSession(params: {
  url: string;
  username: string;
  password: string;
  sid: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  capabilities: QbitCapabilities;
}): void {
  activeUrl = normalizeConnectionUrl(params.url);
  activeUsername = params.username.trim();
  activePassword = params.password;
  activeSid = params.sid;
  activeBypassProxy = params.bypassProxy;
  activeAllowInvalidCerts = params.allowInvalidCerts;
  activeCapabilities = params.capabilities;
}

export function clearActiveSession(): void {
  activeUrl = "";
  activeUsername = "";
  activePassword = "";
  activeSid = "";
}

// —— Connection profile storage ——

export async function listSavedConnections(): Promise<ConnectionStoreSnapshot> {
  if (isDemoMode) {
    return {
      activeId: demoStore.activeId,
      profiles: demoStore.profiles.map((p) => ({ ...p })),
    };
  }
  if (inElectron) {
    return window.orbitdown!.connection.list();
  }
  const single = await readSavedConnection();
  if (!single.configured) return { activeId: "", profiles: [] };
  const id = single.id || "browser-default";
  return {
    activeId: id,
    profiles: [{ ...single, id }],
  };
}

export async function setActiveSavedConnection(id: string): Promise<ConnectionStoreSnapshot> {
  if (isDemoMode) {
    if (demoStore.profiles.some((p) => p.id === id)) {
      demoStore = { ...demoStore, activeId: id };
    }
    return listSavedConnections();
  }
  if (inElectron) {
    return window.orbitdown!.connection.setActive(id);
  }
  return listSavedConnections();
}

export async function removeSavedConnection(id: string): Promise<ConnectionStoreSnapshot> {
  if (isDemoMode) {
    const profiles = demoStore.profiles.filter((p) => p.id !== id);
    demoStore = {
      activeId: demoStore.activeId === id ? profiles[0]?.id || "" : demoStore.activeId,
      profiles,
    };
    return listSavedConnections();
  }
  if (inElectron) {
    return window.orbitdown!.connection.remove(id);
  }
  localStorage.removeItem(BROWSER_CONN_KEY);
  sessionStorage.removeItem(BROWSER_PASS_KEY);
  return { activeId: "", profiles: [] };
}

export async function readSavedConnection(): Promise<ConnectionProfile> {
  if (isDemoMode) {
    const active =
      demoStore.profiles.find((p) => p.id === demoStore.activeId) || demoStore.profiles[0];
    return active
      ? { ...active }
      : {
          id: "",
          name: "",
          configured: false,
          url: "",
          username: "",
          passwordSaved: false,
          bypassProxy: true,
          allowInvalidCerts: false,
        };
  }
  if (inElectron) {
    return window.orbitdown!.connection.read();
  }
  try {
    const raw = localStorage.getItem(BROWSER_CONN_KEY);
    if (!raw) {
      return {
        id: "",
        name: "",
        configured: false,
        url: "",
        username: "",
        passwordSaved: false,
        bypassProxy: true,
        allowInvalidCerts: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<ConnectionProfile>;
    const password = sessionStorage.getItem(BROWSER_PASS_KEY) || "";
    const url = parsed.url || "";
    const username = parsed.username || "";
    return {
      id: parsed.id || "browser-default",
      name: parsed.name || "",
      configured: Boolean(url && username),
      url,
      username,
      passwordSaved: Boolean(password),
      bypassProxy: parsed.bypassProxy !== false,
      allowInvalidCerts: parsed.allowInvalidCerts === true,
    };
  } catch {
    return {
      id: "",
      name: "",
      configured: false,
      url: "",
      username: "",
      passwordSaved: false,
      bypassProxy: true,
      allowInvalidCerts: false,
    };
  }
}

export async function readSavedPassword(url: string, username: string): Promise<string> {
  if (isDemoMode) return "demo";
  if (inElectron) {
    return window.orbitdown!.connection.readPassword(normalizeConnectionUrl(url), username.trim());
  }
  return sessionStorage.getItem(BROWSER_PASS_KEY) || "";
}

export async function saveConnection(input: SaveConnectionInput): Promise<ConnectionProfile> {
  const normalized: SaveConnectionInput = {
    ...input,
    name: (input.name || "").trim(),
    url: normalizeConnectionUrl(input.url),
    username: input.username.trim(),
  };
  if (isDemoMode) {
    const id = normalized.id || `demo-${Date.now()}`;
    const entry: ConnectionProfile = {
      id,
      name: normalized.name || "",
      configured: true,
      url: normalized.url,
      username: normalized.username,
      passwordSaved: true,
      bypassProxy: normalized.bypassProxy,
      allowInvalidCerts: normalized.allowInvalidCerts,
    };
    const idx = demoStore.profiles.findIndex(
      (p) => p.id === id || (p.url === entry.url && p.username === entry.username),
    );
    const profiles = [...demoStore.profiles];
    if (idx >= 0) profiles[idx] = entry;
    else profiles.push(entry);
    demoStore = { activeId: id, profiles };
    return { ...entry };
  }
  if (inElectron) {
    return window.orbitdown!.connection.save(normalized);
  }
  localStorage.setItem(
    BROWSER_CONN_KEY,
    JSON.stringify({
      id: normalized.id || "browser-default",
      name: normalized.name || "",
      url: normalized.url,
      username: normalized.username,
      bypassProxy: normalized.bypassProxy,
      allowInvalidCerts: normalized.allowInvalidCerts,
    }),
  );
  if (normalized.password) {
    sessionStorage.setItem(BROWSER_PASS_KEY, normalized.password);
  }
  return readSavedConnection();
}

export async function eraseSavedConnection(url: string, username: string): Promise<void> {
  if (isDemoMode) {
    const profiles = demoStore.profiles.filter(
      (p) => !(p.url === url && p.username === username),
    );
    demoStore = { activeId: profiles[0]?.id || "", profiles };
    return;
  }
  if (inElectron) {
    await window.orbitdown!.connection.clear(normalizeConnectionUrl(url), username.trim());
    return;
  }
  localStorage.removeItem(BROWSER_CONN_KEY);
  sessionStorage.removeItem(BROWSER_PASS_KEY);
}

// —— Low-level transport dispatch ——

async function sendLowLevel(params: {
  baseUrl: string;
  path: string;
  method: "GET" | "POST";
  sid?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  form?: Record<string, string>;
  timeoutMs?: number;
}): Promise<QbitIpcResponse> {
  if (inElectron) {
    return window.orbitdown!.qbit.request(params);
  }

  // Browser dev mode routes through Vite dynamic proxy middleware (/__qbit__/*)
  const headers: Record<string, string> = {
    "x-qbit-target": params.baseUrl,
    "x-qbit-bypass-proxy": params.bypassProxy ? "1" : "0",
    "x-qbit-insecure": params.allowInvalidCerts ? "1" : "0",
  };
  if (params.sid) headers["x-qbit-sid"] = params.sid;

  const init: RequestInit = { method: params.method, headers };
  if (params.method === "POST" && params.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    init.body = new URLSearchParams(params.form).toString();
  }

  try {
    const res = await fetch(`/__qbit__${params.path}`, init);
    const bodyText = await res.text();
    if (res.status === 502) {
      try {
        const parsed = JSON.parse(bodyText) as { code?: QbitErrorCode; detail?: string };
        if (parsed.code) {
          return {
            ok: false,
            status: 0,
            bodyText: "",
            errorCode: parsed.code,
            errorDetail: parsed.detail,
          };
        }
      } catch {
        // fall through as HTTP 502
      }
    }
    return {
      ok: true,
      status: res.status,
      bodyText,
      sid: res.headers.get("x-qbit-set-sid") || undefined,
      contentType: res.headers.get("content-type") || undefined,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      bodyText: "",
      errorCode: "ERR_NETWORK",
      errorDetail: err instanceof Error ? err.message : String(err),
    };
  }
}

// —— Authentication (pure: does not mutate active session) ——

export async function authenticateQbit(params: {
  url: string;
  username: string;
  password: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}): Promise<AuthSessionResult> {
  if (isDemoMode) {
    if (params.password === "wrong") {
      throw new QbitApiError("ERR_AUTH_FAILED", 401);
    }
    return {
      sid: "demo-sid",
      capabilities: { version: "v5.1.2", webapiVersion: "2.11.4", major: 5 },
    };
  }

  const baseUrl = normalizeConnectionUrl(params.url);
  const loginRes = await sendLowLevel({
    baseUrl,
    path: "/api/v2/auth/login",
    method: "POST",
    bypassProxy: params.bypassProxy,
    allowInvalidCerts: params.allowInvalidCerts,
    form: { username: params.username.trim(), password: params.password },
    timeoutMs: 10000,
  });

  if (!loginRes.ok) {
    throw new QbitApiError(loginRes.errorCode || "ERR_NETWORK", 0, loginRes.errorDetail);
  }
  if (loginRes.status === 403) {
    throw new QbitApiError("ERR_CSRF_OR_BANNED", 403);
  }
  if (loginRes.status !== 200) {
    throw new QbitApiError("ERR_HTTP_STATUS", loginRes.status, `HTTP ${loginRes.status}`);
  }
  if (loginRes.bodyText.trim() !== "Ok.") {
    throw new QbitApiError("ERR_AUTH_FAILED", 401);
  }

  const sid = loginRes.sid || "";
  const [verRes, webapiRes] = await Promise.all([
    sendLowLevel({
      baseUrl,
      path: "/api/v2/app/version",
      method: "GET",
      sid,
      bypassProxy: params.bypassProxy,
      allowInvalidCerts: params.allowInvalidCerts,
      timeoutMs: 10000,
    }),
    sendLowLevel({
      baseUrl,
      path: "/api/v2/app/webapiVersion",
      method: "GET",
      sid,
      bypassProxy: params.bypassProxy,
      allowInvalidCerts: params.allowInvalidCerts,
      timeoutMs: 10000,
    }),
  ]);

  if (!verRes.ok) {
    throw new QbitApiError(verRes.errorCode || "ERR_NETWORK", 0, verRes.errorDetail);
  }
  if (verRes.status === 403) {
    throw new QbitApiError("ERR_SESSION_REJECTED", 403);
  }
  if (verRes.status !== 200) {
    throw new QbitApiError("ERR_HTTP_STATUS", verRes.status, `HTTP ${verRes.status}`);
  }

  const capabilities = detectQbitCapabilities(
    verRes.bodyText,
    webapiRes.ok && webapiRes.status === 200 ? webapiRes.bodyText : "",
  );
  if (!capabilities) {
    throw new QbitApiError("ERR_UNSUPPORTED_VERSION", 400, verRes.bodyText.trim());
  }

  return { sid, capabilities };
}

// —— Authenticated API calls with 403 single-flight relogin ——

async function reloginOnce(): Promise<boolean> {
  if (reloginInFlight) return reloginInFlight;
  reloginInFlight = (async () => {
    if (!activeUrl || !activeUsername) return false;
    try {
      const password =
        activePassword || (await readSavedPassword(activeUrl, activeUsername));
      const auth = await authenticateQbit({
        url: activeUrl,
        username: activeUsername,
        password,
        bypassProxy: activeBypassProxy,
        allowInvalidCerts: activeAllowInvalidCerts,
      });
      adoptActiveSession({
        url: activeUrl,
        username: activeUsername,
        password,
        sid: auth.sid,
        bypassProxy: activeBypassProxy,
        allowInvalidCerts: activeAllowInvalidCerts,
        capabilities: auth.capabilities,
      });
      return true;
    } catch {
      return false;
    }
  })();
  try {
    return await reloginInFlight;
  } finally {
    reloginInFlight = null;
  }
}

async function authenticatedRequest<T>(
  path: string,
  method: "GET" | "POST" = "GET",
  form?: Record<string, string>,
): Promise<T> {
  if (isDemoMode) {
    return handleDemoRequest(path, method, form) as T;
  }

  const attempt = () =>
    sendLowLevel({
      baseUrl: activeUrl,
      path,
      method,
      sid: activeSid,
      bypassProxy: activeBypassProxy,
      allowInvalidCerts: activeAllowInvalidCerts,
      form,
    });

  let res = await attempt();
  if (!res.ok) {
    throw new QbitApiError(res.errorCode || "ERR_NETWORK", 0, res.errorDetail);
  }
  if (res.status === 403 && !path.startsWith("/api/v2/auth/")) {
    const recovered = await reloginOnce();
    if (recovered) {
      res = await attempt();
      if (!res.ok) {
        throw new QbitApiError(res.errorCode || "ERR_NETWORK", 0, res.errorDetail);
      }
    }
  }
  if (res.status === 403) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("orbitdown:unauthorized"));
    }
    throw new QbitApiError("ERR_SESSION_REJECTED", 403);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new QbitApiError("ERR_HTTP_STATUS", res.status, `HTTP ${res.status}`);
  }

  const text = res.bodyText;
  try {
    return (text ? JSON.parse(text) : "") as T;
  } catch {
    return text as T;
  }
}

/**
 * Adapt v5 vs v4 endpoint differences transparently:
 * - start/stop (v5) <-> resume/pause (v4)
 * - add torrent stopped (v5) <-> paused (v4)
 */
export function adaptTorrentActionEndpoint(action: "start" | "stop"): string {
  if (activeCapabilities.major === 4) {
    return action === "start" ? "/api/v2/torrents/resume" : "/api/v2/torrents/pause";
  }
  return action === "start" ? "/api/v2/torrents/start" : "/api/v2/torrents/stop";
}

export const qbitApi = {
  get: <T>(path: string) => authenticatedRequest<T>(path, "GET"),
  post: <T = string>(path: string, form: Record<string, string> = {}) =>
    authenticatedRequest<T>(path, "POST", form),

  startTorrents: (hashes: string[]) =>
    authenticatedRequest<string>(adaptTorrentActionEndpoint("start"), "POST", {
      hashes: hashes.length ? hashes.join("|") : "all",
    }),

  stopTorrents: (hashes: string[]) =>
    authenticatedRequest<string>(adaptTorrentActionEndpoint("stop"), "POST", {
      hashes: hashes.length ? hashes.join("|") : "all",
    }),

  addTorrents: async (params: {
    urls?: string;
    files?: File[];
    fields: Record<string, string>;
  }): Promise<void> => {
    const adaptedFields: Record<string, string> = { ...params.fields };
    if (activeCapabilities.major === 4 && "stopped" in adaptedFields) {
      adaptedFields.paused = adaptedFields.stopped;
      delete adaptedFields.stopped;
    }
    if (params.urls) {
      adaptedFields.urls = params.urls;
    }

    if (isDemoMode) {
      handleDemoRequest("/api/v2/torrents/add", "POST", adaptedFields);
      return;
    }

    if (params.files && params.files.length > 0) {
      if (inElectron) {
        const files = await Promise.all(
          params.files.map(async (f) => ({
            fieldName: "torrents",
            fileName: f.name,
            mimeType: f.type || "application/x-bittorrent",
            bytes: new Uint8Array(await f.arrayBuffer()),
          })),
        );
        const attemptUpload = () =>
          window.orbitdown!.qbit.upload({
            baseUrl: activeUrl,
            path: "/api/v2/torrents/add",
            sid: activeSid,
            bypassProxy: activeBypassProxy,
            allowInvalidCerts: activeAllowInvalidCerts,
            fields: adaptedFields,
            files,
          });

        let res = await attemptUpload();
        if (!res.ok) throw new QbitApiError(res.errorCode || "ERR_NETWORK", 0, res.errorDetail);
        if (res.status === 403 && (await reloginOnce())) {
          res = await attemptUpload();
          if (!res.ok) throw new QbitApiError(res.errorCode || "ERR_NETWORK", 0, res.errorDetail);
        }
        if (res.status === 403) {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("orbitdown:unauthorized"));
          }
          throw new QbitApiError("ERR_SESSION_REJECTED", 403);
        }
        if (res.status < 200 || res.status >= 300 || res.bodyText.trim() === "Fails.") {
          throw new QbitApiError("ERR_TORRENT_ADD_FAILED", res.status);
        }
        return;
      }

      // Browser dev fallback via FormData through Vite dynamic proxy
      const attemptBrowserUpload = async () => {
        const formData = new FormData();
        for (const [k, v] of Object.entries(adaptedFields)) formData.append(k, v);
        for (const file of params.files!) formData.append("torrents", file);
        const res = await fetch("/__qbit__/api/v2/torrents/add", {
          method: "POST",
          headers: {
            "x-qbit-target": activeUrl,
            "x-qbit-bypass-proxy": activeBypassProxy ? "1" : "0",
            "x-qbit-insecure": activeAllowInvalidCerts ? "1" : "0",
            ...(activeSid ? { "x-qbit-sid": activeSid } : {}),
          },
          body: formData,
        });
        return { ok: res.ok, status: res.status, text: await res.text() };
      };

      let res = await attemptBrowserUpload();
      if (res.status === 403 && (await reloginOnce())) {
        res = await attemptBrowserUpload();
      }
      if (!res.ok || res.text.trim() === "Fails.") {
        throw new QbitApiError("ERR_TORRENT_ADD_FAILED", res.status);
      }
      return;
    }

    const result = await authenticatedRequest<string>("/api/v2/torrents/add", "POST", adaptedFields);
    if (typeof result === "string" && result.trim() === "Fails.") {
      throw new QbitApiError("ERR_TORRENT_ADD_FAILED", 400);
    }
  },

  addTrackers: (hash: string, urls: string[]) =>
    authenticatedRequest<string>("/api/v2/torrents/addTrackers", "POST", {
      hash,
      urls: urls.join("\n"),
    }),

  removeTrackers: (hash: string, urls: string[]) =>
    authenticatedRequest<string>("/api/v2/torrents/removeTrackers", "POST", {
      hash,
      urls: urls.join("|"),
    }),

  exportTorrent: async (hash: string, suggestedName: string): Promise<boolean> => {
    const path = `/api/v2/torrents/export?hash=${encodeURIComponent(hash)}`;
    if (isDemoMode) return true;
    if (inElectron) {
      const attemptDownload = () =>
        window.orbitdown!.qbit.download({
          baseUrl: activeUrl,
          path,
          sid: activeSid,
          bypassProxy: activeBypassProxy,
          allowInvalidCerts: activeAllowInvalidCerts,
          suggestedName,
        });
      let result = await attemptDownload();
      if (!result.ok && result.status === 403 && (await reloginOnce())) {
        result = await attemptDownload();
      }
      if (!result.ok) {
        if (result.status === 403 && typeof window !== "undefined") {
          window.dispatchEvent(new Event("orbitdown:unauthorized"));
        }
        throw new QbitApiError(result.errorCode || "ERR_EXPORT_FAILED", result.status || 0);
      }
      return !result.canceled;
    }
    const attemptBrowserDownload = () =>
      fetch(`/__qbit__${path}`, {
        headers: {
          "x-qbit-target": activeUrl,
          "x-qbit-bypass-proxy": activeBypassProxy ? "1" : "0",
          "x-qbit-insecure": activeAllowInvalidCerts ? "1" : "0",
          ...(activeSid ? { "x-qbit-sid": activeSid } : {}),
        },
      });
    let res = await attemptBrowserDownload();
    if (res.status === 403 && (await reloginOnce())) {
      res = await attemptBrowserDownload();
    }
    if (!res.ok) throw new QbitApiError("ERR_EXPORT_FAILED", res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedName.replace(/[\\/:*?"<>|]/g, "_");
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  },
};
