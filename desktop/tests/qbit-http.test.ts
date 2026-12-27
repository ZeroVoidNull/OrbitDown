import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildMultipartPayload,
  buildTargetUrl,
  classifyNodeError,
  destroyKeepAliveAgents,
  executeQbitRequest,
  extractSidFromHeaders,
  setSystemProxyExecutor,
} from "../src/main/qbit-http";

describe("main qbit-http direct transport", () => {
  let server: http.Server;
  let baseUrl = "";
  let receivedHeaders: http.IncomingHttpHeaders = {};
  let receivedBody = "";

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(Buffer.from(c)));
      req.on("end", () => {
        receivedHeaders = req.headers;
        receivedBody = Buffer.concat(chunks).toString("utf8");

        // Enforce strict qBittorrent-like CSRF Origin/Referer validation
        const expectedOrigin = `http://${req.headers.host}`;
        if (req.headers.origin !== expectedOrigin || req.headers.referer !== `${expectedOrigin}/`) {
          res.statusCode = 403;
          res.end("CSRF rejected");
          return;
        }

        if (req.url === "/qb/api/v2/auth/login" && req.method === "POST") {
          const params = new URLSearchParams(receivedBody);
          if (params.get("username") === "admin" && params.get("password") === "secret") {
            res.setHeader("Set-Cookie", "SID=lan-session-42; HttpOnly; Path=/");
            res.statusCode = 200;
            res.end("Ok.");
          } else {
            res.statusCode = 200;
            res.end("Fails.");
          }
          return;
        }

        if (req.url === "/qb/api/v2/app/version") {
          if (req.headers.cookie !== "SID=lan-session-42") {
            res.statusCode = 403;
            res.end("Forbidden");
            return;
          }
          res.statusCode = 200;
          res.end("v5.1.2");
          return;
        }

        if (req.url === "/qb/api/v2/torrents/add") {
          if (req.headers.cookie !== "SID=lan-session-42") {
            res.statusCode = 403;
            res.end("Forbidden");
            return;
          }
          res.statusCode = 200;
          res.end("Ok.");
          return;
        }

        res.statusCode = 404;
        res.end("Not found");
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}/qb`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    setSystemProxyExecutor(null);
    destroyKeepAliveAgents();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("sends matching Origin/Referer to pass qBittorrent CSRF protection and extracts SID cookie", async () => {
    const login = await executeQbitRequest({
      baseUrl,
      path: "/api/v2/auth/login",
      method: "POST",
      bypassProxy: true,
      allowInvalidCerts: false,
      form: { username: "admin", password: "secret" },
    });
    expect(login.status).toBe(200);
    expect(login.bodyText).toBe("Ok.");
    expect(login.sid).toBe("lan-session-42");

    const ver = await executeQbitRequest({
      baseUrl,
      path: "/api/v2/app/version",
      method: "GET",
      sid: login.sid,
      bypassProxy: true,
      allowInvalidCerts: false,
    });
    expect(ver.status).toBe(200);
    expect(ver.bodyText).toBe("v5.1.2");
  });

  it("uploads multipart .torrent files cleanly with SID cookie", async () => {
    const payload = buildMultipartPayload(
      { category: "Linux", stopped: "false" },
      [
        {
          fieldName: "torrents",
          fileName: "sample.torrent",
          mimeType: "application/x-bittorrent",
          bytes: new Uint8Array([100, 56, 58, 101]),
        },
      ],
    );
    const res = await executeQbitRequest({
      baseUrl,
      path: "/api/v2/torrents/add",
      method: "POST",
      sid: "lan-session-42",
      bypassProxy: true,
      allowInvalidCerts: false,
      contentType: payload.contentType,
      rawBody: payload.body,
    });
    expect(res.status).toBe(200);
    expect(receivedHeaders["content-type"]).toContain("multipart/form-data");
    expect(receivedBody).toContain('filename="sample.torrent"');
    expect(receivedBody).toContain("Linux");
  });

  it("parses URLs and classifies common network/TLS errors accurately", () => {
    expect(buildTargetUrl("https://nas.local/qb/", "/api/v2/app/version").toString()).toBe(
      "https://nas.local/qb/api/v2/app/version",
    );
    expect(extractSidFromHeaders(["foo=1", "SID=abc999; Path=/; HttpOnly"])).toBe("abc999");
    expect(
      classifyNodeError(Object.assign(new Error("refused"), { code: "ECONNREFUSED" })).code,
    ).toBe("ERR_CONN_REFUSED");
    expect(
      classifyNodeError(
        Object.assign(new Error("self signed"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" }),
      ).code,
    ).toBe("ERR_TLS_SELF_SIGNED");
  });

  it("routes requests through registered system-proxy executor only when bypassProxy is false", async () => {
    let proxyCalled = false;
    setSystemProxyExecutor(async (target) => {
      proxyCalled = true;
      return {
        status: 200,
        bodyBuffer: Buffer.from(`proxied:${target.pathname}`),
        bodyText: `proxied:${target.pathname}`,
      };
    });
    try {
      const proxied = await executeQbitRequest({
        baseUrl,
        path: "/api/v2/app/version",
        method: "GET",
        bypassProxy: false,
        allowInvalidCerts: false,
      });
      expect(proxyCalled).toBe(true);
      expect(proxied.bodyText).toBe("proxied:/qb/api/v2/app/version");

      proxyCalled = false;
      const direct = await executeQbitRequest({
        baseUrl,
        path: "/api/v2/app/version",
        method: "GET",
        sid: "lan-session-42",
        bypassProxy: true,
        allowInvalidCerts: false,
      });
      expect(proxyCalled).toBe(false);
      expect(direct.bodyText).toBe("v5.1.2");
    } finally {
      setSystemProxyExecutor(null);
    }
  });
});
