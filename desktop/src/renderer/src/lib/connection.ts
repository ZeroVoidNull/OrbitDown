import type { ConnectionProfile } from "../../../shared/ipc";

export interface ConnectionFormValues {
  url: string;
  username: string;
  password: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}

export type ConnectionValidationError =
  | ""
  | "validation.urlRequired"
  | "validation.urlInvalid"
  | "validation.usernameRequired"
  | "validation.passwordRequired";

/**
 * Normalize user-entered WebUI URL:
 * - "192.168.1.10:8080" -> "http://192.168.1.10:8080"
 * - "https://nas.local/qb/" -> "https://nas.local/qb"
 * - "[fd00::1]:8080" -> "http://[fd00::1]:8080"
 */
export function normalizeConnectionUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

export function canRetainSavedPassword(
  saved: ConnectionProfile | null,
  rawUrl: string,
  username: string,
): boolean {
  if (!saved || !saved.configured || !saved.passwordSaved) return false;
  return (
    normalizeConnectionUrl(saved.url) === normalizeConnectionUrl(rawUrl) &&
    saved.username.trim() === username.trim()
  );
}

export function validateConnectionForm(
  saved: ConnectionProfile | null,
  values: ConnectionFormValues,
): ConnectionValidationError {
  if (!values.url.trim()) return "validation.urlRequired";
  const normalized = normalizeConnectionUrl(values.url);
  try {
    const parsed = new URL(normalized);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      return "validation.urlInvalid";
    }
  } catch {
    return "validation.urlInvalid";
  }

  if (!values.username.trim()) return "validation.usernameRequired";

  if (
    !values.password &&
    !canRetainSavedPassword(saved, values.url, values.username)
  ) {
    return "validation.passwordRequired";
  }
  return "";
}

export interface QbitCapabilities {
  version: string;
  webapiVersion: string;
  major: 4 | 5;
}

/**
 * Parse qBittorrent version string (e.g. "v5.1.2", "v4.6.7", "5.0.0alpha1").
 * Returns null if version is below 4.x or unparseable.
 */
export function detectQbitCapabilities(
  versionRaw: string,
  webapiVersionRaw = "",
): QbitCapabilities | null {
  const version = versionRaw.trim();
  const webapiVersion = webapiVersionRaw.trim();
  const verMatch = /^v?(\d+)\.(\d+)/i.exec(version);
  if (!verMatch) return null;
  const majorNum = Number(verMatch[1]);
  if (majorNum >= 5) {
    return { version, webapiVersion, major: 5 };
  }
  if (majorNum === 4) {
    return { version, webapiVersion, major: 4 };
  }
  return null;
}

export function displayHostLabel(url: string): string {
  try {
    const parsed = new URL(normalizeConnectionUrl(url));
    const pathPart = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
    return `${parsed.host}${pathPart}`;
  } catch {
    return url;
  }
}
