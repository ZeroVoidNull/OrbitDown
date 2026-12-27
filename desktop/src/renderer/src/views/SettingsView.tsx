import * as React from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { inElectron, qbitApi } from "@/lib/qbit";
import {
  computePreferencePatch,
  fromDisplayNumber,
  maskPreferences,
  PREFERENCE_SECTIONS,
  specsForValues,
  toDisplayNumber,
  type PreferencesMap,
  type PreferenceSpec,
} from "@/lib/preferences";
import { useSessionStore } from "@/store/useSessionStore";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import type { LanguageSetting } from "@/i18n";
import { translateError } from "@/i18n";
import type { ThemeMode } from "../../../shared/ipc";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/controls";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/overlays";

export function SettingsView() {
  const { t } = useTranslation();
  const { profile } = useSessionStore();
  const { setDefaultSavePath, syncNow } = useTorrentsStore();
  const {
    themeMode,
    setThemeMode,
    language,
    setLanguage,
    desktopPrefs,
    updateDesktopPrefs,
    updateResult,
    checkingUpdate,
    checkForUpdates,
    setShowConnectionDialog,
    notify,
  } = useUiStore();

  const [section, setSection] = React.useState<string>("app");
  const [search, setSearch] = React.useState("");
  const [original, setOriginal] = React.useState<PreferencesMap>({});
  const [draft, setDraft] = React.useState<PreferencesMap>({});
  const [clearKeys, setClearKeys] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [confirmDanger, setConfirmDanger] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const raw = await qbitApi.get<Record<string, unknown>>("/api/v2/app/preferences");
      const masked = maskPreferences(raw || {});
      setOriginal(masked);
      setDraft(JSON.parse(JSON.stringify(masked)));
      setClearKeys(new Set());
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const specs = React.useMemo(() => specsForValues(original), [original]);
  const patch = React.useMemo(
    () => computePreferencePatch(original, draft, clearKeys),
    [original, draft, clearKeys],
  );
  const dirtyCount = Object.keys(patch).length;
  const hasDangerChange = React.useMemo(
    () => specs.some((s) => s.danger && Object.prototype.hasOwnProperty.call(patch, s.key)),
    [specs, patch],
  );

  const qbitGroups = React.useMemo(
    () =>
      PREFERENCE_SECTIONS.map((key) => ({
        key,
        count: specs.filter((s) => s.section === key).length,
      })).filter((g) => g.count > 0),
    [specs],
  );

  function labelFor(spec: PreferenceSpec): string {
    const tr = t(`prefs.fields.${spec.key}`, { defaultValue: spec.key });
    return tr || spec.key;
  }

  function hintFor(spec: PreferenceSpec): string {
    const key = `prefs.hints.${spec.key}`;
    const tr = t(key, { defaultValue: "" });
    return tr === key ? "" : tr;
  }

  const visibleSpecs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return specs.filter(
        (s) =>
          s.key.toLowerCase().includes(q) ||
          labelFor(s).toLowerCase().includes(q) ||
          hintFor(s).toLowerCase().includes(q),
      );
    }
    return specs.filter((s) => s.section === section);
  }, [specs, search, section, t]);

  function setField(key: string, value: unknown) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function save(confirmed = false) {
    if (!dirtyCount || saving) return;
    if (hasDangerChange && !confirmed) {
      setConfirmDanger(true);
      return;
    }
    setConfirmDanger(false);
    setSaving(true);
    try {
      await qbitApi.post("/api/v2/app/setPreferences", { json: JSON.stringify(patch) });
      if (typeof patch.save_path === "string") setDefaultSavePath(patch.save_path);
      notify(t("settings.saved"));
      await load();
      await syncNow();
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 bg-background">
      {/* Left section nav */}
      <aside className="flex w-[200px] shrink-0 flex-col border-r border-border bg-toolbar p-2.5">
        <div className="relative mb-2.5 flex h-7 items-center rounded-md border border-input bg-background px-2 text-subtle-foreground">
          <Search className="mr-1.5 h-3.5 w-3.5 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("settings.searchPlaceholder")}
            className="w-full bg-transparent text-[12px] text-foreground outline-none"
          />
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto">
          <div className="px-2 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
            {t("settings.appSection")}
          </div>
          <button
            type="button"
            onClick={() => {
              setSection("app");
              setSearch("");
            }}
            className={cn(
              "flex h-7 w-full items-center justify-between rounded-[5px] px-2 text-[12.5px] cursor-pointer",
              !search && section === "app"
                ? "bg-accent font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
            )}
          >
            <span>{t("settings.appearance")}</span>
          </button>

          <div className="mt-3 px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-subtle-foreground">
            {t("settings.qbitSection")}
          </div>
          {qbitGroups.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => {
                setSection(g.key);
                setSearch("");
              }}
              className={cn(
                "flex h-7 w-full items-center justify-between rounded-[5px] px-2 text-[12.5px] cursor-pointer",
                !search && section === g.key
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
              )}
            >
              <span className="truncate">{t(`prefs.sections.${g.key}`)}</span>
              <span className="tabular text-[11px] text-subtle-foreground">{g.count}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main settings form */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-7 py-5">
          <div className="max-w-[740px]">
            {!search && section === "app" ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-[15px] font-semibold">{t("settings.appSection")}</h2>
                </div>
                <div className="divide-y divide-border border-y border-border">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div className="text-[12.5px] font-medium">{t("settings.appearance")}</div>
                    <div className="w-[180px]">
                      <Select
                        value={themeMode}
                        onValueChange={(v) => void setThemeMode(v as ThemeMode)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="system">{t("settings.themeSystem")}</SelectItem>
                          <SelectItem value="light">{t("settings.themeLight")}</SelectItem>
                          <SelectItem value="dark">{t("settings.themeDark")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div className="text-[12.5px] font-medium">{t("settings.language")}</div>
                    <div className="w-[180px]">
                      <Select
                        value={language}
                        onValueChange={(v) => setLanguage(v as LanguageSetting)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="system">{t("settings.langAuto")}</SelectItem>
                          <SelectItem value="en">{t("settings.langEn")}</SelectItem>
                          <SelectItem value="zh-CN">{t("settings.langZh")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="text-[12.5px] font-medium">
                        {t("settings.connectionSection")}
                      </div>
                      <div className="font-mono text-[11.5px] text-subtle-foreground">
                        {profile?.name ? `${profile.name} · ` : ""}
                        {profile?.url || "—"} ({profile?.username || "—"})
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setShowConnectionDialog(true)}>
                      {t("settings.manageConnection")}
                    </Button>
                  </div>

                  {inElectron && (
                    <div className="flex items-center justify-between gap-4 py-3">
                      <div>
                        <div className="text-[12.5px] font-medium">
                          {t("settings.minimizeToTray")}
                        </div>
                        <div className="text-[11.5px] text-subtle-foreground">
                          {t("settings.minimizeToTrayHint")}
                        </div>
                      </div>
                      <Switch
                        checked={desktopPrefs.minimizeToTray}
                        onCheckedChange={(checked) =>
                          void updateDesktopPrefs({ minimizeToTray: checked })
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="text-[12.5px] font-medium">
                        {t("settings.notifyOnComplete")}
                      </div>
                      <div className="text-[11.5px] text-subtle-foreground">
                        {t("settings.notifyOnCompleteHint")}
                      </div>
                    </div>
                    <Switch
                      checked={desktopPrefs.notifyOnComplete}
                      onCheckedChange={(checked) =>
                        void updateDesktopPrefs({ notifyOnComplete: checked })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="text-[12.5px] font-medium">
                        {t("settings.updatesSection")}
                      </div>
                      <div className="text-[11.5px] text-subtle-foreground">
                        {updateResult
                          ? updateResult.error
                            ? t("settings.updateCheckFailed")
                            : updateResult.hasUpdate
                              ? t("settings.updateAvailable", {
                                  version: updateResult.latestVersion,
                                })
                              : t("settings.upToDate", { version: updateResult.currentVersion })
                          : t("settings.currentVersion", { version: "1.1.0" })}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {updateResult?.hasUpdate && (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => {
                            if (inElectron) {
                              void window.orbitdown!.shell.openExternal(updateResult.releaseUrl);
                            } else {
                              window.open(updateResult.releaseUrl, "_blank", "noopener,noreferrer");
                            }
                          }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t("settings.downloadUpdate")}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={checkingUpdate}
                        onClick={() => void checkForUpdates()}
                      >
                        {checkingUpdate ? t("settings.checkingUpdate") : t("settings.checkUpdate")}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ) : loading ? (
              <div className="py-12 text-center text-[12.5px] text-subtle-foreground">
                {t("common.loading")}
              </div>
            ) : (
              <div>
                <h2 className="text-[15px] font-semibold">
                  {search ? t("common.search") : t(`prefs.sections.${section}`)}
                </h2>
                <p className="mb-4 mt-0.5 text-[12px] text-muted-foreground">
                  {t("settings.scopeNote")}
                </p>

                <div className="divide-y divide-border border-y border-border">
                  {visibleSpecs.map((spec) => {
                    const val = draft[spec.key];
                    const hint = hintFor(spec);
                    return (
                      <div
                        key={spec.key}
                        className="flex items-start justify-between gap-6 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-[12.5px] font-medium text-foreground">
                            {labelFor(spec)}
                          </div>
                          {hint && (
                            <div className="mt-0.5 text-[11.5px] text-subtle-foreground">{hint}</div>
                          )}
                        </div>
                        <div className="flex w-[240px] shrink-0 items-center justify-end gap-1.5">
                          {spec.type === "boolean" ? (
                            <Switch
                              checked={Boolean(val)}
                              disabled={spec.readonly || saving}
                              onCheckedChange={(checked) => setField(spec.key, checked)}
                            />
                          ) : spec.type === "enum" && spec.options ? (
                            <Select
                              value={String(val ?? "")}
                              disabled={spec.readonly || saving}
                              onValueChange={(next) => {
                                const match = spec.options?.find((o) => String(o.value) === next);
                                setField(spec.key, match ? match.value : next);
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {spec.options.map((opt) => (
                                  <SelectItem key={String(opt.value)} value={String(opt.value)}>
                                    {t(`prefs.options.${spec.key}.${String(opt.value)}`, {
                                      defaultValue: String(opt.value),
                                    })}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : spec.type === "number" ? (
                            <div className="flex w-full items-center gap-1.5">
                              <Input
                                type="number"
                                value={toDisplayNumber(val, spec.scale)}
                                min={spec.min}
                                max={spec.max}
                                step={spec.step || "any"}
                                disabled={spec.readonly || saving}
                                onChange={(e) =>
                                  setField(spec.key, fromDisplayNumber(e.target.value, spec.scale))
                                }
                                className="tabular text-right"
                              />
                              {spec.unit && (
                                <span className="shrink-0 text-[11.5px] text-subtle-foreground">
                                  {t(`prefs.units.${spec.unit}`, { defaultValue: spec.unit })}
                                </span>
                              )}
                            </div>
                          ) : spec.type === "textarea" ? (
                            <Textarea
                              value={String(val ?? "")}
                              disabled={spec.readonly || saving}
                              onChange={(e) => setField(spec.key, e.target.value)}
                              className="min-h-[68px] font-mono text-[11.5px]"
                            />
                          ) : spec.type === "secret" ? (
                            <Input
                              type="password"
                              value={String(val ?? "")}
                              disabled={spec.readonly || saving}
                              placeholder={
                                original._meta?.configuredFields.includes(spec.key)
                                  ? t("settings.secretPlaceholder")
                                  : ""
                              }
                              onChange={(e) => setField(spec.key, e.target.value)}
                            />
                          ) : spec.type === "object" || spec.type === "array" || spec.type === "folders" ? (
                            <Textarea
                              value={typeof val === "string" ? val : JSON.stringify(val ?? {}, null, 2)}
                              disabled={spec.readonly || saving}
                              onChange={(e) => {
                                try {
                                  setField(spec.key, JSON.parse(e.target.value));
                                } catch {
                                  // keep editing until valid JSON
                                }
                              }}
                              className="min-h-[64px] font-mono text-[11px]"
                            />
                          ) : (
                            <Input
                              value={String(val ?? "")}
                              disabled={spec.readonly || saving}
                              onChange={(e) => setField(spec.key, e.target.value)}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky save footer when editing qBit preferences */}
        {(section !== "app" || Boolean(search)) && (
          <footer className="flex h-[44px] shrink-0 items-center justify-between border-t border-border bg-toolbar px-6 text-[12px]">
            <span className="text-muted-foreground">
              {dirtyCount ? t("settings.unsaved", { count: dirtyCount }) : t("settings.noChanges")}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!dirtyCount || saving}
                onClick={() => {
                  setDraft(JSON.parse(JSON.stringify(original)));
                  setClearKeys(new Set());
                }}
              >
                {t("settings.discard")}
              </Button>
              <Button size="sm" disabled={!dirtyCount || saving} onClick={() => void save()}>
                {t("common.save")}
              </Button>
            </div>
          </footer>
        )}
      </div>

      <ConfirmDialog
        open={confirmDanger}
        onOpenChange={setConfirmDanger}
        title={t("settings.dangerConfirmTitle")}
        description={t("settings.dangerConfirmDesc")}
        confirmLabel={t("common.save")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={() => void save(true)}
      />
    </div>
  );
}
