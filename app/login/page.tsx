"use client";
import { useState } from "react";

export default function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/login", { method: "POST", body: JSON.stringify({ password }) });
    if (!res.ok) {
      setError(((await res.json().catch(() => ({ error: `Sign-in failed (${res.status})` }))) as { error: string }).error);
      return;
    }
    // Confirm the session cookie is accepted before leaving the page.
    const check = await fetch("/api/tasks");
    if (check.status === 401) setError("Password accepted, but the session was rejected. Check that cookies are allowed for this site.");
    else window.location.href = "/";
  }
  return (
    <form className="login" onSubmit={submit}>
      <h1>Agent Workbench</h1>
      <input type="password" placeholder="Password" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      <button className="primary" type="submit">Sign in</button>
      {error && <div className="error">{error}</div>}
    </form>
  );
}
