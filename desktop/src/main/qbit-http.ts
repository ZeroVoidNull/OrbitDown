import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import type { QbitErrorCode } from "../shared/ipc";

export class QbitTransportError extends Error {
  constructor(
    public readonly code: QbitErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "QbitTransportError";
  }
}

export interface ExecuteRequestOptions {
  baseUrl: string;
  path: string;
  method: "GET" | "POST";
  sid?: string;
  bypassProxy: boolean;
  allowInvalidCerts: boolean;
  form?: Record<string, string>;
  contentType?: string;
  rawBody?: Buffer;
  timeoutMs?: number;
}

export interface ExecuteRequestResult {
  status: number;
  bodyBuffer: Buffer;
  bodyText: string;
  sid?: string;
  contentType?: string;
}

export function extractSidFromHeaders(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return "";
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const raw of list) {
    const match = /(?:^|;\s*)SID=([^;]+)/.exec(raw);
    if (match?.[1]) return match[1];
  }
  return "";
}

export function buildTargetUrl(baseUrl: string, apiPath: string): URL {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  let parsed: URL;
  try {
    parsed = new URL(`${cleanBase}${cleanPath}`);
  } catch {
    throw new QbitTransportError("ERR_INVALID_URL", `Invalid URL: ${baseUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new QbitTransportError("ERR_INVALID_URL", `Unsupported protocol: ${parsed.protocol}`);
  }
  return parsed;
}

export function classifyNodeError(err: unknown): QbitTransportError {
  if (err instanceof QbitTransportError) return err;
  const e = err as NodeJS.ErrnoException | undefined;
  const code = String(e?.code || "");
  const msg = e?.message || String(err);

  if (code === "ECONNREFUSED") {
    return new QbitTransportError("ERR_CONN_REFUSED", msg);
  }
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT" || code === "ABORT_ERR") {
    return new QbitTransportError("ERR_TIMEOUT", msg);
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return new QbitTransportError("ERR_DNS_NOT_FOUND", msg);
  }
  if (code === "EHOSTUNREACH" || code === "ENETUNREACH" || code === "ECONNRESET") {
    return new QbitTransportError("ERR_HOST_UNREACHABLE", msg);
  }
  if (
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "ERR_TLS_CERT_ALTNAME_INVALID" ||
    code === "CERT_HAS_EXPIRED" ||
    /self[- ]signed|certificate/i.test(msg)
  ) {
    return new QbitTransportError("ERR_TLS_SELF_SIGNED", msg);
  }
  if (code.startsWith("ERR_SSL") || code.startsWith("ERR_TLS")) {
    return new QbitTransportError("ERR_TLS_ERROR", msg);
  }
  return new QbitTransportError("ERR_NETWORK", msg);
}

export function buildMultipartPayload(
  fields: Record<string, string>,
  files: Array<{ fieldName: string; fileName: string; mimeType: string; bytes: Uint8Array }>,
): { contentType: string; body: Buffer } {
  const boundary = `----OrbitDownForm${crypto.randomBytes(12).toString("hex")}`;
  const chunks: Buffer[] = [];

  for (const [key, value] of Object.entries(fields)) {
    const safeKey = key.replace(/[\r\n"]/g, "");
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${safeKey}"\r\n\r\n${value}\r\n`,
        "utf8",
      ),
    );
  }

  for (const file of files) {
    const safeField = file.fieldName.replace(/[\r\n"]/g, "");
    const safeFile = file.fileName.replace(/[\r\n"]/g, "_");
    const safeMime = file.mimeType || "application/x-bittorrent";
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${safeField}"; filename="${safeFile}"\r\nContent-Type: ${safeMime}\r\n\r\n`,
        "utf8",
      ),
    );
    chunks.push(Buffer.from(file.bytes));
    chunks.push(Buffer.from("\r\n", "utf8"));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

/**
 * Direct Node.js HTTP/HTTPS transport for qBittorrent WebUI.
 * - Never injects foreign browser/webview Origin headers.
 * - Sends Origin & Referer matching the target origin so qBittorrent CSRF protection passes cleanly.
 * - Direct TCP socket ignores system HTTP_PROXY/HTTPS_PROXY by default (ideal for LAN instances).
 * - Supports self-signed HTTPS certificates per connection profile.
 */
export function executeQbitRequest(options: ExecuteRequestOptions): Promise<ExecuteRequestResult> {
  return new Promise((resolve, reject) => {
    let target: URL;
    try {
      target = buildTargetUrl(options.baseUrl, options.path);
    } catch (err) {
      reject(err);
      return;
    }

    let body: Buffer | undefined = options.rawBody;
    let contentType = options.contentType;
    if (!body && options.form && options.method === "POST") {
      const encoded = new URLSearchParams(options.form).toString();
      body = Buffer.from(encoded, "utf8");
      contentType = "application/x-www-form-urlencoded";
    }

    const headers: Record<string, string | number> = {
      Accept: "*/*",
      Origin: target.origin,
      Referer: `${target.origin}/`,
      "User-Agent": "OrbitDown/1.0",
    };

    if (options.sid) {
      headers.Cookie = `SID=${options.sid}`;
    }
    if (contentType) {
      headers["Content-Type"] = contentType;
    }
    if (body) {
      headers["Content-Length"] = body.byteLength;
    } else if (options.method === "POST") {
      headers["Content-Length"] = 0;
    }

    const isHttps = target.protocol === "https:";
    const timeoutMs = options.timeoutMs ?? 12000;

    // Node's native http/https agents connect directly without reading system proxies.
    const agent = isHttps
      ? new https.Agent({
          keepAlive: false,
          rejectUnauthorized: !options.allowInvalidCerts,
        })
      : new http.Agent({ keepAlive: false });

    const transport = isHttps ? https : http;
    const req = transport.request(
      target,
      {
        method: options.method,
        headers,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("end", () => {
          const bodyBuffer = Buffer.concat(chunks);
          const sid = extractSidFromHeaders(res.headers["set-cookie"]);
          resolve({
            status: res.statusCode || 0,
            bodyBuffer,
            bodyText: bodyBuffer.toString("utf8"),
            sid: sid || undefined,
            contentType: res.headers["content-type"],
          });
        });
        res.on("error", (err) => reject(classifyNodeError(err)));
      },
    );

    req.on("timeout", () => {
      req.destroy(new QbitTransportError("ERR_TIMEOUT", `Request timed out after ${timeoutMs}ms`));
    });
    req.on("error", (err) => reject(classifyNodeError(err)));

    if (body && body.byteLength > 0) {
      req.write(body);
    }
    req.end();
  });
}
