import KoreanLunarCalendarModule from "korean-lunar-calendar";

type LunarCalendarCtor = new () => {
  setLunarDate(
    lunarYear: number,
    lunarMonth: number,
    lunarDay: number,
    isIntercalation: boolean
  ): boolean;
  getSolarCalendar(): { year: number; month: number; day: number };
};

const KoreanLunarCalendar: LunarCalendarCtor =
  (KoreanLunarCalendarModule as unknown as { default?: LunarCalendarCtor })
    .default ?? (KoreanLunarCalendarModule as unknown as LunarCalendarCtor);

export function formatKstDate(date: Date): string {
  // Shift to KST (+09:00) and take YYYY-MM-DD
  const kstMs = date.getTime() + 9 * 60 * 60 * 1000;
  return new Date(kstMs).toISOString().slice(0, 10);
}

export function getKstDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
} {
  const kstMs = date.getTime() + 9 * 60 * 60 * 1000;
  const d = new Date(kstMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hours: d.getUTCHours(),
    minutes: d.getUTCMinutes(),
  };
}

export function parseDateStringParts(ymd: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: Number.parseInt(match[1]!, 10),
    month: Number.parseInt(match[2]!, 10),
    day: Number.parseInt(match[3]!, 10),
  };
}

export function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const t = Date.parse(`${targetYmd}T00:00:00Z`);
  const b = Date.parse(`${baseYmd}T00:00:00Z`);
  return Math.round((t - b) / 86_400_000);
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function lunarToSolarYmd(
  lunarYear: number,
  lunarMonth: number,
  lunarDay: number,
  isLeapMonth: boolean
): string | null {
  const cal = new KoreanLunarCalendar();

  const attempts: Array<{ day: number; leap: boolean }> = [
    { day: lunarDay, leap: isLeapMonth },
  ];
  if (isLeapMonth) {
    attempts.push({ day: lunarDay, leap: false });
  }
  if (lunarDay === 30) {
    attempts.push({ day: 29, leap: isLeapMonth });
    if (isLeapMonth) {
      attempts.push({ day: 29, leap: false });
    }
  }

  for (const attempt of attempts) {
    const ok = cal.setLunarDate(lunarYear, lunarMonth, attempt.day, attempt.leap);
    if (ok) {
      const solar = cal.getSolarCalendar();
      if (solar.year > 0 && solar.month > 0 && solar.day > 0) {
        return `${solar.year}-${pad2(solar.month)}-${pad2(solar.day)}`;
      }
    }
  }

  return null;
}

export function solarToLunarLabel(
  month: number,
  day: number,
  isLeapMonth: boolean
): string {
  return `음력 ${isLeapMonth ? "윤" : ""}${month}월 ${day}일`;
}

export function buildSolarYmdWithFeb29Fallback(
  year: number,
  month: number,
  day: number
): string {
  if (month === 2 && day === 29) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return `${year}-02-${isLeap ? "29" : "28"}`;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}
