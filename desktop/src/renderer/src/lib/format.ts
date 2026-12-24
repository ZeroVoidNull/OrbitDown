const UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

export function formatBytes(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value) || value < 0) {
    return "—";
  }
  if (value === 0) return "0 B";
  let size = value;
  let idx = 0;
  while (size >= 1024 && idx < UNITS.length - 1) {
    size /= 1024;
    idx++;
  }
  const decimals = idx === 0 ? 0 : size >= 100 ? 0 : size >= 10 ? 1 : 2;
  return `${size.toFixed(decimals)} ${UNITS[idx]}`;
}

export function formatSpeed(bytesPerSec: number | undefined | null): string {
  if (!bytesPerSec || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return "0 B/s";
  }
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatPercent(progress: number | undefined | null): string {
  if (progress === undefined || progress === null || !Number.isFinite(progress)) {
    return "0%";
  }
  const pct = Math.max(0, Math.min(100, progress * 100));
  if (pct === 0 || pct === 100) return `${Math.round(pct)}%`;
  return `${pct.toFixed(1)}%`;
}

export function formatDuration(seconds: number | undefined | null): string {
  if (
    seconds === undefined ||
    seconds === null ||
    !Number.isFinite(seconds) ||
    seconds < 0 ||
    seconds >= 8640000
  ) {
    return "∞";
  }
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export function formatDate(unixSeconds: number | undefined | null, locale = "en"): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return "—";
  }
  const ms = unixSeconds > 1e12 ? unixSeconds : unixSeconds * 1000;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}
