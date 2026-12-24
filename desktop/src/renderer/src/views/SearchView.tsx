import * as React from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink, Plus, RefreshCw, Search, Square, Trash2 } from "lucide-react";
import { formatBytes } from "@/lib/format";
import { inElectron, qbitApi } from "@/lib/qbit";
import type { SearchJob, SearchPlugin, SearchResult } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/overlays";

export function SearchView() {
  const { t } = useTranslation();
  const { notify } = useUiStore();
  const { syncNow } = useTorrentsStore();

  const [tab, setTab] = React.useState<"search" | "plugins">("search");
  const [plugins, setPlugins] = React.useState<SearchPlugin[]>([]);
  const [jobs, setJobs] = React.useState<SearchJob[]>([]);
  const [jobId, setJobId] = React.useState<number | null>(null);
  const [results, setResults] = React.useState<SearchResult[]>([]);
  const [pattern, setPattern] = React.useState("");
  const [selection, setSelection] = React.useState("enabled");
  const [sources, setSources] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [uninstallTarget, setUninstallTarget] = React.useState<SearchPlugin | null>(null);

  const loadAll = React.useCallback(async () => {
    try {
      const [p, s] = await Promise.all([
        qbitApi.get<SearchPlugin[]>("/api/v2/search/plugins"),
        qbitApi.get<SearchJob[]>("/api/v2/search/status"),
      ]);
      setPlugins(Array.isArray(p) ? p : []);
      setJobs(Array.isArray(s) ? s : []);
      const activeId = jobId ?? (Array.isArray(s) && s[0] ? s[0].id : null);
      if (activeId !== null) {
        setJobId(activeId);
        const res = await qbitApi.get<{ results: SearchResult[] }>(
          `/api/v2/search/results?id=${activeId}&limit=80&offset=0`,
        );
        setResults(Array.isArray(res?.results) ? res.results : []);
      }
    } catch (err) {
      notify(translateError(err), "error");
    }
  }, [jobId, notify]);

  React.useEffect(() => {
    void loadAll();
  }, []);

  async function startSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!pattern.trim() || busy) return;
    setBusy(true);
    try {
      const started = await qbitApi.post<{ id: number }>("/api/v2/search/start", {
        pattern: pattern.trim(),
        plugins: selection,
        category: "all",
      });
      setJobId(started.id);
      const res = await qbitApi.get<{ results: SearchResult[] }>(
        `/api/v2/search/results?id=${started.id}&limit=80&offset=0`,
      );
      setResults(Array.isArray(res?.results) ? res.results : []);
      await loadAll();
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function stopSearch() {
    if (jobId === null) return;
    try {
      await qbitApi.post("/api/v2/search/stop", { id: String(jobId) });
      await loadAll();
    } catch (err) {
      notify(translateError(err), "error");
    }
  }

  async function addResult(r: SearchResult) {
    try {
      await qbitApi.addTorrents({ urls: r.fileUrl, fields: {} });
      notify(t("addTorrent.added"));
      await syncNow();
    } catch (err) {
      notify(translateError(err), "error");
    }
  }

  function openExternal(url: string) {
    if (inElectron) {
      void window.orbitdown!.shell.openExternal(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h1 className="text-[15px] font-semibold">{t("search.title")}</h1>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "search" | "plugins")}>
          <TabsList>
            <TabsTrigger value="search">{t("search.searchTab")}</TabsTrigger>
            <TabsTrigger value="plugins">
              {t("search.pluginsTab")} ({plugins.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {tab === "search" ? (
          <div className="mx-auto max-w-[920px] space-y-4">
            <form onSubmit={(e) => void startSearch(e)} className="flex items-center gap-2">
              <Input
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder={t("search.queryPlaceholder")}
                className="flex-1"
              />
              <div className="w-[180px]">
                <Select value={selection} onValueChange={setSelection}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="enabled">{t("search.allEnabled")}</SelectItem>
                    <SelectItem value="all">{t("search.allPlugins")}</SelectItem>
                    {plugins.map((p) => (
                      <SelectItem key={p.name} value={p.name}>
                        {p.fullName || p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" disabled={!pattern.trim() || !plugins.length || busy}>
                <Search className="h-3.5 w-3.5" />
                {t("search.start")}
              </Button>
              {jobs.some((j) => j.id === jobId && j.status === "Running") && (
                <Button type="button" variant="outline" onClick={() => void stopSearch()}>
                  <Square className="h-3 w-3" />
                  {t("search.stop")}
                </Button>
              )}
              <Button type="button" variant="ghost" size="icon" onClick={() => void loadAll()}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </form>

            {!plugins.length ? (
              <div className="rounded-md border border-border bg-sidebar p-6 text-center text-[12.5px] text-muted-foreground">
                {t("search.noPlugins")}
              </div>
            ) : !results.length ? (
              <div className="py-10 text-center text-[12.5px] text-subtle-foreground">
                {t("search.noResults")}
              </div>
            ) : (
              <div className="divide-y divide-border rounded-md border border-border">
                {results.map((r, i) => (
                  <div
                    key={`${r.fileUrl}-${i}`}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5 hover:bg-muted/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-foreground">
                        {r.fileName}
                      </div>
                      <div className="tabular mt-0.5 flex items-center gap-3 text-[11.5px] text-muted-foreground">
                        <span>{formatBytes(r.fileSize)}</span>
                        <span className="text-tone-green">
                          {t("search.seeders", { count: Math.max(0, r.nbSeeders) })}
                        </span>
                        <span>{t("search.leechers", { count: Math.max(0, r.nbLeechers) })}</span>
                        <span className="truncate text-subtle-foreground">{r.siteUrl}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {r.descrLink && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openExternal(r.descrLink)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button size="sm" onClick={() => void addResult(r)}>
                        <Plus className="h-3.5 w-3.5" />
                        {t("common.add")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-[780px] space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sources.trim()) return;
                setBusy(true);
                try {
                  await qbitApi.post("/api/v2/search/installPlugin", {
                    sources: sources.trim().split(/\n+/).join("|"),
                  });
                  setSources("");
                  await loadAll();
                  notify(t("actions.done"));
                } catch (err) {
                  notify(translateError(err), "error");
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-2 rounded-md border border-border bg-sidebar p-3.5"
            >
              <label className="block text-[12px] font-medium text-muted-foreground">
                {t("search.installLabel")}
              </label>
              <Textarea
                value={sources}
                onChange={(e) => setSources(e.target.value)}
                placeholder="https://example.org/plugin.py"
                className="min-h-[64px] font-mono text-[11.5px]"
              />
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={!sources.trim() || busy}>
                  {t("search.install")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    await qbitApi.post("/api/v2/search/updatePlugins");
                    await loadAll();
                    notify(t("actions.done"));
                  }}
                >
                  {t("search.updatePlugins")}
                </Button>
              </div>
            </form>

            <div className="divide-y divide-border rounded-md border border-border">
              {plugins.map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <div>
                    <div className="text-[13px] font-medium">{p.fullName || p.name}</div>
                    <div className="text-[11.5px] text-muted-foreground">
                      {p.enabled ? t("common.enabled") : t("common.disabled")} · v{p.version} ·{" "}
                      {p.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        await qbitApi.post("/api/v2/search/enablePlugin", {
                          names: p.name,
                          enable: String(!p.enabled),
                        });
                        await loadAll();
                      }}
                    >
                      {p.enabled ? t("common.disabled") : t("common.enabled")}
                    </Button>
                    <Button
                      variant="destructive-ghost"
                      size="icon"
                      onClick={() => setUninstallTarget(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(uninstallTarget)}
        onOpenChange={(open) => !open && setUninstallTarget(null)}
        title={t("search.uninstallConfirm", {
          name: uninstallTarget?.fullName || uninstallTarget?.name || "",
        })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={async () => {
          if (!uninstallTarget) return;
          await qbitApi.post("/api/v2/search/uninstallPlugin", { names: uninstallTarget.name });
          setUninstallTarget(null);
          await loadAll();
          notify(t("actions.done"));
        }}
      />
    </div>
  );
}
