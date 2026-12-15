import type Anthropic from "@anthropic-ai/sdk";
import { TOOLS, isRisky, runClientTool, declinedResult, type FileStore } from "./tools.ts";

type MessageParam = Anthropic.Beta.BetaMessageParam;
type ToolResult = Anthropic.Beta.BetaToolResultBlockParam;

export type TaskStatus = "running" | "busy" | "awaiting_approval" | "done" | "failed";

export interface PendingCall {
  id: string;
  name: string;
  input: unknown;
}

export interface Pending {
  calls: PendingCall[]; // risky calls waiting for the user
  results: ToolResult[]; // results of safe calls from the same turn, already run
}

export interface TaskState {
  status: TaskStatus;
  messages: MessageParam[];
  pending: Pending | null;
  container_id: string | null;
  turns: number;
  error: string | null;
}

export interface ClaudeRequest {
  messages: MessageParam[];
  container: string | null;
}
export type CallClaude = (req: ClaudeRequest) => Promise<Anthropic.Beta.BetaMessage>;

export const MAX_TURNS = 40;

export const SYSTEM_PROMPT = `You are the user's personal task agent. You carry out tasks end to end using your tools.

How to work:
- Start your first reply with a short numbered plan (3-7 steps). Then execute it, adjusting as you learn.
- Use web_search and web_fetch for anything that depends on current information. Cite sources by URL.
- Use code_execution for calculations, data analysis and generating files.
- Save deliverables the user should keep with write_file. Files persist between tasks.
- overwrite_file and delete_file pause for the user's approval. If the user declines, do not retry; find another way or say what you need.
- Never invent facts, prices or results. If something fails, say so.
- Finish with a brief, analytic answer: the result first, then key numbers or sources. No filler.`;

/** Run one model turn and any safe tool calls it asks for. Pure apart from callClaude and files. */
export async function advance(task: TaskState, callClaude: CallClaude, files: FileStore): Promise<TaskState> {
  if (task.turns >= MAX_TURNS) {
    return { ...task, status: "failed", error: `Stopped after ${MAX_TURNS} turns.` };
  }

  const response = await callClaude({ messages: task.messages, container: task.container_id });
  // Append the content unchanged: thinking blocks and server tool blocks must be replayed as-is.
  const messages: MessageParam[] = [
    ...task.messages,
    { role: "assistant", content: response.content as unknown as Anthropic.Beta.BetaContentBlockParam[] },
  ];
  const next: TaskState = {
    ...task,
    messages,
    container_id: response.container?.id ?? task.container_id,
    turns: task.turns + 1,
    pending: null,
    error: null,
  };

  switch (response.stop_reason) {
    case "end_turn":
    case "stop_sequence":
      return { ...next, status: "done" };
    case "pause_turn":
      return { ...next, status: "running" }; // server tools paused; resend to resume
    case "refusal":
      return { ...next, status: "failed", error: "Claude declined this request." };
    case "max_tokens":
      return { ...next, status: "failed", error: "The reply hit the output limit. Ask a follow-up to continue." };
    case "tool_use":
      break;
    default:
      return { ...next, status: "failed", error: `Unexpected stop reason: ${response.stop_reason}` };
  }

  const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
  const risky = calls.filter((c) => isRisky(c.name));
  const safe = calls.filter((c) => !isRisky(c.name));
  const results = await Promise.all(safe.map((c) => runClientTool(c, files)));

  if (risky.length > 0) {
    return {
      ...next,
      status: "awaiting_approval",
      pending: { calls: risky.map(({ id, name, input }) => ({ id, name, input })), results },
    };
  }
  return { ...next, status: "running", messages: [...messages, { role: "user", content: results }] };
}

export type Decisions = Record<string, { approve: boolean; note?: string }>;

/** Apply the user's approve/decline decisions to the pending calls. */
export async function resolvePending(task: TaskState, decisions: Decisions, files: FileStore): Promise<TaskState> {
  if (task.status !== "awaiting_approval" || !task.pending) throw new Error("Nothing is waiting for approval");
  const newResults = await Promise.all(
    task.pending.calls.map((c) =>
      decisions[c.id]?.approve ? runClientTool(c, files) : Promise.resolve(declinedResult(c.id, decisions[c.id]?.note)),
    ),
  );
  // All tool results for one assistant turn go back in a single user message.
  const content: ToolResult[] = [...task.pending.results, ...newResults];
  return { ...task, status: "running", pending: null, messages: [...task.messages, { role: "user", content }] };
}

export function firstMessage(prompt: string, now = new Date()): MessageParam {
  return { role: "user", content: `Today is ${now.toISOString().slice(0, 10)}.\n\nTask: ${prompt}` };
}

export const REQUEST_DEFAULTS = {
  max_tokens: 16000,
  thinking: { type: "adaptive", display: "summarized" },
  output_config: { effort: "high" },
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
  tools: TOOLS,
  system: SYSTEM_PROMPT,
} as const;
