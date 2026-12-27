import type { Filters, MainData, StatusKey, Torrent } from "./types";

export type StatusTone = "blue" | "green" | "amber" | "red" | "muted";

export interface TorrentStatusInfo {
  key: Exclude<StatusKey, "all" | "completed">;
  labelKey: string;
  tone: StatusTone;
}

export function statusOf(state: string): TorrentStatusInfo {
  if (state === "missingFiles") {
    return { key: "error", labelKey: "status.missingFiles", tone: "red" };
  }
  if (state === "error" || state === "unknown") {
    return { key: "error", labelKey: "status.error", tone: "red" };
  }
  if (state.startsWith("paused") || state.startsWith("stopped")) {
    return { key: "paused", labelKey: "status.paused", tone: "muted" };
  }
  if (state === "queuedUP") {
    return { key: "seeding", labelKey: "status.queuedUp", tone: "green" };
  }
  if (state === "uploading" || state === "stalledUP" || state === "forcedUP") {
    return { key: "seeding", labelKey: "status.seeding", tone: "green" };
  }
  if (state.startsWith("checking")) {
    return { key: "downloading", labelKey: "status.checking", tone: "amber" };
  }
  if (state === "moving") {
    return { key: "downloading", labelKey: "status.moving", tone: "amber" };
  }
  if (state === "stalledDL") {
    return { key: "downloading", labelKey: "status.stalled", tone: "blue" };
  }
  if (state === "queuedDL") {
    return { key: "downloading", labelKey: "status.queued", tone: "blue" };
  }
  if (state === "metaDL" || state === "forcedMetaDL") {
    return { key: "downloading", labelKey: "status.metadata", tone: "blue" };
  }
  return { key: "downloading", labelKey: "status.downloading", tone: "blue" };
}

export function tagsOf(torrent: Pick<Torrent, "tags">): string[] {
  return (torrent.tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

export function mergeMainData(
  current: Record<string, Torrent>,
  update: MainData,
): Record<string, Torrent> {
  const next: Record<string, Torrent> = Object.assign(
    Object.create(null),
    update.full_update ? {} : current,
  );
  for (const [hash, patch] of Object.entries(update.torrents || {})) {
    if (hash === "__proto__" || hash === "constructor" || hash === "prototype") continue;
    next[hash] = { ...next[hash], ...patch, hash };
  }
  for (const hash of update.torrents_removed || []) {
    delete next[hash];
  }
  return next;
}

const STATUS_SORT_RANK: Record<string, number> = {
  downloading: 1,
  seeding: 2,
  paused: 3,
  error: 4,
};

export function filterAndSortTorrents(tasks: Torrent[], filter: Filters): Torrent[] {
  const query = filter.search.trim().toLowerCase();
  const dir = filter.sortDir === "asc" ? 1 : -1;

  return tasks
    .filter((t) => {
      if (query && !t.name.toLowerCase().includes(query)) return false;
      if (filter.status !== "all") {
        if (filter.status === "completed") {
          if (t.progress < 1) return false;
        } else if (statusOf(t.state).key !== filter.status) {
          return false;
        }
      }
      if (filter.category) {
        if (filter.category === "__none") {
          if (t.category) return false;
        } else if (t.category !== filter.category) {
          return false;
        }
      }
      if (filter.tag && !tagsOf(t).includes(filter.tag)) return false;
      return true;
    })
    .sort((a, b) => {
      let cmp = 0;
      switch (filter.sortBy) {
        case "name":
          cmp = a.name.localeCompare(b.name);
          break;
        case "status":
          cmp =
            (STATUS_SORT_RANK[statusOf(a.state).key] ?? 9) -
            (STATUS_SORT_RANK[statusOf(b.state).key] ?? 9);
          break;
        case "progress":
          cmp = a.progress - b.progress;
          break;
        case "size":
          cmp = a.size - b.size;
          break;
        case "dlspeed":
          cmp = a.dlspeed - b.dlspeed;
          break;
        case "upspeed":
          cmp = a.upspeed - b.upspeed;
          break;
        case "eta":
          cmp = a.eta - b.eta;
          break;
        case "ratio":
          cmp = a.ratio - b.ratio;
          break;
        case "added_on":
        default:
          cmp = a.added_on - b.added_on;
          break;
      }
      return cmp !== 0 ? cmp * dir : a.name.localeCompare(b.name);
    });
}

/**
 * Detects torrents that transitioned from downloading (< 1.0) to completed (>= 1.0)
 * on an incremental maindata update (never fires on initial full_update).
 */
export function detectCompletedTorrents(
  prevTorrents: Record<string, Torrent>,
  nextTorrents: Record<string, Torrent>,
  isFullUpdate: boolean,
): Torrent[] {
  if (isFullUpdate) return [];
  const completed: Torrent[] = [];
  for (const [hash, next] of Object.entries(nextTorrents)) {
    const prev = prevTorrents[hash];
    if (prev && prev.progress < 1 && next.progress >= 1) {
      completed.push(next);
    }
  }
  return completed;
}
