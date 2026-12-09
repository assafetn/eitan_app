import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMPLETED_VISIBLE_DAYS,
  expandOccurrences,
  isCompletedOccurrenceVisible,
  recurrenceLabel,
  resolveOccurrencesInRange,
} from "@/lib/recurrence";
import { openOccurrencesForDay, overdueSingles } from "@/lib/stats";
import { makeOverride, makeTask } from "./helpers";

describe("expandOccurrences", () => {
  it("returns nothing for a non-recurring task", () => {
    expect(expandOccurrences(makeTask({ due_date: "2026-12-09" }), "2026-12-01", "2026-12-31")).toEqual([]);
  });

  it("daily: every day in the window, both ends inclusive", () => {
    const task = makeTask({ recurrence_rule: { freq: "daily" }, due_date: "2026-12-01" });
    expect(expandOccurrences(task, "2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("never starts before the series start (due_date)", () => {
    const task = makeTask({ recurrence_rule: { freq: "daily" }, due_date: "2026-12-10" });
    expect(expandOccurrences(task, "2026-12-08", "2026-12-11")).toEqual(["2026-12-10", "2026-12-11"]);
  });

  it("falls back to created_at when there is no due_date", () => {
    const task = makeTask({
      recurrence_rule: { freq: "daily" },
      due_date: null,
      created_at: "2026-12-10T09:00:00Z",
    });
    expect(expandOccurrences(task, "2026-12-08", "2026-12-11")).toEqual(["2026-12-10", "2026-12-11"]);
  });

  it("weekly: only the chosen weekdays (Sunday-first week)", () => {
    const task = makeTask({
      recurrence_rule: { freq: "weekly", days: ["sun", "wed"] },
      due_date: "2026-12-01",
    });
    // 6 Dec 2026 is a Sunday
    expect(expandOccurrences(task, "2026-12-06", "2026-12-19")).toEqual([
      "2026-12-06",
      "2026-12-09",
      "2026-12-13",
      "2026-12-16",
    ]);
  });

  it("weekly: Friday and Saturday (Shabbat weekend) expand correctly", () => {
    const task = makeTask({
      recurrence_rule: { freq: "weekly", days: ["fri", "sat"] },
      due_date: "2026-12-01",
    });
    expect(expandOccurrences(task, "2026-12-06", "2026-12-12")).toEqual(["2026-12-11", "2026-12-12"]);
  });

  it("weekly with no days expands to nothing", () => {
    const task = makeTask({ recurrence_rule: { freq: "weekly", days: [] }, due_date: "2026-12-01" });
    expect(expandOccurrences(task, "2026-12-01", "2026-12-31")).toEqual([]);
  });

  it("handles an inverted or pre-series window", () => {
    const task = makeTask({ recurrence_rule: { freq: "daily" }, due_date: "2026-12-20" });
    expect(expandOccurrences(task, "2026-12-10", "2026-12-01")).toEqual([]);
    expect(expandOccurrences(task, "2026-12-01", "2026-12-10")).toEqual([]);
  });

  it("is unaffected by DST weekends", () => {
    const task = makeTask({ recurrence_rule: { freq: "daily" }, due_date: "2026-01-01" });
    expect(expandOccurrences(task, "2026-03-26", "2026-03-29")).toHaveLength(4);
    expect(expandOccurrences(task, "2026-10-24", "2026-10-27")).toHaveLength(4);
  });

  it("is bounded by the window (90-day list view)", () => {
    const task = makeTask({ recurrence_rule: { freq: "daily" }, due_date: "2026-01-01" });
    expect(expandOccurrences(task, "2026-12-09", "2027-03-08")).toHaveLength(90);
  });
});

describe("resolveOccurrencesInRange + overrides", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  const series = makeTask({ id: "s1", recurrence_rule: { freq: "daily" }, due_date: "2026-12-01" });

  it("an override marks only its own date done", () => {
    const out = resolveOccurrencesInRange(
      [series],
      [makeOverride({ recurrence_parent_id: "s1", due_date: "2026-12-09", completed_at: "2026-12-09T08:00:00Z" })],
      "2026-12-08",
      "2026-12-10"
    );
    expect(out.map((o) => [o.date, o.status])).toEqual([
      ["2026-12-08", "open"],
      ["2026-12-09", "done"],
      ["2026-12-10", "open"],
    ]);
    expect(out.every((o) => o.isRecurring)).toBe(true);
    expect(out[1].key).toBe("s1:2026-12-09");
  });

  it(`hides done occurrences older than ${COMPLETED_VISIBLE_DAYS} days`, () => {
    const out = resolveOccurrencesInRange(
      [series],
      [makeOverride({ recurrence_parent_id: "s1", due_date: "2026-12-02", completed_at: "2026-12-02T08:00:00Z" })],
      "2026-12-02",
      "2026-12-02"
    );
    expect(out).toEqual([]);
  });

  it("singles: placed on due_date; undated only on request", () => {
    const dated = makeTask({ id: "a", due_date: "2026-12-09" });
    const undated = makeTask({ id: "b" });
    expect(resolveOccurrencesInRange([dated, undated], [], "2026-12-09", "2026-12-09").map((o) => o.key)).toEqual([
      "a",
    ]);
    expect(
      resolveOccurrencesInRange([dated, undated], [], "2026-12-09", "2026-12-09", { includeUndated: true }).map(
        (o) => o.key
      )
    ).toEqual(["a", "b"]);
  });

  it("openOccurrencesForDay (what the cron reminds about) skips done ones", () => {
    const weekly = makeTask({
      id: "w",
      recurrence_rule: { freq: "weekly", days: ["wed"] },
      due_date: "2026-12-01",
      due_time: "08:00",
    });
    const doneToday = makeOverride({ recurrence_parent_id: "s1", due_date: "2026-12-09" });
    const out = openOccurrencesForDay([series, weekly], [doneToday], "2026-12-09");
    expect(out.map((o) => o.key)).toEqual(["w:2026-12-09"]);
  });

  it("overdueSingles ignores recurring series and sorts oldest first", () => {
    const tasks = [
      makeTask({ id: "late2", due_date: "2026-12-08" }),
      makeTask({ id: "late1", due_date: "2026-12-01" }),
      makeTask({ id: "today", due_date: "2026-12-09" }),
      makeTask({ id: "done", due_date: "2026-12-01", status: "done" }),
      makeTask({ id: "series", due_date: "2026-11-01", recurrence_rule: { freq: "daily" } }),
    ];
    expect(overdueSingles(tasks, "2026-12-09").map((t) => t.id)).toEqual(["late1", "late2"]);
  });
});

describe("isCompletedOccurrenceVisible", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  it("open is always visible; done fades after 3 days; unknown completion stays", () => {
    expect(isCompletedOccurrenceVisible("open", null, now)).toBe(true);
    expect(isCompletedOccurrenceVisible("done", "2026-12-06T12:00:00Z", now)).toBe(true);
    expect(isCompletedOccurrenceVisible("done", "2026-12-06T11:59:00Z", now)).toBe(false);
    expect(isCompletedOccurrenceVisible("done", null, now)).toBe(true);
  });
});

describe("recurrenceLabel", () => {
  it("renders Hebrew day letters in Sunday-first order", () => {
    expect(recurrenceLabel({ freq: "daily" })).toBe("כל יום");
    expect(recurrenceLabel({ freq: "weekly", days: ["tue", "sun"] })).toBe("ימים א ג");
    expect(recurrenceLabel({ freq: "weekly", days: [] })).toBe("שבועי");
  });
});
