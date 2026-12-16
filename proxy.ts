import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionToken, safeEqual } from "./lib/auth.ts";

export async function proxy(request: NextRequest) {
  // AUTH_MODE=vercel: no app password; access is gated by Vercel Authentication
  // (Deployment Protection) instead. Only safe while that protection covers every URL of the app.
  if (process.env.AUTH_MODE === "vercel") return NextResponse.next();

  const expected = await sessionToken();
  const got = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (expected && safeEqual(got, expected)) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except the login page, the login API and static assets.
  matcher: ["/((?!login|api/login|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/).*)"],
};
