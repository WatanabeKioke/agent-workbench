import { NextResponse } from "next/server";
import { getTask, followUp } from "@/lib/tasks.ts";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const task = await getTask((await ctx.params).id);
  return task ? NextResponse.json(task) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/** Follow-up instruction on a finished task. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { text } = (await request.json().catch(() => ({}))) as { text?: string };
  if (typeof text !== "string" || !text.trim()) return NextResponse.json({ error: "text is required" }, { status: 400 });
  try {
    return NextResponse.json(await followUp((await ctx.params).id, text.trim()));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 409 });
  }
}
