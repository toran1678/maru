import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  CreateEventSchema,
  UpdateEventSchema,
  type CalendarEventsResponse,
  type CalendarOccurrence,
} from "@maru/shared";
import type { AppEnv } from "../config/env.js";
import type { Database } from "../db/index.js";
import { events, users } from "../db/schema.js";
import { createAuthGuards } from "../lib/auth-middleware.js";
import {
  buildSolarYmdWithFeb29Fallback,
  diffDaysYmd,
  formatKstDate,
  getKstDateParts,
  lunarToSolarYmd,
  pad2,
  parseDateStringParts,
  solarToLunarLabel,
} from "../lib/lunar.js";

export async function computeOccurrencesInRange(
  db: Database,
  options: {
    startYmd: string;
    endYmd: string;
    todayYmd: string;
    currentUserId?: string;
    currentUserRole?: "admin" | "member";
  }
): Promise<CalendarOccurrence[]> {
  const { startYmd, endYmd, todayYmd, currentUserId, currentUserRole } = options;
  const startParts = parseDateStringParts(startYmd);
  const endParts = parseDateStringParts(endYmd);
  if (!startParts || !endParts) return [];

  const [eventRows, userRows] = await Promise.all([
    db.select().from(events).orderBy(asc(events.startAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        nickname: users.nickname,
        birthday: users.birthday,
        birthdayIsLunar: users.birthdayIsLunar,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.isActive, true)),
  ]);

  const userMap = new Map(
    userRows.map((u) => [u.id, { id: u.id, nickname: u.nickname, name: u.name }])
  );

  const candidateYears: number[] = [];
  for (let y = startParts.year - 1; y <= endParts.year + 1; y++) {
    candidateYears.push(y);
  }

  const occurrences: CalendarOccurrence[] = [];

  for (const ev of eventRows) {
    const startPartsKst = getKstDateParts(ev.startAt);
    const creator = userMap.get(ev.createdBy) ?? null;
    const canEdit =
      currentUserId === ev.createdBy || currentUserRole === "admin";
    const timeSuffix = `${pad2(startPartsKst.hours)}:${pad2(startPartsKst.minutes)}:00+09:00`;
    const durationMs = ev.endAt ? ev.endAt.getTime() - ev.startAt.getTime() : 0;

    if (ev.recurrence === "none") {
      const occYmd =
        ev.calendarType === "lunar"
          ? lunarToSolarYmd(
              startPartsKst.year,
              startPartsKst.month,
              startPartsKst.day,
              ev.isLeapMonth
            )
          : `${startPartsKst.year}-${pad2(startPartsKst.month)}-${pad2(startPartsKst.day)}`;

      if (occYmd && occYmd >= startYmd && occYmd <= endYmd) {
        const occStart = ev.isAllDay
          ? `${occYmd}T00:00:00+09:00`
          : `${occYmd}T${timeSuffix}`;
        const occEnd =
          ev.endAt && durationMs > 0
            ? new Date(new Date(occStart).getTime() + durationMs).toISOString()
            : null;

        occurrences.push({
          id: `event:${ev.id}:${occYmd}`,
          source: "event",
          eventId: ev.id,
          title: ev.title,
          description: ev.description,
          occurrenceDate: occYmd,
          startAt: occStart,
          endAt: occEnd,
          isAllDay: ev.isAllDay,
          recurrence: ev.recurrence,
          calendarType: ev.calendarType,
          isLeapMonth: ev.isLeapMonth,
          lunarDateLabel:
            ev.calendarType === "lunar"
              ? solarToLunarLabel(
                  startPartsKst.month,
                  startPartsKst.day,
                  ev.isLeapMonth
                )
              : null,
          eventType: ev.eventType,
          dDay: diffDaysYmd(occYmd, todayYmd),
          createdBy: creator,
          canEdit,
        });
      }
      continue;
    }

    // Yearly recurring event (solar or lunar)
    const seenDates = new Set<string>();
    for (const year of candidateYears) {
      if (year < startPartsKst.year) continue;
      const occYmd =
        ev.calendarType === "lunar"
          ? lunarToSolarYmd(
              year,
              startPartsKst.month,
              startPartsKst.day,
              ev.isLeapMonth
            )
          : buildSolarYmdWithFeb29Fallback(
              year,
              startPartsKst.month,
              startPartsKst.day
            );

      if (!occYmd || occYmd < startYmd || occYmd > endYmd || seenDates.has(occYmd)) {
        continue;
      }
      seenDates.add(occYmd);

      const occStart = ev.isAllDay
        ? `${occYmd}T00:00:00+09:00`
        : `${occYmd}T${timeSuffix}`;
      const occEnd =
        ev.endAt && durationMs > 0
          ? new Date(new Date(occStart).getTime() + durationMs).toISOString()
          : null;

      occurrences.push({
        id: `event:${ev.id}:${occYmd}`,
        source: "event",
        eventId: ev.id,
        title: ev.title,
        description: ev.description,
        occurrenceDate: occYmd,
        startAt: occStart,
        endAt: occEnd,
        isAllDay: ev.isAllDay,
        recurrence: ev.recurrence,
        calendarType: ev.calendarType,
        isLeapMonth: ev.isLeapMonth,
        lunarDateLabel:
          ev.calendarType === "lunar"
            ? solarToLunarLabel(
                startPartsKst.month,
                startPartsKst.day,
                ev.isLeapMonth
              )
            : null,
        eventType: ev.eventType,
        dDay: diffDaysYmd(occYmd, todayYmd),
        createdBy: creator,
        canEdit,
      });
    }
  }

  // Family member birthdays from users table
  for (const member of userRows) {
    if (!member.birthday) continue;
    const bParts = parseDateStringParts(member.birthday);
    if (!bParts) continue;

    const seenDates = new Set<string>();
    for (const year of candidateYears) {
      const occYmd = member.birthdayIsLunar
        ? lunarToSolarYmd(year, bParts.month, bParts.day, false)
        : buildSolarYmdWithFeb29Fallback(year, bParts.month, bParts.day);

      if (!occYmd || occYmd < startYmd || occYmd > endYmd || seenDates.has(occYmd)) {
        continue;
      }
      seenDates.add(occYmd);

      occurrences.push({
        id: `birthday:${member.id}:${occYmd}`,
        source: "user_birthday",
        eventId: null,
        title: `${member.nickname} 생일`,
        description: null,
        occurrenceDate: occYmd,
        startAt: `${occYmd}T00:00:00+09:00`,
        endAt: null,
        isAllDay: true,
        recurrence: "yearly",
        calendarType: member.birthdayIsLunar ? "lunar" : "solar",
        isLeapMonth: false,
        lunarDateLabel: member.birthdayIsLunar
          ? solarToLunarLabel(bParts.month, bParts.day, false)
          : null,
        eventType: "birthday",
        dDay: diffDaysYmd(occYmd, todayYmd),
        createdBy: { id: member.id, nickname: member.nickname, name: member.name },
        canEdit: false,
      });
    }
  }

  occurrences.sort((a, b) => {
    if (a.occurrenceDate !== b.occurrenceDate) {
      return a.occurrenceDate.localeCompare(b.occurrenceDate);
    }
    return a.startAt.localeCompare(b.startAt);
  });

  return occurrences;
}

export async function registerEventRoutes(
  app: FastifyInstance,
  deps: { env: AppEnv; db: Database }
) {
  const { db } = deps;
  const { requireAuth } = createAuthGuards(deps);

  app.get<{
    Querystring: { start?: string; end?: string };
    Reply: CalendarEventsResponse;
  }>("/api/events", { preHandler: requireAuth }, async (request, reply) => {
    const now = new Date();
    const todayYmd = formatKstDate(now);
    const todayParts = parseDateStringParts(todayYmd)!;

    const defaultStart = `${todayParts.year}-${pad2(todayParts.month)}-01`;
    const lastDay = new Date(Date.UTC(todayParts.year, todayParts.month, 0)).getUTCDate();
    const defaultEnd = `${todayParts.year}-${pad2(todayParts.month)}-${pad2(lastDay)}`;

    const startYmd = request.query.start ?? defaultStart;
    const endYmd = request.query.end ?? defaultEnd;

    if (!parseDateStringParts(startYmd) || !parseDateStringParts(endYmd)) {
      return reply
        .code(400)
        .send({ message: "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD)." } as never);
    }

    const upcomingEnd = formatKstDate(
      new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000)
    );

    const currentUser = request.currentUser!;

    const [occurrences, upcoming] = await Promise.all([
      computeOccurrencesInRange(db, {
        startYmd,
        endYmd,
        todayYmd,
        currentUserId: currentUser.id,
        currentUserRole: currentUser.role,
      }),
      computeOccurrencesInRange(db, {
        startYmd: todayYmd,
        endYmd: upcomingEnd,
        todayYmd,
        currentUserId: currentUser.id,
        currentUserRole: currentUser.role,
      }),
    ]);

    return {
      occurrences,
      upcoming: upcoming.slice(0, 12),
    };
  });

  app.post("/api/events", { preHandler: requireAuth }, async (request, reply) => {
    const input = CreateEventSchema.parse(request.body);
    const startAt = new Date(input.startAt);
    const endAt = input.endAt ? new Date(input.endAt) : null;

    if (endAt && endAt < startAt) {
      return reply
        .code(400)
        .send({ message: "종료 시간은 시작 시간 이후여야 합니다." });
    }

    const [created] = await db
      .insert(events)
      .values({
        title: input.title,
        description: input.description ?? null,
        startAt,
        endAt,
        isAllDay: input.isAllDay,
        recurrence: input.recurrence,
        calendarType: input.calendarType,
        isLeapMonth: input.calendarType === "lunar" ? input.isLeapMonth : false,
        eventType: input.eventType,
        createdBy: request.currentUser!.id,
      })
      .returning();

    return reply.code(201).send({ event: created });
  });

  app.patch<{ Params: { id: string } }>(
    "/api/events/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const input = UpdateEventSchema.parse(request.body);
      const [existing] = await db
        .select()
        .from(events)
        .where(eq(events.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ message: "일정을 찾을 수 없습니다." });
      }

      const currentUser = request.currentUser!;
      if (existing.createdBy !== currentUser.id && currentUser.role !== "admin") {
        return reply.code(403).send({ message: "일정을 수정할 권한이 없습니다." });
      }

      const nextStartAt = input.startAt ? new Date(input.startAt) : existing.startAt;
      const nextEndAt =
        input.endAt !== undefined
          ? input.endAt
            ? new Date(input.endAt)
            : null
          : existing.endAt;

      if (nextEndAt && nextEndAt < nextStartAt) {
        return reply
          .code(400)
          .send({ message: "종료 시간은 시작 시간 이후여야 합니다." });
      }

      const nextCalendarType = input.calendarType ?? existing.calendarType;

      const [updated] = await db
        .update(events)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          startAt: nextStartAt,
          endAt: nextEndAt,
          ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
          ...(input.recurrence !== undefined ? { recurrence: input.recurrence } : {}),
          calendarType: nextCalendarType,
          isLeapMonth:
            nextCalendarType === "lunar"
              ? (input.isLeapMonth ?? existing.isLeapMonth)
              : false,
          ...(input.eventType !== undefined ? { eventType: input.eventType } : {}),
          updatedAt: new Date(),
        })
        .where(eq(events.id, existing.id))
        .returning();

      return { event: updated };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/events/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const [existing] = await db
        .select()
        .from(events)
        .where(eq(events.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ message: "일정을 찾을 수 없습니다." });
      }

      const currentUser = request.currentUser!;
      if (existing.createdBy !== currentUser.id && currentUser.role !== "admin") {
        return reply.code(403).send({ message: "일정을 삭제할 권한이 없습니다." });
      }

      await db.delete(events).where(eq(events.id, existing.id));
      return { ok: true };
    }
  );
}

