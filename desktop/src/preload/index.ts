import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopPrefs,
  IncomingIntakePayload,
  OrbitDownBridge,
  QbitIpcDownload,
  QbitIpcRequest,
  QbitIpcUpload,
  SaveConnectionInput,
  ThemeMode,
  TrayCommandAction,
} from "../shared/ipc";

const bridge: OrbitDownBridge = {
  platform: process.platform,
  connection: {
    read: () => ipcRenderer.invoke("connection:read"),
    list: () => ipcRenderer.invoke("connection:list"),
    setActive: (id: string) => ipcRenderer.invoke("connection:setActive", id),
    remove: (id: string) => ipcRenderer.invoke("connection:remove", id),
    readPassword: (url: string, username: string) =>
      ipcRenderer.invoke("connection:readPassword", url, username),
    save: (input: SaveConnectionInput) => ipcRenderer.invoke("connection:save", input),
    clear: (url: string, username: string) =>
      ipcRenderer.invoke("connection:clear", url, username),
  },
  qbit: {
    request: (req: QbitIpcRequest) => ipcRenderer.invoke("qbit:request", req),
    upload: (req: QbitIpcUpload) => ipcRenderer.invoke("qbit:upload", req),
    download: (req: QbitIpcDownload) => ipcRenderer.invoke("qbit:download", req),
  },
  theme: {
    setMode: (mode: ThemeMode) => ipcRenderer.invoke("theme:setMode", mode),
    getSystemDark: () => ipcRenderer.invoke("theme:getSystemDark"),
    onSystemDarkChanged: (cb: (isDark: boolean) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, isDark: boolean) => cb(isDark);
      ipcRenderer.on("theme:systemChanged", listener);
      return () => {
        ipcRenderer.removeListener("theme:systemChanged", listener);
      };
    },
  },
  desktop: {
    getPrefs: () => ipcRenderer.invoke("desktop:getPrefs"),
    setPrefs: (patch: Partial<DesktopPrefs>) => ipcRenderer.invoke("desktop:setPrefs", patch),
    notify: (title: string, body: string) => ipcRenderer.invoke("desktop:notify", title, body),
    updateTrayTooltip: (tooltip: string) =>
      ipcRenderer.invoke("desktop:updateTrayTooltip", tooltip),
    checkUpdate: () => ipcRenderer.invoke("desktop:checkUpdate"),
    consumePendingIntake: () => ipcRenderer.invoke("desktop:consumePendingIntake"),
    onTrayAction: (cb: (action: TrayCommandAction) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, action: TrayCommandAction) => cb(action);
      ipcRenderer.on("desktop:trayAction", listener);
      return () => {
        ipcRenderer.removeListener("desktop:trayAction", listener);
      };
    },
    onIncomingIntake: (cb: (payload: IncomingIntakePayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: IncomingIntakePayload) =>
        cb(payload);
      ipcRenderer.on("desktop:incomingIntake", listener);
      return () => {
        ipcRenderer.removeListener("desktop:incomingIntake", listener);
      };
    },
  },
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke("shell:openExternal", url),
  },
};

contextBridge.exposeInMainWorld("orbitdown", bridge);
