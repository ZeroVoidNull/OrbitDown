import { describe, expect, it } from "vitest";
import {
  detectCompletedTorrents,
  filterAndSortTorrents,
  mergeMainData,
  statusOf,
} from "../src/renderer/src/lib/torrents";
import {
  computePreferencePatch,
  maskPreferences,
  PREFERENCE_SPECS,
  specsForValues,
} from "../src/renderer/src/lib/preferences";
import { formatBytes, formatDuration, formatPercent } from "../src/renderer/src/lib/format";
import type { Torrent } from "../src/renderer/src/lib/types";

const sample = (overrides: Partial<Torrent>): Torrent => ({
  hash: "aaa",
  name: "Ubuntu ISO",
  state: "downloading",
  progress: 0.5,
  size: 1024,
  total_size: 1024,
  dlspeed: 500,
  upspeed: 100,
  downloaded: 512,
  uploaded: 64,
  ratio: 0.1,
  eta: 120,
  category: "Linux",
  tags: "iso,fast",
  num_seeds: 10,
  num_leechs: 2,
  save_path: "/downloads",
  added_on: 100,
  completion_on: 0,
  ...overrides,
});

describe("torrents domain & preferences", () => {
  it("maps both 4.x paused* and 5.x stopped* states uniformly", () => {
    expect(statusOf("pausedDL").key).toBe("paused");
    expect(statusOf("stoppedDL").key).toBe("paused");
    expect(statusOf("uploading").key).toBe("seeding");
    expect(statusOf("missingFiles").key).toBe("error");
  });

  it("merges incremental maindata patches and removes deleted hashes", () => {
    const initial = { a: sample({ hash: "a", progress: 0.2 }), b: sample({ hash: "b" }) };
    const merged = mergeMainData(initial, {
      rid: 2,
      torrents: { a: { progress: 0.9 } },
      torrents_removed: ["b"],
    });
    expect(merged.a?.progress).toBe(0.9);
    expect(merged.b).toBeUndefined();
  });

  it("filters and sorts torrents cleanly", () => {
    const items = [
      sample({ hash: "1", name: "Beta", dlspeed: 100 }),
      sample({ hash: "2", name: "Alpha", dlspeed: 900, category: "Media" }),
    ];
    const filtered = filterAndSortTorrents(items, {
      search: "",
      status: "all",
      category: "",
      tag: "",
      sortBy: "dlspeed",
      sortDir: "desc",
    });
    expect(filtered.map((t) => t.hash)).toEqual(["2", "1"]);
  });

  it("loads shared preferences, masks secrets, and computes minimal diff patches", () => {
    expect(PREFERENCE_SPECS.length).toBeGreaterThan(200);
    const original = maskPreferences({
      save_path: "/downloads",
      dl_limit: 0,
      proxy_password: "secret",
    });
    expect(original.proxy_password).toBe("");
    expect(original._meta?.configuredFields).toContain("proxy_password");
    expect(specsForValues(original).some((s) => s.key === "save_path")).toBe(true);

    const draft = { ...original, save_path: "/data/downloads" };
    const patch = computePreferencePatch(original, draft);
    expect(patch).toEqual({ save_path: "/data/downloads" });
  });

  it("formats units predictably", () => {
    expect(formatBytes(1024 * 1024)).toBe("1.00 MiB");
    expect(formatPercent(0.742)).toBe("74.2%");
    expect(formatDuration(125)).toBe("2m 5s");
  });

  it("detects download completion transitions only on incremental updates", () => {
    const prev = {
      a: sample({ hash: "a", name: "Finished Now", progress: 0.92 }),
      b: sample({ hash: "b", name: "Already Done", progress: 1 }),
    };
    const next = {
      a: sample({ hash: "a", name: "Finished Now", progress: 1 }),
      b: sample({ hash: "b", name: "Already Done", progress: 1 }),
    };
    expect(detectCompletedTorrents(prev, next, true)).toEqual([]);
    expect(detectCompletedTorrents(prev, next, false).map((t) => t.hash)).toEqual(["a"]);
  });
});
