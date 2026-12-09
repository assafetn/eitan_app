# Eitan (איתן)

A private family app for two adults. Its heart is one shared Hebrew (RTL) chat with **Eitan**, an AI assistant powered by Claude. Either adult writes a message, and Eitan:

- creates, updates, completes and deletes tasks and reminders for one adult or both
- asks once, with buttons, when it's unclear who a task is for or when to remind
- answers questions about what's coming up ("מה יש מחר?")
- remembers family facts ("תזכור ש…", "מה אתה זוכר?", "תשכח את…")

Reminders arrive as Web Push notifications and as posts in the chat. Each adult gets a 07:30 summary of their day. The app installs to the phone's home screen as a PWA.

Access is limited to two allowlisted Google accounts. The roadmap and every design decision live in [`docs/chat-redesign-plan.md`](docs/chat-redesign-plan.md).

## Stack

| Layer | What |
|---|---|
| App | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 3 |
| Data and auth | Supabase: Postgres with RLS, Realtime (live chat), Google OAuth with an email allowlist |
| AI | Anthropic SDK, Claude Opus 5.5, server-side only (`lib/eitan/`) |
| Notifications | Web Push (VAPID) via `web-push`; a Supabase `pg_cron` job calls `/api/cron/reminders` every 5 minutes |
| Hosting | Vercel, functions in `fra1` (Frankfurt), next to the Supabase project (eu-central-1) |

## Project layout

```
app/                 Next.js routes: (app) screens, api/chat, api/cron, api/push, login, privacy
components/          chat UI, shared UI (top tabs, app shell, sheets), PWA and push helpers
lib/eitan/           Eitan: prompt, tools, model call, chat posts, Jerusalem time helpers
lib/                 Supabase clients, push, recurrence, emoji catalog, types
supabase/migrations/ numbered SQL migrations (001 to 024), applied in order
docs/                build plan and decisions
scripts/             icon generation
```

## Setup

**Prerequisites:** Node.js 20+, a Supabase project, an Anthropic API key, and a Google OAuth client.

1. **Install**
   ```bash
   npm install
   ```
2. **Environment.** Copy the example file and fill it in:
   ```bash
   cp .env.example .env.local
   ```
   | Variable | Where it's used |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server Supabase clients |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server only (cron, Eitan's writes). Never expose |
   | `ALLOWED_EMAILS` | The two adults' Google emails, comma-separated. Server only |
   | `ANTHROPIC_API_KEY` | Eitan's Claude calls. Server only |
   | `EITAN_EFFORT` | Optional: `low` (default), `medium` or `high` |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push. Generate with `npx web-push generate-vapid-keys` |
   | `CRON_SECRET` | Shared secret the reminder cron sends |

   In production, set the same variables in Vercel under Settings, Environment Variables.
3. **Database.** Follow [`supabase/README.md`](supabase/README.md): create the project, enable Google OAuth, and run the migrations in order. Replace the placeholder emails in migrations 004 and 005 with the real allowlist addresses. Migration 017 schedules the reminder cron against the production URL; change it for a different deployment.
4. **Run**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000. You'll be sent to `/login`; an allowlisted Google account lands in the chat.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Local dev server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run icons` | Regenerate the PWA icons |

## Status

Live and in daily use. Google Calendar integration is deferred, and there are no automated tests or CI yet. See the plan doc for details.
