import { NextResponse } from "next/server";
import { approveTask } from "@/lib/tasks.ts";
import type { Decisions } from "@/lib/agent.ts";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { decisions } = (await request.json().catch(() => ({}))) as { decisions?: Decisions };
  if (!decisions || typeof decisions !== "object") {
    return NextResponse.json({ error: "decisions is required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await approveTask((await ctx.params).id, decisions));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 409 });
  }
}
