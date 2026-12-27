import * as React from "react";
import { useTranslation } from "react-i18next";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes, formatDuration, formatPercent, formatSpeed } from "@/lib/format";
import { statusOf } from "@/lib/torrents";
import type { SortColumn, Torrent } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { Checkbox } from "./ui/controls";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "./ui/overlays";

export type RowContextAction =
  | "start"
  | "stop"
  | "forceStart"
  | "recheck"
  | "reannounce"
  | "queueTop"
  | "queueUp"
  | "queueDown"
  | "queueBottom"
  | "toggleSeq"
  | "toggleFirstLast"
  | "limitDown"
  | "limitUp"
  | "location"
  | "category"
  | "tags"
  | "rename"
  | "export"
  | "delete";

const ROW_HEIGHT = 38;

export function TorrentTable({
  torrents,
  onAction,
}: {
  torrents: Torrent[];
  onAction: (action: RowContextAction, hashes: string[], primary?: Torrent) => void;
}) {
  const { t } = useTranslation();
  const {
    filter,
    toggleSort,
    activeHash,
    setActiveHash,
    multiSelect,
    selectedHashes,
    toggleHashSelected,
  } = useTorrentsStore();

  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const virtualizer = useVirtualizer({
    count: torrents.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  function sortIndicator(col: SortColumn) {
    if (filter.sortBy !== col) return null;
    return filter.sortDir === "asc" ? (
      <ArrowUp className="ml-1 inline h-3 w-3" />
    ) : (
      <ArrowDown className="ml-1 inline h-3 w-3" />
    );
  }

  function resolveTargets(row: Torrent): string[] {
    if (multiSelect && selectedHashes.includes(row.hash)) {
      return selectedHashes;
    }
    return [row.hash];
  }

  const virtualRows = virtualizer.getVirtualItems();
  const totalHeight = virtualizer.getTotalSize();

  return (
    <div ref={scrollRef} className="flex-1 overflow-auto">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 flex h-[30px] items-center border-b border-border bg-toolbar text-[11.5px] font-medium text-subtle-foreground">
        <button
          type="button"
          onClick={() => toggleSort("name")}
          className="flex min-w-0 flex-1 cursor-pointer items-center px-2.5 text-left hover:text-foreground"
        >
          <span className="truncate">{t("table.name")}</span>
          {sortIndicator("name")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("status")}
          className="flex w-[100px] shrink-0 cursor-pointer items-center px-2.5 text-left hover:text-foreground"
        >
          <span className="truncate">{t("table.status")}</span>
          {sortIndicator("status")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("progress")}
          className="flex w-[118px] shrink-0 cursor-pointer items-center px-2.5 text-left hover:text-foreground"
        >
          <span className="truncate">{t("table.progress")}</span>
          {sortIndicator("progress")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("size")}
          className="flex w-[82px] shrink-0 cursor-pointer items-center justify-end px-2.5 text-right hover:text-foreground"
        >
          <span className="truncate">{t("table.size")}</span>
          {sortIndicator("size")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("dlspeed")}
          className="flex w-[92px] shrink-0 cursor-pointer items-center justify-end px-2.5 text-right hover:text-foreground"
        >
          <span className="truncate">{t("table.downSpeed")}</span>
          {sortIndicator("dlspeed")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("upspeed")}
          className="hidden w-[88px] shrink-0 cursor-pointer items-center justify-end px-2.5 text-right hover:text-foreground xl:flex"
        >
          <span className="truncate">{t("table.upSpeed")}</span>
          {sortIndicator("upspeed")}
        </button>
        <button
          type="button"
          onClick={() => toggleSort("eta")}
          className="flex w-[94px] shrink-0 cursor-pointer items-center justify-end px-2.5 text-right hover:text-foreground"
        >
          <span className="truncate">{t("table.eta")}</span>
          {sortIndicator("eta")}
        </button>
      </div>

      {/* Virtualized body */}
      <div className="relative w-full" style={{ height: `${totalHeight}px` }}>
        {virtualRows.map((virtualRow) => {
          const torrent = torrents[virtualRow.index]!;
          const st = statusOf(torrent.state);
          const isSelected = multiSelect
            ? selectedHashes.includes(torrent.hash)
            : activeHash === torrent.hash;
          const toneText =
            st.tone === "blue"
              ? "text-tone-blue"
              : st.tone === "green"
                ? "text-tone-green"
                : st.tone === "amber"
                  ? "text-tone-amber"
                  : st.tone === "red"
                    ? "text-tone-red"
                    : "text-subtle-foreground";
          const toneBar =
            st.tone === "blue"
              ? "bg-tone-blue"
              : st.tone === "green"
                ? "bg-tone-green"
                : st.tone === "amber"
                  ? "bg-tone-amber"
                  : st.tone === "red"
                    ? "bg-tone-red"
                    : "bg-subtle-foreground";
          const targets = resolveTargets(torrent);
          const singleTarget = targets.length === 1;

          return (
            <ContextMenu key={torrent.hash}>
              <ContextMenuTrigger asChild>
                <div
                  role="row"
                  onClick={() => {
                    setActiveHash(torrent.hash);
                    if (multiSelect) toggleHashSelected(torrent.hash);
                  }}
                  onContextMenu={() => setActiveHash(torrent.hash)}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: `${ROW_HEIGHT}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(
                    "flex items-center border-b border-border text-[12.5px] transition-colors select-none",
                    isSelected ? "bg-selected" : "hover:bg-muted/65",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2 px-2.5">
                    {multiSelect && (
                      <Checkbox
                        checked={selectedHashes.includes(torrent.hash)}
                        onClick={(e) => e.stopPropagation()}
                        onCheckedChange={() => toggleHashSelected(torrent.hash)}
                      />
                    )}
                    <span className="truncate font-medium text-foreground" title={torrent.name}>
                      {torrent.name}
                    </span>
                    {torrent.category && (
                      <span className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                        {torrent.category}
                      </span>
                    )}
                  </div>

                  <div className="w-[100px] shrink-0 truncate px-2.5">
                    <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium", toneText)}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                      <span className="truncate">{t(st.labelKey)}</span>
                    </span>
                  </div>

                  <div className="w-[118px] shrink-0 px-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-[4px] flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full transition-[width] duration-300", toneBar)}
                          style={{ width: formatPercent(torrent.progress) }}
                        />
                      </div>
                      <span className="tabular w-[38px] text-right text-[11.5px] text-muted-foreground">
                        {formatPercent(torrent.progress)}
                      </span>
                    </div>
                  </div>

                  <div className="tabular w-[82px] shrink-0 truncate px-2.5 text-right text-muted-foreground">
                    {formatBytes(torrent.size)}
                  </div>

                  <div
                    className={cn(
                      "tabular w-[92px] shrink-0 truncate px-2.5 text-right",
                      torrent.dlspeed > 0 ? "font-medium text-tone-blue" : "text-subtle-foreground",
                    )}
                  >
                    {torrent.dlspeed > 0 ? formatSpeed(torrent.dlspeed) : "—"}
                  </div>

                  <div
                    className={cn(
                      "tabular hidden w-[88px] shrink-0 truncate px-2.5 text-right xl:block",
                      torrent.upspeed > 0 ? "font-medium text-tone-green" : "text-subtle-foreground",
                    )}
                  >
                    {torrent.upspeed > 0 ? formatSpeed(torrent.upspeed) : "—"}
                  </div>

                  <div className="tabular w-[94px] shrink-0 truncate px-2.5 text-right text-[12px] text-muted-foreground">
                    {torrent.progress >= 1
                      ? t("table.ratioValue", { value: torrent.ratio.toFixed(2) })
                      : torrent.dlspeed > 0
                        ? formatDuration(torrent.eta)
                        : "—"}
                  </div>
                </div>
              </ContextMenuTrigger>

              <ContextMenuContent>
                <ContextMenuItem onSelect={() => onAction("start", targets, torrent)}>
                  {t("actions.resume")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("stop", targets, torrent)}>
                  {t("actions.pause")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("forceStart", targets, torrent)}>
                  {t("actions.forceStart")}
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => onAction("queueTop", targets, torrent)}>
                  {t("actions.queueTop")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("queueUp", targets, torrent)}>
                  {t("actions.queueUp")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("queueDown", targets, torrent)}>
                  {t("actions.queueDown")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("queueBottom", targets, torrent)}>
                  {t("actions.queueBottom")}
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => onAction("recheck", targets, torrent)}>
                  {t("actions.recheck")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("reannounce", targets, torrent)}>
                  {t("actions.reannounce")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("toggleSeq", targets, torrent)}>
                  {t("actions.toggleSeq")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("toggleFirstLast", targets, torrent)}>
                  {t("actions.toggleFirstLast")}
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => onAction("limitDown", targets, torrent)}>
                  {t("actions.limitDown")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("limitUp", targets, torrent)}>
                  {t("actions.limitUp")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("category", targets, torrent)}>
                  {t("actions.setCategory")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("tags", targets, torrent)}>
                  {t("actions.editTags")}
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => onAction("location", targets, torrent)}>
                  {t("actions.setLocation")}
                </ContextMenuItem>
                {singleTarget && (
                  <>
                    <ContextMenuItem onSelect={() => onAction("rename", targets, torrent)}>
                      {t("actions.rename")}
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => onAction("export", targets, torrent)}>
                      {t("actions.exportTorrent")}
                    </ContextMenuItem>
                  </>
                )}
                <ContextMenuSeparator />
                <ContextMenuItem destructive onSelect={() => onAction("delete", targets, torrent)}>
                  {t("actions.delete")}
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
      </div>
    </div>
  );
}
