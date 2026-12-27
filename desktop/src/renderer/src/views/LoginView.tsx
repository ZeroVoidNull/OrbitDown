import * as React from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Eye, EyeOff, Globe, Moon, Sun } from "lucide-react";
import { canRetainSavedPassword, displayHostLabel, validateConnectionForm } from "@/lib/connection";
import { authenticateQbit, inElectron, readSavedPassword } from "@/lib/qbit";
import type { ConnectionProfile } from "../../../shared/ipc";
import { useSessionStore } from "@/store/useSessionStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";

export function LoginView() {
  const { t, i18n } = useTranslation();
  const { profile, profiles, authError, login } = useSessionStore();
  const { resolvedDark, setThemeMode, setLanguage } = useUiStore();

  const [selectedProfile, setSelectedProfile] = React.useState<ConnectionProfile | null>(profile);
  const [url, setUrl] = React.useState(profile?.url || "");
  const [username, setUsername] = React.useState(profile?.username || "");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [bypassProxy, setBypassProxy] = React.useState(profile?.bypassProxy ?? true);
  const [allowInvalidCerts, setAllowInvalidCerts] = React.useState(
    profile?.allowInvalidCerts ?? false,
  );
  const [busyMode, setBusyMode] = React.useState<"test" | "connect" | null>(null);
  const [error, setError] = React.useState(
    authError === "SESSION_EXPIRED" ? t("connection.sessionExpired") : authError,
  );
  const [testedVersion, setTestedVersion] = React.useState("");

  React.useEffect(() => {
    if (profile?.url && !url) {
      setSelectedProfile(profile);
      setUrl(profile.url);
    }
    if (profile?.username && !username) setUsername(profile.username);
  }, [profile]);

  const retainPassword = canRetainSavedPassword(selectedProfile, url, username);

  function pickSavedProfile(p: ConnectionProfile) {
    setSelectedProfile(p);
    setUrl(p.url);
    setUsername(p.username);
    setPassword("");
    setBypassProxy(p.bypassProxy);
    setAllowInvalidCerts(p.allowInvalidCerts);
    setError("");
    setTestedVersion("");
  }

  async function run(mode: "test" | "connect") {
    if (busyMode) return;
    const validationKey = validateConnectionForm(selectedProfile, {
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
          id: selectedProfile?.id,
          name: selectedProfile?.name,
          url,
          username,
          password: effectivePassword,
          bypassProxy,
          allowInvalidCerts,
        });
        setPassword("");
      }
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusyMode(null);
    }
  }

  const isMacElectron = inElectron && window.orbitdown?.platform === "darwin";

  return (
    <div className="flex h-full flex-col bg-sidebar">
      {/* Subtle draggable top strip */}
      <div
        className="app-drag flex h-[42px] shrink-0 items-center justify-end gap-1 px-3"
        style={{ paddingLeft: isMacElectron ? 78 : 12 }}
      >
        <div className="app-no-drag flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLanguage(i18n.language === "zh-CN" ? "en" : "zh-CN")}
          >
            <Globe className="h-3.5 w-3.5" />
            {i18n.language === "zh-CN" ? "English" : "简体中文"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("settings.appearance")}
            onClick={() => void setThemeMode(resolvedDark ? "light" : "dark")}
          >
            {resolvedDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-[396px] rounded-lg border border-border bg-card p-6 shadow-xs">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground">
              <BrandLogo className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[15.5px] font-semibold leading-tight text-foreground">
                {t("connection.title")}
              </h1>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                {t("connection.subtitle")}
              </p>
            </div>
          </div>

          {profiles.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {profiles.map((srv) => (
                <button
                  key={srv.id || `${srv.url}::${srv.username}`}
                  type="button"
                  onClick={() => pickSavedProfile(srv)}
                  className="rounded border border-border bg-sidebar px-2 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                >
                  {srv.name || displayHostLabel(srv.url)}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("connect");
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
                {t("connection.serverUrl")}
              </label>
              <Input
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError("");
                  setTestedVersion("");
                }}
                placeholder={t("connection.serverPlaceholder")}
                className="font-mono text-[12px]"
                disabled={Boolean(busyMode)}
                autoFocus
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
                  setError("");
                  setTestedVersion("");
                }}
                placeholder="admin"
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
                    setError("");
                    setTestedVersion("");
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
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] leading-relaxed text-destructive"
              >
                {error}
              </div>
            )}

            {testedVersion && (
              <div className="flex items-center gap-1.5 rounded-md border border-tone-green/30 bg-tone-green/10 px-3 py-2 text-[12px] text-tone-green">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t("connection.testSuccess", { version: testedVersion })}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={Boolean(busyMode)}
                onClick={() => void run("test")}
              >
                {busyMode === "test" ? t("connection.testing") : t("connection.test")}
              </Button>
              <Button type="submit" className="flex-1" disabled={Boolean(busyMode)}>
                {busyMode === "connect" ? t("connection.connecting") : t("connection.connect")}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
