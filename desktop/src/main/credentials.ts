import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";
import type {
  ConnectionProfile,
  ConnectionStoreSnapshot,
  DesktopPrefs,
  SaveConnectionInput,
} from "../shared/ipc";

interface StoredServerEntry {
  id: string;
  name?: string;
  url: string;
  username: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}

interface StoredConnectionsV2 {
  activeId: string;
  profiles: StoredServerEntry[];
}

interface LegacyStoredConnection {
  url?: string;
  username?: string;
  bypassProxy?: boolean;
  allowInvalidCerts?: boolean;
}

interface StoredSecretEntry {
  encrypted: boolean;
  value: string;
}

type SecretMap = Record<string, StoredSecretEntry>;

export interface WindowStateData {
  width: number;
  height: number;
  x?: number;
  y?: number;
  maximized?: boolean;
}

const DEFAULT_DESKTOP_PREFS: DesktopPrefs = {
  minimizeToTray: true,
  notifyOnComplete: true,
};

function dataDir(): string {
  const dir = app.getPath("userData");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function connectionFilePath(): string {
  return path.join(dataDir(), "connection.json");
}

function secretsFilePath(): string {
  return path.join(dataDir(), "credentials.json");
}

function desktopPrefsFilePath(): string {
  return path.join(dataDir(), "desktop-prefs.json");
}

function windowStateFilePath(): string {
  return path.join(dataDir(), "window-state.json");
}

function secretKey(url: string, username: string): string {
  return `${url.trim().replace(/\/+$/, "")}::${username.trim()}`;
}

function makeProfileId(url: string, username: string): string {
  return crypto
    .createHash("sha256")
    .update(secretKey(url, username))
    .digest("hex")
    .slice(0, 12);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeSecureJson(filePath: string, data: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  if (process.platform !== "win32") {
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
  }
}

function encryptSecret(plain: string): StoredSecretEntry {
  if (safeStorage.isEncryptionAvailable()) {
    return {
      encrypted: true,
      value: safeStorage.encryptString(plain).toString("base64"),
    };
  }
  return {
    encrypted: false,
    value: Buffer.from(plain, "utf8").toString("base64"),
  };
}

function decryptSecret(entry: StoredSecretEntry | undefined): string {
  if (!entry) return "";
  try {
    const buf = Buffer.from(entry.value, "base64");
    if (entry.encrypted) {
      if (!safeStorage.isEncryptionAvailable()) return "";
      return safeStorage.decryptString(buf);
    }
    return buf.toString("utf8");
  } catch {
    return "";
  }
}

function readRawStore(): StoredConnectionsV2 {
  const raw = readJsonFile<Partial<StoredConnectionsV2> & LegacyStoredConnection>(
    connectionFilePath(),
    {},
  );
  if (Array.isArray(raw.profiles)) {
    const cleanProfiles: StoredServerEntry[] = raw.profiles
      .filter((p): p is StoredServerEntry => Boolean(p && typeof p.url === "string" && p.url.trim()))
      .map((p) => {
        const url = p.url.trim().replace(/\/+$/, "");
        const username = (p.username || "").trim();
        return {
          id: p.id || makeProfileId(url, username),
          name: typeof p.name === "string" ? p.name.trim() : "",
          url,
          username,
          bypassProxy: p.bypassProxy !== false,
          allowInvalidCerts: p.allowInvalidCerts === true,
        };
      });
    const activeId =
      typeof raw.activeId === "string" && cleanProfiles.some((p) => p.id === raw.activeId)
        ? raw.activeId
        : cleanProfiles[0]?.id || "";
    return { activeId, profiles: cleanProfiles };
  }

  // Backward-compatible migration from v1.0 single connection.json
  const url = typeof raw.url === "string" ? raw.url.trim().replace(/\/+$/, "") : "";
  const username = typeof raw.username === "string" ? raw.username.trim() : "";
  if (url && username) {
    const id = makeProfileId(url, username);
    return {
      activeId: id,
      profiles: [
        {
          id,
          name: "",
          url,
          username,
          bypassProxy: raw.bypassProxy !== false,
          allowInvalidCerts: raw.allowInvalidCerts === true,
        },
      ],
    };
  }
  return { activeId: "", profiles: [] };
}

function hydrateEntry(entry: StoredServerEntry): ConnectionProfile {
  const password = entry.url && entry.username ? readSavedPassword(entry.url, entry.username) : "";
  return {
    id: entry.id,
    name: entry.name || "",
    configured: Boolean(entry.url && entry.username),
    url: entry.url,
    username: entry.username,
    passwordSaved: Boolean(password),
    bypassProxy: entry.bypassProxy,
    allowInvalidCerts: entry.allowInvalidCerts,
  };
}

export function listConnectionProfiles(): ConnectionStoreSnapshot {
  const store = readRawStore();
  return {
    activeId: store.activeId,
    profiles: store.profiles.map(hydrateEntry),
  };
}

export function readConnectionProfile(): ConnectionProfile {
  const snapshot = listConnectionProfiles();
  const active =
    snapshot.profiles.find((p) => p.id === snapshot.activeId) || snapshot.profiles[0];
  if (active) return active;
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

export function readSavedPassword(url: string, username: string): string {
  if (!url.trim() || !username.trim()) return "";
  const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
  return decryptSecret(secrets[secretKey(url, username)]);
}

export function saveConnectionProfile(input: SaveConnectionInput): ConnectionProfile {
  const url = input.url.trim().replace(/\/+$/, "");
  const username = input.username.trim();
  const name = (input.name || "").trim();
  const store = readRawStore();

  const existingIndex = store.profiles.findIndex(
    (p) =>
      (input.id && p.id === input.id) ||
      (p.url === url && p.username === username),
  );
  const id =
    (existingIndex >= 0 ? store.profiles[existingIndex]?.id : undefined) ||
    input.id ||
    makeProfileId(url, username);

  const nextEntry: StoredServerEntry = {
    id,
    name,
    url,
    username,
    bypassProxy: input.bypassProxy,
    allowInvalidCerts: input.allowInvalidCerts,
  };

  if (existingIndex >= 0) {
    store.profiles[existingIndex] = nextEntry;
  } else {
    store.profiles.push(nextEntry);
  }
  store.activeId = id;
  writeSecureJson(connectionFilePath(), store);

  if (input.password && input.password.length > 0) {
    const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
    secrets[secretKey(url, username)] = encryptSecret(input.password);
    writeSecureJson(secretsFilePath(), secrets);
  }

  return hydrateEntry(nextEntry);
}

export function setActiveConnectionProfile(id: string): ConnectionStoreSnapshot {
  const store = readRawStore();
  if (store.profiles.some((p) => p.id === id)) {
    store.activeId = id;
    writeSecureJson(connectionFilePath(), store);
  }
  return listConnectionProfiles();
}

export function removeConnectionProfile(id: string): ConnectionStoreSnapshot {
  const store = readRawStore();
  const target = store.profiles.find((p) => p.id === id);
  if (target) {
    store.profiles = store.profiles.filter((p) => p.id !== id);
    if (store.activeId === id) {
      store.activeId = store.profiles[0]?.id || "";
    }
    writeSecureJson(connectionFilePath(), store);
    const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
    delete secrets[secretKey(target.url, target.username)];
    writeSecureJson(secretsFilePath(), secrets);
  }
  return listConnectionProfiles();
}

export function clearConnectionProfile(url: string, username: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  const cleanUser = username.trim();
  const store = readRawStore();
  const match = store.profiles.find((p) => p.url === cleanUrl && p.username === cleanUser);
  if (match) {
    removeConnectionProfile(match.id);
    return;
  }
  if (cleanUrl && cleanUser) {
    const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
    delete secrets[secretKey(cleanUrl, cleanUser)];
    writeSecureJson(secretsFilePath(), secrets);
  }
}

export function readDesktopPrefs(): DesktopPrefs {
  const raw = readJsonFile<Partial<DesktopPrefs>>(desktopPrefsFilePath(), {});
  return {
    minimizeToTray: raw.minimizeToTray ?? DEFAULT_DESKTOP_PREFS.minimizeToTray,
    notifyOnComplete: raw.notifyOnComplete ?? DEFAULT_DESKTOP_PREFS.notifyOnComplete,
  };
}

export function saveDesktopPrefs(patch: Partial<DesktopPrefs>): DesktopPrefs {
  const next: DesktopPrefs = {
    ...readDesktopPrefs(),
    ...patch,
  };
  writeSecureJson(desktopPrefsFilePath(), next);
  return next;
}

export function readWindowState(): WindowStateData {
  const raw = readJsonFile<Partial<WindowStateData>>(windowStateFilePath(), {});
  const width = typeof raw.width === "number" && raw.width >= 980 ? Math.round(raw.width) : 1280;
  const height = typeof raw.height === "number" && raw.height >= 640 ? Math.round(raw.height) : 820;
  return {
    width,
    height,
    x: typeof raw.x === "number" ? Math.round(raw.x) : undefined,
    y: typeof raw.y === "number" ? Math.round(raw.y) : undefined,
    maximized: raw.maximized === true,
  };
}

export function saveWindowState(state: WindowStateData): void {
  try {
    writeSecureJson(windowStateFilePath(), state);
  } catch {
    // ignore transient write errors on shutdown
  }
}
