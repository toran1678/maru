import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Gift,
  Pencil,
  Trash2,
} from "lucide-react";
import type {
  CalendarEventsResponse,
  CalendarOccurrence,
  CalendarType,
  EventRecurrence,
  EventType,
} from "@maru/shared";
import { ApiError, apiFetch } from "../lib/api.js";

const EVENT_TYPE_LABELS: Record<EventType, string> = {
  general: "일반 일정",
  birthday: "생일",
  anniversary: "기념일",
  memorial: "명절 · 기일",
};

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toYmd(year: number, month: number, day: number) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function getTodayKstYmd() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDDayBadge(dDay: number): string {
  if (dDay === 0) return "오늘";
  if (dDay > 0) return `D-${dDay}`;
  return `D+${Math.abs(dDay)}`;
}

export function CalendarPage() {
  const todayYmd = useMemo(() => getTodayKstYmd(), []);
  const [todayYear, todayMonth] = useMemo(
    () => todayYmd.split("-").map((v) => Number.parseInt(v, 10)),
    [todayYmd]
  );

  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [cursorYear, setCursorYear] = useState<number>(todayYear ?? 2026);
  const [cursorMonth, setCursorMonth] = useState<number>(todayMonth ?? 12);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);

  const [occurrences, setOccurrences] = useState<CalendarOccurrence[]>([]);
  const [upcoming, setUpcoming] = useState<CalendarOccurrence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Event form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateStr, setDateStr] = useState(todayYmd);
  const [isAllDay, setIsAllDay] = useState(true);
  const [timeStr, setTimeStr] = useState("12:00");
  const [calendarType, setCalendarType] = useState<CalendarType>("solar");
  const [isLeapMonth, setIsLeapMonth] = useState(false);
  const [recurrence, setRecurrence] = useState<EventRecurrence>("none");
  const [eventType, setEventType] = useState<EventType>("general");
  const [submitting, setSubmitting] = useState(false);

  const monthRange = useMemo(() => {
    const first = toYmd(cursorYear, cursorMonth, 1);
    const lastDay = new Date(Date.UTC(cursorYear, cursorMonth, 0)).getUTCDate();
    const last = toYmd(cursorYear, cursorMonth, lastDay);
    return { first, last, lastDay };
  }, [cursorMonth, cursorYear]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CalendarEventsResponse>(
        `/api/events?start=${monthRange.first}&end=${monthRange.last}`
      );
      setOccurrences(res.occurrences);
      setUpcoming(res.upcoming);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "일정을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [monthRange.first, monthRange.last]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  function moveMonth(delta: number) {
    let nextMonth = cursorMonth + delta;
    let nextYear = cursorYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setCursorYear(nextYear);
    setCursorMonth(nextMonth);
    setSelectedDate(toYmd(nextYear, nextMonth, 1));
  }

  function jumpToToday() {
    const [y, m] = todayYmd.split("-").map((v) => Number.parseInt(v, 10));
    if (y && m) {
      setCursorYear(y);
      setCursorMonth(m);
    }
    setSelectedDate(todayYmd);
  }

  function openNewForm(defaultDate?: string) {
    setEditingEventId(null);
    setTitle("");
    setDescription("");
    setDateStr(defaultDate ?? selectedDate);
    setIsAllDay(true);
    setTimeStr("12:00");
    setCalendarType("solar");
    setIsLeapMonth(false);
    setRecurrence("none");
    setEventType("general");
    setFormOpen(true);
  }

  function openEditForm(occ: CalendarOccurrence) {
    if (!occ.eventId) return;
    setEditingEventId(occ.eventId);
    setTitle(occ.title);
    setDescription(occ.description ?? "");
    // Note: for lunar events, startAt holds the lunar reference month/day
    const kstStart = new Date(new Date(occ.startAt).getTime() + 9 * 60 * 60 * 1000);
    setDateStr(kstStart.toISOString().slice(0, 10));
    setIsAllDay(occ.isAllDay);
    setTimeStr(kstStart.toISOString().slice(11, 16));
    setCalendarType(occ.calendarType);
    setIsLeapMonth(occ.isLeapMonth);
    setRecurrence(occ.recurrence);
    setEventType(occ.eventType);
    setFormOpen(true);
  }

  async function handleSubmitEvent(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const startAt = isAllDay
        ? `${dateStr}T00:00:00+09:00`
        : `${dateStr}T${timeStr}:00+09:00`;

      const payload = {
        title,
        description: description.trim() || null,
        startAt,
        endAt: null,
        isAllDay,
        recurrence,
        calendarType,
        isLeapMonth: calendarType === "lunar" ? isLeapMonth : false,
        eventType,
      };

      if (editingEventId) {
        await apiFetch(`/api/events/${editingEventId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/events", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      setFormOpen(false);
      await loadEvents();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "일정 저장에 실패했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteEvent(eventId: string) {
    if (!window.confirm("이 일정을 삭제할까요?")) return;
    try {
      await apiFetch(`/api/events/${eventId}`, { method: "DELETE" });
      await loadEvents();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "일정 삭제에 실패했습니다."
      );
    }
  }

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const occ of occurrences) {
      const list = map.get(occ.occurrenceDate) ?? [];
      list.push(occ);
      map.set(occ.occurrenceDate, list);
    }
    return map;
  }, [occurrences]);

  const monthCells = useMemo(() => {
    const firstWeekday = new Date(
      Date.UTC(cursorYear, cursorMonth - 1, 1)
    ).getUTCDay();
    const cells: Array<{ ymd: string | null; day: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ ymd: null, day: null });
    }
    for (let d = 1; d <= monthRange.lastDay; d++) {
      cells.push({ ymd: toYmd(cursorYear, cursorMonth, d), day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ ymd: null, day: null });
    }
    return cells;
  }, [cursorMonth, cursorYear, monthRange.lastDay]);

  const weekDates = useMemo(() => {
    const parts = selectedDate.split("-").map((v) => Number.parseInt(v, 10));
    const base = new Date(
      Date.UTC(parts[0] ?? cursorYear, (parts[1] ?? cursorMonth) - 1, parts[2] ?? 1)
    );
    const weekday = base.getUTCDay();
    const sundayMs = base.getTime() - weekday * 86_400_000;
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sundayMs + i * 86_400_000);
      return {
        ymd: d.toISOString().slice(0, 10),
        weekdayLabel: WEEKDAYS_KO[i] ?? "",
        day: d.getUTCDate(),
        month: d.getUTCMonth() + 1,
      };
    });
  }, [cursorMonth, cursorYear, selectedDate]);

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];

  return (
    <div className="space-y-5" data-enter="">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-bold tracking-[-0.02em]">
            공유 캘린더
          </h1>
          <p className="text-sm text-[#625C53]">
            가족 일정과 양력·음력 기념일을 함께 챙겨요
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNewForm()}
          className="maru-btn maru-btn-compact maru-btn-primary shrink-0"
        >
          <CalendarPlus className="h-4 w-4" />
          <span>일정 추가</span>
        </button>
      </div>

      {upcoming.length > 0 && (
        <section className="maru-surface overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#191714]/10 bg-[#F9EBE5]/60 px-4 py-3 text-[13px] font-bold text-[#843115]">
            <Gift className="h-4 w-4" />
            <span>다가오는 기념일 · 일정</span>
          </div>
          <div className="maru-rows">
            {upcoming.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const [y, m] = item.occurrenceDate
                    .split("-")
                    .map((v) => Number.parseInt(v, 10));
                  if (y && m) {
                    setCursorYear(y);
                    setCursorMonth(m);
                  }
                  setSelectedDate(item.occurrenceDate);
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F6F3EC]"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#191714]">
                    {item.title}
                  </p>
                  <p className="maru-tabular text-[13px] text-[#625C53]">
                    {item.occurrenceDate}
                    {item.lunarDateLabel ? ` · ${item.lunarDateLabel}` : ""}
                  </p>
                </div>
                <span
                  className={`maru-tabular shrink-0 rounded-[6px] px-2.5 py-1 text-[13px] font-bold ${
                    item.dDay === 0
                      ? "bg-[#B84A24] text-white"
                      : item.dDay <= 3
                        ? "bg-[#F9EBE5] text-[#843115]"
                        : "bg-[#EFEAE0] text-[#191714]"
                  }`}
                >
                  {formatDDayBadge(item.dDay)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleSubmitEvent} className="maru-surface space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">
              {editingEventId ? "일정 수정하기" : "새 가족 일정 등록"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-sm font-semibold text-[#625C53] underline"
            >
              닫기
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">일정 제목</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 할머니 생신, 가족 제주 여행"
              className="maru-field"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">종류</span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="maru-field"
              >
                {(Object.keys(EVENT_TYPE_LABELS) as EventType[]).map((k) => (
                  <option key={k} value={k}>
                    {EVENT_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">달력 기준</span>
              <select
                value={calendarType}
                onChange={(e) => setCalendarType(e.target.value as CalendarType)}
                className="maru-field"
              >
                <option value="solar">양력</option>
                <option value="lunar">음력</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">
                {calendarType === "lunar"
                  ? "음력 날짜 (연도·음력 월·일 선택)"
                  : "날짜"}
              </span>
              <input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="maru-field maru-tabular"
              />
            </label>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={recurrence === "yearly"}
                  onChange={(e) =>
                    setRecurrence(e.target.checked ? "yearly" : "none")
                  }
                  className="h-5 w-5 accent-[#B84A24]"
                />
                <span>매년 반복</span>
              </label>

              {calendarType === "lunar" && (
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isLeapMonth}
                    onChange={(e) => setIsLeapMonth(e.target.checked)}
                    className="h-5 w-5 accent-[#B84A24]"
                  />
                  <span>윤달</span>
                </label>
              )}

              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isAllDay}
                  onChange={(e) => setIsAllDay(e.target.checked)}
                  className="h-5 w-5 accent-[#B84A24]"
                />
                <span>하루 종일</span>
              </label>
            </div>
          </div>

          {!isAllDay && (
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">시간</span>
              <input
                type="time"
                value={timeStr}
                onChange={(e) => setTimeStr(e.target.value)}
                className="maru-field maru-tabular"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">메모 (선택)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="장소나 준비물 등"
              className="w-full rounded-[10px] border border-[#191714]/24 bg-white p-3 text-base focus:border-[#B84A24] focus:outline-none"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="maru-btn maru-btn-primary w-full"
          >
            {submitting
              ? "저장하는 중..."
              : editingEventId
                ? "일정 수정 저장하기"
                : "일정 저장하기"}
          </button>
        </form>
      )}

      <section className="maru-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#191714]/12 px-4 py-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => moveMonth(-1)}
              aria-label="이전 달"
              className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] hover:bg-[#EFEAE0]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h2 className="maru-tabular min-w-28 text-center text-base font-bold">
              {cursorYear}년 {cursorMonth}월
            </h2>
            <button
              type="button"
              onClick={() => moveMonth(1)}
              aria-label="다음 달"
              className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] hover:bg-[#EFEAE0]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={jumpToToday}
              className="maru-btn maru-btn-compact maru-btn-secondary min-h-9 px-2.5 text-[13px]"
            >
              오늘
            </button>
            <div className="flex rounded-[8px] border border-[#191714]/16 bg-[#F6F3EC] p-0.5 text-[13px] font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("month")}
                className={`min-h-8 rounded-[6px] px-2.5 ${
                  viewMode === "month"
                    ? "bg-white text-[#191714]"
                    : "text-[#625C53]"
                }`}
              >
                월간
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`min-h-8 rounded-[6px] px-2.5 ${
                  viewMode === "week"
                    ? "bg-white text-[#191714]"
                    : "text-[#625C53]"
                }`}
              >
                주간
              </button>
            </div>
          </div>
        </div>

        {viewMode === "month" ? (
          <div className="p-3">
            <div className="grid grid-cols-7 pb-2 text-center text-[13px] font-semibold">
              {WEEKDAYS_KO.map((w, i) => (
                <div
                  key={w}
                  className={
                    i === 0
                      ? "text-[#B84A24]"
                      : i === 6
                        ? "text-[#625C53]"
                        : "text-[#191714]"
                  }
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {monthCells.map((cell, idx) => {
                if (!cell.ymd || !cell.day) {
                  return <div key={`empty-${idx}`} className="min-h-14" />;
                }
                const dayEvents = eventsByDate.get(cell.ymd) ?? [];
                const isToday = cell.ymd === todayYmd;
                const isSelected = cell.ymd === selectedDate;
                const isSunday = idx % 7 === 0;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    onClick={() => setSelectedDate(cell.ymd!)}
                    className={`flex min-h-14 flex-col items-center justify-start rounded-[10px] p-1.5 transition ${
                      isSelected
                        ? "bg-[#F9EBE5] ring-1 ring-[#B84A24]"
                        : "hover:bg-[#F6F3EC]"
                    }`}
                  >
                    <span
                      className={`maru-tabular flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                        isToday
                          ? "bg-[#B84A24] text-white"
                          : isSunday
                            ? "text-[#B84A24]"
                            : "text-[#191714]"
                      }`}
                    >
                      {cell.day}
                    </span>

                    {dayEvents.length > 0 && (
                      <div className="mt-1 flex flex-wrap justify-center gap-1">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={`h-1.5 w-1.5 rounded-full ${
                              ev.eventType === "birthday" ||
                              ev.eventType === "anniversary"
                                ? "bg-[#B84A24]"
                                : "bg-[#191714]/60"
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="maru-rows">
            {weekDates.map((wd) => {
              const dayEvents = eventsByDate.get(wd.ymd) ?? [];
              const isToday = wd.ymd === todayYmd;
              return (
                <div key={wd.ymd} className="space-y-2 px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`maru-tabular text-sm font-bold ${
                        isToday ? "text-[#B84A24]" : "text-[#191714]"
                      }`}
                    >
                      {wd.month}월 {wd.day}일 ({wd.weekdayLabel})
                      {isToday ? " · 오늘" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => openNewForm(wd.ymd)}
                      className="text-[13px] font-semibold text-[#B84A24]"
                    >
                      + 일정
                    </button>
                  </div>
                  {dayEvents.length === 0 ? (
                    <p className="text-[13px] text-[#625C53]">등록된 일정 없음</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="maru-surface-alt flex items-center justify-between px-3 py-2 text-sm"
                        >
                          <span className="font-semibold">{ev.title}</span>
                          {ev.lunarDateLabel && (
                            <span className="text-[13px] text-[#625C53]">
                              {ev.lunarDateLabel}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {viewMode === "month" && (
        <section className="maru-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#191714]/12 px-5 py-3.5">
            <h3 className="maru-tabular text-base font-bold">
              {selectedDate} 일정
            </h3>
            <button
              type="button"
              onClick={() => openNewForm(selectedDate)}
              className="text-sm font-semibold text-[#B84A24]"
            >
              + 이 날에 추가
            </button>
          </div>

          {loading ? (
            <p className="px-5 py-4 text-sm text-[#625C53]">불러오는 중...</p>
          ) : selectedDayEvents.length === 0 ? (
            <p className="px-5 py-4 text-sm text-[#625C53]">
              선택한 날짜에 등록된 일정이 없습니다.
            </p>
          ) : (
            <div className="maru-rows">
              {selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 px-5 py-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold">{ev.title}</span>
                      <span className="rounded-[6px] bg-[#EFEAE0] px-2 py-0.5 text-[13px] font-medium text-[#191714]">
                        {EVENT_TYPE_LABELS[ev.eventType]}
                      </span>
                      {ev.lunarDateLabel && (
                        <span className="rounded-[6px] bg-[#F9EBE5] px-2 py-0.5 text-[13px] font-medium text-[#843115]">
                          {ev.lunarDateLabel}
                        </span>
                      )}
                    </div>
                    {ev.description && (
                      <p className="whitespace-pre-wrap text-sm text-[#625C53]">
                        {ev.description}
                      </p>
                    )}
                    {!ev.isAllDay && (
                      <p className="maru-tabular text-[13px] text-[#625C53]">
                        시간{" "}
                        {new Date(ev.startAt).toLocaleTimeString("ko-KR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    )}
                  </div>

                  {ev.canEdit && ev.eventId && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(ev)}
                        aria-label="일정 수정"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-[#625C53] hover:bg-[#EFEAE0]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev.eventId!)}
                        aria-label="일정 삭제"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-[#625C53] hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

