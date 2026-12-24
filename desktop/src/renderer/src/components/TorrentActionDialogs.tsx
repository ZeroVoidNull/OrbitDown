import * as React from "react";
import { useTranslation } from "react-i18next";
import { qbitApi } from "@/lib/qbit";
import type { Torrent } from "@/lib/types";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Checkbox } from "./ui/controls";
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/overlays";

export type PromptActionState =
  | null
  | { kind: "delete"; hashes: string[] }
  | { kind: "limitDown" | "limitUp"; hashes: string[]; initialKiB: string }
  | { kind: "location"; hashes: string[]; initial: string }
  | { kind: "category"; hashes: string[]; initial: string }
  | { kind: "tags"; hashes: string[] }
  | { kind: "rename"; hash: string; initial: string };

export function TorrentActionDialogs({
  state,
  onClose,
}: {
  state: PromptActionState;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { categories, syncNow } = useTorrentsStore();
  const { notify } = useUiStore();

  const [value, setValue] = React.useState("");
  const [deleteFiles, setDeleteFiles] = React.useState(false);
  const [tagMode, setTagMode] = React.useState<"add" | "remove">("add");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!state) return;
    setDeleteFiles(false);
    setTagMode("add");
    if (state.kind === "limitDown" || state.kind === "limitUp") setValue(state.initialKiB);
    else if (state.kind === "location") setValue(state.initial);
    else if (state.kind === "category") setValue(state.initial || "__none__");
    else if (state.kind === "rename") setValue(state.initial);
    else setValue("");
  }, [state]);

  if (!state) return null;

  if (state.kind === "delete") {
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => !open && !busy && onClose()}
        title={t("actions.deleteTitle", { count: state.hashes.length })}
        description={t("actions.deleteDesc")}
        confirmLabel={deleteFiles ? t("actions.deleteWithFiles") : t("actions.deleteOnly")}
        cancelLabel={t("common.cancel")}
        destructive
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await qbitApi.post("/api/v2/torrents/delete", {
              hashes: state.hashes.join("|"),
              deleteFiles: String(deleteFiles),
            });
            onClose();
            notify(t("actions.done"));
            await syncNow();
          } catch (err) {
            notify(translateError(err), "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-sidebar p-2.5 text-[12px]">
          <Checkbox
            checked={deleteFiles}
            onCheckedChange={(v) => setDeleteFiles(Boolean(v))}
            className="mt-0.5"
          />
          <span>
            <strong className="block font-medium text-foreground">{t("actions.deleteFiles")}</strong>
            <span className="text-[11px] text-subtle-foreground">{t("actions.deleteFilesWarn")}</span>
          </span>
        </label>
      </ConfirmDialog>
    );
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!state || busy) return;
    setBusy(true);
    try {
      if (state.kind === "limitDown" || state.kind === "limitUp") {
        const kib = Math.max(0, Number(value) || 0);
        const bytes = Math.round(kib * 1024);
        await qbitApi.post(
          state.kind === "limitDown"
            ? "/api/v2/torrents/setDownloadLimit"
            : "/api/v2/torrents/setUploadLimit",
          { hashes: state.hashes.join("|"), limit: String(bytes) },
        );
      } else if (state.kind === "location") {
        await qbitApi.post("/api/v2/torrents/setLocation", {
          hashes: state.hashes.join("|"),
          location: value.trim(),
        });
      } else if (state.kind === "category") {
        await qbitApi.post("/api/v2/torrents/setCategory", {
          hashes: state.hashes.join("|"),
          category: value === "__none__" ? "" : value,
        });
      } else if (state.kind === "tags") {
        await qbitApi.post(
          tagMode === "add" ? "/api/v2/torrents/addTags" : "/api/v2/torrents/removeTags",
          { hashes: state.hashes.join("|"), tags: value.trim() },
        );
      } else if (state.kind === "rename") {
        await qbitApi.post("/api/v2/torrents/rename", {
          hash: state.hash,
          name: value.trim(),
        });
      }
      onClose();
      notify(t("actions.done"));
      await syncNow();
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const title =
    state.kind === "limitDown"
      ? t("actions.limitDown")
      : state.kind === "limitUp"
        ? t("actions.limitUp")
        : state.kind === "location"
          ? t("actions.setLocation")
          : state.kind === "category"
            ? t("actions.setCategory")
            : state.kind === "tags"
              ? t("actions.editTags")
              : t("actions.rename");

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-[380px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => void submitForm(e)} className="space-y-3">
          {state.kind === "category" ? (
            <Select value={value} onValueChange={setValue} disabled={busy}>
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
          ) : (
            <>
              {state.kind === "tags" && (
                <Select
                  value={tagMode}
                  onValueChange={(v) => setTagMode(v as "add" | "remove")}
                  disabled={busy}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="add">{t("actions.tagsAdd")}</SelectItem>
                    <SelectItem value="remove">{t("actions.tagsRemove")}</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                type={state.kind === "limitDown" || state.kind === "limitUp" ? "number" : "text"}
                min={0}
                step="any"
                placeholder={
                  state.kind === "limitDown" || state.kind === "limitUp"
                    ? t("actions.limitHint")
                    : state.kind === "location"
                      ? t("actions.locationHint")
                      : state.kind === "tags"
                        ? t("actions.tagsHint")
                        : ""
                }
                disabled={busy}
                autoFocus
                required
              />
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("common.apply")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function initialPromptState(
  action: "delete" | "limitDown" | "limitUp" | "location" | "category" | "tags" | "rename",
  hashes: string[],
  primary?: Torrent,
): PromptActionState {
  if (action === "delete") return { kind: "delete", hashes };
  if (action === "limitDown") {
    const kib = primary?.dl_limit && primary.dl_limit > 0 ? String(Math.round(primary.dl_limit / 1024)) : "0";
    return { kind: "limitDown", hashes, initialKiB: kib };
  }
  if (action === "limitUp") {
    const kib = primary?.up_limit && primary.up_limit > 0 ? String(Math.round(primary.up_limit / 1024)) : "0";
    return { kind: "limitUp", hashes, initialKiB: kib };
  }
  if (action === "location") return { kind: "location", hashes, initial: primary?.save_path || "" };
  if (action === "category") return { kind: "category", hashes, initial: primary?.category || "" };
  if (action === "tags") return { kind: "tags", hashes };
  return { kind: "rename", hash: hashes[0] || "", initial: primary?.name || "" };
}
