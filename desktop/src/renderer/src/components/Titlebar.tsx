import * as React from "react";
import { useTranslation } from "react-i18next";
import {
  CheckSquare,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "./ui/button";
import { inElectron, qbitApi } from "@/lib/qbit";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";

export function Titlebar({ searchRef }: { searchRef: React.RefObject<HTMLInputElement | null> }) {
  const { t } = useTranslation();
  const {
    page,
    sidebarOpen,
    inspectorOpen,
    toggleSidebar,
    toggleInspector,
    setShowAddDialog,
    notify,
  } = useUiStore();
  const {
    filter,
    setSearch,
    activeHash,
    multiSelect,
    selectedHashes,
    setMultiSelect,
    refreshing,
    syncNow,
  } = useTorrentsStore();

  const [busy, setBusy] = React.useState(false);
  const isMacElectron = inElectron && window.orbitdown?.platform === "darwin";
  const isWinElectron = inElectron && window.orbitdown?.platform === "win32";

  const targetHashes = multiSelect
    ? selectedHashes
    : activeHash
      ? [activeHash]
      : [];

  async function runQuickAction(action: "start" | "stop") {
    if (!targetHashes.length || busy) return;
    setBusy(true);
    try {
      if (action === "start") await qbitApi.startTorrents(targetHashes);
      else await qbitApi.stopTorrents(targetHashes);
      await syncNow();
      notify(t("actions.done"));
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <header
      className="app-drag flex h-[42px] shrink-0 items-center gap-1.5 border-b border-border bg-toolbar px-2.5"
      style={{
        paddingLeft: isMacElectron ? 78 : 10,
        paddingRight: isWinElectron ? 142 : 10,
      }}
    >
      <div className="app-no-drag flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          title={t("toolbar.toggleSidebar")}
          aria-label={t("toolbar.toggleSidebar")}
          aria-pressed={sidebarOpen}
          onClick={toggleSidebar}
        >
          <PanelLeft className="h-4 w-4" />
        </Button>

        {page === "tasks" && (
          <>
            <div className="mx-1 h-4 w-px bg-border" />
            <Button size="sm" onClick={() => setShowAddDialog(true)}>
              <Plus className="h-3.5 w-3.5" />
              {t("toolbar.addTorrent")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!targetHashes.length || busy}
              onClick={() => void runQuickAction("start")}
            >
              <Play className="h-3.5 w-3.5" />
              {t("toolbar.resume")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!targetHashes.length || busy}
              onClick={() => void runQuickAction("stop")}
            >
              <Pause className="h-3.5 w-3.5" />
              {t("toolbar.pause")}
            </Button>
            <Button
              variant={multiSelect ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setMultiSelect(!multiSelect)}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {multiSelect ? t("toolbar.cancelSelect") : t("toolbar.select")}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={refreshing}
              title={t("common.refresh")}
              aria-label={t("common.refresh")}
              onClick={() => void syncNow()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </Button>
          </>
        )}
      </div>

      <div className="flex-1" />

      {page === "tasks" && (
        <div className="app-no-drag flex items-center gap-1.5">
          <div className="relative flex h-7 w-[220px] items-center rounded-md border border-input bg-background px-2 text-subtle-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
            <Search className="mr-1.5 h-3.5 w-3.5 shrink-0" />
            <input
              ref={searchRef}
              value={filter.search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("toolbar.filterPlaceholder")}
              className="w-full bg-transparent text-[12px] text-foreground outline-none placeholder:text-subtle-foreground"
            />
            {filter.search ? (
              <button
                type="button"
                className="ml-1 rounded p-0.5 text-subtle-foreground hover:text-foreground cursor-pointer"
                onClick={() => setSearch("")}
                aria-label={t("common.close")}
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <kbd className="ml-1 rounded border border-border bg-muted px-1 text-[10px] text-subtle-foreground">
                ⌘F
              </kbd>
            )}
          </div>
          <Button
            variant={inspectorOpen ? "secondary" : "ghost"}
            size="icon"
            title={t("toolbar.toggleInspector")}
            aria-label={t("toolbar.toggleInspector")}
            aria-pressed={inspectorOpen}
            onClick={toggleInspector}
          >
            <PanelRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </header>
  );
}
