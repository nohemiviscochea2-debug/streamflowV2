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

export type SeasonalEventId =
  | "none"
  | "christmas"
  | "new_year"
  | "halloween"
  | "valentine"
  | "day_of_dead"
  | "st_patrick"
  | "carnival"
  | "spring"
  | "summer"
  | "autumn"
  | "cinema_night";

export interface SeasonalScheduleRule {
  id: string;
  eventId: Exclude<SeasonalEventId, "none">;
  startMonthDay: string; // "MM-DD"
  endMonthDay: string; // "MM-DD" (supports year-wrap like "12-20" -> "01-05")
  bannerText?: string;
}

export interface SeasonalEventConfig {
  eventId: SeasonalEventId;
  bannerText?: string;
  particlesEnabled: boolean;
  showGarland: boolean;
  autoScheduleEnabled?: boolean;
  schedules?: SeasonalScheduleRule[];
  updatedBy?: string;
  updatedAt?: any;
}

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

export interface ChatReplySnapshot {
  id: string;
  senderName: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  kind: "text" | "share_content";
  text: string;
  sharedContent?: SharedContentSnapshot;
  replyTo?: ChatReplySnapshot;
  reactions?: Record<string, string>;
  editedAt?: any;
  createdAt: any;
}

export interface CommunityMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoURL?: string;
  kind: "text" | "share_content";
  text: string;
  sharedContent?: SharedContentSnapshot;
  replyTo?: ChatReplySnapshot;
  reactions?: Record<string, string>;
  editedAt?: any;
  createdAt: any;
}

export type PostCategory = "Recomendación" | "Reseña" | "Debate" | "Noticias" | "Música" | "General";

export interface CommunityPost {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL?: string;
  category: PostCategory;
  title?: string;
  text: string;
  imageUrl?: string;
  sharedContent?: SharedContentSnapshot;
  likeUids: string[];
  commentsCount: number;
  pinned?: boolean;
  editedAt?: any;
  createdAt: any;
  updatedAt?: any;
}

export interface CommunityComment {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL?: string;
  text: string;
  parentCommentId?: string | null;
  replyToName?: string | null;
  createdAt: any;
  updatedAt?: any;
}

export type FeedbackKind = "bug" | "suggestion";
export type FeedbackDevice = "web" | "mobile" | "tv" | "apk";
export type FeedbackStatus = "pending" | "reviewing" | "resolved";

export interface FeedbackReport {
  id: string;
  kind: FeedbackKind;
  title: string;
  description: string;
  device: FeedbackDevice;
  status: FeedbackStatus;
  createdByUid?: string | null;
  createdByName?: string;
  createdByEmail?: string | null;
  adminNote?: string;
  createdAt: any;
  updatedAt?: any;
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
