import { resolve } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { executeQbitRequest } from "./src/main/qbit-http";

function qbitDynamicProxyPlugin(): Plugin {
  return {
    name: "orbitdown-qbit-proxy",
    configureServer(server) {
      server.middlewares.use("/__qbit__", async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const targetBase = String(req.headers["x-qbit-target"] || "").trim();
          if (!targetBase) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ code: "ERR_INVALID_URL", detail: "Missing x-qbit-target" }));
            return;
          }
          const allowInvalidCerts = req.headers["x-qbit-insecure"] === "1";
          const bypassProxy = req.headers["x-qbit-bypass-proxy"] !== "0";
          const sid = String(req.headers["x-qbit-sid"] || "");
          const contentType = req.headers["content-type"]
            ? String(req.headers["content-type"])
            : undefined;

          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = chunks.length ? Buffer.concat(chunks) : undefined;
          const apiPath = req.url || "/";

          const result = await executeQbitRequest({
            baseUrl: targetBase,
            path: apiPath,
            method: (req.method || "GET") as "GET" | "POST",
            sid: sid || undefined,
            bypassProxy,
            allowInvalidCerts,
            contentType,
            rawBody,
          });

          res.statusCode = result.status;
          if (result.sid) res.setHeader("x-qbit-set-sid", result.sid);
          if (result.contentType) res.setHeader("Content-Type", result.contentType);
          res.end(result.bodyBuffer);
        } catch (err) {
          const e = err as { code?: string; message?: string };
          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              code: e.code || "ERR_NETWORK",
              detail: e.message || String(err),
            }),
          );
        }
      });
    },
  };
}

export default defineConfig({
  root: resolve(__dirname, "src/renderer"),
  resolve: {
    alias: {
      "@": resolve(__dirname, "src/renderer/src"),
      "@shared": resolve(__dirname, "../shared"),
    },
  },
  plugins: [react(), tailwindcss(), qbitDynamicProxyPlugin()],
  server: {
    fs: {
      allow: [resolve(__dirname, "..")],
    },
  },
});
