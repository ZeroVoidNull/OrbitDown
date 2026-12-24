import * as React from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { qbitApi } from "@/lib/qbit";
import { filterAndSortTorrents } from "@/lib/torrents";
import { useSessionStore } from "@/store/useSessionStore";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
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

export function App() {
  const { t } = useTranslation();
  const { booting, authenticated, initialize, handleUnauthorized } = useSessionStore();
  const {
    torrents,
    filter,
    failures,
    syncNow,
    resetData,
    setDefaultSavePath,
    setMultiSelect,
  } = useTorrentsStore();
  const { page, setPage, setShowAddDialog, initTheme, toast, dismissToast } = useUiStore();
  const searchRef = React.useRef<HTMLInputElement | null>(null);

  // Boot theme and session
  React.useEffect(() => {
    let cleanupTheme: (() => void) | undefined;
    void initTheme().then((fn) => {
      cleanupTheme = fn;
    });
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

    void syncNow();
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
        await syncNow();
        schedule();
      }, delay);
    };
    schedule();

    const onVis = () => {
      if (!document.hidden) void syncNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [authenticated]);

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
    <div className="flex h-full flex-col overflow-hidden bg-background">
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
