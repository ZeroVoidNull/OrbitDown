import * as React from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Folder,
  Globe,
  Hash,
  Layers,
  PauseCircle,
  Plus,
  Search,
  Settings,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { displayHostLabel } from "@/lib/connection";
import { isDemoMode } from "@/lib/qbit";
import { statusOf } from "@/lib/torrents";
import type { StatusKey } from "@/lib/types";
import { useSessionStore } from "@/store/useSessionStore";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore, type WorkspacePage } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/overlays";

export function Sidebar() {
  const { t } = useTranslation();
  const { profile, profiles, capabilities, switchProfile } = useSessionStore();
  const {
    torrents,
    categories,
    tags,
    filter,
    syncError,
    setStatusFilter,
    setCategoryFilter,
    setTagFilter,
    resetData,
    syncNow,
  } = useTorrentsStore();
  const { page, setPage, sidebarOpen, setShowConnectionDialog, notify } = useUiStore();
  const [switching, setSwitching] = React.useState(false);

  if (!sidebarOpen) return null;

  const list = Object.values(torrents);
  const counts: Record<StatusKey, number> = {
    all: list.length,
    downloading: list.filter((x) => statusOf(x.state).key === "downloading").length,
    seeding: list.filter((x) => statusOf(x.state).key === "seeding").length,
    paused: list.filter((x) => statusOf(x.state).key === "paused").length,
    completed: list.filter((x) => x.progress >= 1).length,
    error: list.filter((x) => statusOf(x.state).key === "error").length,
  };

  const statusItems: Array<{ key: StatusKey; label: string; icon: React.ReactNode }> = [
    { key: "all", label: t("nav.all"), icon: <Layers className="h-3.5 w-3.5" /> },
    { key: "downloading", label: t("nav.downloading"), icon: <ArrowDownCircle className="h-3.5 w-3.5" /> },
    { key: "seeding", label: t("nav.seeding"), icon: <ArrowUpCircle className="h-3.5 w-3.5" /> },
    { key: "paused", label: t("nav.paused"), icon: <PauseCircle className="h-3.5 w-3.5" /> },
    { key: "completed", label: t("nav.completed"), icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    { key: "error", label: t("nav.error"), icon: <AlertCircle className="h-3.5 w-3.5" /> },
  ];

  const workspaceItems: Array<{ key: WorkspacePage; label: string; icon: React.ReactNode; shortcut?: string }> = [
    { key: "search", label: t("nav.search"), icon: <Search className="h-3.5 w-3.5" /> },
    { key: "rss", label: t("nav.rss"), icon: <Globe className="h-3.5 w-3.5" /> },
    { key: "tools", label: t("nav.tools"), icon: <Wrench className="h-3.5 w-3.5" /> },
    { key: "settings", label: t("nav.settings"), icon: <Settings className="h-3.5 w-3.5" />, shortcut: "⌘," },
  ];

  return (
    <aside className="flex w-[216px] shrink-0 flex-col border-r border-border bg-sidebar p-2">
      {/* Multi-server instance switcher */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={switching}
            className="mb-2 flex w-full items-center gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-left transition-colors hover:border-border-strong cursor-pointer"
          >
            <span
              className={cn(
                "h-2 w-2 shrink-0 rounded-full",
                syncError ? "bg-tone-red" : "bg-tone-green",
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12px] font-semibold text-foreground">
                  {profile?.name || (profile?.url ? displayHostLabel(profile.url) : "qBittorrent")}
                </span>
                {isDemoMode && (
                  <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {t("app.demoBadge")}
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] text-subtle-foreground">
                {capabilities?.version
                  ? t("app.version", { version: capabilities.version })
                  : t("app.lanDirect")}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-subtle-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[210px]">
          {profiles.map((srv) => {
            const isCurrent = srv.id === profile?.id;
            return (
              <DropdownMenuItem
                key={srv.id || `${srv.url}::${srv.username}`}
                onSelect={() => {
                  if (isCurrent || !srv.id) return;
                  setSwitching(true);
                  void switchProfile(srv.id)
                    .then(() => {
                      resetData();
                      return syncNow();
                    })
                    .catch((err) => notify(translateError(err), "error"))
                    .finally(() => setSwitching(false));
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium">
                    {srv.name || displayHostLabel(srv.url)}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-subtle-foreground">
                    {displayHostLabel(srv.url)}
                  </div>
                </div>
                {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />}
              </DropdownMenuItem>
            );
          })}
          {profiles.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => setShowConnectionDialog(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t("connection.manageServers")}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Scrollable filters */}
      <div className="flex-1 overflow-y-auto pr-0.5">
        <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
          {t("nav.transfers")}
        </div>
        <div className="flex flex-col gap-0.5">
          {statusItems.map((item) => {
            const active =
              page === "tasks" &&
              filter.status === item.key &&
              !filter.category &&
              !filter.tag;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setPage("tasks");
                  setStatusFilter(item.key);
                }}
                className={cn(
                  "flex h-[30px] w-full items-center gap-2 rounded-[5px] px-2 text-[12.5px] transition-colors cursor-pointer",
                  active
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                )}
              >
                <span className="shrink-0 opacity-80">{item.icon}</span>
                <span className="truncate">{item.label}</span>
                <span className="tabular ml-auto text-[11px] text-subtle-foreground">
                  {counts[item.key]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Categories */}
        <div className="mt-3 px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
          {t("nav.categories")}
        </div>
        {categories.length === 0 ? (
          <div className="px-2 py-1 text-[11.5px] text-subtle-foreground">
            {t("nav.noCategories")}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {categories.map((cat) => {
              const active = page === "tasks" && filter.category === cat;
              const cnt = list.filter((x) => x.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setPage("tasks");
                    setCategoryFilter(cat);
                  }}
                  className={cn(
                    "flex h-[28px] w-full items-center gap-2 rounded-[5px] px-2 text-[12px] transition-colors cursor-pointer",
                    active
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                  )}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{cat}</span>
                  <span className="tabular ml-auto text-[11px] text-subtle-foreground">{cnt}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Tags */}
        <div className="mt-3 px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
          {t("nav.tags")}
        </div>
        {tags.length === 0 ? (
          <div className="px-2 py-1 text-[11.5px] text-subtle-foreground">
            {t("nav.noTags")}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {tags.map((tag) => {
              const active = page === "tasks" && filter.tag === tag;
              const cnt = list.filter((x) =>
                (x.tags || "")
                  .split(",")
                  .map((s) => s.trim())
                  .includes(tag),
              ).length;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setPage("tasks");
                    setTagFilter(tag);
                  }}
                  className={cn(
                    "flex h-[28px] w-full items-center gap-2 rounded-[5px] px-2 text-[12px] transition-colors cursor-pointer",
                    active
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                  )}
                >
                  <Hash className="h-3 w-3 shrink-0 opacity-70" />
                  <span className="truncate">{tag}</span>
                  <span className="tabular ml-auto text-[11px] text-subtle-foreground">{cnt}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom workspace switcher */}
      <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
        {workspaceItems.map((item) => {
          const active = page === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setPage(item.key)}
              className={cn(
                "flex h-[30px] w-full items-center gap-2 rounded-[5px] px-2 text-[12.5px] transition-colors cursor-pointer",
                active
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
              )}
            >
              <span className="shrink-0 opacity-80">{item.icon}</span>
              <span className="truncate">{item.label}</span>
              {item.shortcut && (
                <kbd className="ml-auto rounded border border-border bg-background px-1 text-[10px] text-subtle-foreground">
                  {item.shortcut}
                </kbd>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
