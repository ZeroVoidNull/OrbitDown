import * as React from "react";
import { useTranslation } from "react-i18next";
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

  return (
    <div className="flex-1 overflow-auto">
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr className="sticky top-0 z-10 h-[30px] border-b border-border bg-toolbar text-[11.5px] font-medium text-subtle-foreground">
            <th
              className="cursor-pointer px-2.5 text-left hover:text-foreground"
              onClick={() => toggleSort("name")}
            >
              {t("table.name")}
              {sortIndicator("name")}
            </th>
            <th
              className="w-[100px] cursor-pointer px-2.5 text-left hover:text-foreground"
              onClick={() => toggleSort("status")}
            >
              {t("table.status")}
              {sortIndicator("status")}
            </th>
            <th
              className="w-[118px] cursor-pointer px-2.5 text-left hover:text-foreground"
              onClick={() => toggleSort("progress")}
            >
              {t("table.progress")}
              {sortIndicator("progress")}
            </th>
            <th
              className="w-[82px] cursor-pointer px-2.5 text-right hover:text-foreground"
              onClick={() => toggleSort("size")}
            >
              {t("table.size")}
              {sortIndicator("size")}
            </th>
            <th
              className="w-[92px] cursor-pointer px-2.5 text-right hover:text-foreground"
              onClick={() => toggleSort("dlspeed")}
            >
              {t("table.downSpeed")}
              {sortIndicator("dlspeed")}
            </th>
            <th
              className="w-[94px] cursor-pointer px-2.5 text-right hover:text-foreground"
              onClick={() => toggleSort("eta")}
            >
              {t("table.eta")}
              {sortIndicator("eta")}
            </th>
          </tr>
        </thead>
        <tbody>
          {torrents.map((torrent) => {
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
                  <tr
                    onClick={() => {
                      setActiveHash(torrent.hash);
                      if (multiSelect) toggleHashSelected(torrent.hash);
                    }}
                    onContextMenu={() => setActiveHash(torrent.hash)}
                    className={cn(
                      "h-[38px] border-b border-border text-[12.5px] transition-colors",
                      isSelected ? "bg-selected" : "hover:bg-muted/65",
                    )}
                  >
                    <td className="truncate px-2.5">
                      <div className="flex min-w-0 items-center gap-2">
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
                    </td>

                    <td className="truncate px-2.5">
                      <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium", toneText)}>
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                        <span className="truncate">{t(st.labelKey)}</span>
                      </span>
                    </td>

                    <td className="px-2.5">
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
                    </td>

                    <td className="tabular truncate px-2.5 text-right text-muted-foreground">
                      {formatBytes(torrent.size)}
                    </td>

                    <td
                      className={cn(
                        "tabular truncate px-2.5 text-right",
                        torrent.dlspeed > 0 ? "font-medium text-tone-blue" : "text-subtle-foreground",
                      )}
                    >
                      {torrent.dlspeed > 0 ? formatSpeed(torrent.dlspeed) : "—"}
                    </td>

                    <td className="tabular truncate px-2.5 text-right text-[12px] text-muted-foreground">
                      {torrent.progress >= 1
                        ? t("table.ratioValue", { value: torrent.ratio.toFixed(2) })
                        : torrent.dlspeed > 0
                          ? formatDuration(torrent.eta)
                          : "—"}
                    </td>
                  </tr>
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
        </tbody>
      </table>
    </div>
  );
}
