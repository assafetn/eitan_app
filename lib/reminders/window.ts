// Pure timing rules for /api/cron/reminders, pulled out of the route so they
// can be unit-tested without Supabase or web-push. Behaviour is unchanged.

// Must match the scheduler: the job runs every 5 minutes, and each run covers
// the next 5. A reminder therefore fires at most 5 minutes early.
export const WINDOW_MINUTES = 5;
// Also look BACK this far. A reminder created a few seconds after a run (e.g.
// "remind me in 2 minutes" at 16:45:08 for 16:46) would otherwise fall between
// runs and never fire. Everything is deduped (notification_log for pushes,
// meta.dedupe_key for chat), so looking back can't double-send.
export const LOOKBACK_MINUTES = 15;

/** "HH:MM" / "HH:MM:SS" → minutes since midnight, or null if unparseable. */
export function timeToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** "H:MM" / "HH:MM:SS" → zero-padded "HH:MM". */
export function formatHHMM(value: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!m) return value;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/**
 * Local wall-clock in Asia/Jerusalem. Uses the IANA zone via Intl so DST is
 * handled by the runtime — never a hardcoded UTC offset.
 */
export function jerusalemClock(now: Date = new Date()): {
  todayISO: string;
  nowMinutes: number;
  iso: string;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  // Some engines render midnight as "24" under hour12:false.
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));

  return {
    todayISO: `${get("year")}-${get("month")}-${get("day")}`,
    nowMinutes: hour * 60 + minute,
    iso: now.toISOString(),
  };
}

/**
 * The matching rules for one cron run at `nowMinutes` (Jerusalem wall clock).
 * Deliberately does not wrap across midnight: a 23:55 window ends at 24:00 and
 * simply matches nothing above 23:59; the look-back stops at 00:00 too.
 */
export function reminderWindow(nowMinutes: number) {
  const windowEnd = nowMinutes + WINDOW_MINUTES;
  /** Digest-style: a fixed time that falls in [now - lookback, now + window). */
  const inWindow = (minutes: number) =>
    minutes >= nowMinutes - LOOKBACK_MINUTES && minutes < windowEnd;
  /**
   * A timed reminder goes out once, anywhere from its fire time (due - lead)
   * until shortly after it is due. So a task created less than `lead` minutes
   * ahead ("remind me in 5 minutes") still fires on the next run instead of
   * having already missed its early slot. Dedupe keys make it once only.
   */
  const timedDue = (dueMinutes: number, lead: number) =>
    dueMinutes - lead < windowEnd && dueMinutes >= nowMinutes - LOOKBACK_MINUTES;
  return { windowEnd, inWindow, timedDue };
}
