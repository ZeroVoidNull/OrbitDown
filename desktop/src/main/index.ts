import fs from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  screen,
  session,
  shell,
  Tray,
} from "electron";
import type { DesktopPrefs, IncomingIntakePayload, TrayCommandAction } from "../shared/ipc";
import { readDesktopPrefs, readWindowState, saveWindowState } from "./credentials";
import { registerIpcHandlers } from "./ipc";
import {
  classifyNodeError,
  destroyKeepAliveAgents,
  extractSidFromHeaders,
  QbitTransportError,
  setSystemProxyExecutor,
  type ExecuteRequestResult,
} from "./qbit-http";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let desktopPrefs: DesktopPrefs = { minimizeToTray: true, notifyOnComplete: true };
let pendingIntake: IncomingIntakePayload | null = null;

function mergePendingIntake(incoming: IncomingIntakePayload): void {
  const urls = [...(pendingIntake?.urls || []), ...(incoming.urls || [])].filter(Boolean);
  const files = [...(pendingIntake?.files || []), ...(incoming.files || [])];
  pendingIntake = {
    urls: urls.length ? [...new Set(urls)] : undefined,
    files: files.length ? files : undefined,
  };
}

function deliverIntake(incoming: IncomingIntakePayload): void {
  if (!incoming.urls?.length && !incoming.files?.length) return;
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    focusMainWindow();
    mainWindow.webContents.send("desktop:incomingIntake", incoming);
  } else {
    mergePendingIntake(incoming);
  }
}

function parseArgsToIntake(argv: string[]): IncomingIntakePayload | null {
  const urls: string[] = [];
  const files: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith("-")) continue;
    if (/^magnet:/i.test(arg)) {
      urls.push(arg);
    } else if (/\.torrent$/i.test(arg) && fs.existsSync(arg)) {
      try {
        const bytes = fs.readFileSync(arg);
        files.push({ name: path.basename(arg), bytes: new Uint8Array(bytes) });
      } catch {
        // ignore unreadable paths
      }
    }
  }
  if (!urls.length && !files.length) return null;
  return { urls: urls.length ? urls : undefined, files: files.length ? files : undefined };
}

function registerSystemProxyTransport(): void {
  const strictSession = session.fromPartition("orbitdown-proxy-strict");
  const insecureSession = session.fromPartition("orbitdown-proxy-insecure");
  insecureSession.setCertificateVerifyProc((_request, callback) => {
    callback(0);
  });

  setSystemProxyExecutor((target, options, headers, body, timeoutMs) => {
    return new Promise<ExecuteRequestResult>((resolve, reject) => {
      const ses = options.allowInvalidCerts ? insecureSession : strictSession;
      const req = net.request({
        method: options.method,
        url: target.toString(),
        session: ses,
        useSessionCookies: false,
      });

      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === "content-length") continue;
        req.setHeader(k, String(v));
      }

      const timer = setTimeout(() => {
        req.abort();
        reject(new QbitTransportError("ERR_TIMEOUT", `Request timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      req.on("response", (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          clearTimeout(timer);
          const bodyBuffer = Buffer.concat(chunks);
          const sid = extractSidFromHeaders(res.headers["set-cookie"]);
          const ctRaw = res.headers["content-type"];
          resolve({
            status: res.statusCode || 0,
            bodyBuffer,
            bodyText: bodyBuffer.toString("utf8"),
            sid: sid || undefined,
            contentType: Array.isArray(ctRaw) ? ctRaw[0] : ctRaw,
          });
        });
        res.on("error", (err) => {
          clearTimeout(timer);
          reject(classifyNodeError(err));
        });
      });

      req.on("error", (err) => {
        clearTimeout(timer);
        reject(classifyNodeError(err));
      });

      if (body && body.byteLength > 0) {
        req.write(body);
      }
      req.end();
    });
  });
}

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

function focusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendTrayAction(action: TrayCommandAction): void {
  if (action === "addTorrent") focusMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("desktop:trayAction", action);
  }
}

function resolveTrayIcon(): Electron.NativeImage {
  const candidates = [
    path.join(process.resourcesPath || "", "tray-icon.png"),
    path.join(__dirname, "../../../brand/app-icon-1024.png"),
    path.join(app.getAppPath(), "../brand/app-icon-1024.png"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) {
        const size = process.platform === "darwin" ? 18 : 24;
        return img.resize({ width: size, height: size });
      }
    }
  }
  return nativeImage.createEmpty();
}

function ensureTray(): void {
  if (tray) return;
  try {
    tray = new Tray(resolveTrayIcon());
    tray.setToolTip("OrbitDown");
    tray.on("click", () => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        focusMainWindow();
      }
    });
    const menu = Menu.buildFromTemplate([
      { label: "Open OrbitDown", click: () => focusMainWindow() },
      { label: "Add Torrent…", click: () => sendTrayAction("addTorrent") },
      { type: "separator" },
      { label: "Resume All", click: () => sendTrayAction("resumeAll") },
      { label: "Pause All", click: () => sendTrayAction("pauseAll") },
      { type: "separator" },
      {
        label: "Quit OrbitDown",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
  } catch {
    tray = null;
  }
}

function clampWindowPosition(
  x: number | undefined,
  y: number | undefined,
  width: number,
  height: number,
): { x?: number; y?: number } {
  if (x === undefined || y === undefined) return {};
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const b = d.workArea;
    return x + width > b.x + 60 && x < b.x + b.width - 60 && y + height > b.y + 60 && y < b.y + b.height - 60;
  });
  return visible ? { x, y } : {};
}

function createWindow(): void {
  const isDark = nativeTheme.shouldUseDarkColors;
  const isMac = process.platform === "darwin";
  const isWin = process.platform === "win32";
  const savedBounds = readWindowState();
  const pos = clampWindowPosition(savedBounds.x, savedBounds.y, savedBounds.width, savedBounds.height);

  mainWindow = new BrowserWindow({
    width: savedBounds.width,
    height: savedBounds.height,
    ...pos,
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

  if (savedBounds.maximized) {
    mainWindow.maximize();
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleBoundsSave = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const maximized = mainWindow.isMaximized();
      const b = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      saveWindowState({
        width: b.width,
        height: b.height,
        x: b.x,
        y: b.y,
        maximized,
      });
    }, 300);
  };

  mainWindow.on("resize", scheduleBoundsSave);
  mainWindow.on("move", scheduleBoundsSave);
  mainWindow.on("maximize", scheduleBoundsSave);
  mainWindow.on("unmaximize", scheduleBoundsSave);

  mainWindow.on("close", (event) => {
    scheduleBoundsSave();
    if (!isQuitting && desktopPrefs.minimizeToTray && tray) {
      event.preventDefault();
      mainWindow?.hide();
    }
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

// Single-instance lock so magnet: links & .torrent opens route into the active window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    focusMainWindow();
    const intake = parseArgsToIntake(argv);
    if (intake) deliverIntake(intake);
  });

  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (/^magnet:/i.test(url)) {
      deliverIntake({ urls: [url] });
    }
  });

  app.on("open-file", (event, filePath) => {
    event.preventDefault();
    const intake = parseArgsToIntake([filePath]);
    if (intake) deliverIntake(intake);
  });

  app.whenReady().then(() => {
    app.setName("OrbitDown");
    desktopPrefs = readDesktopPrefs();
    registerSystemProxyTransport();

    if (app.isPackaged) {
      app.setAsDefaultProtocolClient("magnet");
    }

    const initialIntake = parseArgsToIntake(process.argv.slice(1));
    if (initialIntake) mergePendingIntake(initialIntake);

    registerIpcHandlers({
      onThemeUpdated: (isDark) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          applyWindowChromeTheme(mainWindow, isDark);
        }
      },
      onPrefsUpdated: (prefs) => {
        desktopPrefs = prefs;
      },
      onTrayTooltipUpdated: (tooltip) => {
        if (tray && !tray.isDestroyed()) {
          tray.setToolTip(tooltip || "OrbitDown");
        }
      },
      consumePendingIntake: () => {
        const next = pendingIntake;
        pendingIntake = null;
        return next;
      },
    });

    nativeTheme.on("updated", () => {
      const isDark = nativeTheme.shouldUseDarkColors;
      if (mainWindow && !mainWindow.isDestroyed()) {
        applyWindowChromeTheme(mainWindow, isDark);
        mainWindow.webContents.send("theme:systemChanged", isDark);
      }
    });

    ensureTray();
    createWindow();

    app.on("activate", () => {
      focusMainWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    destroyKeepAliveAgents();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin" && (!desktopPrefs.minimizeToTray || !tray)) {
      app.quit();
    }
  });
}
