import type { OccurrenceOverride, Task } from "@/lib/types";

/** A minimal open task; override only what a test cares about. */
export function makeTask(over: Partial<Task> = {}): Task {
  return {
    id: "t1",
    title: "משימה",
    notes: null,
    responsibility_id: null,
    assignee_id: null,
    child_id: null,
    is_shared: false,
    due_date: null,
    due_time: null,
    status: "open",
    priority: "normal",
    recurrence_rule: null,
    recurrence_parent_id: null,
    push_enabled: true,
    push_lead_minutes: null,
    owner_pending: false,
    time_pending: false,
    emoji_key: null,
    created_by: "m1",
    completed_at: null,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
    ...over,
  };
}

export function makeOverride(over: Partial<OccurrenceOverride> = {}): OccurrenceOverride {
  return {
    id: "o1",
    recurrence_parent_id: "t1",
    due_date: "2026-12-09",
    status: "done",
    completed_at: "2026-12-09T10:00:00Z",
    ...over,
  };
}
