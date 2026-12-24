import fs from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";
import type { ConnectionProfile, SaveConnectionInput } from "../shared/ipc";

interface StoredConnectionFile {
  url: string;
  username: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}

interface StoredSecretEntry {
  encrypted: boolean;
  value: string;
}

type SecretMap = Record<string, StoredSecretEntry>;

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

function secretKey(url: string, username: string): string {
  return `${url.trim().replace(/\/+$/, "")}::${username.trim()}`;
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

export function readConnectionProfile(): ConnectionProfile {
  const stored = readJsonFile<Partial<StoredConnectionFile>>(connectionFilePath(), {});
  const url = typeof stored.url === "string" ? stored.url.trim().replace(/\/+$/, "") : "";
  const username = typeof stored.username === "string" ? stored.username.trim() : "";
  const bypassProxy = stored.bypassProxy !== false;
  const allowInvalidCerts = stored.allowInvalidCerts === true;
  const password = url && username ? readSavedPassword(url, username) : "";

  return {
    configured: Boolean(url && username),
    url,
    username,
    passwordSaved: Boolean(password),
    bypassProxy,
    allowInvalidCerts,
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
  const payload: StoredConnectionFile = {
    url,
    username,
    bypassProxy: input.bypassProxy,
    allowInvalidCerts: input.allowInvalidCerts,
  };
  writeSecureJson(connectionFilePath(), payload);

  if (input.password && input.password.length > 0) {
    const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
    secrets[secretKey(url, username)] = encryptSecret(input.password);
    writeSecureJson(secretsFilePath(), secrets);
  }

  return readConnectionProfile();
}

export function clearConnectionProfile(url: string, username: string): void {
  writeSecureJson(connectionFilePath(), {
    url: "",
    username: "",
    bypassProxy: true,
    allowInvalidCerts: false,
  });
  if (url.trim() && username.trim()) {
    const secrets = readJsonFile<SecretMap>(secretsFilePath(), {});
    delete secrets[secretKey(url, username)];
    writeSecureJson(secretsFilePath(), secrets);
  }
}
