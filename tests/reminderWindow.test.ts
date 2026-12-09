import { describe, expect, it } from "vitest";
import {
  formatHHMM,
  LOOKBACK_MINUTES,
  reminderWindow,
  timeToMinutes,
  WINDOW_MINUTES,
} from "@/lib/reminders/window";

const t = (hhmm: string) => timeToMinutes(hhmm) as number;

describe("time parsing", () => {
  it("timeToMinutes accepts H:MM, HH:MM and HH:MM:SS", () => {
    expect(timeToMinutes("0:00")).toBe(0);
    expect(timeToMinutes("7:30")).toBe(450);
    expect(timeToMinutes("16:45:00")).toBe(1005);
    expect(timeToMinutes("23:59")).toBe(1439);
  });

  it("timeToMinutes rejects out-of-range or junk values", () => {
    expect(timeToMinutes("24:00")).toBeNull();
    expect(timeToMinutes("12:60")).toBeNull();
    expect(timeToMinutes("")).toBeNull();
    expect(timeToMinutes("morning")).toBeNull();
  });

  it("formatHHMM zero-pads and drops seconds", () => {
    expect(formatHHMM("7:05")).toBe("07:05");
    expect(formatHHMM("18:00:00")).toBe("18:00");
    expect(formatHHMM("bad")).toBe("bad");
  });
});

describe("window constants match the 5-minute pg_cron schedule", () => {
  it("looks 5 minutes ahead and 15 back", () => {
    expect(WINDOW_MINUTES).toBe(5);
    expect(LOOKBACK_MINUTES).toBe(15);
  });
});

describe("digest window (inWindow)", () => {
  // Run at 07:30 covers [07:15, 07:35)
  const { inWindow, windowEnd } = reminderWindow(t("07:30"));

  it("end is exclusive, start is inclusive", () => {
    expect(windowEnd).toBe(t("07:35"));
    expect(inWindow(t("07:15"))).toBe(true);
    expect(inWindow(t("07:34"))).toBe(true);
    expect(inWindow(t("07:35"))).toBe(false);
    expect(inWindow(t("07:14"))).toBe(false);
  });

  it("every minute of the day is covered by exactly one-or-more 5-minute runs", () => {
    // Runs at :00, :05, … — each digest minute must match at least one run.
    for (let minute = 0; minute < 24 * 60; minute++) {
      const hits = [];
      for (let run = 0; run < 24 * 60; run += 5) {
        if (reminderWindow(run).inWindow(minute)) hits.push(run);
      }
      expect(hits.length, `minute ${minute}`).toBeGreaterThan(0);
    }
  });
});

describe("timed reminder window (timedDue)", () => {
  it("fires `lead` minutes early: an 08:00 task with 30 min lead goes out on the 07:30 run", () => {
    expect(reminderWindow(t("07:25")).timedDue(t("08:00"), 30)).toBe(false);
    expect(reminderWindow(t("07:30")).timedDue(t("08:00"), 30)).toBe(true);
    // Off-grid fire time (07:32) is picked up by the run just before it.
    expect(reminderWindow(t("07:30")).timedDue(t("08:02"), 30)).toBe(true);
    expect(reminderWindow(t("07:25")).timedDue(t("08:02"), 30)).toBe(false);
  });

  it("first matching run is at most 5 minutes before due − lead, never after", () => {
    for (const [due, lead] of [
      [t("18:00"), 0],
      [t("18:00"), 30],
      [t("18:03"), 30],
      [t("09:47"), 10],
      [t("12:00"), 60],
    ]) {
      let first: number | null = null;
      for (let run = 0; run < 24 * 60; run += 5) {
        if (reminderWindow(run).timedDue(due, lead)) {
          first = run;
          break;
        }
      }
      expect(first).not.toBeNull();
      const early = due - lead - (first as number);
      expect(early).toBeGreaterThanOrEqual(0);
      expect(early).toBeLessThan(WINDOW_MINUTES);
    }
  });

  it("still fires for a task created inside its lead (\"remind me in 5 minutes\")", () => {
    // 16:45 run, task due 16:50 with a 30-minute lead: fire time 16:20 is past.
    expect(reminderWindow(t("16:45")).timedDue(t("16:50"), 30)).toBe(true);
  });

  it("catches a reminder created just after a run via the look-back", () => {
    // Created 16:45:08 for 16:46 with lead 0; next run is 16:50.
    expect(reminderWindow(t("16:50")).timedDue(t("16:46"), 0)).toBe(true);
  });

  it("stops once the task is more than 15 minutes overdue", () => {
    expect(reminderWindow(t("08:15")).timedDue(t("08:00"), 30)).toBe(true);
    expect(reminderWindow(t("08:16")).timedDue(t("08:00"), 30)).toBe(false);
  });

  it("does not fire too early", () => {
    expect(reminderWindow(t("12:00")).timedDue(t("18:00"), 30)).toBe(false);
  });

  it("does not wrap across midnight (documents current behaviour)", () => {
    // A 00:10 task with a 30 min lead would ideally go out at 23:40 the day
    // before, but each run only sees today's tasks, so it fires on the 00:00 run.
    expect(reminderWindow(t("00:00")).timedDue(t("00:10"), 30)).toBe(true);
    // A 23:55 run doesn't reach into tomorrow.
    expect(reminderWindow(t("23:55")).windowEnd).toBe(24 * 60);
    expect(reminderWindow(t("23:55")).inWindow(0)).toBe(false);
  });
});
