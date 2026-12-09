# Eitan → shared AI chat: build plan

Decided 2026-11-23. This file is the source of truth for the redesign. Update it as steps land. Last updated 2026-12-09.

## Goal

The app becomes one simple **shared chat for the two adults**. Login stays as it is today (Google via Supabase plus the email allowlist).
Either adult writes, or later records, a message. **Eitan** (the AI, Claude) understands it and:

- sets reminders and to-dos for one adult or both
- answers questions about what's coming up ("מה יש מחר?")
- adds things to Google Calendar **only when asked**
- learns and remembers family facts

The UI is secondary. The chat is the product. Feel reference: "zero-UI" texting assistants such as Instinct.

## Decisions

| Topic | Decision |
|---|---|
| Channel | In-app chat (WhatsApp was considered and dropped) |
| Login | Unchanged: Google OAuth via Supabase, `ALLOWED_EMAILS` |
| AI model | Claude Opus 5.5 (`claude-opus-5-5`, effort `low` by default; `EITAN_EFFORT` overrides it. Measured 2026-11-24: low averaged 5.4s a reply against 7.3s for medium, with equally correct results), called server-side through the Messages API tool runner. Server-side refusal fallback is on (`fallbacks: "default"`). The key lives in `ANTHROPIC_API_KEY` and is never exposed to the browser |
| Live updates | Supabase Realtime on `chat_messages`, so both phones see messages instantly |
| Reminders | Existing reminder cron and Web Push stay. Reminders are also posted into the chat. Replying "בוצע" completes one |
| Calendar | Two-way Google Calendar access to **each adult's own calendar** (no new shared calendar) |
| Calendar writes | **Opt-in only.** Eitan writes to Google only when asked ("תוסיף ליומן") or when someone taps the **📅 הוסף ליומן** button under a confirmation. Never on its own |
| Calendar reads | Eitan reads both calendars for answers and the morning digest. Reading never changes anything |
| Memory | A `memories` table of family facts. Eitan says when it saves one ("📌 זכרתי: …"). "מה אתה זוכר?" and "תשכח את…" work. The whole list goes into the prompt (small data, no vector search) |
| Voice | No in-app voice. Use the phone keyboard's own dictation mic. The in-app Web Speech attempt was unreliable on the real phones; a paid recorded-audio STT is the option if this is revisited |

## Calendar rules (when a write is requested)

- **"לי"** → the sender's primary calendar.
- **For the other adult** → that adult's primary calendar.
- **For both** → one event on the sender's calendar with the other adult invited:
  - `sendUpdates: "none"`, so no invitation emails
  - `guestsCanModify: true`
  - Eitan auto-accepts the invite using the other adult's token
- **Kids' activities** → both adults by default. Exceptions are learned through memory.
- **Date but no time** → an all-day event. **No date** → no calendar option and no button.
- **Once linked** (`google_event_id` is stored), edits and deletes made in chat are mirrored to Google. The button then shows "📅 ביומן ✓" and can't add twice.
- **Shared events** appear in both calendars. De-duplicate them by `iCalUID` when reading.
- **Events marked private** in Google show to the other adult as "busy".
- **Alerts:** Google sends its own alerts for calendar events, so Eitan doesn't push them again. Calendar events still appear in the morning digest.

## Safety rules

- Every action is confirmed in the chat, with the explicit day, date and time in Asia/Jerusalem: "ג׳ 25.11 · 16:00".
- Eitan asks before deleting. "בטל" undoes the last action.
- Each message is processed once. A client-generated id makes double-taps and retries harmless.
- Google refresh tokens live in a table only the service role can read (RLS deny-all). They are never sent to the browser.

## Build order

0. **Housekeeping.**
   - Capture the live-only schema (push subscriptions, reminder settings and the notification log exist in the live DB but have no migration in the repo) as a migration.
   - Add this plan.
1. **Chat screen plus live updates** (no AI yet).
   - `chat_messages` table with RLS
   - Realtime subscription
   - chat UI (RTL, bubbles per author)
   - chat becomes the home tab
2. **Eitan replies.**
   - `/api/chat` route that calls Claude with tools: create, list, update, complete and delete tasks
   - Eitan's reply is posted as a bot message
   - the confirmation shows the parsed result
3. **Reminders into chat.**
   - the cron posts due reminders and the morning digest into the chat, as well as pushing them
   - tapping a push opens the chat
   - "בוצע" completes
4. **Google Calendar: DEFERRED (2026-11-24).** The code is written but untested. It's kept in a local git stash named "step 4: Google Calendar". To resume: `git stash list`, then `git stash apply`. It still needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (in Vercel and `.env.local`), then its migration (stashed as 018; renumber it to the next free number, 025 as of 2026-12-09). The privacy page it needed is already live (`/privacy`).
   - a "Connect Google Calendar" button in Settings for each adult (our own OAuth flow, separate from login)
   - token storage
   - read both calendars
   - the opt-in write tool plus the 📅 button
   - incremental pull of phone-side changes on the cron (`syncToken`)
   - **Google Cloud setup needed:**
     - enable the Calendar API
     - add the calendar scope
     - add a redirect URI
     - **publish the OAuth app.** In "Testing" mode, refresh tokens expire after 7 days.
5. **Memory: DONE (2026-11-24).** Migration `018_memories.sql` (applied). Tools `remember_fact` (with `replaces_memory_id` for corrections) and `forget_fact` in `lib/eitan/tools.ts`. Every turn loads all facts (up to 200) into the context block. Eitan saves clear, lasting facts on its own as well as on "תזכור ש…", and announces each one ("📌 זכרתי" / "🗑️ שכחתי"). If the Google Calendar stash is restored, renumber its migration 018 to the next free number (025 as of 2026-12-09, since 021 to 024 are now taken).
6. **Voice: DROPPED (2026-11-24).** An in-app 🎤 button using the phone's speech recognition (Web Speech API, `he-IL`) was built and then removed. On the real phones it caught only a few words, stopped, lost the text and wouldn't restart, even after a fix that chained short sessions. The user chose not to pay for a speech-to-text service and instead uses the mic on the phone's keyboard (Gboard / iPhone keyboard), which already works in the message box. If voice comes back: record audio in the browser and transcribe on the server (OpenAI or ElevenLabs Hebrew STT).
7. **Cleanup: DONE (2026-11-24).** The old home dashboard is gone (`/home` now redirects to `/chat`, so old bookmarks and installed apps still work). The floating bottom nav was replaced by two tabs at the top, צ׳אט and משימות, plus a settings gear (`components/ui/TopTabs.tsx`). Family is reached from Settings. The task list lost its responsibility and owner filter tabs.
8. **Owner-only tagging: DONE (2026-11-24).** Responsibilities (אחריות) and labels (תוויות) are gone from the app: the task form, task rows, settings and the reminder job. Their tables and `tasks.responsibility_id` stay in the DB, unused. Every task has an owner: one adult or both (migration `019_task_owner_required.sql`, a check constraint on primary rows; old ownerless tasks became shared). Pushes (timed reminders and each adult's morning summary) go only to the task's owner(s); the chat posts are unchanged. Child and urgent (דחוף) stay.
9. **Reminder timing: DONE (2026-11-24).** Each adult gets a 07:30 push listing their tasks for the day (own + shared, by time, then overdue). Every timed reminder arrives 30 minutes early, worded as "<task> ב-HH:MM"; one created less than 30 minutes ahead fires on the next run. Settings live on family_members (digest_time, reminder_lead_minutes; migration `020_reminder_timing.sql` set both adults and the defaults). The chat reminder posts at the same early time.

10. **Task questions in chat: DONE (2026-11-26).** Eitan never guesses who a task is for or when to remind. He always saves first, with whatever is missing marked, then asks once with buttons under his reply:
   - **"למי התזכורת?"** (אסף / נטלי / שניכם) when the owner is unclear. The task is saved with `owner_pending` (migration `022_task_owner_pending.sql`); until it's answered, the cron treats it as both adults'. Picking an owner in the Tasks tab also answers it.
   - **"מתי להזכיר?"** (in an hour, this evening, tomorrow, another time, no reminder) when no time was given. Flag `time_pending` (migration `023_task_time_pending.sql`); older untimed tasks are never asked about.
   - **Per-task push choice:** `push_enabled` and `push_lead_minutes` (migration `021_task_push_settings.sql`). Null lead means the owner's default (30 min). With push off, the chat post still goes out. In the tools, `push_minutes_before` is a plain integer (30 default, -1 no push, -2 unchanged) because strict tool schemas allow at most 16 nullable parameters.
   - A tap saves the answer, shows "✓ נשמר" and the buttons disappear. Once the last open question is answered, `/api/chat/task-saved` has Eitan post one summary (title, for whom, when, push timing), deduped per task.
   - The first version had permanent owner/push controls under every reply; they were removed in favour of one-time questions. Later changes are made by telling Eitan.
11. **Task emoji: DONE (2026-11-26).** `lib/emoji.ts` holds a catalog of task kinds (🛒 groceries, 🦷 dentist, 💳 bill, 📞 call…). Eitan picks one in `create_task` / `update_task`, stored as `tasks.emoji_key` (migration `024_task_emoji.sql`; the key, not the emoji, so the catalog can change freely). It shows in Eitan's confirmation, reminder posts, pushes, the morning summary and the task list. Tasks without one get a guess from the title, else ⏰.
12. **Design refresh: DONE (2026-11-26 to 11-27).** Calm, warm look across every screen: warm paper neutrals (light) and warm charcoal (dark), one calm blue for actions and own messages. Design context lives in `.impeccable.md`.
   - Chat: bubbles with a sender-side corner and inline time, dot typing indicator, pill composer, slim question chips, RTL placeholder.
   - Tasks: inset grouped sections, segmented "המשימות שלי / כל המשימות" filter (remembered per device), swipe-to-delete, pull-to-refresh.
   - Bulk delete: ticking task circles brings up a bar with "מחיקה (N)"; a ticked recurring occurrence deletes its whole series (a separate long-press selection mode was tried first and replaced).
   - One typeface: Rubik everywhere, including titles and the wordmark (Frank Ruhl Libre was dropped on 2026-11-27).
   - iPhone home-screen fixes: `AppShell` is a fixed frame sized from the real screen and fitted above the keyboard via `visualViewport`.
13. **Speed and hosting: DONE (2026-11-26 to 11-27).**
   - Auth is verified locally with `getClaims()` (ES256 signature against the cached public key) in middleware, the app layout and API routes, instead of a Supabase Auth round trip per request.
   - `/`, `/home` and `/calendar` redirect in `next.config` at the edge.
   - Fixed the pre-paint dark-mode script, which had been a syntax error (light flash on every load).
   - **Frankfurt move (2026-11-27):** the Supabase project moved from Singapore (ap-southeast-1) to Frankfurt (eu-central-1), and Vercel functions moved to `fra1` (`vercel.json`). Round trips from Israel dropped from ~210ms to ~70ms.

## Next up (as of 2026-12-09)

- **Google Calendar (step 4):** still deferred, code only in the local stash.
- **README:** added 2026-12-09.
- **Tests and CI:** none yet.

## Data model additions

- `chat_messages` (done): `id`, `author_id` (a family member, or null for Eitan), `role` (`user` or `assistant`), `body`, `client_id` (unique, for idempotency), `meta` (jsonb: linked task ids, button state, audio path, transcript), `created_at`.
- `memories` (step 5, done): `id`, `fact`, `about_member_id`, `source_message_id`, `created_by`, `created_at`.
- `google_accounts` (step 4, planned, service-role only): `member_id`, `refresh_token`, `calendar_id`, `sync_token`, `updated_at`.
- `tasks` (steps 10 and 11, done): `push_enabled`, `push_lead_minutes`, `owner_pending`, `time_pending`, `emoji_key`.
- `tasks` (step 4, planned): add a nullable `google_event_id` and `google_calendar_owner_id`.
