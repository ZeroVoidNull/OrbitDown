import * as React from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Gauge, HardDrive } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes, formatSpeed } from "@/lib/format";
import { qbitApi } from "@/lib/qbit";
import { useTorrentsStore } from "@/store/useTorrentsStore";
import { useUiStore } from "@/store/useUiStore";
import { translateError } from "@/i18n";
import { SpeedSparkline } from "./SpeedSparkline";

export function StatusBar({ visibleCount }: { visibleCount: number }) {
  const { t } = useTranslation();
  const { serverState, speedHistory, torrents, syncError, syncNow } = useTorrentsStore();
  const { notify } = useUiStore();
  const [toggling, setToggling] = React.useState(false);
  const [showChart, setShowChart] = React.useState(false);

  const totalCount = Object.keys(torrents).length;
  const altOn = Boolean(serverState.use_alt_speed_limits);

  const connLabel = syncError
    ? t("statusbar.syncError")
    : serverState.connection_status === "connected"
      ? t("statusbar.connected")
      : serverState.connection_status === "firewalled"
        ? t("statusbar.firewalled")
        : t("statusbar.disconnected");

  const connDot = syncError
    ? "bg-tone-red"
    : serverState.connection_status === "connected"
      ? "bg-tone-green"
      : serverState.connection_status === "firewalled"
        ? "bg-tone-amber"
        : "bg-subtle-foreground";

  async function toggleAltSpeed() {
    if (toggling) return;
    setToggling(true);
    try {
      await qbitApi.post("/api/v2/transfer/toggleSpeedLimitsMode");
      await syncNow();
      notify(altOn ? t("statusbar.altSpeedDisabled") : t("statusbar.altSpeedEnabled"));
    } catch (err) {
      notify(translateError(err), "error");
    } finally {
      setToggling(false);
    }
  }

  return (
    <footer className="tabular flex h-[28px] shrink-0 items-center gap-3.5 border-t border-border bg-toolbar px-3 text-[11.5px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className={cn("h-[7px] w-[7px] rounded-full", connDot)} />
        <span>{connLabel}</span>
      </span>

      <span className="whitespace-nowrap">
        {t("statusbar.dht", { count: serverState.dht_nodes ?? 0 })}
      </span>

      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <HardDrive className="h-3 w-3 text-subtle-foreground" />
        {t("statusbar.freeSpace", {
          value: formatBytes(serverState.free_space_on_disk),
        })}
      </span>

      <span className="hidden whitespace-nowrap text-subtle-foreground sm:inline">
        {t("statusbar.countSummary", { visible: visibleCount, total: totalCount })}
      </span>

      <div className="flex-1" />

      <button
        type="button"
        disabled={toggling}
        onClick={() => void toggleAltSpeed()}
        aria-pressed={altOn}
        className={cn(
          "inline-flex h-[20px] items-center gap-1 rounded border px-1.5 text-[11px] transition-colors cursor-pointer",
          altOn
            ? "border-tone-amber/60 bg-tone-amber/10 font-medium text-tone-amber"
            : "border-border bg-background text-muted-foreground hover:text-foreground",
        )}
      >
        <Gauge className="h-3 w-3" />
        <span>{t("statusbar.altSpeed")}</span>
      </button>

      <div className="relative flex items-center gap-3">
        <button
          type="button"
          onClick={() => setShowChart((v) => !v)}
          title={t("statusbar.speedHistory")}
          className="inline-flex items-center gap-3 rounded px-1 py-0.5 transition-colors hover:bg-accent cursor-pointer"
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-tone-blue">
            <ArrowDown className="h-3 w-3" />
            {formatSpeed(serverState.dl_info_speed)}
          </span>

          <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-tone-green">
            <ArrowUp className="h-3 w-3" />
            {formatSpeed(serverState.up_info_speed)}
          </span>
        </button>

        {showChart && (
          <div className="absolute bottom-7 right-0 z-40 rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-lg">
            <div className="mb-1.5 flex items-center justify-between gap-4 text-[11px] text-muted-foreground">
              <span>{t("statusbar.speedHistory")}</span>
              <span className="tabular font-mono">
                ↓ {formatSpeed(serverState.dl_info_speed)} · ↑ {formatSpeed(serverState.up_info_speed)}
              </span>
            </div>
            <SpeedSparkline samples={speedHistory} width={240} height={60} />
          </div>
        )}
      </div>
    </footer>
  );
}
