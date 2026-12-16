"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Shapes as stored in Supabase (Claude message content blocks, kept loosely typed for display).
type Block = { type: string; [k: string]: any };
type Message = { role: "user" | "assistant"; content: string | Block[] };
type PendingCall = { id: string; name: string; input: unknown };
interface Task {
  id: string; title: string; status: string; messages: Message[];
  pending: { calls: PendingCall[] } | null; error: string | null;
}
interface TaskSummary { id: string; title: string; status: string; updated_at: string }

const STATUS_LABEL: Record<string, string> = {
  running: "working", busy: "working", awaiting_approval: "needs approval", done: "done", failed: "failed",
};

async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) });
  if (res.status === 401) { window.location.href = "/login"; throw new Error("Not signed in"); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

export default function Home() {
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [task, setTask] = useState<Task | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const looping = useRef<string | null>(null);

  const refreshList = useCallback(() => api<TaskSummary[]>("/api/tasks").then(setTasks).catch((e) => setError(e.message)), []);
  useEffect(() => { refreshList(); }, [refreshList]);

  // Drive the agent: one step per request while the task is runnable.
  useEffect(() => {
    if (!task || (task.status !== "running" && task.status !== "busy") || looping.current === task.id) return;
    const id = task.id;
    looping.current = id;
    (async () => {
      try {
        let t = task;
        while (looping.current === id && (t.status === "running" || t.status === "busy")) {
          t = t.status === "busy"
            ? await new Promise<Task>((r) => setTimeout(() => api<Task>(`/api/tasks/${id}`).then(r), 3000))
            : await api<Task>(`/api/tasks/${id}/step`, {});
          if (looping.current === id) setTask(t);
        }
      } catch (e) { setError((e as Error).message); }
      finally { if (looping.current === id) looping.current = null; refreshList(); }
    })();
  }, [task, refreshList]);

  async function open(id: string) {
    looping.current = null;
    setListOpen(false);
    setError("");
    setTask(await api<Task>(`/api/tasks/${id}`));
  }

  async function submit() {
    const text = draft.trim();
    if (!text) return;
    setDraft(""); setError("");
    try {
      if (task && (task.status === "done" || task.status === "failed")) {
        setTask(await api<Task>(`/api/tasks/${task.id}`, { text }));
      } else {
        const { id } = await api<{ id: string }>("/api/tasks", { prompt: text });
        await refreshList();
        await open(id);
      }
    } catch (e) { setError((e as Error).message); }
  }

  async function decide(approve: boolean) {
    if (!task?.pending) return;
    const decisions = Object.fromEntries(task.pending.calls.map((c) => [c.id, { approve }]));
    try { setTask(await api<Task>(`/api/tasks/${task.id}/approve`, { decisions })); }
    catch (e) { setError((e as Error).message); }
  }

  const busy = task?.status === "running" || task?.status === "busy";
  return (
    <div className="shell">
      <aside className={`side ${listOpen ? "open" : ""}`}>
        <h1>Agent Workbench</h1>
        <button className="primary" onClick={() => { looping.current = null; setTask(null); }}>New task</button>
        <div style={{ marginTop: 12 }}>
          {tasks.map((t) => (
            <button key={t.id} className={`task-link ${task?.id === t.id ? "active" : ""}`} onClick={() => open(t.id)}>
              <div>{t.title}</div>
              <div className="status">{STATUS_LABEL[t.status] ?? t.status}</div>
            </button>
          ))}
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <button onClick={() => setListOpen((o) => !o)}>{listOpen ? "Close" : "Tasks"}</button>
          <button className="primary" onClick={() => { looping.current = null; setTask(null); setListOpen(false); }}>New</button>
          <span className="status" style={{ marginLeft: "auto" }}>{task ? (STATUS_LABEL[task.status] ?? task.status) : ""}</span>
        </div>
        <div className="feed">
          {!task && <div className="card"><div className="text">Describe a task. The agent plans it, runs tools step by step, and asks before overwriting or deleting anything.</div></div>}
          {task && <Feed task={task} />}
          {task?.status === "awaiting_approval" && task.pending && (
            <div className="card approval">
              <div className="label">Approval needed</div>
              {task.pending.calls.map((c) => (
                <div key={c.id}><strong>{c.name}</strong><div className="mono">{JSON.stringify(c.input, null, 2)}</div></div>
              ))}
              <div className="row">
                <button className="primary" onClick={() => decide(true)}>Approve</button>
                <button onClick={() => decide(false)}>Decline</button>
              </div>
            </div>
          )}
          {busy && <div className="status">Working…</div>}
          {task?.error && <div className="error">{task.error}</div>}
          {error && <div className="error">{error}</div>}
        </div>
        <div className="composer">
          <textarea
            placeholder={task && !busy && task.status !== "awaiting_approval" ? "Follow-up…" : "What should the agent do?"}
            value={draft}
            disabled={busy || task?.status === "awaiting_approval"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }}
          />
          <button className="primary" onClick={submit} disabled={busy || !draft.trim()}>Send</button>
        </div>
      </main>
    </div>
  );
}

function Feed({ task }: { task: Task }) {
  // Map tool results to the calls that produced them.
  const results = new Map<string, Block>();
  for (const m of task.messages) {
    if (typeof m.content === "string") continue;
    for (const b of m.content) if (b.tool_use_id) results.set(b.tool_use_id, b);
  }
  return (
    <>
      {task.messages.map((m, i) =>
        m.role === "user"
          ? typeof m.content === "string" && <div key={i} className="card you"><div className="label">You</div><div className="text">{m.content.replace(/^Today is .*\n\nTask: /, "")}</div></div>
          : (m.content as Block[]).map((b, j) => <Step key={`${i}-${j}`} block={b} result={b.id ? results.get(b.id) : undefined} />),
      )}
    </>
  );
}

function Step({ block: b, result }: { block: Block; result?: Block }) {
  switch (b.type) {
    case "text":
      return b.text?.trim() ? <div className="card"><div className="text">{b.text}</div></div> : null;
    case "thinking":
      return b.thinking?.trim() ? <details className="card"><summary>Reasoning</summary><div className="text">{b.thinking}</div></details> : null;
    case "server_tool_use":
    case "tool_use":
      return (
        <details className="card">
          <summary>{toolSummary(b)}{result?.is_error || result?.content?.error_code ? " (error)" : ""}</summary>
          <div className="mono">{JSON.stringify(b.input, null, 2)}</div>
          {result && <ResultView r={result} />}
        </details>
      );
    default:
      return null;
  }
}

function toolSummary(b: Block): string {
  const i = b.input ?? {};
  if (b.name === "web_search") return `Searched: ${i.query}`;
  if (b.name === "web_fetch") return `Fetched: ${i.url}`;
  if (b.name === "code_execution" || b.name === "bash_code_execution") return `Ran code`;
  if (b.name === "text_editor_code_execution") return `Edited ${i.path ?? "a file"} in sandbox`;
  return `${b.name}${i.name ? `: ${i.name}` : ""}`;
}

function ResultView({ r }: { r: Block }) {
  const c = r.content;
  if (r.type === "web_search_tool_result" && Array.isArray(c)) {
    return <ul className="results">{c.map((x: Block, k: number) => <li key={k}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></li>)}</ul>;
  }
  if (r.type === "web_fetch_tool_result") {
    return <div className="mono">{c?.error_code ? `Error: ${c.error_code}` : `Read ${c?.url ?? ""}`}</div>;
  }
  if (c && typeof c === "object" && "stdout" in c) {
    return <div className="mono">{[c.stdout, c.stderr].filter(Boolean).join("\n") || `(exit ${c.return_code})`}</div>;
  }
  if (c && typeof c === "object" && "error_code" in c) return <div className="mono error">Error: {c.error_code}</div>;
  return <div className="mono">{typeof c === "string" ? c.slice(0, 4000) : JSON.stringify(c, null, 2).slice(0, 4000)}</div>;
}
