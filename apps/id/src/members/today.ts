/** 後台首頁要的數字：「今天」有幾件事等你、會員總覽。只有數量，沒有名字。 */
import type { TodayCount as Today, Overview, Undecided } from "../../../../packages/shared/src/id-api.ts";
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import { holds, isHq, isSuper, type RoleCode } from "../../../../packages/shared/src/member.ts";
import { addDays, twDay } from "../../../../packages/shared/src/time.ts";
import { appsOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { row, rows } from "../lib/db.ts";
import { chiefHere } from "../roster/card.ts";
import type { Mine } from "../route.ts";
import { waitingCount } from "./reviews.ts";
export type { Overview };

/** 今天要做的事：總部看得到的才算，不是總部的只有「等你審核」。 */
export async function today(c: Mine): Promise<Partial<Today>> {
  const reviews = c.me.roles.length ? await waitingCount(c, c.me) : 0;
  if (!isHq(c.me)) return { reviews };
  const [x, v] = await Promise.all([
    row<Omit<Today, "reviews" | "claims">>(
      c.roster,
      `SELECT (SELECT MIN(created_at) FROM requests WHERE state = 'waiting') AS since, (SELECT COUNT(*) FROM persons WHERE passed_by = 'legacy') AS legacy,
         (SELECT COUNT(*) FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.unit = '' AND r.role NOT IN ('super_admin', 'secretary') AND p.state = 'ok') AS rolesMissing,
         (SELECT COUNT(DISTINCT unit_text) FROM persons WHERE unit_text > '' AND state <> 'gone') + (SELECT COUNT(DISTINCT system_text) FROM persons WHERE system_text > '' AND state <> 'gone') AS loose,
         (SELECT COUNT(*) FROM dup_pairs WHERE state = 'waiting') AS dups,
         (SELECT COUNT(DISTINCT u.norm) FROM uplines u WHERE u.state = 'text' AND NOT EXISTS (SELECT 1 FROM name_links l WHERE l.norm = u.norm AND l.state <> 'waiting')) AS names,
         (SELECT COUNT(*) FROM hooks WHERE state = 'failed') AS hooksFailed`,
    ),
    isSuper(c.me) ? row<{ n: number }>(c.vault, "SELECT COUNT(*) AS n FROM claims WHERE state = 'waiting'") : null,
  ]);
  const boss = isSuper(c.me);
  return { reviews, ...x!, claims: v?.n ?? 0, ...(boss ? {} : { dups: 0, names: 0, hooksFailed: 0 }) };
}

/** 全部還沒處理的事、什麼時候來的、該由誰處理：App 早上提醒「放太久」的用。同一位會員的中心和獎銜算一件。 */
export async function waitingAll(c: Ctx): Promise<{ kind: "review" | "claim"; id: string; at: string; to: string[] }[]> {
  const [asks, staff, claims] = await Promise.all([
    rows<{ member_id: string; unit: string | null; at: string }>(c.roster, "SELECT member_id, unit, MIN(created_at) AS at FROM requests WHERE state = 'waiting' GROUP BY member_id, unit ORDER BY 3 LIMIT 1000"),
    rows<{ member_id: string; role: RoleCode; unit: string }>(c.roster, `SELECT r.member_id, r.role, r.unit FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.role IN ('super_admin', 'secretary', 'reviewer', 'president', 'chief') AND p.state = 'ok' AND ${chiefHere("r")}`),
    rows<{ id: string; at: string }>(c.vault, "SELECT id, at FROM claims WHERE state = 'waiting' ORDER BY at LIMIT 200"),
  ]);
  const boss = staff.filter((r) => r.role === "super_admin").map((r) => r.member_id);
  const hq = staff.filter((r) => r.role === "super_admin" || r.role === "secretary").map((r) => r.member_id);
  const list = new Map<string, { kind: "review"; id: string; at: string; to: string[] }>();
  for (const a of asks) {
    const own = staff.filter((r) => a.unit && r.unit === a.unit && holds(r, ["reviewer", "president"]) && r.member_id !== a.member_id).map((r) => r.member_id);
    const to = [...new Set(own.length ? own : hq)].filter((id) => id !== a.member_id);
    const had = list.get(a.member_id);
    if (had) had.to = [...new Set([...had.to, ...to])];
    else list.set(a.member_id, { kind: "review", id: a.member_id, at: a.at, to });
  }
  return [...list.values(), ...claims.map((x) => ({ kind: "claim" as const, id: x.id, at: x.at, to: [...new Set(boss)] }))];
}

/** 等超級管理員決定的每一件：App 的「主動提醒」看有沒有新的。 */
export async function undecided(c: Ctx): Promise<Undecided> {
  const [dups, names] = await Promise.all([
    rows<{ k: string; label: string }>(c.roster, "SELECT d.a || '|' || d.b AS k, a.display || '／' || b.display AS label FROM dup_pairs d JOIN persons a ON a.id = d.a JOIN persons b ON b.id = d.b WHERE d.state = 'waiting' ORDER BY d.at DESC LIMIT 300"),
    rows<{ k: string; label: string }>(c.roster, "SELECT u.norm AS k, MIN(u.text) AS label FROM uplines u WHERE u.state = 'text' AND u.norm IS NOT NULL AND NOT EXISTS (SELECT 1 FROM name_links l WHERE l.norm = u.norm AND l.state <> 'waiting') GROUP BY u.norm ORDER BY COUNT(*) DESC LIMIT 500"),
  ]);
  return { dups, names };
}

/** 會員總覽：有多少人、最近兩週、各中心、每款 App 有多少人在用。 */
export async function overview(c: Ctx): Promise<Overview> {
  const day = twDay(c.now.getTime());
  const from = (n: number): string => `${addDays(day, -n)}T00:00:00.000Z`;
  const [m, kinds, joined, centers, used, logins, providers, counts, apps] = await Promise.all([
    row<Overview["members"]>(
      c.roster,
      `SELECT (SELECT COUNT(*) FROM persons WHERE state = 'ok' AND registered = 1) AS total, (SELECT COUNT(*) FROM persons WHERE state = 'ok' AND registered = 1 AND created_at >= ?) AS week,
         (SELECT COUNT(DISTINCT m.member_id) FROM apps a CROSS JOIN app_members m ON m.app = a.id AND m.last_at >= ?) AS active, (SELECT COUNT(*) FROM persons WHERE state = 'off') AS off,
         (SELECT COUNT(*) FROM persons WHERE state = 'ok' AND registered = 1 AND legal_name IS NULL) AS noName, (SELECT COUNT(*) FROM persons WHERE state = 'ok' AND registered = 1 AND setup_at IS NULL) AS notSetUp,
         (SELECT COUNT(*) FROM persons WHERE state = 'ok' AND registered = 0) AS book`,
      from(7), from(7),
    ),
    rows<{ kind: string; n: number }>(c.roster, "SELECT kind, COUNT(*) AS n FROM persons WHERE state = 'ok' AND registered = 1 GROUP BY kind"),
    rows<{ day: string; n: number }>(c.roster, "SELECT substr(datetime(created_at, '+8 hours'), 1, 10) AS day, COUNT(*) AS n FROM persons WHERE state = 'ok' AND registered = 1 AND created_at >= ? GROUP BY 1", from(14)),
    rows<{ id: string; name: string; members: number; partners: number }>(c.roster, "SELECT u.id, u.name, COUNT(p.id) AS members, COALESCE(SUM(p.kind = 'partner'), 0) AS partners FROM units u LEFT JOIN persons p ON p.unit = u.id AND p.state = 'ok' AND p.registered = 1 WHERE u.kind IN ('center', 'hq') AND u.merged_into IS NULL AND u.active = 1 GROUP BY u.id ORDER BY members DESC, u.pos"),
    rows<{ app: string; members: number; week: number }>(c.roster, "SELECT app, COUNT(*) AS members, SUM(last_at >= ?) AS week FROM app_members GROUP BY app", from(7)),
    row<{ n: number }>(c.vault, "SELECT COUNT(*) AS n FROM logins WHERE ended_at IS NULL AND kind IN ('new', 'app')"),
    rows<{ provider: string; n: number }>(c.vault, `SELECT j.value AS provider, (SELECT COUNT(*) FROM identities i WHERE i.provider = j.value) AS n FROM json_each('["line","google","apple"]') j`),
    rows<{ hour: string; what: string; n: number }>(c.vault, "SELECT hour, what, n FROM login_counts WHERE hour >= ?", from(14).slice(0, 13)),
    appsOf(c),
  ]);
  const count = (d: string, ok: boolean): number => counts.filter((x) => twDay(Date.parse(`${x.hour}:00:00.000Z`)) === d && x.what.endsWith(ok ? ".ok" : ".fail")).reduce((n, x) => n + x.n, 0);
  return {
    members: m!, kinds: tally(kinds, "kind"), providers: tally(providers, "provider"), logins: logins?.n ?? 0, centers,
    days: Array.from({ length: 14 }, (_, i) => addDays(day, i - 13)).map((d) => ({ day: d, joined: joined.find((x) => x.day === d)?.n ?? 0, signedIn: count(d, true), failed: count(d, false) })),
    apps: [...apps.values()].map((a) => { const u = used.find((x) => x.app === a.id); return { id: a.id, name: a.name, state: a.state, members: u?.members ?? 0, week: u?.week ?? 0 }; }),
  };
}
const tally = (list: { n: number }[], key: string): Record<string, number> => Object.fromEntries(list.map((x) => [String((x as unknown as Record<string, SqlValue>)[key]), x.n]));
