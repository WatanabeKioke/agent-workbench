import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionToken, safeEqual } from "@/lib/auth.ts";

export async function POST(request: Request) {
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  const pw = process.env.APP_PASSWORD;
  if (!pw) return NextResponse.json({ error: "APP_PASSWORD is not set on the server" }, { status: 500 });
  if (typeof password !== "string" || !safeEqual(password, pw)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, (await sessionToken())!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
