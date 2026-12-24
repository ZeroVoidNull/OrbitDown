import * as React from "react";
import { useTranslation } from "react-i18next";
import { Power, RefreshCw, Trash2 } from "lucide-react";
import { formatBytes, formatDate, formatSpeed } from "@/lib/format";
import { qbitApi } from "@/lib/qbit";
import type { CategoryInfo, MainLogEntry, PeerLogEntry, ServerState } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/overlays";

export function ToolsView() {
  const { t, i18n } = useTranslation();
  const { notify } = useUiStore();
  const { syncNow } = useTorrentsStore();

  const [tab, setTab] = React.useState<"labels" | "logs" | "stats">("labels");
  const [categories, setCategories] = React.useState<Record<string, CategoryInfo>>({});
  const [tags, setTags] = React.useState<string[]>([]);
  const [catName, setCatName] = React.useState("");
  const [catPath, setCatPath] = React.useState("");
  const [newTags, setNewTags] = React.useState("");
  const [mainLogs, setMainLogs] = React.useState<MainLogEntry[]>([]);
  const [peerLogs, setPeerLogs] = React.useState<PeerLogEntry[]>([]);
  const [logMode, setLogMode] = React.useState<"main" | "peers">("main");
  const [logFilter, setLogFilter] = React.useState("");
  const [banInput, setBanInput] = React.useState("");
  const [transfer, setTransfer] = React.useState<Partial<ServerState>>({});
  const [buildInfo, setBuildInfo] = React.useState<Record<string, string | number>>({});
  const [version, setVersion] = React.useState("");
  const [confirm, setConfirm] = React.useState<
    null | { kind: "category" | "tag" | "shutdown"; target?: string }
  >(null);

  const load = React.useCallback(async () => {
    try {
      if (tab === "labels") {
        const [c, tg] = await Promise.all([
          qbitApi.get<Record<string, CategoryInfo>>("/api/v2/torrents/categories"),
          qbitApi.get<string[]>("/api/v2/torrents/tags"),
        ]);
        setCategories(c || {});
        setTags(Array.isArray(tg) ? tg : []);
      } else if (tab === "logs") {
        if (logMode === "main") {
          const rows = await qbitApi.get<MainLogEntry[]>(
            "/api/v2/log/main?normal=true&info=true&warning=true&critical=true&last_known_id=-1",
          );
          setMainLogs(Array.isArray(rows) ? rows.slice().reverse() : []);
        } else {
          const rows = await qbitApi.get<PeerLogEntry[]>("/api/v2/log/peers?last_known_id=-1");
          setPeerLogs(Array.isArray(rows) ? rows.slice().reverse() : []);
        }
      } else {
        const [tr, ver, bi] = await Promise.all([
          qbitApi.get<Partial<ServerState>>("/api/v2/transfer/info"),
          qbitApi.get<string>("/api/v2/app/version"),
          qbitApi.get<Record<string, string | number>>("/api/v2/app/buildInfo"),
        ]);
        setTransfer(tr || {});
        setVersion(ver || "");
        setBuildInfo(bi || {});
      }
    } catch (err) {
      notify(translateError(err), "error");
    }
  }, [tab, logMode, notify]);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h1 className="text-[15px] font-semibold">{t("tools.title")}</h1>
        <div className="flex items-center gap-2">
          <Tabs value={tab} onValueChange={(v) => setTab(v as "labels" | "logs" | "stats")}>
            <TabsList>
              <TabsTrigger value="labels">{t("tools.labelsTab")}</TabsTrigger>
              <TabsTrigger value="logs">{t("tools.logsTab")}</TabsTrigger>
              <TabsTrigger value="stats">{t("tools.statsTab")}</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant="ghost" size="icon" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {tab === "labels" && (
          <div className="mx-auto grid max-w-[920px] grid-cols-1 gap-6 md:grid-cols-2">
            <section className="space-y-3">
              <h2 className="text-[13px] font-semibold">{t("nav.categories")}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!catName.trim()) return;
                  await qbitApi.post("/api/v2/torrents/createCategory", {
                    category: catName.trim(),
                    savePath: catPath.trim(),
                  });
                  setCatName("");
                  setCatPath("");
                  await load();
                  await syncNow();
                }}
                className="space-y-2 rounded-md border border-border bg-sidebar p-3"
              >
                <Input
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={t("tools.newCategory")}
                />
                <Input
                  value={catPath}
                  onChange={(e) => setCatPath(e.target.value)}
                  placeholder={t("tools.savePath")}
                  className="font-mono text-[12px]"
                />
                <Button type="submit" size="sm" disabled={!catName.trim()}>
                  {t("tools.createCategory")}
                </Button>
              </form>
              <div className="divide-y divide-border rounded-md border border-border">
                {Object.entries(categories).map(([name, info]) => (
                  <div key={name} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium">{info.name || name}</div>
                      <div className="truncate font-mono text-[11px] text-subtle-foreground">
                        {info.savePath || t("common.default")}
                      </div>
                    </div>
                    <Button
                      variant="destructive-ghost"
                      size="icon"
                      onClick={() => setConfirm({ kind: "category", target: name })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-[13px] font-semibold">{t("nav.tags")}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newTags.trim()) return;
                  await qbitApi.post("/api/v2/torrents/createTags", { tags: newTags.trim() });
                  setNewTags("");
                  await load();
                  await syncNow();
                }}
                className="flex items-center gap-2 rounded-md border border-border bg-sidebar p-3"
              >
                <Input
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                  placeholder={t("tools.newTags")}
                />
                <Button type="submit" size="sm" disabled={!newTags.trim()}>
                  {t("tools.createTags")}
                </Button>
              </form>
              <div className="divide-y divide-border rounded-md border border-border">
                {tags.map((tag) => (
                  <div key={tag} className="flex items-center justify-between px-3 py-2">
                    <span className="text-[12.5px] font-medium">{tag}</span>
                    <Button
                      variant="destructive-ghost"
                      size="icon"
                      onClick={() => setConfirm({ kind: "tag", target: tag })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "logs" && (
          <div className="mx-auto max-w-[920px] space-y-3">
            <div className="flex items-center gap-2">
              <Button
                variant={logMode === "main" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setLogMode("main")}
              >
                {t("tools.mainLog")}
              </Button>
              <Button
                variant={logMode === "peers" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setLogMode("peers")}
              >
                {t("tools.peerLog")}
              </Button>
              <Input
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder={t("tools.filterLogs")}
                className="ml-auto max-w-[260px]"
              />
            </div>

            <div className="divide-y divide-border rounded-md border border-border font-mono text-[11.5px]">
              {logMode === "main"
                ? mainLogs
                    .filter((l) => l.message.toLowerCase().includes(logFilter.toLowerCase()))
                    .slice(0, 200)
                    .map((l) => (
                      <div key={l.id} className="flex gap-3 px-3 py-1.5">
                        <span className="shrink-0 text-subtle-foreground">
                          {formatDate(l.timestamp, i18n.language)}
                        </span>
                        <span data-selectable="true" className="break-all text-foreground">
                          {l.message}
                        </span>
                      </div>
                    ))
                : peerLogs
                    .filter((l) =>
                      `${l.ip} ${l.reason}`.toLowerCase().includes(logFilter.toLowerCase()),
                    )
                    .slice(0, 200)
                    .map((l) => (
                      <div key={l.id} className="flex gap-3 px-3 py-1.5">
                        <span className="shrink-0 text-subtle-foreground">
                          {formatDate(l.timestamp, i18n.language)}
                        </span>
                        <span className="shrink-0 font-semibold">{l.ip}</span>
                        <span className="text-muted-foreground">{l.reason}</span>
                      </div>
                    ))}
            </div>
          </div>
        )}

        {tab === "stats" && (
          <div className="mx-auto max-w-[780px] space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label={t("inspector.downSpeed")} value={formatSpeed(transfer.dl_info_speed)} />
              <StatTile label={t("inspector.upSpeed")} value={formatSpeed(transfer.up_info_speed)} />
              <StatTile label={t("inspector.downloaded")} value={formatBytes(transfer.dl_info_data)} />
              <StatTile label={t("inspector.uploaded")} value={formatBytes(transfer.up_info_data)} />
            </div>

            <div className="rounded-md border border-border p-4">
              <div className="mb-2 text-[12.5px] font-semibold">qBittorrent {version}</div>
              <dl className="grid grid-cols-2 gap-2 text-[12px]">
                {Object.entries(buildInfo).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-border py-1">
                    <dt className="text-subtle-foreground">{k}</dt>
                    <dd className="font-mono">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const peers = banInput
                  .trim()
                  .split(/\n+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .join("|");
                if (!peers) return;
                await qbitApi.post("/api/v2/transfer/banPeers", { peers });
                setBanInput("");
                notify(t("actions.done"));
              }}
              className="space-y-2 rounded-md border border-border p-4"
            >
              <div className="text-[12.5px] font-semibold">{t("tools.banPeers")}</div>
              <Textarea
                value={banInput}
                onChange={(e) => setBanInput(e.target.value)}
                placeholder={t("tools.banPlaceholder")}
                className="min-h-[68px] font-mono text-[11.5px]"
              />
              <Button type="submit" variant="outline" size="sm" disabled={!banInput.trim()}>
                {t("tools.banAction")}
              </Button>
            </form>

            <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 p-4">
              <div>
                <div className="text-[12.5px] font-semibold text-destructive">
                  {t("tools.shutdown")}
                </div>
                <div className="text-[11.5px] text-muted-foreground">
                  {t("tools.shutdownConfirm")}
                </div>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setConfirm({ kind: "shutdown" })}
              >
                <Power className="h-3.5 w-3.5" />
                {t("tools.shutdown")}
              </Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm?.kind === "category"
            ? t("tools.removeCategoryConfirm", { name: confirm.target || "" })
            : confirm?.kind === "tag"
              ? t("tools.removeTagConfirm", { name: confirm.target || "" })
              : t("tools.shutdown")
        }
        description={confirm?.kind === "shutdown" ? t("tools.shutdownConfirm") : undefined}
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={async () => {
          if (!confirm) return;
          if (confirm.kind === "category" && confirm.target) {
            await qbitApi.post("/api/v2/torrents/removeCategories", {
              categories: confirm.target,
            });
          } else if (confirm.kind === "tag" && confirm.target) {
            await qbitApi.post("/api/v2/torrents/deleteTags", { tags: confirm.target });
          } else if (confirm.kind === "shutdown") {
            await qbitApi.post("/api/v2/app/shutdown");
          }
          setConfirm(null);
          await load();
          await syncNow();
          notify(t("actions.done"));
        }}
      />
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-sidebar p-3">
      <div className="text-[11px] text-subtle-foreground">{label}</div>
      <div className="tabular mt-1 text-[14px] font-semibold text-foreground">{value}</div>
    </div>
  );
}
