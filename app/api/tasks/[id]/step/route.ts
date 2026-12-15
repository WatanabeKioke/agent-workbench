import { NextResponse } from "next/server";
import { stepTask } from "@/lib/tasks.ts";

// One model turn per request keeps each call inside the serverless time limit.
export const maxDuration = 300;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const task = await stepTask((await ctx.params).id);
  return task ? NextResponse.json(task) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
