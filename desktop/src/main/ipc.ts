import fs from "node:fs";
import https from "node:https";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, Notification, shell } from "electron";
import type {
  DesktopPrefs,
  IncomingIntakePayload,
  QbitIpcDownload,
  QbitIpcDownloadResult,
  QbitIpcRequest,
  QbitIpcResponse,
  QbitIpcUpload,
  SaveConnectionInput,
  ThemeMode,
  UpdateCheckResult,
} from "../shared/ipc";
import {
  clearConnectionProfile,
  listConnectionProfiles,
  readConnectionProfile,
  readDesktopPrefs,
  readSavedPassword,
  removeConnectionProfile,
  saveConnectionProfile,
  saveDesktopPrefs,
  setActiveConnectionProfile,
} from "./credentials";
import { buildMultipartPayload, classifyNodeError, executeQbitRequest } from "./qbit-http";

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split("-")[0]!.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split("-")[0]!.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function fetchLatestGithubRelease(currentVersion: string): Promise<UpdateCheckResult> {
  return new Promise((resolve) => {
    const req = https.request(
      "https://api.github.com/repos/ZeroVoidNull/OrbitDown/releases/latest",
      {
        method: "GET",
        timeout: 10000,
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `OrbitDown/${currentVersion}`,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          try {
            if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
              resolve({
                currentVersion,
                latestVersion: currentVersion,
                hasUpdate: false,
                releaseUrl: "https://github.com/ZeroVoidNull/OrbitDown/releases",
                error: `HTTP ${res.statusCode}`,
              });
              return;
            }
            const data = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              tag_name?: string;
              html_url?: string;
            };
            const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, "");
            const releaseUrl =
              data.html_url || "https://github.com/ZeroVoidNull/OrbitDown/releases";
            resolve({
              currentVersion,
              latestVersion,
              hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
              releaseUrl,
            });
          } catch (err) {
            resolve({
              currentVersion,
              latestVersion: currentVersion,
              hasUpdate: false,
              releaseUrl: "https://github.com/ZeroVoidNull/OrbitDown/releases",
              error: err instanceof Error ? err.message : String(err),
            });
          }
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseUrl: "https://github.com/ZeroVoidNull/OrbitDown/releases",
        error: "Timeout",
      });
    });
    req.on("error", (err) => {
      resolve({
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseUrl: "https://github.com/ZeroVoidNull/OrbitDown/releases",
        error: err.message,
      });
    });
    req.end();
  });
}

export interface RegisterIpcCallbacks {
  onThemeUpdated: (isDark: boolean) => void;
  onPrefsUpdated: (prefs: DesktopPrefs) => void;
  onTrayTooltipUpdated: (tooltip: string) => void;
  consumePendingIntake: () => IncomingIntakePayload | null;
}

export function registerIpcHandlers(callbacks: RegisterIpcCallbacks): void {
  ipcMain.handle("connection:read", () => readConnectionProfile());
  ipcMain.handle("connection:list", () => listConnectionProfiles());
  ipcMain.handle("connection:setActive", (_event, id: string) => setActiveConnectionProfile(id));
  ipcMain.handle("connection:remove", (_event, id: string) => removeConnectionProfile(id));

  ipcMain.handle("connection:readPassword", (_event, url: string, username: string) =>
    readSavedPassword(url, username),
  );

  ipcMain.handle("connection:save", (_event, input: SaveConnectionInput) =>
    saveConnectionProfile(input),
  );

  ipcMain.handle("connection:clear", (_event, url: string, username: string) => {
    clearConnectionProfile(url, username);
  });

  ipcMain.handle("qbit:request", async (_event, req: QbitIpcRequest): Promise<QbitIpcResponse> => {
    try {
      const res = await executeQbitRequest({
        baseUrl: req.baseUrl,
        path: req.path,
        method: req.method,
        sid: req.sid,
        bypassProxy: req.bypassProxy,
        allowInvalidCerts: req.allowInvalidCerts,
        form: req.form,
        timeoutMs: req.timeoutMs,
      });
      return {
        ok: true,
        status: res.status,
        bodyText: res.bodyText,
        sid: res.sid,
        contentType: res.contentType,
      };
    } catch (err) {
      const classified = classifyNodeError(err);
      return {
        ok: false,
        status: 0,
        bodyText: "",
        errorCode: classified.code,
        errorDetail: classified.message,
      };
    }
  });

  ipcMain.handle("qbit:upload", async (_event, req: QbitIpcUpload): Promise<QbitIpcResponse> => {
    try {
      const { contentType, body } = buildMultipartPayload(req.fields, req.files);
      const res = await executeQbitRequest({
        baseUrl: req.baseUrl,
        path: req.path,
        method: "POST",
        sid: req.sid,
        bypassProxy: req.bypassProxy,
        allowInvalidCerts: req.allowInvalidCerts,
        contentType,
        rawBody: body,
        timeoutMs: req.timeoutMs ?? 30000,
      });
      return {
        ok: true,
        status: res.status,
        bodyText: res.bodyText,
        sid: res.sid,
        contentType: res.contentType,
      };
    } catch (err) {
      const classified = classifyNodeError(err);
      return {
        ok: false,
        status: 0,
        bodyText: "",
        errorCode: classified.code,
        errorDetail: classified.message,
      };
    }
  });

  ipcMain.handle(
    "qbit:download",
    async (event, req: QbitIpcDownload): Promise<QbitIpcDownloadResult> => {
      try {
        const res = await executeQbitRequest({
          baseUrl: req.baseUrl,
          path: req.path,
          method: "GET",
          sid: req.sid,
          bypassProxy: req.bypassProxy,
          allowInvalidCerts: req.allowInvalidCerts,
          timeoutMs: 30000,
        });
        if (res.status < 200 || res.status >= 300) {
          return {
            ok: false,
            status: res.status,
            errorCode: "ERR_EXPORT_FAILED",
            errorDetail: `HTTP ${res.status}`,
          };
        }
        const win = BrowserWindow.fromWebContents(event.sender);
        const safeName = req.suggestedName.replace(/[\\/:*?"<>|]/g, "_");
        const saveOptions = {
          defaultPath: safeName,
          filters: [{ name: "Torrent Files", extensions: ["torrent"] }],
        };
        const result = win
          ? await dialog.showSaveDialog(win, saveOptions)
          : await dialog.showSaveDialog(saveOptions);
        if (result.canceled || !result.filePath) {
          return { ok: true, canceled: true };
        }
        fs.writeFileSync(result.filePath, res.bodyBuffer);
        return { ok: true, savedPath: result.filePath };
      } catch (err) {
        const classified = classifyNodeError(err);
        return {
          ok: false,
          errorCode: classified.code,
          errorDetail: classified.message,
        };
      }
    },
  );

  ipcMain.handle("theme:setMode", (_event, mode: ThemeMode) => {
    nativeTheme.themeSource = mode;
    callbacks.onThemeUpdated(nativeTheme.shouldUseDarkColors);
    return nativeTheme.shouldUseDarkColors;
  });

  ipcMain.handle("theme:getSystemDark", () => nativeTheme.shouldUseDarkColors);

  ipcMain.handle("desktop:getPrefs", () => readDesktopPrefs());
  ipcMain.handle("desktop:setPrefs", (_event, patch: Partial<DesktopPrefs>) => {
    const next = saveDesktopPrefs(patch);
    callbacks.onPrefsUpdated(next);
    return next;
  });

  ipcMain.handle("desktop:notify", (_event, title: string, body: string) => {
    if (!Notification.isSupported()) return;
    new Notification({ title, body }).show();
  });

  ipcMain.handle("desktop:updateTrayTooltip", (_event, tooltip: string) => {
    callbacks.onTrayTooltipUpdated(tooltip);
  });

  ipcMain.handle("desktop:checkUpdate", () => fetchLatestGithubRelease(app.getVersion()));

  ipcMain.handle("desktop:consumePendingIntake", () => callbacks.consumePendingIntake());

  ipcMain.handle("shell:openExternal", async (_event, targetUrl: string) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        await shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid URLs
    }
  });
}
