import { z } from "zod";

export const USER_ROLES = ["admin", "member"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const MEDIA_TYPES = ["image", "video"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const MEDIA_STATUSES = ["pending", "processing", "ready", "failed"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const EVENT_RECURRENCES = ["none", "yearly"] as const;
export type EventRecurrence = (typeof EVENT_RECURRENCES)[number];

export const CALENDAR_TYPES = ["solar", "lunar"] as const;
export type CalendarType = (typeof CALENDAR_TYPES)[number];

export const EVENT_TYPES = ["general", "birthday", "anniversary", "memorial"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const CHAT_ROOM_TYPES = ["family", "group"] as const;
export type ChatRoomType = (typeof CHAT_ROOM_TYPES)[number];

export const REACTION_KEYS = [
  "heart",
  "laugh",
  "thumbs_up",
  "clap",
  "tear",
  "sparkle",
] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

export const PushPreferencesSchema = z.object({
  posts: z.boolean().default(true),
  comments: z.boolean().default(true),
  events: z.boolean().default(true),
  chat: z.boolean().default(true),
});
export type PushPreferences = z.infer<typeof PushPreferencesSchema>;

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  database: "connected" | "disconnected";
  timestamp: string;
}

// ==========================================
// Auth & User Schemas (Step 2)
// ==========================================

const trimmedName = z.string().trim().min(1, "이름을 입력해 주세요.").max(30, "이름은 30자 이하로 입력해 주세요.");
const trimmedNickname = z
  .string()
  .trim()
  .min(2, "닉네임은 2자 이상 입력해 주세요.")
  .max(24, "닉네임은 24자 이하로 입력해 주세요.");
const passwordOrPin = z
  .string()
  .min(4, "비밀번호(또는 PIN)는 4자 이상이어야 합니다.")
  .max(64, "비밀번호는 64자 이하로 입력해 주세요.");
const optionalBirthday = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "생일 형식이 올바르지 않습니다 (YYYY-MM-DD).")
  .nullable()
  .optional();

export const SetupAdminSchema = z.object({
  name: trimmedName,
  nickname: trimmedNickname,
  password: passwordOrPin,
  birthday: optionalBirthday,
  birthdayIsLunar: z.boolean().optional().default(false),
});
export type SetupAdminInput = z.infer<typeof SetupAdminSchema>;

export const RegisterWithInviteSchema = z.object({
  code: z.string().trim().min(4, "유효한 초대 코드가 아닙니다."),
  name: trimmedName,
  nickname: trimmedNickname,
  password: passwordOrPin,
  birthday: optionalBirthday,
  birthdayIsLunar: z.boolean().optional().default(false),
  deviceLabel: z.string().trim().max(60).optional(),
});
export type RegisterWithInviteInput = z.infer<typeof RegisterWithInviteSchema>;

export const LoginSchema = z.object({
  nickname: trimmedNickname,
  password: z.string().min(1, "비밀번호를 입력해 주세요.").max(64),
  deviceLabel: z.string().trim().max(60).optional(),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const UpdateMeSchema = z.object({
  name: trimmedName.optional(),
  nickname: trimmedNickname.optional(),
  birthday: optionalBirthday,
  birthdayIsLunar: z.boolean().optional(),
  largeTextMode: z.boolean().optional(),
  pushPreferences: PushPreferencesSchema.optional(),
  currentPassword: z.string().min(1).max(64).optional(),
  newPassword: passwordOrPin.optional(),
});
export type UpdateMeInput = z.infer<typeof UpdateMeSchema>;

export const CreateInviteSchema = z.object({
  note: z.string().trim().max(60, "메모는 60자 이하로 입력해 주세요.").optional(),
  expiresInDays: z.coerce.number().int().min(1).max(90).default(7),
});
export type CreateInviteInput = z.infer<typeof CreateInviteSchema>;

export const UpdateUserStatusSchema = z.object({
  isActive: z.boolean(),
});
export type UpdateUserStatusInput = z.infer<typeof UpdateUserStatusSchema>;

export const UpdateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
});
export type UpdateUserRoleInput = z.infer<typeof UpdateUserRoleSchema>;

export const ResetUserPasswordSchema = z.object({
  newPassword: passwordOrPin,
});
export type ResetUserPasswordInput = z.infer<typeof ResetUserPasswordSchema>;

export interface AuthUser {
  id: string;
  name: string;
  nickname: string;
  avatarUrl: string | null;
  role: UserRole;
  birthday: string | null;
  birthdayIsLunar: boolean;
  isActive: boolean;
  largeTextMode: boolean;
  pushPreferences: PushPreferences;
  createdAt: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
}

export interface InviteValidationResponse {
  valid: boolean;
  reason?: "not_found" | "expired" | "used";
  note?: string | null;
  expiresAt?: string;
}

export interface InviteListItem {
  id: string;
  code: string;
  note: string | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  createdBy: { id: string; nickname: string; name: string };
  usedBy: { id: string; nickname: string; name: string } | null;
}

export interface AdminUserItem {
  id: string;
  name: string;
  nickname: string;
  role: UserRole;
  birthday: string | null;
  birthdayIsLunar: boolean;
  isActive: boolean;
  createdAt: string;
}

// ==========================================
// Feed, Media, Comments, Reactions, Albums (Step 3)
// ==========================================

export const MAX_MEDIA_SIZE_BYTES = 1024 * 1024 * 1024; // 1GB
export const DEFAULT_UPLOAD_CHUNK_BYTES = 10 * 1024 * 1024; // 10MB (Cloudflare 100MB 제한 여유)

export const InitUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z
    .string()
    .trim()
    .refine(
      (v) => v.startsWith("image/") || v.startsWith("video/"),
      "사진 또는 동영상 파일만 업로드할 수 있습니다."
    ),
  sizeBytes: z.coerce
    .number()
    .int()
    .positive()
    .max(MAX_MEDIA_SIZE_BYTES, "파일 크기는 1GB 이하만 지원합니다."),
  totalChunks: z.coerce.number().int().min(1).max(500),
  takenAt: z.string().datetime().nullable().optional(),
});
export type InitUploadInput = z.infer<typeof InitUploadSchema>;

export interface InitUploadResponse {
  uploadId: string;
  chunkSizeBytes: number;
}

export interface MediaItem {
  id: string;
  postId: string | null;
  type: MediaType;
  status: MediaStatus;
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  takenAt: string | null;
  sizeBytes: number;
  sortOrder: number;
  createdAt: string;
  thumbnailUrl: string;
  streamUrl: string;
  originalUrl: string;
}

export interface FamilyAuthorItem {
  id: string;
  name: string;
  nickname: string;
  avatarUrl: string | null;
  role: UserRole;
}

export const CreatePostSchema = z
  .object({
    content: z.string().trim().max(5000, "게시글은 5,000자 이하로 작성해 주세요.").default(""),
    mediaIds: z.array(z.string().uuid()).max(30).default([]),
  })
  .refine(
    (data) => data.content.length > 0 || data.mediaIds.length > 0,
    "내용을 입력하거나 사진·영상을 1개 이상 올려주세요."
  );
export type CreatePostInput = z.infer<typeof CreatePostSchema>;

export const UpdatePostSchema = z.object({
  content: z.string().trim().min(1, "내용을 입력해 주세요.").max(5000),
});
export type UpdatePostInput = z.infer<typeof UpdatePostSchema>;

export const PinPostSchema = z.object({
  isPinned: z.boolean(),
});
export type PinPostInput = z.infer<typeof PinPostSchema>;

export const CreateCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "댓글 내용을 입력해 주세요.")
    .max(1000, "댓글은 1,000자 이하로 입력해 주세요."),
  parentId: z.string().uuid().nullable().optional(),
});
export type CreateCommentInput = z.infer<typeof CreateCommentSchema>;

export const ToggleReactionSchema = z.object({
  emoji: z.enum(REACTION_KEYS),
});
export type ToggleReactionInput = z.infer<typeof ToggleReactionSchema>;

export interface CommentItem {
  id: string;
  postId: string;
  parentId: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
  author: FamilyAuthorItem;
}

export interface ReactionSummary {
  emoji: ReactionKey;
  count: number;
  reactedByMe: boolean;
}

export interface PostItem {
  id: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  author: FamilyAuthorItem;
  media: MediaItem[];
  reactions: ReactionSummary[];
  commentCount: number;
}

export interface FeedResponse {
  posts: PostItem[];
  nextCursor: string | null;
}

export interface AlbumPeriodSummary {
  year: number;
  month: number;
  count: number;
}

export interface AlbumsResponse {
  items: MediaItem[];
  nextCursor: string | null;
  periods: AlbumPeriodSummary[];
}

// ==========================================
// Calendar Events & Web Push (Step 4)
// ==========================================

export const CreateEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "일정 제목을 입력해 주세요.")
    .max(100, "제목은 100자 이하로 입력해 주세요."),
  description: z.string().trim().max(1000).nullable().optional(),
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }).nullable().optional(),
  isAllDay: z.boolean().default(true),
  recurrence: z.enum(EVENT_RECURRENCES).default("none"),
  calendarType: z.enum(CALENDAR_TYPES).default("solar"),
  isLeapMonth: z.boolean().default(false),
  eventType: z.enum(EVENT_TYPES).default("general"),
});
export type CreateEventInput = z.infer<typeof CreateEventSchema>;

export const UpdateEventSchema = CreateEventSchema.partial();
export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;

export interface CalendarOccurrence {
  id: string;
  source: "event" | "user_birthday";
  eventId: string | null;
  title: string;
  description: string | null;
  occurrenceDate: string; // YYYY-MM-DD (solar KST)
  startAt: string;
  endAt: string | null;
  isAllDay: boolean;
  recurrence: EventRecurrence;
  calendarType: CalendarType;
  isLeapMonth: boolean;
  lunarDateLabel: string | null;
  eventType: EventType;
  dDay: number;
  createdBy: { id: string; nickname: string; name: string } | null;
  canEdit: boolean;
}

export interface CalendarEventsResponse {
  occurrences: CalendarOccurrence[];
  upcoming: CalendarOccurrence[];
}

export const PushSubscriptionSchema = z.object({
  endpoint: z.string().url("유효한 푸시 엔드포인트가 아닙니다."),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionSchema>;

export interface PushStatusResponse {
  configured: boolean;
  vapidPublicKey: string | null;
  subscriptionCount: number;
}

// ==========================================
// Real-time Family Chat (Step 5)
// ==========================================

export const CreateChatRoomSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "채팅방 이름을 입력해 주세요.")
    .max(40, "채팅방 이름은 40자 이하로 입력해 주세요."),
  memberIds: z
    .array(z.string().uuid())
    .min(1, "함께할 가족 구성원을 1명 이상 선택해 주세요."),
});
export type CreateChatRoomInput = z.infer<typeof CreateChatRoomSchema>;

export const SendChatMessageSchema = z
  .object({
    content: z.string().trim().max(2000).nullable().optional(),
    mediaId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (d) => Boolean((d.content && d.content.length > 0) || d.mediaId),
    "메시지를 입력하거나 사진·영상을 선택해 주세요."
  );
export type SendChatMessageInput = z.infer<typeof SendChatMessageSchema>;

export const SaveChatMediaToFeedSchema = z.object({
  content: z.string().trim().max(5000).optional(),
});
export type SaveChatMediaToFeedInput = z.infer<typeof SaveChatMediaToFeedSchema>;

export interface ChatMessageItem {
  id: string;
  roomId: string;
  content: string | null;
  media: MediaItem | null;
  sender: FamilyAuthorItem;
  createdAt: string;
}

export interface ChatRoomSummary {
  id: string;
  name: string;
  type: ChatRoomType;
  memberCount: number;
  unreadCount: number;
  lastMessage: ChatMessageItem | null;
  createdAt: string;
}

export interface ChatRoomListResponse {
  rooms: ChatRoomSummary[];
  totalUnread: number;
}

export interface ChatMessagesResponse {
  room: {
    id: string;
    name: string;
    type: ChatRoomType;
    members: FamilyAuthorItem[];
  };
  messages: ChatMessageItem[];
  nextCursor: string | null;
}

// ==========================================
// Admin System & Backup Status (Step 6)
// ==========================================

export interface BackupStatusRecord {
  lastBackupAt: string;
  status: "ok" | "failed";
  dumpFile?: string;
  dumpSizeBytes?: number;
  remoteSynced?: boolean;
  message?: string;
}

export interface AdminSystemStatusResponse {
  database: "connected" | "disconnected";
  vapidConfigured: boolean;
  ffmpegAvailable: boolean;
  mediaFileCount: number;
  mediaTotalBytes: number;
  backup: BackupStatusRecord | null;
}
