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

