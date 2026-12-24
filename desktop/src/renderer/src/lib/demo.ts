import type {
  MainData,
  MainLogEntry,
  PeerLogEntry,
  RssFeedData,
  SearchJob,
  SearchPlugin,
  SearchResult,
  Torrent,
  TorrentFile,
  TorrentProperties,
  Tracker,
} from "./types";

const now = Math.floor(Date.now() / 1000);

const demoTorrents: Record<string, Torrent> = {
  "8a4e91f20c1b4d7a9e6f312c88a1b54f702d11e0": {
    hash: "8a4e91f20c1b4d7a9e6f312c88a1b54f702d11e0",
    name: "ubuntu-24.04.2-desktop-amd64.iso",
    state: "downloading",
    progress: 0.742,
    size: 6249218048,
    total_size: 6249218048,
    dlspeed: 29_779_558,
    upspeed: 1_258_291,
    downloaded: 4_636_919_791,
    uploaded: 834_645_000,
    ratio: 0.18,
    eta: 54,
    category: "Linux",
    tags: "iso,verified",
    num_seeds: 84,
    num_leechs: 19,
    save_path: "/data/downloads/linux",
    added_on: now - 3200,
    completion_on: 0,
    dl_limit: 0,
    up_limit: 0,
    ratio_limit: -2,
    seeding_time_limit: -2,
    inactive_seeding_time_limit: -2,
    seq_dl: false,
    f_l_piece_prio: false,
    force_start: false,
    super_seeding: false,
    auto_tmm: true,
  },
  "3f19b82a77c0e41d91a5e63f08c2b9145a7c0012": {
    hash: "3f19b82a77c0e41d91a5e63f08c2b9145a7c0012",
    name: "Planet.Earth.III.2023.2160p.UHD.BluRay.REMUX",
    state: "downloading",
    progress: 0.314,
    size: 68_934_221_824,
    total_size: 68_934_221_824,
    dlspeed: 14_889_779,
    upspeed: 430_080,
    downloaded: 21_645_345_652,
    uploaded: 865_813_826,
    ratio: 0.04,
    eta: 3130,
    category: "Media",
    tags: "4k,uhd",
    num_seeds: 31,
    num_leechs: 12,
    save_path: "/data/media/docs",
    added_on: now - 7800,
    completion_on: 0,
    dl_limit: 0,
    up_limit: 0,
    ratio_limit: -2,
    seeding_time_limit: -2,
    inactive_seeding_time_limit: -2,
    seq_dl: true,
    f_l_piece_prio: true,
    force_start: false,
    super_seeding: false,
    auto_tmm: true,
  },
  "9d2c71a44e881b20f31a7c9e64501d8b221a9e33": {
    hash: "9d2c71a44e881b20f31a7c9e64501d8b221a9e33",
    name: "debian-12.9.0-amd64-netinst.iso",
    state: "uploading",
    progress: 1,
    size: 662_700_032,
    total_size: 662_700_032,
    dlspeed: 0,
    upspeed: 4_089_446,
    downloaded: 662_700_032,
    uploaded: 2_730_324_131,
    ratio: 4.12,
    eta: 8640000,
    category: "Linux",
    tags: "iso",
    num_seeds: 142,
    num_leechs: 8,
    save_path: "/data/downloads/linux",
    added_on: now - 86400 * 6,
    completion_on: now - 86400 * 6 + 90,
    dl_limit: 0,
    up_limit: 0,
    ratio_limit: -2,
    seeding_time_limit: -2,
    inactive_seeding_time_limit: -2,
    seq_dl: false,
    f_l_piece_prio: false,
    force_start: false,
    super_seeding: false,
    auto_tmm: true,
  },
  "5c8a20f91b443e7d120a9c8f331b6e4a809c2d11": {
    hash: "5c8a20f91b443e7d120a9c8f331b6e4a809c2d11",
    name: "Blender.Open.Movies.Archive.4K.HEVC",
    state: "stalledUP",
    progress: 1,
    size: 19_756_849_561,
    total_size: 19_756_849_561,
    dlspeed: 0,
    upspeed: 1_363_148,
    downloaded: 19_756_849_561,
    uploaded: 40_501_541_600,
    ratio: 2.05,
    eta: 8640000,
    category: "Media",
    tags: "4k",
    num_seeds: 18,
    num_leechs: 2,
    save_path: "/data/media/archive",
    added_on: now - 86400 * 14,
    completion_on: now - 86400 * 14 + 2100,
  },
  "1b7e44c29a08f53d661e2a9c408b1f7d332e5a90": {
    hash: "1b7e44c29a08f53d661e2a9c408b1f7d332e5a90",
    name: "wikipedia_en_all_maxi_2025-11.zim",
    state: "stoppedDL",
    progress: 0.583,
    size: 109_951_162_777,
    total_size: 109_951_162_777,
    dlspeed: 0,
    upspeed: 0,
    downloaded: 64_101_527_898,
    uploaded: 19_871_473_648,
    ratio: 0.31,
    eta: 8640000,
    category: "Archive",
    tags: "reference",
    num_seeds: 12,
    num_leechs: 4,
    save_path: "/data/archive/zim",
    added_on: now - 86400 * 3,
    completion_on: 0,
  },
  "7e2a90b15c34d81f229e6a0c418b7d5f991a2e44": {
    hash: "7e2a90b15c34d81f229e6a0c418b7d5f991a2e44",
    name: "broken_release_missing_volume.tar",
    state: "missingFiles",
    progress: 0.12,
    size: 4_402_341_478,
    total_size: 4_402_341_478,
    dlspeed: 0,
    upspeed: 0,
    downloaded: 528_280_977,
    uploaded: 0,
    ratio: 0,
    eta: 8640000,
    category: "",
    tags: "",
    num_seeds: 0,
    num_leechs: 0,
    save_path: "/mnt/offline/vol1",
    added_on: now - 86400 * 2,
    completion_on: 0,
  },
};

let demoAltSpeed = false;
let demoRid = 1;
const demoCategories: Record<string, { name: string; savePath: string }> = {
  Linux: { name: "Linux", savePath: "/data/downloads/linux" },
  Media: { name: "Media", savePath: "/data/media" },
  Archive: { name: "Archive", savePath: "/data/archive" },
};
let demoTags = ["iso", "4k", "uhd", "verified", "reference"];
const demoPrefs: Record<string, unknown> = {
  save_path: "/data/downloads",
  temp_path_enabled: true,
  temp_path: "/data/incomplete",
  auto_tmm_enabled: true,
  torrent_content_layout: "Original",
  torrent_stop_condition: "None",
  preallocate_all: false,
  dl_limit: 0,
  up_limit: 0,
  alt_dl_limit: 2_097_152,
  alt_up_limit: 524_288,
  listen_port: 6881,
  upnp: true,
  dht: true,
  pex: true,
  lsd: true,
  encryption: 0,
  max_connec: 500,
  max_connec_per_torrent: 100,
  max_uploads: 8,
  max_uploads_per_torrent: 4,
  queueing_enabled: true,
  max_active_downloads: 5,
  max_active_uploads: 10,
  max_active_torrents: 15,
  web_ui_port: 8080,
  web_ui_username: "admin",
  web_ui_csrf_protection_enabled: true,
  web_ui_host_header_validation_enabled: true,
  web_ui_domain_list: "*",
  rss_processing_enabled: true,
  rss_refresh_interval: 30,
};

const demoFilesByHash: Record<string, TorrentFile[]> = {};
function getDemoFiles(hash: string): TorrentFile[] {
  if (!demoFilesByHash[hash]) {
    const t = demoTorrents[hash];
    demoFilesByHash[hash] = [
      { index: 0, name: t ? `${t.name}` : "payload.bin", size: t?.size || 1024 * 1024, progress: t?.progress || 0, priority: 1 },
      { index: 1, name: "SHA256SUMS", size: 1480, progress: 1, priority: 6 },
      { index: 2, name: "README.txt", size: 4210, progress: 0, priority: 0 },
    ];
  }
  return demoFilesByHash[hash];
}

const demoPlugins: SearchPlugin[] = [
  {
    name: "linuxtracker",
    fullName: "LinuxTracker",
    version: "1.4",
    url: "https://linuxtracker.org",
    enabled: true,
    supportedCategories: [
      { id: "all", name: "All" },
      { id: "software", name: "Software" },
    ],
  },
];

const demoJobs: SearchJob[] = [{ id: 1, status: "Stopped", total: 2 }];
const demoResults: SearchResult[] = [
  {
    fileName: "archlinux-2026.12.01-x86_64.iso",
    fileSize: 1_195_376_640,
    fileUrl: "magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    descrLink: "https://archlinux.org/download/",
    nbSeeders: 412,
    nbLeechers: 19,
    siteUrl: "https://linuxtracker.org",
  },
  {
    fileName: "fedora-workstation-live-43.iso",
    fileSize: 2_362_232_012,
    fileUrl: "magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    descrLink: "https://fedoraproject.org/",
    nbSeeders: 238,
    nbLeechers: 11,
    siteUrl: "https://linuxtracker.org",
  },
];

const demoRss: Record<string, RssFeedData> = {
  "Linux Releases": {
    uid: "feed-1",
    url: "https://linuxtracker.org/rss.xml",
    title: "Linux Releases",
    hasError: false,
    articles: [
      {
        id: "art-1",
        title: "Ubuntu 24.04.2 LTS Desktop ISO",
        date: "2026-12-20",
        author: "Canonical",
        description: "Official Ubuntu 24.04.2 LTS release image.",
        link: "https://ubuntu.com/download",
        torrentURL: "magnet:?xt=urn:btih:cccccccccccccccccccccccccccccccccccccccc",
        isRead: false,
      },
    ],
  },
};

const demoLogs: MainLogEntry[] = [
  { id: 1, timestamp: now - 600, type: 2, message: "qBittorrent v5.1.2 started (Demo Mode)" },
  { id: 2, timestamp: now - 300, type: 1, message: "Listening on port 6881 (TCP/uTP)" },
  { id: 3, timestamp: now - 120, type: 4, message: "Volume /mnt/offline/vol1 unavailable for 1 torrent" },
];

const demoPeerLogs: PeerLogEntry[] = [
  { id: 1, ip: "203.0.113.42", timestamp: now - 240, blocked: true, reason: "Invalid handshake" },
];

export function handleDemoRequest(
  path: string,
  method: "GET" | "POST",
  form?: Record<string, string>,
): unknown {
  const [pathname, queryStr] = path.split("?");
  const params = new URLSearchParams(queryStr || "");

  if (pathname === "/api/v2/app/version") return "v5.1.2";
  if (pathname === "/api/v2/app/webapiVersion") return "2.11.4";
  if (pathname === "/api/v2/app/buildInfo") {
    return { qt: "6.8.1", libtorrent: "2.0.11.0", boost: "1.86.0", openssl: "3.4.0", bitness: 64 };
  }
  if (pathname === "/api/v2/sync/maindata") {
    const dl = Object.values(demoTorrents).reduce((s, t) => s + t.dlspeed, 0);
    const ul = Object.values(demoTorrents).reduce((s, t) => s + t.upspeed, 0);
    const data: MainData = {
      rid: ++demoRid,
      full_update: true,
      torrents: { ...demoTorrents },
      categories: { ...demoCategories },
      tags: [...demoTags],
      server_state: {
        dl_info_speed: demoAltSpeed ? Math.min(dl, 2_097_152) : dl,
        up_info_speed: demoAltSpeed ? Math.min(ul, 524_288) : ul,
        dl_info_data: 148_200_000_000,
        up_info_data: 62_900_000_000,
        free_space_on_disk: 2_023_100_000_000,
        connection_status: "connected",
        dht_nodes: 342,
        dl_rate_limit: demoAltSpeed ? 2_097_152 : 0,
        up_rate_limit: demoAltSpeed ? 524_288 : 0,
        use_alt_speed_limits: demoAltSpeed,
      },
    };
    return data;
  }

  if (pathname === "/api/v2/transfer/toggleSpeedLimitsMode" && method === "POST") {
    demoAltSpeed = !demoAltSpeed;
    return "";
  }
  if (pathname === "/api/v2/transfer/info") {
    return {
      dl_info_speed: 44_669_337,
      up_info_speed: 7_140_965,
      dl_info_data: 148_200_000_000,
      up_info_data: 62_900_000_000,
      connection_status: "connected",
      dht_nodes: 342,
      dl_rate_limit: 0,
      up_rate_limit: 0,
    };
  }
  if (pathname === "/api/v2/torrents/start" || pathname === "/api/v2/torrents/resume") {
    const hashes = (form?.hashes || "").split("|");
    for (const t of Object.values(demoTorrents)) {
      if (hashes.includes("all") || hashes.includes(t.hash)) {
        t.state = t.progress >= 1 ? "uploading" : "downloading";
        if (t.progress < 1) t.dlspeed = 12_500_000;
      }
    }
    return "";
  }
  if (pathname === "/api/v2/torrents/stop" || pathname === "/api/v2/torrents/pause") {
    const hashes = (form?.hashes || "").split("|");
    for (const t of Object.values(demoTorrents)) {
      if (hashes.includes("all") || hashes.includes(t.hash)) {
        t.state = t.progress >= 1 ? "stoppedUP" : "stoppedDL";
        t.dlspeed = 0;
        t.upspeed = 0;
      }
    }
    return "";
  }
  if (pathname === "/api/v2/torrents/delete") {
    const hashes = (form?.hashes || "").split("|");
    for (const h of hashes) delete demoTorrents[h];
    return "";
  }
  if (pathname === "/api/v2/torrents/add") {
    const id = Math.random().toString(16).slice(2).padEnd(40, "0");
    demoTorrents[id] = {
      hash: id,
      name: form?.rename || form?.urls?.slice(0, 48) || "added-demo-torrent.iso",
      state: form?.stopped === "true" || form?.paused === "true" ? "stoppedDL" : "downloading",
      progress: 0.05,
      size: 1_500_000_000,
      total_size: 1_500_000_000,
      dlspeed: form?.stopped === "true" || form?.paused === "true" ? 0 : 8_200_000,
      upspeed: 0,
      downloaded: 75_000_000,
      uploaded: 0,
      ratio: 0,
      eta: 180,
      category: form?.category || "",
      tags: form?.tags || "",
      num_seeds: 24,
      num_leechs: 5,
      save_path: form?.savepath || "/data/downloads",
      added_on: Math.floor(Date.now() / 1000),
      completion_on: 0,
    };
    return "Ok.";
  }
  if (pathname === "/api/v2/torrents/properties") {
    const t = demoTorrents[params.get("hash") || ""];
    const props: TorrentProperties = {
      save_path: t?.save_path || "/data/downloads",
      total_size: t?.size || 0,
      total_downloaded: t?.downloaded || 0,
      total_uploaded: t?.uploaded || 0,
      creation_date: now - 86400 * 30,
      addition_date: t?.added_on || now,
      completion_date: t?.completion_on || 0,
      piece_size: 4_194_304,
      pieces_have: Math.floor((t?.progress || 0) * 1000),
      pieces_num: 1000,
      comment: "Demo torrent entry",
      time_elapsed: 3600,
      seeding_time: 1200,
      dl_limit: t?.dl_limit || 0,
      up_limit: t?.up_limit || 0,
    };
    return props;
  }
  if (pathname === "/api/v2/torrents/files") {
    return getDemoFiles(params.get("hash") || "");
  }
  if (pathname === "/api/v2/torrents/filePrio") {
    const files = getDemoFiles(form?.hash || "");
    const idx = Number(form?.id);
    const f = files.find((item) => item.index === idx);
    if (f) f.priority = Number(form?.priority ?? 1);
    return "";
  }
  if (pathname === "/api/v2/torrents/trackers") {
    const list: Tracker[] = [
      { url: "https://torrent.ubuntu.com/announce", status: 2, tier: 0, num_peers: 84, msg: "" },
      { url: "udp://tracker.opentrackr.org:1337/announce", status: 2, tier: 1, num_peers: 192, msg: "" },
    ];
    return list;
  }
  if (pathname === "/api/v2/torrents/categories") return demoCategories;
  if (pathname === "/api/v2/torrents/createCategory" || pathname === "/api/v2/torrents/editCategory") {
    if (form?.category) demoCategories[form.category] = { name: form.category, savePath: form.savePath || "" };
    return "";
  }
  if (pathname === "/api/v2/torrents/removeCategories") {
    for (const c of (form?.categories || "").split("\n")) delete demoCategories[c];
    return "";
  }
  if (pathname === "/api/v2/torrents/tags") return demoTags;
  if (pathname === "/api/v2/torrents/createTags") {
    const added = (form?.tags || "").split(",").map((s) => s.trim()).filter(Boolean);
    demoTags = [...new Set([...demoTags, ...added])];
    return "";
  }
  if (pathname === "/api/v2/torrents/deleteTags") {
    const removed = new Set((form?.tags || "").split(",").map((s) => s.trim()));
    demoTags = demoTags.filter((t) => !removed.has(t));
    return "";
  }
  if (pathname === "/api/v2/torrents/rename" && form?.hash && demoTorrents[form.hash]) {
    demoTorrents[form.hash].name = form.name || demoTorrents[form.hash].name;
    return "";
  }
  if (pathname === "/api/v2/torrents/setCategory") {
    for (const h of (form?.hashes || "").split("|")) {
      if (demoTorrents[h]) demoTorrents[h].category = form?.category || "";
    }
    return "";
  }
  if (pathname === "/api/v2/torrents/setLocation") {
    for (const h of (form?.hashes || "").split("|")) {
      if (demoTorrents[h]) demoTorrents[h].save_path = form?.location || "";
    }
    return "";
  }
  if (pathname === "/api/v2/app/preferences") return { ...demoPrefs };
  if (pathname === "/api/v2/app/setPreferences" && form?.json) {
    Object.assign(demoPrefs, JSON.parse(form.json));
    return "";
  }
  if (pathname === "/api/v2/search/plugins") return demoPlugins;
  if (pathname === "/api/v2/search/status") return demoJobs;
  if (pathname === "/api/v2/search/results") return { status: "Stopped", total: demoResults.length, results: demoResults };
  if (pathname === "/api/v2/search/start") return { id: 1 };
  if (pathname === "/api/v2/rss/items") return demoRss;
  if (pathname === "/api/v2/rss/rules") return {};
  if (pathname === "/api/v2/log/main") return demoLogs;
  if (pathname === "/api/v2/log/peers") return demoPeerLogs;
  return "";
}
