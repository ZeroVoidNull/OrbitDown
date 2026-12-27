import * as React from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Eye, EyeOff, LogOut, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { canRetainSavedPassword, displayHostLabel, validateConnectionForm } from "@/lib/connection";
import { authenticateQbit, readSavedPassword } from "@/lib/qbit";
import type { ConnectionProfile } from "../../../shared/ipc";
import { useSessionStore } from "@/store/useSessionStore";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Checkbox } from "./ui/controls";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

export function ConnectionDialog() {
  const { t } = useTranslation();
  const { showConnectionDialog, setShowConnectionDialog, notify } = useUiStore();
  const { profile, profiles, login, removeProfile, logout, forgetCredentials } = useSessionStore();
  const { resetData, syncNow } = useTorrentsStore();

  const [editingId, setEditingId] = React.useState<string | undefined>(undefined);
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [bypassProxy, setBypassProxy] = React.useState(true);
  const [allowInvalidCerts, setAllowInvalidCerts] = React.useState(false);
  const [busyMode, setBusyMode] = React.useState<"test" | "save" | null>(null);
  const [error, setError] = React.useState("");
  const [testedVersion, setTestedVersion] = React.useState("");

  function loadIntoForm(target: ConnectionProfile | null) {
    setEditingId(target?.id || undefined);
    setName(target?.name || "");
    setUrl(target?.url || "");
    setUsername(target?.username || "");
    setPassword("");
    setBypassProxy(target?.bypassProxy ?? true);
    setAllowInvalidCerts(target?.allowInvalidCerts ?? false);
    setError("");
    setTestedVersion("");
  }

  React.useEffect(() => {
    if (showConnectionDialog) {
      loadIntoForm(profile);
    }
  }, [showConnectionDialog, profile]);

  const editingProfile =
    (editingId ? profiles.find((p) => p.id === editingId) : null) || null;
  const retainPassword = canRetainSavedPassword(editingProfile, url, username);

  async function runSubmit(mode: "test" | "save") {
    if (busyMode) return;
    const validationKey = validateConnectionForm(editingProfile, {
      url,
      username,
      password,
      bypassProxy,
      allowInvalidCerts,
    });
    if (validationKey) {
      setError(t(validationKey));
      setTestedVersion("");
      return;
    }

    setBusyMode(mode);
    setError("");
    setTestedVersion("");
    try {
      const effectivePassword =
        password || (retainPassword ? await readSavedPassword(url, username) : "");
      if (mode === "test") {
        const res = await authenticateQbit({
          url,
          username,
          password: effectivePassword,
          bypassProxy,
          allowInvalidCerts,
        });
        setTestedVersion(res.capabilities.version);
      } else {
        await login({
          id: editingId,
          name,
          url,
          username,
          password: effectivePassword,
          bypassProxy,
          allowInvalidCerts,
        });
        setShowConnectionDialog(false);
        resetData();
        await syncNow();
        notify(t("connection.saved"));
      }
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <Dialog
      open={showConnectionDialog}
      onOpenChange={(v) => !busyMode && setShowConnectionDialog(v)}
    >
      <DialogContent className="max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t("connection.manageServers")}</DialogTitle>
          <DialogDescription>{t("connection.subtitle")}</DialogDescription>
        </DialogHeader>

        {/* Saved server chips */}
        {profiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
            {profiles.map((srv) => {
              const selected = srv.id === editingId;
              return (
                <div
                  key={srv.id || `${srv.url}::${srv.username}`}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px]",
                    selected
                      ? "border-foreground/50 bg-accent font-medium text-foreground"
                      : "border-border bg-sidebar text-muted-foreground hover:text-foreground",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => loadIntoForm(srv)}
                    className="max-w-[160px] truncate cursor-pointer"
                  >
                    {srv.name || displayHostLabel(srv.url)}
                  </button>
                  {profiles.length > 1 && srv.id && (
                    <button
                      type="button"
                      title={t("common.remove")}
                      onClick={async () => {
                        await removeProfile(srv.id!);
                        if (editingId === srv.id) loadIntoForm(null);
                      }}
                      className="text-subtle-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={Boolean(busyMode)}
              onClick={() => loadIntoForm(null)}
            >
              <Plus className="h-3 w-3" />
              {t("connection.addServer")}
            </Button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSubmit("save");
          }}
          className="space-y-3"
        >
          <div>
            <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {t("connection.serverName")}
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("connection.serverNamePlaceholder")}
              disabled={Boolean(busyMode)}
            />
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {t("connection.serverUrl")}
            </label>
            <Input
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setTestedVersion("");
                setError("");
              }}
              placeholder={t("connection.serverPlaceholder")}
              className="font-mono text-[12px]"
              disabled={Boolean(busyMode)}
            />
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {t("connection.username")}
            </label>
            <Input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setTestedVersion("");
                setError("");
              }}
              disabled={Boolean(busyMode)}
            />
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {t("connection.password")}
            </label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setTestedVersion("");
                  setError("");
                }}
                placeholder={retainPassword ? t("connection.passwordRetained") : ""}
                className="pr-8"
                disabled={Boolean(busyMode)}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-subtle-foreground hover:text-foreground cursor-pointer"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border bg-sidebar p-3 text-[12px]">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
              <Checkbox
                checked={bypassProxy}
                onCheckedChange={(v) => setBypassProxy(Boolean(v))}
                disabled={Boolean(busyMode)}
              />
              <span>{t("connection.bypassProxy")}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
              <Checkbox
                checked={allowInvalidCerts}
                onCheckedChange={(v) => setAllowInvalidCerts(Boolean(v))}
                disabled={Boolean(busyMode)}
              />
              <span>{t("connection.allowInvalidCerts")}</span>
            </label>
          </div>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
              {error}
            </div>
          )}

          {testedVersion && (
            <div className="flex items-center gap-1.5 rounded-md border border-tone-green/30 bg-tone-green/10 px-3 py-2 text-[12px] text-tone-green">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{t("connection.testSuccess", { version: testedVersion })}</span>
            </div>
          )}

          <DialogFooter className="justify-between">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={Boolean(busyMode)}
                onClick={() => {
                  setShowConnectionDialog(false);
                  logout();
                  resetData();
                  notify(t("connection.signedOut"));
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                {t("connection.signOut")}
              </Button>
              <Button
                type="button"
                variant="destructive-ghost"
                size="icon"
                title={t("connection.clearCredentials")}
                disabled={Boolean(busyMode)}
                onClick={async () => {
                  setShowConnectionDialog(false);
                  await forgetCredentials();
                  resetData();
                  notify(t("connection.credentialsCleared"));
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(busyMode)}
                onClick={() => void runSubmit("test")}
              >
                {busyMode === "test" ? t("connection.testing") : t("connection.test")}
              </Button>
              <Button type="submit" disabled={Boolean(busyMode)}>
                {t("connection.save")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
