import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { FileStore } from "./tools.ts";

let cached: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  cached = createClient(url, key, { auth: { persistSession: false } });
  return cached;
}

/** FileStore backed by the Supabase `files` table. */
export function supabaseFiles(): FileStore {
  return {
    async list() {
      const { data, error } = await db().from("files").select("name, updated_at").order("name");
      if (error) throw error;
      return data.map((r) => ({ name: r.name as string, updatedAt: r.updated_at as string }));
    },
    async read(name) {
      const { data, error } = await db().from("files").select("content").eq("name", name).maybeSingle();
      if (error) throw error;
      return data ? (data.content as string) : null;
    },
    async write(name, content) {
      const { error } = await db()
        .from("files")
        .upsert({ name, content, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    async remove(name) {
      const { error, count } = await db().from("files").delete({ count: "exact" }).eq("name", name);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
  };
}
