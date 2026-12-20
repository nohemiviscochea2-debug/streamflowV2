export interface Server {
  name: string;
  url: string;
}

export interface Episode {
  number: number;
  title: string;
  servers: Server[];
}

export type ContentCategory =
  | "Movies"
  | "Series"
  | "Música"
  | "Anime"
  | "Doramas"
  | "Documentales"
  | "Animación"
  | "Videos Random"
  | "Adulto"
  | string;

export type ContentType = "movie" | "series" | "music";

export type AccentTheme = "red" | "blue" | "purple" | "silver";

export interface ContentItem {
  id: string;
  title: string;
  description: string;
  posterUrl: string;
  backdropUrl?: string;
  category: ContentCategory;
  type: ContentType;
  artist?: string;
  album?: string;
  addedAt: any;
  updatedAt?: any;
  servers?: Server[];
  episodes?: Episode[];
  tags?: string[];
  year?: string;
  isFeatured?: boolean;
  durationSeconds?: number;
  searchKeywords?: string[];
  availableCountries?: string[];
}

export interface CountryOption {
  code: string;
  name: string;
  flag: string;
}

export const SUPPORTED_COUNTRIES: CountryOption[] = [
  { code: "PE", name: "Perú", flag: "🇵🇪" },
  { code: "MX", name: "México", flag: "🇲🇽" },
  { code: "AR", name: "Argentina", flag: "🇦🇷" },
  { code: "CO", name: "Colombia", flag: "🇨🇴" },
  { code: "ES", name: "España", flag: "🇪🇸" },
  { code: "CL", name: "Chile", flag: "🇨🇱" },
  { code: "US", name: "Estados Unidos", flag: "🇺🇸" },
  { code: "EC", name: "Ecuador", flag: "🇪🇨" },
  { code: "BO", name: "Bolivia", flag: "🇧🇴" },
  { code: "UY", name: "Uruguay", flag: "🇺🇾" },
  { code: "PY", name: "Paraguay", flag: "🇵🇾" },
  { code: "VE", name: "Venezuela", flag: "🇻🇪" },
  { code: "BR", name: "Brasil", flag: "🇧🇷" },
  { code: "GT", name: "Guatemala", flag: "🇬🇹" },
  { code: "CR", name: "Costa Rica", flag: "🇨🇷" },
  { code: "PA", name: "Panamá", flag: "🇵🇦" },
  { code: "DO", name: "Rep. Dominicana", flag: "🇩🇴" },
];

export interface UserProgress {
  contentId: string;
  lastTime: number;
  duration?: number;
  completed?: boolean;
  lastEpisode?: number;
  updatedAt: any;
}

export interface MusicPlaylist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  updatedAt: number;
}

export interface NotificationPrefs {
  releases: boolean;
  music: boolean;
  account: boolean;
  chat?: boolean;
  announcements?: boolean;
}

export interface CoverSearchResult {
  url: string;
  thumbnailUrl?: string;
  title: string;
  source: "TVMaze" | "iTunes" | "Jikan" | "Deezer" | string;
  year?: string;
  subtitle?: string;
  aspect?: "portrait" | "square" | "landscape";
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  searchName: string;
  photoURL?: string;
  friendCode: string;
  lastActiveAt?: any;
  updatedAt?: any;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromPhotoURL?: string;
  fromFriendCode?: string;
  toName?: string;
  toPhotoURL?: string;
  status: "pending" | "accepted" | "declined";
  createdAt: any;
  updatedAt?: any;
}

export interface Friendship {
  id: string;
  participants: string[];
  blockedBy?: string | null;
  createdAt: any;
  updatedAt?: any;
}

export interface SharedContentSnapshot {
  id: string;
  title: string;
  type: ContentType;
  category: string;
  posterUrl?: string;
}

export interface ChatThread {
  id: string;
  participants: string[];
  lastMessageText: string;
  lastSenderId: string;
  lastMessageAt: any;
  unreadBy?: Record<string, number>;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  kind: "text" | "share_content";
  text: string;
  sharedContent?: SharedContentSnapshot;
  reactions?: Record<string, string>;
  createdAt: any;
}

export interface AppAnnouncement {
  id: string;
  title: string;
  body: string;
  kind: "release" | "music" | "announcement";
  contentId?: string;
  posterUrl?: string;
  createdBy?: string;
  createdAt: any;
}

export interface TrashContentItem extends ContentItem {
  deletedAt: any;
  deletedBy?: string;
}

export interface AppAdminDoc {
  id: string;
  email: string;
  addedBy: string;
  createdAt: any;
}

export interface ChatBanDoc {
  uid: string;
  displayName?: string;
  reason?: string;
  bannedBy: string;
  createdAt: any;
}
