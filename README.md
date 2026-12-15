# Agent Workbench

Personal task agent. You describe a task in plain language; Claude writes a short plan, then carries it out step by step with tools. Every step (reasoning summary, searches, fetched pages, code runs, file writes) shows in the task feed. Risky actions pause for your approval.

## How it works
- **Loop:** `lib/agent.ts` runs one Claude turn per request (`POST /api/tasks/:id/step`). The browser keeps calling it while the task is `running`, so long tasks never hit the serverless time limit and every step appears as it finishes.
- **State:** the full Claude conversation is stored in Supabase (`tasks.messages`), appended unchanged.
- **Tools:**
  - Anthropic-hosted: `web_search`, `web_fetch`, `code_execution` (sandbox container is reused across turns).
  - Workspace files (Supabase `files` table): `list_files`, `read_file`, `write_file` run freely; `overwrite_file`, `delete_file` need approval.
  - Any unknown tool is treated as risky.
- **Approval gate:** risky calls set the task to `awaiting_approval`; Approve runs them, Decline returns a "user declined" result so Claude continues another way.
- **Model:** `claude-opus-5-5` (override with `CLAUDE_MODEL`), adaptive thinking with summaries, effort `high`, server-side refusal fallback on.
- **Auth:** single password (`APP_PASSWORD`), httpOnly cookie, enforced in `proxy.ts`. Or set `AUTH_MODE=vercel` to skip the password and rely on Vercel Authentication (Deployment Protection); only do that while protection covers every URL, including any custom domain.

## Setup
1. Create a Supabase project and run `supabase/migrations/0001_init.sql` in the SQL editor.
2. In Vercel, import this repo and set env vars from `.env.example` (`ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_PASSWORD`). Never commit or paste keys.
3. Deploy, open the site, sign in.

Local: `npm install`, put the same vars in `.env.local`, `npm run dev`.

## Commands
```bash
npm test          # agent loop + approval gate tests (no network)
npm run typecheck
npm run build
```

## Roadmap
- Gmail toolset (draft freely, send only with approval).
- Token-level streaming (SSE) within a step.
- Travel toolset ported from wanderscan-ai.
- Scheduled tasks via Vercel Cron.
