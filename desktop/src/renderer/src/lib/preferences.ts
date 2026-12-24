import rawSpecs from "@shared/preferences.json";

export interface PreferenceOption {
  value: string | number | boolean;
}

export interface PreferenceSpec {
  key: string;
  section: string;
  type:
    | "boolean"
    | "number"
    | "string"
    | "textarea"
    | "enum"
    | "secret"
    | "folders"
    | "object"
    | "array";
  options?: PreferenceOption[];
  scale?: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  secret?: boolean;
  readonly?: boolean;
  danger?: boolean;
}

export interface PreferenceMeta {
  maskedFields: string[];
  configuredFields: string[];
}

export type PreferencesMap = Record<string, unknown> & {
  _meta?: PreferenceMeta;
};

export const PREFERENCE_SECTIONS = [
  "behavior",
  "downloads",
  "connection",
  "speed",
  "bittorrent",
  "rss",
  "webui",
  "advanced",
  "other",
] as const;

export const PREFERENCE_SPECS = rawSpecs as PreferenceSpec[];

function isSecretKey(key: string): boolean {
  const k = key.toLowerCase();
  return (
    k.includes("password") ||
    k.includes("secret") ||
    k.includes("api_key") ||
    k.endsWith("_token") ||
    k === "ssl_key"
  );
}

export function maskPreferences(values: Record<string, unknown>): PreferencesMap {
  const masked: PreferencesMap = { ...values };
  const maskedFields: string[] = [];
  const configuredFields: string[] = [];

  if (!("web_ui_password" in masked)) {
    masked.web_ui_password = "";
    configuredFields.push("web_ui_password");
  }

  for (const key of Object.keys(masked)) {
    if (key.startsWith("_")) continue;
    if (!isSecretKey(key)) continue;
    maskedFields.push(key);
    if (typeof masked[key] === "string" && masked[key] !== "") {
      configuredFields.push(key);
    }
    masked[key] = "";
  }

  masked._meta = { maskedFields, configuredFields };
  return masked;
}

export function specsForValues(values: PreferencesMap): PreferenceSpec[] {
  const list: PreferenceSpec[] = [];
  const order = new Map(PREFERENCE_SPECS.map((spec, idx) => [spec.key, idx]));

  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith("_") || key === "constructor" || key === "prototype") continue;
    const known = PREFERENCE_SPECS.find((item) => item.key === key);
    const field: PreferenceSpec = known
      ? { ...known }
      : {
          key,
          section: "other",
          type:
            typeof value === "boolean"
              ? "boolean"
              : typeof value === "number"
                ? "number"
                : value && typeof value === "object"
                  ? Array.isArray(value)
                    ? "array"
                    : "object"
                  : "string",
        };
    if (values._meta?.maskedFields.includes(key)) {
      field.secret = true;
      field.type = "secret";
    }
    if (typeof value === "boolean") field.type = "boolean";
    else if (typeof value === "number" && field.type !== "enum") field.type = "number";
    else if (value && typeof value === "object" && field.type !== "folders") {
      field.type = Array.isArray(value) ? "array" : "object";
    }
    list.push(field);
  }

  list.sort((a, b) => {
    const ia = order.get(a.key) ?? Number.MAX_SAFE_INTEGER;
    const ib = order.get(b.key) ?? Number.MAX_SAFE_INTEGER;
    return ia !== ib ? ia - ib : a.key.localeCompare(b.key);
  });
  return list;
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function computePreferencePatch(
  original: PreferencesMap,
  draft: PreferencesMap,
  clearKeys = new Set<string>(),
): Record<string, unknown> {
  const patch: Record<string, unknown> = Object.create(null);
  for (const field of specsForValues(original)) {
    if (field.readonly) continue;
    const value = draft[field.key];
    if (field.secret && value === "" && !clearKeys.has(field.key)) continue;
    if (clearKeys.has(field.key) || canonicalize(value) !== canonicalize(original[field.key])) {
      patch[field.key] = clearKeys.has(field.key) ? "" : value;
    }
  }
  return patch;
}

export function toDisplayNumber(value: unknown, scale?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  if (value < 0) return String(value);
  return String(scale ? value / scale : value);
}

export function fromDisplayNumber(raw: string, scale?: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return n;
  return scale ? Math.round(n * scale) : n;
}
