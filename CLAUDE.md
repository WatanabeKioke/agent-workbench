# CLAUDE.md

Personal single-user task agent (Next.js 16 App Router on Vercel, Supabase, Anthropic TypeScript SDK).

- `lib/agent.ts`: pure loop logic (`advance`, `resolvePending`); keep it free of I/O except the injected `callClaude` and `FileStore` so `tests/agent.test.ts` can cover it.
- `lib/tools.ts`: tool definitions. Mark any tool with side effects outside the workspace (email, purchases, posting) `risky: true`.
- `lib/tasks.ts`: Supabase persistence and step claiming (`running` -> `busy`).
- Append Claude responses to `messages` unchanged (thinking and server tool blocks must replay as-is); pass `container_id` back on every request.
- Secrets only in Vercel env vars. `npm test`, `npm run typecheck`, `npm run build` must pass.
