import * as React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Download, Pause, Play, Plus, Trash2 } from "lucide-react";
import { qbitApi } from "@/lib/qbit";
import type { Torrent } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { TorrentTable, type RowContextAction } from "@/components/TorrentTable";
import { InspectorPanel } from "@/components/InspectorPanel";
import {
  initialPromptState,
  TorrentActionDialogs,
  type PromptActionState,
} from "@/components/TorrentActionDialogs";

export function TasksView({ visible }: { visible: Torrent[] }) {
  const { t } = useTranslation();
  const {
    torrents,
    loading,
    syncError,
    filter,
    activeHash,
    multiSelect,
    selectedHashes,
    setMultiSelect,
    setSelectedHashes,
    resetFilters,
    syncNow,
  } = useTorrentsStore();
  const { setShowAddDialog, notify } = useUiStore();
  const [prompt, setPrompt] = React.useState<PromptActionState>(null);

  const activeTorrent = torrents[activeHash];
  const hasFilter = Boolean(
    filter.search || filter.status !== "all" || filter.category || filter.tag,
  );
  const allVisibleSelected =
    visible.length > 0 && visible.every((item) => selectedHashes.includes(item.hash));

  async function handleAction(action: RowContextAction, hashes: string[], primary?: Torrent) {
    if (!hashes.length) return;
    if (
      action === "delete" ||
      action === "limitDown" ||
      action === "limitUp" ||
      action === "location" ||
      action === "category" ||
      action === "tags" ||
      action === "rename"
    ) {
      setPrompt(initialPromptState(action, hashes, primary));
      return;
    }

    try {
      const joined = hashes.join("|");
      if (action === "start") {
        await qbitApi.startTorrents(hashes);
      } else if (action === "stop") {
        await qbitApi.stopTorrents(hashes);
      } else if (action === "forceStart") {
        await qbitApi.post("/api/v2/torrents/setForceStart", { hashes: joined, value: "true" });
      } else if (action === "recheck") {
        await qbitApi.post("/api/v2/torrents/recheck", { hashes: joined });
      } else if (action === "reannounce") {
        await qbitApi.post("/api/v2/torrents/reannounce", { hashes: joined });
      } else if (action === "queueTop") {
        await qbitApi.post("/api/v2/torrents/topPrio", { hashes: joined });
      } else if (action === "queueUp") {
        await qbitApi.post("/api/v2/torrents/increasePrio", { hashes: joined });
      } else if (action === "queueDown") {
        await qbitApi.post("/api/v2/torrents/decreasePrio", { hashes: joined });
      } else if (action === "queueBottom") {
        await qbitApi.post("/api/v2/torrents/bottomPrio", { hashes: joined });
      } else if (action === "toggleSeq") {
        await qbitApi.post("/api/v2/torrents/toggleSequentialDownload", { hashes: joined });
      } else if (action === "toggleFirstLast") {
        await qbitApi.post("/api/v2/torrents/toggleFirstLastPiecePrio", { hashes: joined });
      } else if (action === "export") {
        const exported = await qbitApi.exportTorrent(
          hashes[0]!,
          `${primary?.name || hashes[0]}.torrent`,
        );
        if (exported) notify(t("actions.exported"));
        return;
      }
      notify(t("actions.done"));
      await syncNow();
    } catch (err) {
      notify(translateError(err), "error");
    }
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        {/* Sync error inline strip */}
        {syncError && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-destructive/25 bg-destructive/10 px-3 py-1.5 text-[12px] text-destructive"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 truncate">{syncError}</span>
            <Button variant="outline" size="xs" onClick={() => void syncNow()}>
              {t("common.retry")}
            </Button>
          </div>
        )}

        {/* Multi-selection bar */}
        {multiSelect && (
          <div className="flex h-[34px] shrink-0 items-center gap-2 border-b border-selected-border bg-selected px-3 text-[12px]">
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                setSelectedHashes(allVisibleSelected ? [] : visible.map((x) => x.hash))
              }
            >
              {t("toolbar.selectAll")}
            </Button>
            <span className="font-medium text-foreground">
              {t("toolbar.selectedCount", { count: selectedHashes.length })}
            </span>
            <div className="flex-1" />
            <Button
              variant="ghost"
              size="xs"
              disabled={!selectedHashes.length}
              onClick={() => void handleAction("start", selectedHashes)}
            >
              <Play className="h-3 w-3" />
              {t("toolbar.resume")}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              disabled={!selectedHashes.length}
              onClick={() => void handleAction("stop", selectedHashes)}
            >
              <Pause className="h-3 w-3" />
              {t("toolbar.pause")}
            </Button>
            <Button
              variant="destructive-ghost"
              size="xs"
              disabled={!selectedHashes.length}
              onClick={() => void handleAction("delete", selectedHashes)}
            >
              <Trash2 className="h-3 w-3" />
              {t("common.delete")}
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setMultiSelect(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        )}

        {/* Table or empty state */}
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-[12.5px] text-subtle-foreground">
            {t("common.loading")}
          </div>
        ) : visible.length > 0 ? (
          <TorrentTable torrents={visible} onAction={handleAction} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <Download className="h-7 w-7 text-subtle-foreground/60" />
            <div className="text-[13.5px] font-medium text-foreground">
              {hasFilter ? t("table.emptyFiltered") : t("table.emptyTitle")}
            </div>
            <div className="text-[12px] text-muted-foreground">
              {hasFilter ? t("table.emptyFilteredHint") : t("table.emptyHint")}
            </div>
            <div className="mt-2">
              {hasFilter ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  {t("table.clearFilter")}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setShowAddDialog(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  {t("toolbar.addTorrent")}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <InspectorPanel torrent={activeTorrent} onAction={handleAction} />

      <TorrentActionDialogs state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
