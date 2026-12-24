export type StatusKey =
  | "all"
  | "downloading"
  | "seeding"
  | "paused"
  | "completed"
  | "error";

export type SortColumn =
  | "name"
  | "status"
  | "progress"
  | "size"
  | "dlspeed"
  | "upspeed"
  | "eta"
  | "ratio"
  | "added_on";

export type SortDirection = "asc" | "desc";

export interface Torrent {
  hash: string;
  name: string;
  state: string;
  progress: number;
  size: number;
  total_size: number;
  dlspeed: number;
  upspeed: number;
  downloaded: number;
  uploaded: number;
  ratio: number;
  eta: number;
  category: string;
  tags: string;
  num_seeds: number;
  num_leechs: number;
  save_path: string;
  added_on: number;
  completion_on: number;
  dl_limit?: number;
  up_limit?: number;
  ratio_limit?: number;
  seeding_time_limit?: number;
  inactive_seeding_time_limit?: number;
  seq_dl?: boolean;
  f_l_piece_prio?: boolean;
  force_start?: boolean;
  super_seeding?: boolean;
  auto_tmm?: boolean;
}

export interface ServerState {
  dl_info_speed: number;
  up_info_speed: number;
  dl_info_data: number;
  up_info_data: number;
  free_space_on_disk: number;
  connection_status: "connected" | "firewalled" | "disconnected" | string;
  dht_nodes: number;
  dl_rate_limit: number;
  up_rate_limit: number;
  use_alt_speed_limits: boolean;
}

export interface CategoryInfo {
  name: string;
  savePath: string;
}

export interface MainData {
  rid: number;
  full_update?: boolean;
  torrents?: Record<string, Partial<Torrent>>;
  torrents_removed?: string[];
  server_state?: Partial<ServerState>;
  categories?: Record<string, CategoryInfo>;
  categories_removed?: string[];
  tags?: string[];
  tags_removed?: string[];
}

export interface TorrentFile {
  index: number;
  name: string;
  size: number;
  progress: number;
  priority: number;
}

export interface Tracker {
  url: string;
  status: number;
  tier: number;
  num_peers: number;
  num_seeds?: number;
  msg: string;
}

export interface TorrentProperties {
  save_path: string;
  total_size: number;
  total_downloaded: number;
  total_uploaded: number;
  creation_date: number;
  addition_date: number;
  completion_date: number;
  piece_size: number;
  pieces_have: number;
  pieces_num: number;
  comment: string;
  time_elapsed: number;
  seeding_time: number;
  dl_limit: number;
  up_limit: number;
}

export interface TorrentPeer {
  ip: string;
  port: number;
  client: string;
  country?: string;
  dl_speed: number;
  up_speed: number;
  progress: number;
  flags: string;
}

export interface SearchPlugin {
  name: string;
  fullName: string;
  version: string;
  url: string;
  enabled: boolean;
  supportedCategories: Array<{ id: string; name: string }>;
}

export interface SearchJob {
  id: number;
  status: "Running" | "Stopped" | string;
  total: number;
}

export interface SearchResult {
  fileName: string;
  fileSize: number;
  fileUrl: string;
  descrLink: string;
  nbSeeders: number;
  nbLeechers: number;
  siteUrl: string;
}

export interface RssArticle {
  id: string;
  title: string;
  date?: string;
  author?: string;
  description?: string;
  link?: string;
  torrentURL?: string;
  isRead?: boolean;
}

export interface RssFeedData {
  uid: string;
  url: string;
  title?: string;
  lastBuildDate?: string;
  isLoading?: boolean;
  hasError?: boolean;
  articles?: RssArticle[];
}

export interface MainLogEntry {
  id: number;
  message: string;
  timestamp: number;
  type: number;
}

export interface PeerLogEntry {
  id: number;
  ip: string;
  timestamp: number;
  blocked: boolean;
  reason: string;
}

export interface Filters {
  search: string;
  status: StatusKey;
  category: string;
  tag: string;
  sortBy: SortColumn;
  sortDir: SortDirection;
}
