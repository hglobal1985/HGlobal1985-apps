/** 我的 App：用過哪幾款、還有哪幾款可以用。名字、圖示、網址只登記在 App 那張表。 */
import { appsOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";

export type MyApp = { id: string; name: string; url: string | null; icon: string | null; state: "on" | "paused"; why: string | null; usedAt: string | null };
export async function appsUsed(c: Ctx, member: string): Promise<MyApp[]> {
  const [apps, used] = await Promise.all([appsOf(c), rows<{ app: string; last_at: string }>(c.roster, "SELECT app, last_at FROM app_members WHERE member_id = ?", member)]);
  const last = new Map(used.map((x) => [x.app, x.last_at]));
  return [...apps.values()]
    .filter((a) => a.state !== "off" && a.url)
    .sort((a, b) => a.pos - b.pos || a.id.localeCompare(b.id))
    .map((a) => ({ id: a.id, name: a.name, url: a.url, icon: a.icon, state: a.state as "on" | "paused", why: a.why, usedAt: last.get(a.id) ?? null }));
}
