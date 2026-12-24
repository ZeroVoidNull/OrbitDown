import * as React from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck, Download, Plus, RefreshCw, Rss, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { qbitApi } from "@/lib/qbit";
import type { RssArticle, RssFeedData } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/dialog";

interface FlatFeed {
  path: string;
  name: string;
  data: RssFeedData;
}

function flattenFeeds(tree: Record<string, unknown>, prefix = ""): FlatFeed[] {
  const out: FlatFeed[] = [];
  for (const [key, val] of Object.entries(tree || {})) {
    if (!val || typeof val !== "object") continue;
    const path = prefix ? `${prefix}\\${key}` : key;
    if ("url" in val && typeof (val as RssFeedData).url === "string") {
      out.push({ path, name: key, data: val as RssFeedData });
    } else {
      out.push(...flattenFeeds(val as Record<string, unknown>, path));
    }
  }
  return out;
}

export function RssView() {
  const { t } = useTranslation();
  const { notify } = useUiStore();
  const { syncNow } = useTorrentsStore();

  const [feeds, setFeeds] = React.useState<FlatFeed[]>([]);
  const [selectedPath, setSelectedPath] = React.useState("");
  const [newUrl, setNewUrl] = React.useState("");
  const [newPath, setNewPath] = React.useState("");
  const [removeTarget, setRemoveTarget] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const tree = await qbitApi.get<Record<string, unknown>>("/api/v2/rss/items?withData=true");
      const flat = flattenFeeds(tree);
      setFeeds(flat);
      if (flat.length && !flat.some((f) => f.path === selectedPath)) {
        setSelectedPath(flat[0]!.path);
      }
    } catch (err) {
      notify(translateError(err), "error");
    }
  }, [notify, selectedPath]);

  React.useEffect(() => {
    void load();
  }, []);

  const current = feeds.find((f) => f.path === selectedPath);
  const articles: RssArticle[] = current?.data.articles || [];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h1 className="text-[15px] font-semibold">{t("rss.title")}</h1>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          {t("common.refresh")}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left feeds list */}
        <aside className="flex w-[240px] shrink-0 flex-col border-r border-border bg-sidebar p-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newUrl.trim() || !newPath.trim() || busy) return;
              setBusy(true);
              try {
                await qbitApi.post("/api/v2/rss/addFeed", {
                  url: newUrl.trim(),
                  path: newPath.trim(),
                });
                setNewUrl("");
                setNewPath("");
                await load();
                notify(t("actions.done"));
              } catch (err) {
                notify(translateError(err), "error");
              } finally {
                setBusy(false);
              }
            }}
            className="mb-3 space-y-2 border-b border-border pb-3"
          >
            <Input
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder={t("rss.feedPath")}
              className="h-7 text-[12px]"
            />
            <Input
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder={t("rss.feedUrl")}
              className="h-7 font-mono text-[11.5px]"
            />
            <Button type="submit" size="sm" className="w-full" disabled={busy || !newUrl.trim() || !newPath.trim()}>
              <Plus className="h-3.5 w-3.5" />
              {t("rss.addFeed")}
            </Button>
          </form>

          <div className="flex-1 space-y-0.5 overflow-y-auto">
            {feeds.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-subtle-foreground">
                {t("rss.noFeeds")}
              </div>
            ) : (
              feeds.map((feed) => (
                <button
                  key={feed.path}
                  type="button"
                  onClick={() => setSelectedPath(feed.path)}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-[5px] px-2 text-left text-[12.5px] cursor-pointer",
                    selectedPath === feed.path
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                  )}
                >
                  <Rss className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{feed.name}</span>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Right articles */}
        <div className="flex-1 overflow-y-auto p-5">
          {!current ? (
            <div className="py-12 text-center text-[12.5px] text-subtle-foreground">
              {t("rss.noFeeds")}
            </div>
          ) : (
            <div className="mx-auto max-w-[820px] space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold">{current.name}</div>
                  <div className="truncate font-mono text-[11.5px] text-subtle-foreground">
                    {current.data.url}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await qbitApi.post("/api/v2/rss/refreshItem", { itemPath: current.path });
                      await load();
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t("common.refresh")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await qbitApi.post("/api/v2/rss/markAsRead", { itemPath: current.path });
                      await load();
                    }}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    {t("rss.markAllRead")}
                  </Button>
                  <Button
                    variant="destructive-ghost"
                    size="icon"
                    onClick={() => setRemoveTarget(current.path)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {articles.length === 0 ? (
                <div className="py-10 text-center text-[12.5px] text-subtle-foreground">
                  {t("rss.noArticles")}
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {articles.map((art) => (
                    <div
                      key={art.id}
                      className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={cn(
                            "truncate text-[13px]",
                            art.isRead ? "text-muted-foreground" : "font-medium text-foreground",
                          )}
                        >
                          {art.title}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-subtle-foreground">
                          {[art.date, art.author].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      {art.torrentURL && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            try {
                              await qbitApi.addTorrents({ urls: art.torrentURL, fields: {} });
                              notify(t("addTorrent.added"));
                              await syncNow();
                            } catch (err) {
                              notify(translateError(err), "error");
                            }
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          {t("rss.download")}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget("")}
        title={t("rss.removeConfirm", { name: removeTarget })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={async () => {
          await qbitApi.post("/api/v2/rss/removeItem", { path: removeTarget });
          setRemoveTarget("");
          await load();
          notify(t("actions.done"));
        }}
      />
    </div>
  );
}
