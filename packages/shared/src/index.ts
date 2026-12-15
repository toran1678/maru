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
