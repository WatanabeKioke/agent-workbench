import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionToken, safeEqual, appPassword } from "@/lib/auth.ts";

export async function POST(request: Request) {
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  const pw = appPassword();
  if (!pw) {
    console.error("login: APP_PASSWORD is not set for this deployment");
    return NextResponse.json({ error: "APP_PASSWORD is not set on the server" }, { status: 500 });
  }
  if (typeof password !== "string" || !safeEqual(password.trim(), pw)) {
    console.warn("login: wrong password");
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }
  console.info("login: success");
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
