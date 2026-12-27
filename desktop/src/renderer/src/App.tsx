import * as React from "react";
import { useTranslation } from "react-i18next";
import { Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatSpeed } from "@/lib/format";
import { inElectron, qbitApi } from "@/lib/qbit";
import { filterAndSortTorrents } from "@/lib/torrents";
import type { IncomingIntakePayload } from "../../shared/ipc";
import { useSessionStore } from "@/store/useSessionStore";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { BrandLogo } from "@/components/BrandLogo";
import { Titlebar } from "@/components/Titlebar";
import { Sidebar } from "@/components/Sidebar";
import { StatusBar } from "@/components/StatusBar";
import { AddTorrentDialog } from "@/components/AddTorrentDialog";
import { ConnectionDialog } from "@/components/ConnectionDialog";
import { LoginView } from "@/views/LoginView";
import { TasksView } from "@/views/TasksView";
import { SearchView } from "@/views/SearchView";
import { RssView } from "@/views/RssView";
import { ToolsView } from "@/views/ToolsView";
import { SettingsView } from "@/views/SettingsView";

function toFilesFromIntake(payload: IncomingIntakePayload): File[] {
  if (!payload.files?.length) return [];
  return payload.files.map((item) => {
    const bytes = item.bytes instanceof Uint8Array ? item.bytes : new Uint8Array(item.bytes);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new File([copy.buffer], item.name, { type: "application/x-bittorrent" });
  });
}

export function App() {
  const { t } = useTranslation();
  const { booting, authenticated, initialize, handleUnauthorized } = useSessionStore();
  const {
    torrents,
    serverState,
    filter,
    failures,
    syncNow,
    resetData,
    setDefaultSavePath,
    setMultiSelect,
  } = useTorrentsStore();
  const {
    page,
    setPage,
    setShowAddDialog,
    enqueueIntake,
    initTheme,
    initDesktopPrefs,
    toast,
    dismissToast,
    notify,
  } = useUiStore();
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const [draggingFiles, setDraggingFiles] = React.useState(false);

  // Boot theme, desktop prefs, and session
  React.useEffect(() => {
    let cleanupTheme: (() => void) | undefined;
    void initTheme().then((fn) => {
      cleanupTheme = fn;
    });
    void initDesktopPrefs();
    void initialize();

    const onUnauthorized = () => {
      resetData();
      handleUnauthorized();
    };
    window.addEventListener("orbitdown:unauthorized", onUnauthorized);
    return () => {
      cleanupTheme?.();
      window.removeEventListener("orbitdown:unauthorized", onUnauthorized);
    };
  }, []);

  // Poll maindata every 2s (exponential backoff on errors, slower when hidden)
  React.useEffect(() => {
    if (!authenticated) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const handleCompleted = (completed: Array<{ name: string }>) => {
      const prefs = useUiStore.getState().desktopPrefs;
      if (!prefs.notifyOnComplete) return;
      for (const item of completed.slice(0, 3)) {
        const title = t("notifications.downloadComplete");
        if (inElectron) {
          void window.orbitdown!.desktop.notify(title, item.name);
        } else {
          notify(`${title}: ${item.name}`);
        }
      }
    };

    void syncNow(handleCompleted);
    void qbitApi
      .get<{ save_path?: string }>("/api/v2/app/preferences")
      .then((p) => {
        if (!disposed && p?.save_path) setDefaultSavePath(p.save_path);
      })
      .catch(() => {});

    const schedule = () => {
      clearTimeout(timer);
      if (disposed) return;
      const delay = document.hidden
        ? 12000
        : Math.min(30000, 2000 * 2 ** Math.min(useTorrentsStore.getState().failures, 4));
      timer = setTimeout(async () => {
        await syncNow(handleCompleted);
        schedule();
      }, delay);
    };
    schedule();

    const onVis = () => {
      if (!document.hidden) void syncNow(handleCompleted);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [authenticated, t]);

  // Keep Electron system tray tooltip updated with live transfer speeds
  React.useEffect(() => {
    if (!inElectron) return;
    if (!authenticated) {
      void window.orbitdown!.desktop.updateTrayTooltip("OrbitDown");
      return;
    }
    const dl = formatSpeed(serverState.dl_info_speed);
    const up = formatSpeed(serverState.up_info_speed);
    void window.orbitdown!.desktop.updateTrayTooltip(`OrbitDown · ↓ ${dl} · ↑ ${up}`);
  }, [authenticated, serverState.dl_info_speed, serverState.up_info_speed]);

  // Listen to Electron tray menu actions & OS magnet: / .torrent intake
  React.useEffect(() => {
    if (!authenticated || !inElectron) return;

    const acceptIntake = (payload: IncomingIntakePayload | null) => {
      if (!payload) return;
      const files = toFilesFromIntake(payload);
      if (!payload.urls?.length && !files.length) return;
      enqueueIntake({ urls: payload.urls, files });
    };

    void window.orbitdown!.desktop.consumePendingIntake().then(acceptIntake);
    const offIntake = window.orbitdown!.desktop.onIncomingIntake(acceptIntake);
    const offTray = window.orbitdown!.desktop.onTrayAction((action) => {
      if (action === "addTorrent") {
        setShowAddDialog(true);
      } else if (action === "resumeAll") {
        void qbitApi
          .startTorrents([])
          .then(() => syncNow())
          .then(() => notify(t("actions.done")))
          .catch((err) => notify(translateError(err), "error"));
      } else if (action === "pauseAll") {
        void qbitApi
          .stopTorrents([])
          .then(() => syncNow())
          .then(() => notify(t("actions.done")))
          .catch((err) => notify(translateError(err), "error"));
      }
    });

    return () => {
      offIntake();
      offTray();
    };
  }, [authenticated, enqueueIntake, notify, setShowAddDialog, syncNow, t]);

  // Global window drag-and-drop for .torrent files
  React.useEffect(() => {
    if (!authenticated) return;
    let dragDepth = 0;

    const hasFileDrag = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes("Files");

    const onDragEnter = (e: DragEvent) => {
      if (!hasFileDrag(e)) return;
      e.preventDefault();
      dragDepth += 1;
      setDraggingFiles(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFileDrag(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFileDrag(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDraggingFiles(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFileDrag(e)) return;
      e.preventDefault();
      dragDepth = 0;
      setDraggingFiles(false);
      const dropped = Array.from(e.dataTransfer?.files || []).filter((f) =>
        f.name.toLowerCase().endsWith(".torrent"),
      );
      if (dropped.length > 0) {
        enqueueIntake({ files: dropped });
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [authenticated, enqueueIntake]);

  // Desktop keyboard shortcuts (Cmd/Ctrl+F, Cmd/Ctrl+N, Cmd/Ctrl+,, Escape)
  React.useEffect(() => {
    if (!authenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setPage("tasks");
        setTimeout(() => searchRef.current?.focus(), 0);
      } else if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setShowAddDialog(true);
      } else if (mod && e.key === ",") {
        e.preventDefault();
        setPage("settings");
      } else if (e.key === "Escape") {
        setMultiSelect(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authenticated, setPage, setShowAddDialog, setMultiSelect]);

  const visibleTorrents = React.useMemo(
    () => filterAndSortTorrents(Object.values(torrents), filter),
    [torrents, filter, failures],
  );

  if (booting) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-sidebar text-muted-foreground">
        <BrandLogo className="h-9 w-9 text-foreground" />
        <div className="text-[12.5px]">{t("app.connecting")}</div>
      </div>
    );
  }

  if (!authenticated) {
    return <LoginView />;
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-background">
      <Titlebar searchRef={searchRef} />

      <div className="flex min-h-0 flex-1">
        <Sidebar />
        {page === "tasks" && <TasksView visible={visibleTorrents} />}
        {page === "search" && <SearchView />}
        {page === "rss" && <RssView />}
        {page === "tools" && <ToolsView />}
        {page === "settings" && <SettingsView />}
      </div>

      <StatusBar visibleCount={visibleTorrents.length} />

      <AddTorrentDialog />
      <ConnectionDialog />

      {draggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-foreground/40 bg-card px-8 py-6 shadow-lg">
            <Upload className="h-6 w-6 text-foreground" />
            <div className="text-[13.5px] font-medium text-foreground">
              {t("addTorrent.dropPrompt")}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fixed bottom-10 right-4 z-50 flex items-center gap-2 rounded-md border px-3 py-2 text-[12.5px] shadow-lg",
            toast.tone === "error"
              ? "border-destructive/40 bg-destructive text-destructive-foreground"
              : "border-border bg-popover text-popover-foreground",
          )}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="rounded p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
