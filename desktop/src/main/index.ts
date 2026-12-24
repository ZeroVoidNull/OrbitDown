import path from "node:path";
import { app, BrowserWindow, nativeTheme, shell } from "electron";
import { registerIpcHandlers } from "./ipc";

let mainWindow: BrowserWindow | null = null;

function applyWindowChromeTheme(win: BrowserWindow, isDark: boolean): void {
  win.setBackgroundColor(isDark ? "#141518" : "#ffffff");
  if (process.platform === "win32" && typeof win.setTitleBarOverlay === "function") {
    win.setTitleBarOverlay({
      color: isDark ? "#17181c" : "#fbfbfc",
      symbolColor: isDark ? "#eceef2" : "#141518",
      height: 40,
    });
  }
}

function createWindow(): void {
  const isDark = nativeTheme.shouldUseDarkColors;
  const isMac = process.platform === "darwin";
  const isWin = process.platform === "win32";

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: "OrbitDown",
    backgroundColor: isDark ? "#141518" : "#ffffff",
    ...(isMac
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 14, y: 14 },
        }
      : isWin
        ? {
            titleBarStyle: "hidden" as const,
            titleBarOverlay: {
              color: isDark ? "#17181c" : "#fbfbfc",
              symbolColor: isDark ? "#eceef2" : "#141518",
              height: 40,
            },
          }
        : {}),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        void shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: "deny" };
  });

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  app.setName("OrbitDown");

  registerIpcHandlers((isDark) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      applyWindowChromeTheme(mainWindow, isDark);
    }
  });

  nativeTheme.on("updated", () => {
    const isDark = nativeTheme.shouldUseDarkColors;
    if (mainWindow && !mainWindow.isDestroyed()) {
      applyWindowChromeTheme(mainWindow, isDark);
      mainWindow.webContents.send("theme:systemChanged", isDark);
    }
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
