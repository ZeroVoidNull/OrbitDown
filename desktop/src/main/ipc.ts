import fs from "node:fs";
import { BrowserWindow, dialog, ipcMain, nativeTheme, shell } from "electron";
import type {
  QbitIpcDownload,
  QbitIpcDownloadResult,
  QbitIpcRequest,
  QbitIpcResponse,
  QbitIpcUpload,
  SaveConnectionInput,
  ThemeMode,
} from "../shared/ipc";
import {
  clearConnectionProfile,
  readConnectionProfile,
  readSavedPassword,
  saveConnectionProfile,
} from "./credentials";
import { buildMultipartPayload, classifyNodeError, executeQbitRequest } from "./qbit-http";

export function registerIpcHandlers(
  onThemeUpdated: (isDark: boolean) => void,
): void {
  ipcMain.handle("connection:read", () => readConnectionProfile());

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
    onThemeUpdated(nativeTheme.shouldUseDarkColors);
    return nativeTheme.shouldUseDarkColors;
  });

  ipcMain.handle("theme:getSystemDark", () => nativeTheme.shouldUseDarkColors);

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
