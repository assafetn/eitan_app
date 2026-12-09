import { describe, expect, it } from "vitest";
import { jerusalemClock } from "@/lib/reminders/window";
import { addDays, formatWhen, isISODate, jerusalemNow, normalizeTime, weekdayIndex } from "@/lib/eitan/time";

// The server runs in UTC on Vercel. Every case below picks a UTC instant where
// the UTC date/time and the Jerusalem date/time disagree, so a helper that
// leaned on the process time zone would fail here.

describe("Asia/Jerusalem wall clock", () => {
  const cases: Array<[string, string, string, string]> = [
    // [label, UTC instant, Jerusalem date, Jerusalem HH:MM]
    ["winter (UTC+2)", "2026-12-09T10:00:00Z", "2026-12-09", "12:00"],
    ["summer (UTC+3)", "2026-07-01T10:00:00Z", "2026-07-01", "13:00"],
    ["after local midnight, winter: UTC is still yesterday", "2026-12-09T22:30:00Z", "2026-12-10", "00:30"],
    ["after local midnight, summer: UTC is still yesterday", "2026-07-01T21:30:00Z", "2026-07-02", "00:30"],
    ["exact local midnight", "2026-12-09T22:00:00Z", "2026-12-10", "00:00"],
    ["new year's eve rolls the year", "2026-12-31T22:15:00Z", "2027-01-01", "00:15"],
    ["DST starts (Fri 27 Mar 2026): last minute of +2", "2026-03-26T23:59:00Z", "2026-03-27", "01:59"],
    ["DST starts: clocks jump 02:00 → 03:00", "2026-03-27T00:00:00Z", "2026-03-27", "03:00"],
    ["DST ends (Sun 25 Oct 2026): last minute of +3", "2026-10-24T22:59:00Z", "2026-10-25", "01:59"],
    ["DST ends: clocks fall back 02:00 → 01:00", "2026-10-24T23:00:00Z", "2026-10-25", "01:00"],
  ];

  it.each(cases)("jerusalemNow — %s", (_label, utc, date, time) => {
    expect(jerusalemNow(new Date(utc))).toEqual({ date, time });
  });

  it.each(cases)("cron clock agrees with jerusalemNow — %s", (_label, utc, date, time) => {
    const [h, m] = time.split(":").map(Number);
    const clock = jerusalemClock(new Date(utc));
    expect(clock.todayISO).toBe(date);
    expect(clock.nowMinutes).toBe(h * 60 + m);
    expect(clock.iso).toBe(new Date(utc).toISOString());
  });

  it("never reports hour 24 at midnight", () => {
    expect(jerusalemNow(new Date("2026-12-09T22:00:00Z")).time).toBe("00:00");
    expect(jerusalemClock(new Date("2026-12-09T22:00:00Z")).nowMinutes).toBe(0);
  });
});

describe("calendar date helpers (time-zone free)", () => {
  it("addDays crosses month, year and leap day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    // DST weekends don't make a day 23/25 hours long here
    expect(addDays("2026-03-26", 2)).toBe("2026-03-28");
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
  });

  it("weekdayIndex: 0 = Sunday", () => {
    expect(weekdayIndex("2026-12-06")).toBe(0); // Sunday
    expect(weekdayIndex("2026-12-09")).toBe(3); // Wednesday
    expect(weekdayIndex("2026-12-12")).toBe(6); // Saturday
  });

  it("isISODate rejects impossible dates", () => {
    expect(isISODate("2026-12-09")).toBe(true);
    expect(isISODate("2028-02-29")).toBe(true);
    expect(isISODate("2026-02-29")).toBe(false);
    expect(isISODate("2026-13-01")).toBe(false);
    expect(isISODate("9/12/2026")).toBe(false);
  });

  it("normalizeTime pads and validates", () => {
    expect(normalizeTime("7:05")).toBe("07:05");
    expect(normalizeTime(" 18:00:00 ")).toBe("18:00");
    expect(normalizeTime("24:00")).toBeNull();
    expect(normalizeTime("12:60")).toBeNull();
    expect(normalizeTime("noon")).toBeNull();
  });

  it("formatWhen names today / tomorrow and adds the year only when different", () => {
    const today = "2026-12-09";
    expect(formatWhen("2026-12-09", "16:00:00", today)).toBe("היום, ד׳ 9.12 · 16:00");
    expect(formatWhen("2026-12-10", null, today)).toBe("מחר, ה׳ 10.12");
    expect(formatWhen("2027-01-03", null, today)).toBe("א׳ 3.1.2027");
    expect(formatWhen(null, "08:00", today)).toBe("בלי תאריך · 08:00");
  });
});
