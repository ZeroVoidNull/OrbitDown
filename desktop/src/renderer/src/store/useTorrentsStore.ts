import { create } from "zustand";
import type { Filters, MainData, ServerState, SortColumn, StatusKey, Torrent } from "@/lib/types";
import { detectCompletedTorrents, mergeMainData, tagsOf } from "@/lib/torrents";
import { qbitApi } from "@/lib/qbit";
import { translateError } from "@/i18n";

export interface SpeedSample {
  dl: number;
  up: number;
}

const MAX_SPEED_SAMPLES = 60;

interface TorrentsState {
  torrents: Record<string, Torrent>;
  serverState: Partial<ServerState>;
  speedHistory: SpeedSample[];
  categories: string[];
  tags: string[];
  defaultSavePath: string;
  loading: boolean;
  refreshing: boolean;
  syncError: string;
  rid: number;
  failures: number;
  filter: Filters;
  activeHash: string;
  multiSelect: boolean;
  selectedHashes: string[];

  syncNow: (onCompleted?: (completed: Torrent[]) => void) => Promise<void>;
  resetData: () => void;
  setSearch: (search: string) => void;
  setStatusFilter: (status: StatusKey) => void;
  setCategoryFilter: (category: string) => void;
  setTagFilter: (tag: string) => void;
  toggleSort: (col: SortColumn) => void;
  resetFilters: () => void;
  setActiveHash: (hash: string) => void;
  setMultiSelect: (enabled: boolean) => void;
  toggleHashSelected: (hash: string) => void;
  setSelectedHashes: (hashes: string[]) => void;
  setDefaultSavePath: (path: string) => void;
}

const initialFilter: Filters = {
  search: "",
  status: "all",
  category: "",
  tag: "",
  sortBy: "added_on",
  sortDir: "desc",
};

let inFlight: Promise<void> | null = null;

export const useTorrentsStore = create<TorrentsState>((set, get) => ({
  torrents: Object.create(null),
  serverState: {},
  speedHistory: [],
  categories: [],
  tags: [],
  defaultSavePath: "",
  loading: true,
  refreshing: false,
  syncError: "",
  rid: 0,
  failures: 0,
  filter: { ...initialFilter },
  activeHash: "",
  multiSelect: false,
  selectedHashes: [],

  resetData: () => {
    set({
      torrents: Object.create(null),
      serverState: {},
      speedHistory: [],
      categories: [],
      tags: [],
      loading: true,
      refreshing: false,
      syncError: "",
      rid: 0,
      failures: 0,
      activeHash: "",
      multiSelect: false,
      selectedHashes: [],
      filter: { ...initialFilter },
    });
  },

  syncNow: async (onCompleted) => {
    if (inFlight) return inFlight;
    const task = (async () => {
      set({ refreshing: true });
      try {
        const rid = get().rid;
        const update = await qbitApi.get<MainData>(`/api/v2/sync/maindata?rid=${rid}`);
        const prev = get();
        const nextTorrents = mergeMainData(prev.torrents, update);
        const list = Object.values(nextTorrents);
        const completed = detectCompletedTorrents(
          prev.torrents,
          nextTorrents,
          Boolean(update.full_update || rid === 0),
        );

        const nextServerState: Partial<ServerState> = {
          ...(update.full_update ? {} : prev.serverState),
          ...update.server_state,
        };
        const nextHistory = [
          ...prev.speedHistory,
          {
            dl: Math.max(0, Number(nextServerState.dl_info_speed || 0)),
            up: Math.max(0, Number(nextServerState.up_info_speed || 0)),
          },
        ].slice(-MAX_SPEED_SAMPLES);

        const baseCategories = update.full_update ? [] : prev.categories;
        const nextCategories = [
          ...new Set([
            ...baseCategories,
            ...Object.keys(update.categories || {}),
            ...list.map((t) => t.category).filter(Boolean),
          ]),
        ]
          .filter((c) => !update.categories_removed?.includes(c))
          .sort((a, b) => a.localeCompare(b));

        const baseTags = update.full_update ? [] : prev.tags;
        const nextTags = [
          ...new Set([...baseTags, ...(update.tags || []), ...list.flatMap(tagsOf)]),
        ]
          .filter((t) => !update.tags_removed?.includes(t))
          .sort((a, b) => a.localeCompare(b));

        const nextSelected = prev.selectedHashes.filter((h) => Boolean(nextTorrents[h]));
        const nextActive =
          prev.activeHash && nextTorrents[prev.activeHash]
            ? prev.activeHash
            : list[0]?.hash || "";

        set({
          torrents: nextTorrents,
          rid: update.rid,
          serverState: nextServerState,
          speedHistory: nextHistory,
          categories: nextCategories,
          tags: nextTags,
          selectedHashes: nextSelected,
          activeHash: nextActive,
          loading: false,
          refreshing: false,
          syncError: "",
          failures: 0,
        });

        if (completed.length > 0 && onCompleted) {
          onCompleted(completed);
        }
      } catch (err) {
        set((s) => ({
          loading: false,
          refreshing: false,
          failures: Math.min(s.failures + 1, 6),
          syncError: translateError(err),
        }));
      }
    })();

    inFlight = task.finally(() => {
      inFlight = null;
    });
    return inFlight;
  },

  setSearch: (search) => set((s) => ({ filter: { ...s.filter, search } })),
  setStatusFilter: (status) =>
    set((s) => ({ filter: { ...s.filter, status, category: "", tag: "" } })),
  setCategoryFilter: (category) =>
    set((s) => ({
      filter: {
        ...s.filter,
        status: "all",
        tag: "",
        category: s.filter.category === category ? "" : category,
      },
    })),
  setTagFilter: (tag) =>
    set((s) => ({
      filter: {
        ...s.filter,
        status: "all",
        category: "",
        tag: s.filter.tag === tag ? "" : tag,
      },
    })),
  toggleSort: (col) =>
    set((s) => ({
      filter: {
        ...s.filter,
        sortBy: col,
        sortDir: s.filter.sortBy === col && s.filter.sortDir === "desc" ? "asc" : "desc",
      },
    })),
  resetFilters: () => set({ filter: { ...initialFilter } }),
  setActiveHash: (hash) => set({ activeHash: hash }),
  setMultiSelect: (enabled) =>
    set({ multiSelect: enabled, selectedHashes: enabled ? get().selectedHashes : [] }),
  toggleHashSelected: (hash) =>
    set((s) => ({
      selectedHashes: s.selectedHashes.includes(hash)
        ? s.selectedHashes.filter((h) => h !== hash)
        : [...s.selectedHashes, hash],
    })),
  setSelectedHashes: (hashes) => set({ selectedHashes: hashes }),
  setDefaultSavePath: (path) => set({ defaultSavePath: path }),
}));
