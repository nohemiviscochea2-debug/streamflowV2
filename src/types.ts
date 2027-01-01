export interface Server {
  name: string;
  url: string;
}

export interface Episode {
  number: number;
  title: string;
  servers: Server[];
  season?: number;
  thumbnailUrl?: string;
  description?: string;
  durationLabel?: string;
}

export interface SeasonMeta {
  seasonNumber: number;
  title: string;
  year?: string;
  status?: string;
  episodeCount?: number;
  malId?: number;
}

export interface AnimeSequelInfo {
  title: string;
  year?: string;
  malId?: number;
  type?: string;
}

export interface AnimeCatalogDetails {
  studio?: string;
  score?: string;
  status?: string;
  totalEpisodes?: string;
  source?: string;
  rating?: string;
  japaneseTitle?: string;
  hasSequel?: boolean;
  sequelTitle?: string;
  sequelMalId?: number;
  sequels?: AnimeSequelInfo[];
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
  seasonCount?: number;
  seasonInfo?: SeasonMeta[];
  animeDetails?: AnimeCatalogDetails;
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
  friends?: boolean;
  watchParty?: boolean;
  replies?: boolean;
  system?: boolean;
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

export type PostCategory =
  | "Memes"
  | "Humor"
  | "Reacciones"
  | "Fan Art"
  | "Edits"
  | "Recomendación"
  | "Reseña"
  | "Debate"
  | "Spoilers"
  | "Noticias"
  | "Música"
  | "General";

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

// ---------------------------------------------------------------------------
// StreamFlow 2.0 Types
// ---------------------------------------------------------------------------

export type UserRoleTier = "superadmin" | "admin" | "moderator" | "user";

export interface PlayerPreferences {
  audioLang: string;
  subtitleLang: string;
  subtitleOffset: number; // seconds (-10 to +10)
  playbackRate: number; // 0.5 to 2.0
  subtitleSize: "sm" | "md" | "lg";
  preferredQuality: "auto" | "1080p" | "720p" | "480p" | "360p";
}

export interface UserProfileDoc {
  id: string;
  name: string;
  avatar: string;
  isKids: boolean;
  language: string;
  subtitleLang: string;
  pauseHistory: boolean;
  privacyMode: "public" | "friends" | "private";
  favoriteIds: string[];
  favoriteGenres: string[];
  excludedGenres: string[];
  playerPrefs: PlayerPreferences;
  createdAt?: any;
  updatedAt?: any;
}

export interface HistoryEntry {
  contentId: string;
  title: string;
  type: ContentType;
  category: string;
  posterUrl?: string;
  lastTime: number;
  duration?: number;
  completed?: boolean;
  lastEpisode?: number;
  updatedAt: number;
}

export interface WatchPartyDoc {
  id: string;
  code: string;
  hostUid: string;
  hostName: string;
  contentId: string;
  contentTitle: string;
  contentType: ContentType;
  posterUrl?: string;
  episodeNumber?: number;
  isPlaying: boolean;
  playbackTime: number;
  playbackUpdatedAtMs: number;
  maxParticipants: number;
  participantUids: string[];
  participantNames?: Record<string, string>;
  kickedUids: string[];
  isOpen: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface WatchPartyMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: any;
}

export interface ContentReview {
  id: string;
  contentId: string;
  contentTitle?: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL?: string;
  rating: number;
  text: string;
  spoiler?: boolean;
  hidden?: boolean;
  reportCount?: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface RecommendationList {
  id: string;
  ownerUid: string;
  ownerName: string;
  title: string;
  description?: string;
  itemIds: string[];
  isPublic: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface UserNotificationItem {
  id: string;
  kind:
    | "friend_request"
    | "friend_accepted"
    | "message"
    | "watch_party_invite"
    | "reply"
    | "comment"
    | "system";
  title: string;
  body: string;
  read: boolean;
  senderUid: string;
  senderName?: string;
  linkId?: string;
  partyCode?: string;
  contentId?: string;
  createdAt?: any;
}

export interface UserPrivacySettings {
  profileVisibility: "public" | "friends" | "private";
  hideLastActive: boolean;
  showPhoto: boolean;
  friendRequestsPolicy: "everyone" | "nobody";
  messagesPolicy: "everyone" | "friends" | "nobody";
}

export interface OfflineDownloadItem {
  id: string;
  contentId: string;
  title: string;
  category: string;
  type: ContentType;
  posterUrl?: string;
  sourceUrl: string;
  mimeType: string;
  totalBytes: number;
  downloadedBytes: number;
  status: "downloading" | "paused" | "completed" | "error" | "corrupted";
  errorMessage?: string;
  updatedAt: number;
}

export interface PlayerErrorRecord {
  id: string;
  contentId: string;
  contentTitle?: string;
  serverName?: string;
  errorCode: string;
  message: string;
  platform: FeedbackDevice;
  reporterUid: string;
  resolved: boolean;
  createdAt?: any;
}

export interface AdminAuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  actorRole: Exclude<UserRoleTier, "user">;
  action: string;
  targetType: string;
  targetId?: string;
  reason?: string;
  createdAt?: any;
}

export interface ModerationReport {
  id: string;
  targetType: "review" | "post" | "user" | "watch_party";
  targetId: string;
  reason: string;
  detail?: string;
  reporterUid: string;
  status: "pending" | "reviewed" | "resolved" | "dismissed";
  createdAt?: any;
  updatedAt?: any;
}

export interface UserSuspensionDoc {
  uid: string;
  displayName?: string;
  reason: string;
  suspendedBy: string;
  createdAt?: any;
}

