/** 前台和伺服器的錯誤：最近七天、同一種合成一筆；可以標示處理過，之後又發生會再出現。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, row, st, write } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { clip, daysAgo, deviceText, type SiteError, twDay } from "../../shared.ts";

const DAYS = 7;
type Row = { day: string; sig: string; src: string; message: string; sample_json: string; n: number; first_at: string; last_at: string };
type Sample = Partial<Record<"who" | "version" | "ua" | "stack" | "extra" | "kind", string>>;

export async function siteErrors(b: Base): Promise<SiteError[]> {
  const from = daysAgo(DAYS - 1, b.ms);
  const [list, marks] = await many<[Row, { sig: string; at: string }]>(
    b.db,
    st(b.db, "SELECT day, sig, src, message, sample_json, n, first_at, last_at FROM errors WHERE day >= ? ORDER BY last_at DESC LIMIT 1000", from),
    st(b.db, "SELECT sig, at FROM error_marks WHERE at >= ?", from),
  );
  const done = new Map(marks.map((m) => [m.sig, m.at]));
  const today = twDay(b.ms);
  const out = new Map<string, SiteError & { id: string }>();
  for (const r of list) {
    const had = out.get(r.sig);
    if (had) {
      had.n += r.n;
      had.today += r.day === today ? r.n : 0;
      if (r.first_at < had.firstAt) had.firstAt = r.first_at;
      continue;
    }
    // 最近的那一次排在最前面，樣本用它的。
    const s = parse<Sample>(r.sample_json, {});
    out.set(r.sig, {
      sig: r.sig, src: r.src, message: r.message, n: r.n, today: r.day === today ? r.n : 0, firstAt: r.first_at, lastAt: r.last_at,
      device: deviceText(s.ua ?? ""), who: "", id: s.who ?? "", detail: clip([s.version && `版本 ${s.version.slice(0, 10)}`, s.extra, s.stack].filter(Boolean).join("\n"), 1500), done: (done.get(r.sig) ?? "") >= r.last_at,
    });
  }
  const cards = await b.roster.cards([...out.values()].map((x) => x.id)).catch(() => new Map<string, { name: string }>());
  return [...out.values()].map(({ id, ...x }) => ({ ...x, who: cards.get(id)?.name ?? "" })).sort((a, z) => Number(a.done) - Number(z.done) || z.lastAt.localeCompare(a.lastAt));
}
/** POST /admin/health/errors/:sig { done }：處理過了／還沒。sig＝all 是全部標示處理過。 */
export async function markError(c: Ctx): Promise<{ ok: true }> {
  const sig = c.params.sig!;
  const { done } = await c.body<{ done?: boolean }>();
  const mark = "INSERT INTO error_marks (sig, at, by_id)";
  const again = "ON CONFLICT(sig) DO UPDATE SET at = excluded.at, by_id = excluded.by_id";
  if (sig === "all") {
    await write(c.db, [st(c.db, `${mark} SELECT DISTINCT sig, ?1, ?2 FROM errors WHERE day >= ?3 ${again}`, c.now, c.me.id, daysAgo(DAYS - 1, c.ms))]);
    return { ok: true };
  }
  if (!(await row(c.db, "SELECT 1 FROM errors WHERE day >= ? AND sig = ?", daysAgo(DAYS - 1, c.ms), sig))) return notFound("這個錯誤");
  await write(c.db, [done === false ? st(c.db, "DELETE FROM error_marks WHERE sig = ?", sig) : st(c.db, `${mark} VALUES (?, ?, ?) ${again}`, sig, c.now, c.me.id)]);
  return { ok: true };
}
/** 今天的錯誤是不是突然變多：比前六天的平均多三倍，而且超過 50 次。 */
export async function errorSpike(b: Base): Promise<{ today: number; usual: number; spike: boolean }> {
  const r = await row<{ today: number; before: number }>(b.db, "SELECT COALESCE(SUM(CASE WHEN day = ?1 THEN n END), 0) AS today, COALESCE(SUM(CASE WHEN day < ?1 THEN n END), 0) AS before FROM errors WHERE day >= ?2", twDay(b.ms), daysAgo(DAYS - 1, b.ms));
  const usual = Math.round((r?.before ?? 0) / (DAYS - 1));
  const today = r?.today ?? 0;
  return { today, usual, spike: today > Math.max(50, usual * 3) };
}
