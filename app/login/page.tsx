"use client";
import { useState } from "react";

export default function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/login", { method: "POST", body: JSON.stringify({ password }) });
    if (res.ok) window.location.href = "/";
    else setError(((await res.json()) as { error: string }).error);
  }
  return (
    <form className="login" onSubmit={submit}>
      <h1>Agent Workbench</h1>
      <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      <button className="primary" type="submit">Sign in</button>
      {error && <div className="error">{error}</div>}
    </form>
  );
}
