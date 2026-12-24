export type QbitErrorCode =
  | "ERR_INVALID_URL"
  | "ERR_CONN_REFUSED"
  | "ERR_TIMEOUT"
  | "ERR_DNS_NOT_FOUND"
  | "ERR_HOST_UNREACHABLE"
  | "ERR_TLS_SELF_SIGNED"
  | "ERR_TLS_ERROR"
  | "ERR_NETWORK"
  | "ERR_AUTH_FAILED"
  | "ERR_CSRF_OR_BANNED"
  | "ERR_SESSION_REJECTED"
  | "ERR_UNSUPPORTED_VERSION"
  | "ERR_HTTP_STATUS"
  | "ERR_TORRENT_ADD_FAILED"
  | "ERR_EXPORT_FAILED"
  | "ERR_UNKNOWN";

export interface ConnectionProfile {
  configured: boolean;
  url: string;
  username: string;
  passwordSaved: boolean;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}

export interface SaveConnectionInput {
  url: string;
  username: string;
  password?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
}

export interface QbitIpcRequest {
  baseUrl: string;
  path: string;
  method: "GET" | "POST";
  sid?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  form?: Record<string, string>;
  timeoutMs?: number;
}

export interface QbitIpcUpload {
  baseUrl: string;
  path: string;
  sid?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  fields: Record<string, string>;
  files: Array<{
    fieldName: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }>;
  timeoutMs?: number;
}

export interface QbitIpcResponse {
  ok: boolean;
  status: number;
  bodyText: string;
  sid?: string;
  contentType?: string;
  errorCode?: QbitErrorCode;
  errorDetail?: string;
}

export interface QbitIpcDownload {
  baseUrl: string;
  path: string;
  sid?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  suggestedName: string;
}

export interface QbitIpcDownloadResult {
  ok: boolean;
  canceled?: boolean;
  savedPath?: string;
  status?: number;
  errorCode?: QbitErrorCode;
  errorDetail?: string;
}

export type ThemeMode = "system" | "light" | "dark";

export interface OrbitDownBridge {
  platform: NodeJS.Platform;
  connection: {
    read: () => Promise<ConnectionProfile>;
    readPassword: (url: string, username: string) => Promise<string>;
    save: (input: SaveConnectionInput) => Promise<ConnectionProfile>;
    clear: (url: string, username: string) => Promise<void>;
  };
  qbit: {
    request: (req: QbitIpcRequest) => Promise<QbitIpcResponse>;
    upload: (req: QbitIpcUpload) => Promise<QbitIpcResponse>;
    download: (req: QbitIpcDownload) => Promise<QbitIpcDownloadResult>;
  };
  theme: {
    setMode: (mode: ThemeMode) => Promise<boolean>;
    getSystemDark: () => Promise<boolean>;
    onSystemDarkChanged: (cb: (isDark: boolean) => void) => () => void;
  };
  shell: {
    openExternal: (url: string) => Promise<void>;
  };
}

declare global {
  interface Window {
    orbitdown?: OrbitDownBridge;
  }
}
