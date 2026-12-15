import { db, supabaseFiles } from "./db.ts";
import { advance, resolvePending, type Decisions, type TaskState } from "./agent.ts";
import { callClaude } from "./claude.ts";

const COLUMNS = "id, title, status, messages, pending, container_id, turns, error, created_at, updated_at";
const STALE_MS = 6 * 60 * 1000; // a "busy" task older than this was cut off by a timeout

export async function getTask(id: string) {
  const { data, error } = await db().from("tasks").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

async function save(id: string, state: Partial<TaskState>) {
  const { error } = await db()
    .from("tasks")
    .update({ ...state, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

/** Claim the task so only one request runs a step at a time, then run one step. */
export async function stepTask(id: string) {
  const staleBefore = new Date(Date.now() - STALE_MS).toISOString();
  const { data: claimed, error } = await db()
    .from("tasks")
    .update({ status: "busy", updated_at: new Date().toISOString() })
    .eq("id", id)
    .or(`status.eq.running,and(status.eq.busy,updated_at.lt.${staleBefore})`)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (!claimed) return getTask(id); // not runnable right now (done, waiting, or another step is running)

  try {
    const next = await advance(claimed as unknown as TaskState, callClaude, supabaseFiles());
    await save(id, next);
  } catch (err) {
    await save(id, { status: "failed", error: (err as Error).message });
  }
  return getTask(id);
}

export async function approveTask(id: string, decisions: Decisions) {
  const task = await getTask(id);
  if (!task) throw new Error("Task not found");
  const next = await resolvePending(task as unknown as TaskState, decisions, supabaseFiles());
  await save(id, next);
  return getTask(id);
}

/** Add a follow-up instruction to a finished or failed task and resume it. */
export async function followUp(id: string, text: string) {
  const task = await getTask(id);
  if (!task) throw new Error("Task not found");
  if (task.status !== "done" && task.status !== "failed") throw new Error("Task is still in progress");
  const messages = [...(task.messages as TaskState["messages"])];
  // After a failure the last message may be a user turn; the API merges consecutive user turns.
  messages.push({ role: "user", content: text });
  await save(id, { status: "running", error: null, messages, turns: 0 });
  return getTask(id);
}
