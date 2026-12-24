import { contextBridge, ipcRenderer } from "electron";
import type {
  OrbitDownBridge,
  QbitIpcDownload,
  QbitIpcRequest,
  QbitIpcUpload,
  SaveConnectionInput,
  ThemeMode,
} from "../shared/ipc";

const bridge: OrbitDownBridge = {
  platform: process.platform,
  connection: {
    read: () => ipcRenderer.invoke("connection:read"),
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
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke("shell:openExternal", url),
  },
};

contextBridge.exposeInMainWorld("orbitdown", bridge);
