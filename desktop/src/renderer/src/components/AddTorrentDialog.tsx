import * as React from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Upload } from "lucide-react";
import { qbitApi } from "@/lib/qbit";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "./ui/button";
import { Input, Textarea } from "./ui/input";
import { Switch } from "./ui/controls";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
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
} from "./ui/overlays";

export function AddTorrentDialog() {
  const { t } = useTranslation();
  const { showAddDialog, setShowAddDialog, pendingIntake, clearPendingIntake, notify } = useUiStore();
  const { categories, defaultSavePath, syncNow } = useTorrentsStore();

  const [tab, setTab] = React.useState<"links" | "files">("links");
  const [urls, setUrls] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [savePath, setSavePath] = React.useState("");
  const [category, setCategory] = React.useState("__none__");
  const [tags, setTags] = React.useState("");
  const [paused, setPaused] = React.useState(false);
  const [advanced, setAdvanced] = React.useState(false);
  const [rename, setRename] = React.useState("");
  const [layout, setLayout] = React.useState("default");
  const [sequential, setSequential] = React.useState(false);
  const [firstLast, setFirstLast] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (showAddDialog) {
      setSavePath(defaultSavePath);
      setError("");
    }
  }, [showAddDialog, defaultSavePath]);

  React.useEffect(() => {
    if (!showAddDialog || !pendingIntake) return;
    if (pendingIntake.files && pendingIntake.files.length > 0) {
      setTab("files");
      setFiles(pendingIntake.files);
    } else if (pendingIntake.urls && pendingIntake.urls.length > 0) {
      setTab("links");
      setUrls((prev) => {
        const merged = [prev.trim(), ...pendingIntake.urls!].filter(Boolean);
        return [...new Set(merged)].join("\n");
      });
    }
    clearPendingIntake();
  }, [showAddDialog, pendingIntake, clearPendingIntake]);

  const canSubmit =
    tab === "links" ? urls.trim().length > 0 : files.length > 0;

  function handleFilePick(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.name.toLowerCase().endsWith(".torrent"));
    setFiles(picked);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || busy) return;
    setBusy(true);
    setError("");
    try {
      const fields: Record<string, string> = {};
      if (savePath.trim()) fields.savepath = savePath.trim();
      if (category !== "__none__") fields.category = category;
      if (tags.trim()) fields.tags = tags.trim();
      if (paused) fields.stopped = "true";
      if (rename.trim()) fields.rename = rename.trim();
      if (layout !== "default") fields.contentLayout = layout;
      if (sequential) fields.sequentialDownload = "true";
      if (firstLast) fields.firstLastPiecePrio = "true";

      await qbitApi.addTorrents({
        urls: tab === "links" ? urls.trim() : undefined,
        files: tab === "files" ? files : undefined,
        fields,
      });

      setUrls("");
      setFiles([]);
      setRename("");
      setShowAddDialog(false);
      notify(t("addTorrent.added"));
      await syncNow();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={showAddDialog} onOpenChange={(v) => !busy && setShowAddDialog(v)}>
      <DialogContent className="max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{t("addTorrent.title")}</DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <Tabs value={tab} onValueChange={(v) => setTab(v as "links" | "files")}>
            <TabsList className="w-full">
              <TabsTrigger value="links" className="flex-1">
                {t("addTorrent.linksTab")}
              </TabsTrigger>
              <TabsTrigger value="files" className="flex-1">
                {t("addTorrent.filesTab")}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="links" className="mt-3">
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
                {t("addTorrent.linksLabel")}
              </label>
              <Textarea
                value={urls}
                onChange={(e) => setUrls(e.target.value)}
                placeholder={t("addTorrent.linksPlaceholder")}
                className="font-mono text-[11.5px]"
                disabled={busy}
                autoFocus
              />
            </TabsContent>

            <TabsContent value="files" className="mt-3">
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilePick(e.dataTransfer.files);
                }}
                className="flex min-h-[104px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-border-strong bg-muted/40 p-4 text-center hover:bg-muted/70"
              >
                <Upload className="h-5 w-5 text-muted-foreground" />
                <span className="text-[12.5px] font-medium text-foreground">
                  {files.length
                    ? t("addTorrent.filesSelected", { count: files.length })
                    : t("addTorrent.dropPrompt")}
                </span>
                {files.length > 0 && (
                  <span className="max-w-full truncate text-[11px] text-subtle-foreground">
                    {files.map((f) => f.name).join(", ")}
                  </span>
                )}
                <input
                  type="file"
                  accept=".torrent"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files)}
                />
              </label>
            </TabsContent>
          </Tabs>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
                {t("addTorrent.category")}
              </label>
              <Select value={category} onValueChange={setCategory} disabled={busy}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("common.uncategorized")}</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
                {t("addTorrent.tags")}
              </label>
              <Input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="tag1, tag2"
                disabled={busy}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {t("addTorrent.savePath")}
            </label>
            <Input
              value={savePath}
              onChange={(e) => setSavePath(e.target.value)}
              placeholder={t("addTorrent.savePathPlaceholder")}
              className="font-mono text-[12px]"
              disabled={busy}
            />
          </div>

          <div className="flex items-center justify-between py-0.5 text-[12.5px]">
            <span className="text-muted-foreground">{t("addTorrent.startPaused")}</span>
            <Switch checked={paused} onCheckedChange={setPaused} disabled={busy} />
          </div>

          <button
            type="button"
            onClick={() => setAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {advanced ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {t("addTorrent.advanced")}
          </button>

          {advanced && (
            <div className="space-y-2.5 rounded-md border border-border bg-sidebar p-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11.5px] text-muted-foreground">
                    {t("addTorrent.rename")}
                  </label>
                  <Input value={rename} onChange={(e) => setRename(e.target.value)} disabled={busy} />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] text-muted-foreground">
                    {t("addTorrent.contentLayout")}
                  </label>
                  <Select value={layout} onValueChange={setLayout} disabled={busy}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">{t("common.default")}</SelectItem>
                      <SelectItem value="Original">{t("addTorrent.layoutOriginal")}</SelectItem>
                      <SelectItem value="Subfolder">{t("addTorrent.layoutSubfolder")}</SelectItem>
                      <SelectItem value="NoSubfolder">{t("addTorrent.layoutNoSubfolder")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted-foreground">{t("addTorrent.sequential")}</span>
                <Switch checked={sequential} onCheckedChange={setSequential} disabled={busy} />
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted-foreground">{t("addTorrent.firstLast")}</span>
                <Switch checked={firstLast} onCheckedChange={setFirstLast} disabled={busy} />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
              {error}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setShowAddDialog(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit || busy}>
              {t("common.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
