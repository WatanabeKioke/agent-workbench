import { NextResponse } from "next/server";
import { db } from "@/lib/db.ts";
import { firstMessage } from "@/lib/agent.ts";

export async function GET() {
  const { data, error } = await db()
    .from("tasks")
    .select("id, title, status, updated_at")
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const { prompt } = (await request.json().catch(() => ({}))) as { prompt?: string };
  if (typeof prompt !== "string" || !prompt.trim()) {
    return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  }
  const text = prompt.trim();
  const { data, error } = await db()
    .from("tasks")
    .insert({ title: text.slice(0, 80), messages: [firstMessage(text)] })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}
