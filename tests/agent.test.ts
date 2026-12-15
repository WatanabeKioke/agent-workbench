import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, resolvePending, firstMessage, MAX_TURNS, type TaskState, type CallClaude } from "../lib/agent.ts";
import type { FileStore } from "../lib/tools.ts";

function memFiles(init: Record<string, string> = {}): FileStore & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    async list() { return Object.keys(data).map((name) => ({ name, updatedAt: "now" })); },
    async read(n) { return n in data ? data[n] : null; },
    async write(n, c) { data[n] = c; },
    async remove(n) { const had = n in data; delete data[n]; return had; },
  };
}

const fresh = (): TaskState => ({
  status: "running", messages: [firstMessage("do it", new Date("2026-12-15"))],
  pending: null, container_id: null, turns: 0, error: null,
});

function fake(stop_reason: string, content: any[], container?: string): CallClaude {
  return async () => ({ stop_reason, content, container: container ? { id: container } : null } as any);
}

test("end_turn finishes the task", async () => {
  const t = await advance(fresh(), fake("end_turn", [{ type: "text", text: "Done." }]), memFiles());
  assert.equal(t.status, "done");
  assert.equal(t.turns, 1);
  assert.equal(t.messages.at(-1)!.role, "assistant");
});

test("pause_turn keeps running and remembers the container", async () => {
  const t = await advance(fresh(), fake("pause_turn", [{ type: "server_tool_use", id: "s1", name: "web_search", input: {} }], "c_1"), memFiles());
  assert.equal(t.status, "running");
  assert.equal(t.container_id, "c_1");
});

test("safe tools run immediately and results go back in one user message", async () => {
  const files = memFiles();
  const t = await advance(fresh(), fake("tool_use", [
    { type: "tool_use", id: "a", name: "write_file", input: { name: "x.md", content: "hi" } },
    { type: "tool_use", id: "b", name: "list_files", input: {} },
  ]), files);
  assert.equal(t.status, "running");
  assert.equal(files.data["x.md"], "hi");
  const last = t.messages.at(-1)!;
  assert.equal(last.role, "user");
  assert.equal((last.content as any[]).length, 2);
});

test("risky tools pause for approval and do not run", async () => {
  const files = memFiles({ "x.md": "old" });
  const t = await advance(fresh(), fake("tool_use", [
    { type: "tool_use", id: "a", name: "read_file", input: { name: "x.md" } },
    { type: "tool_use", id: "b", name: "delete_file", input: { name: "x.md" } },
  ]), files);
  assert.equal(t.status, "awaiting_approval");
  assert.equal(files.data["x.md"], "old");
  assert.deepEqual(t.pending!.calls.map((c) => c.id), ["b"]);
  assert.equal(t.pending!.results.length, 1);
});

test("approval runs the call; decline returns an error result", async () => {
  const files = memFiles({ "x.md": "old" });
  const waiting = await advance(fresh(), fake("tool_use", [
    { type: "tool_use", id: "b", name: "delete_file", input: { name: "x.md" } },
  ]), files);

  const declined = await resolvePending(waiting, { b: { approve: false, note: "keep it" } }, files);
  assert.equal(files.data["x.md"], "old");
  const r = (declined.messages.at(-1)!.content as any[])[0];
  assert.equal(r.is_error, true);
  assert.match(r.content, /keep it/);

  const approved = await resolvePending(waiting, { b: { approve: true } }, files);
  assert.equal(approved.status, "running");
  assert.equal("x.md" in files.data, false);
});

test("unknown tools are treated as risky", async () => {
  const t = await advance(fresh(), fake("tool_use", [{ type: "tool_use", id: "z", name: "send_money", input: {} }]), memFiles());
  assert.equal(t.status, "awaiting_approval");
});

test("write_file refuses to overwrite; bad input returns an error result", async () => {
  const files = memFiles({ "x.md": "old" });
  const t = await advance(fresh(), fake("tool_use", [
    { type: "tool_use", id: "a", name: "write_file", input: { name: "x.md", content: "new" } },
    { type: "tool_use", id: "b", name: "read_file", input: {} },
  ]), files);
  const [a, b] = t.messages.at(-1)!.content as any[];
  assert.equal(files.data["x.md"], "old");
  assert.equal(a.is_error, true);
  assert.equal(b.is_error, true);
});

test("refusal and turn limit fail the task", async () => {
  assert.equal((await advance(fresh(), fake("refusal", []), memFiles())).status, "failed");
  const capped = await advance({ ...fresh(), turns: MAX_TURNS }, fake("end_turn", []), memFiles());
  assert.equal(capped.status, "failed");
});
