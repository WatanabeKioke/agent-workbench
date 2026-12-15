export const SESSION_COOKIE = "wb_session";

/** APP_PASSWORD with surrounding whitespace removed (pasted values often carry a trailing newline). */
export function appPassword(): string | null {
  const pw = process.env.APP_PASSWORD?.trim();
  return pw ? pw : null;
}

/** Session token derived from APP_PASSWORD; changing the password logs everyone out. */
export async function sessionToken(): Promise<string | null> {
  const pw = appPassword();
  if (!pw) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`agent-workbench:${pw}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
