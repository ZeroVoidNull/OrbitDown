import * as React from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Pause, Play, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes, formatDate, formatDuration, formatPercent, formatSpeed } from "@/lib/format";
import { qbitApi } from "@/lib/qbit";
import { statusOf } from "@/lib/torrents";
import type { Torrent, TorrentFile, TorrentPeer, TorrentProperties, Tracker } from "@/lib/types";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/overlays";
import type { RowContextAction } from "./TorrentTable";

interface PeersSyncResponse {
  peers?: Record<string, TorrentPeer>;
}

export function InspectorPanel({
  torrent,
  onAction,
}: {
  torrent: Torrent | undefined;
  onAction: (action: RowContextAction, hashes: string[], primary?: Torrent) => void;
}) {
  const { t, i18n } = useTranslation();
  const { inspectorOpen, notify } = useUiStore();
  const [tab, setTab] = React.useState<"overview" | "files" | "trackers" | "peers">("overview");
  const [propsData, setPropsData] = React.useState<TorrentProperties | null>(null);
  const [files, setFiles] = React.useState<TorrentFile[]>([]);
  const [trackers, setTrackers] = React.useState<Tracker[]>([]);
  const [peers, setPeers] = React.useState<TorrentPeer[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [newTrackerUrl, setNewTrackerUrl] = React.useState("");
  const [trackerBusy, setTrackerBusy] = React.useState(false);

  const hash = torrent?.hash || "";

  const fetchInspectorData = React.useCallback(
    async (targetHash: string, showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      const encoded = encodeURIComponent(targetHash);
      try {
        const [p, f, tr, peersRes] = await Promise.all([
          qbitApi.get<TorrentProperties>(`/api/v2/torrents/properties?hash=${encoded}`),
          qbitApi.get<TorrentFile[]>(`/api/v2/torrents/files?hash=${encoded}`),
          qbitApi.get<Tracker[]>(`/api/v2/torrents/trackers?hash=${encoded}`),
          qbitApi
            .get<PeersSyncResponse>(`/api/v2/sync/torrentPeers?hash=${encoded}&rid=0`)
            .catch(() => ({ peers: {} })),
        ]);
        setPropsData(p);
        setFiles(Array.isArray(f) ? f : []);
        setTrackers(Array.isArray(tr) ? tr : []);
        const peerList = Object.values<TorrentPeer>(peersRes?.peers || {}).sort(
          (a, b) => (b.dl_speed + b.up_speed) - (a.dl_speed + a.up_speed),
        );
        setPeers(peerList);
      } catch {
        // Keep inspector non-blocking on transient sync errors
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [],
  );

  // Initial fetch + live 2.5s auto-refresh while Inspector is open
  React.useEffect(() => {
    if (!inspectorOpen || !hash) return;
    let disposed = false;
    void fetchInspectorData(hash, true);
    const timer = setInterval(() => {
      if (!disposed && !document.hidden) {
        void fetchInspectorData(hash, false);
      }
    }, 2500);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [hash, inspectorOpen, fetchInspectorData]);

  if (!inspectorOpen) return null;

  if (!torrent) {
    return (
      <aside className="flex w-[320px] shrink-0 items-center justify-center border-l border-border bg-sidebar p-6 text-center text-[12px] text-subtle-foreground">
        {t("inspector.noSelection")}
      </aside>
    );
  }

  const st = statusOf(torrent.state);
  const isPaused = st.key === "paused";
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

  async function updatePriority(file: TorrentFile, nextValue: string) {
    const priority = Number(nextValue);
    try {
      await qbitApi.post("/api/v2/torrents/filePrio", {
        hash: torrent!.hash,
        id: String(file.index),
        priority: String(priority),
      });
      setFiles((prev) =>
        prev.map((item) => (item.index === file.index ? { ...item, priority } : item)),
      );
    } catch (err) {
      notify(translateError(err), "error");
    }
  }

  async function copyMagnet() {
    const xt =
      torrent!.hash.length === 64 ? `urn:btmh:1220${torrent!.hash}` : `urn:btih:${torrent!.hash}`;
    const magnet = `magnet:?xt=${xt}&dn=${encodeURIComponent(torrent!.name)}`;
    try {
      await navigator.clipboard.writeText(magnet);
      setCopied(true);
      notify(t("inspector.magnetCopied"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify(t("errors.ERR_UNKNOWN"), "error");
    }
  }

  async function handleAddTracker(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTrackerUrl.trim();
    if (!cleaned || trackerBusy) return;
    setTrackerBusy(true);
    try {
      await qbitApi.addTrackers(torrent!.hash, [cleaned]);
      setNewTrackerUrl("");
      notify(t("inspector.trackerAdded"));
      await fetchInspectorData(torrent!.hash, false);
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setTrackerBusy(false);
    }
  }

  async function handleRemoveTracker(url: string) {
    if (trackerBusy) return;
    setTrackerBusy(true);
    try {
      await qbitApi.removeTrackers(torrent!.hash, [url]);
      notify(t("inspector.trackerRemoved"));
      await fetchInspectorData(torrent!.hash, false);
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setTrackerBusy(false);
    }
  }

  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-border bg-sidebar">
      <div className="border-b border-border p-3.5">
        <div
          data-selectable="true"
          className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-foreground"
          title={torrent.name}
        >
          {torrent.name}
        </div>
        <div className={cn("mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium", toneText)}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          <span>
            {t(st.labelKey)} · {formatPercent(torrent.progress)}
          </span>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onAction(isPaused ? "start" : "stop", [torrent.hash], torrent)}
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {isPaused ? t("actions.resume") : t("actions.pause")}
          </Button>
          <Button
            variant="outline"
            size="icon"
            title={t("actions.recheck")}
            onClick={() => onAction("recheck", [torrent.hash], torrent)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            title={t("inspector.copyMagnet")}
            onClick={() => void copyMagnet()}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-tone-green" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
          <div className="flex-1" />
          <Button
            variant="destructive-ghost"
            size="icon"
            title={t("actions.delete")}
            onClick={() => onAction("delete", [torrent.hash], torrent)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border bg-toolbar px-2">
        {(
          [
            ["overview", t("inspector.overview")],
            ["files", `${t("inspector.files")} (${files.length})`],
            ["trackers", `${t("inspector.trackers")} (${trackers.length})`],
            ["peers", `${t("inspector.peersTab")} (${peers.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "-mb-px h-8 border-b-2 px-2 text-[11.5px] transition-colors cursor-pointer whitespace-nowrap",
              tab === key
                ? "border-foreground font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {loading && !propsData ? (
          <div className="py-8 text-center text-[12px] text-subtle-foreground">
            {t("common.loading")}
          </div>
        ) : tab === "overview" ? (
          <div className="space-y-3.5">
            <dl className="tabular space-y-2 text-[12px]">
              <KvRow label={t("inspector.size")} value={formatBytes(torrent.size)} />
              <KvRow label={t("inspector.downloaded")} value={formatBytes(torrent.downloaded)} />
              <KvRow label={t("inspector.uploaded")} value={formatBytes(torrent.uploaded)} />
              <KvRow
                label={t("inspector.downSpeed")}
                value={formatSpeed(torrent.dlspeed)}
                valueClass={torrent.dlspeed > 0 ? "text-tone-blue" : undefined}
              />
              <KvRow
                label={t("inspector.upSpeed")}
                value={formatSpeed(torrent.upspeed)}
                valueClass={torrent.upspeed > 0 ? "text-tone-green" : undefined}
              />
              <KvRow label={t("inspector.ratio")} value={torrent.ratio.toFixed(2)} />
              <KvRow
                label={t("inspector.eta")}
                value={torrent.progress >= 1 ? "—" : formatDuration(torrent.eta)}
              />
              <KvRow
                label={t("inspector.peers")}
                value={`${torrent.num_seeds} / ${torrent.num_leechs}`}
              />
              <KvRow label={t("inspector.category")} value={torrent.category || "—"} />
              <KvRow label={t("inspector.tags")} value={torrent.tags || "—"} />
              <KvRow label={t("inspector.addedOn")} value={formatDate(torrent.added_on, i18n.language)} />
              <KvRow
                label={t("inspector.completedOn")}
                value={formatDate(torrent.completion_on, i18n.language)}
              />
            </dl>

            <div className="border-t border-border pt-3">
              <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
                {t("inspector.savePath")}
              </div>
              <div
                data-selectable="true"
                className="break-all font-mono text-[11.5px] text-muted-foreground"
              >
                {propsData?.save_path || torrent.save_path || "—"}
              </div>
            </div>

            <div className="border-t border-border pt-3">
              <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
                {t("inspector.hash")}
              </div>
              <div
                data-selectable="true"
                className="break-all font-mono text-[11px] text-muted-foreground"
              >
                {torrent.hash}
              </div>
            </div>

            {propsData?.comment && (
              <div className="border-t border-border pt-3">
                <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
                  {t("inspector.comment")}
                </div>
                <div data-selectable="true" className="break-words text-[12px] text-muted-foreground">
                  {propsData.comment}
                </div>
              </div>
            )}
          </div>
        ) : tab === "files" ? (
          files.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-subtle-foreground">
              {t("inspector.noFiles")}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {files.map((file) => (
                <div key={file.index} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] text-foreground" title={file.name}>
                      {file.name}
                    </div>
                    <div className="tabular mt-0.5 text-[11px] text-subtle-foreground">
                      {formatBytes(file.size)} · {formatPercent(file.progress)}
                    </div>
                  </div>
                  <div className="w-[86px] shrink-0">
                    <Select
                      value={String(file.priority)}
                      onValueChange={(v) => void updatePriority(file, v)}
                    >
                      <SelectTrigger className="h-6 px-2 text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">{t("inspector.priority.skip")}</SelectItem>
                        <SelectItem value="1">{t("inspector.priority.normal")}</SelectItem>
                        <SelectItem value="6">{t("inspector.priority.high")}</SelectItem>
                        <SelectItem value="7">{t("inspector.priority.max")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : tab === "trackers" ? (
          <div className="space-y-3">
            <form onSubmit={(e) => void handleAddTracker(e)} className="flex items-center gap-1.5">
              <Input
                value={newTrackerUrl}
                onChange={(e) => setNewTrackerUrl(e.target.value)}
                placeholder={t("inspector.addTrackerPlaceholder")}
                className="h-7 flex-1 font-mono text-[11px]"
                disabled={trackerBusy}
              />
              <Button
                type="submit"
                variant="outline"
                size="xs"
                disabled={trackerBusy || !newTrackerUrl.trim()}
              >
                <Plus className="h-3 w-3" />
                {t("inspector.addTracker")}
              </Button>
            </form>

            {trackers.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-subtle-foreground">
                {t("inspector.noTrackers")}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {trackers.map((tr) => {
                  const removable = /^https?:|^udp:/i.test(tr.url);
                  return (
                    <div key={tr.url} className="py-2.5 text-[12px]">
                      <div className="flex items-start gap-1.5">
                        <div
                          data-selectable="true"
                          className="min-w-0 flex-1 break-all font-mono text-[11px] text-foreground"
                        >
                          {tr.url}
                        </div>
                        {removable && (
                          <button
                            type="button"
                            disabled={trackerBusy}
                            title={t("common.remove")}
                            onClick={() => void handleRemoveTracker(tr.url)}
                            className="shrink-0 rounded p-0.5 text-subtle-foreground hover:text-destructive cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span
                          className={cn(
                            tr.status === 2
                              ? "text-tone-green"
                              : tr.status === 4
                                ? "text-tone-red"
                                : "text-subtle-foreground",
                          )}
                        >
                          {tr.status === 2
                            ? t("inspector.trackerWorking")
                            : tr.status === 4
                              ? t("inspector.trackerError")
                              : t("inspector.trackerWaiting")}
                        </span>
                        <span className="tabular">
                          {t("inspector.peersCount", { count: Math.max(0, tr.num_peers || 0) })}
                        </span>
                      </div>
                      {tr.msg && (
                        <div className="mt-1 text-[11px] text-subtle-foreground">{tr.msg}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : peers.length === 0 ? (
          <div className="py-8 text-center text-[12px] text-subtle-foreground">
            {t("inspector.noPeers")}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {peers.map((peer) => (
              <div key={`${peer.ip}:${peer.port}`} className="py-2 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span data-selectable="true" className="truncate font-mono text-foreground">
                    {peer.ip}:{peer.port}
                  </span>
                  <span className="tabular shrink-0 text-muted-foreground">
                    {formatPercent(peer.progress)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-subtle-foreground">
                  <span className="truncate">{peer.client || "—"}</span>
                  <span className="tabular shrink-0">
                    {peer.dl_speed > 0 && (
                      <span className="text-tone-blue">↓ {formatSpeed(peer.dl_speed)}</span>
                    )}
                    {peer.dl_speed > 0 && peer.up_speed > 0 && " · "}
                    {peer.up_speed > 0 && (
                      <span className="text-tone-green">↑ {formatSpeed(peer.up_speed)}</span>
                    )}
                    {peer.dl_speed <= 0 && peer.up_speed <= 0 && (peer.flags || "—")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function KvRow({
  label,
  value,
  valueClass,
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-subtle-foreground">{label}</dt>
      <dd
        data-selectable="true"
        className={cn("truncate text-right font-medium text-foreground", valueClass)}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
