/**
 * POST /track：前台回報「打開網站」「打開了哪幾頁」（apps/app/src/features/stats）。全站統計、每月學習報告、常用的後台頁都讀這裡記的。
 * 存的是次數和會員編號（訪客是手機裡的代號），不存網路位址。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { run, st, write } from "../../kernel/db.ts";
import { deviceOf, isFp, isSource, isSuper, PAGES, type Source, twDay, twHour } from "../../shared.ts";
import { isOwn, rememberOwn } from "./own.ts";

/** 搜尋引擎、預覽卡機器人來看網頁：不是人。（CUBOT 是手機的牌子。） */
export const ROBOT = /(?<!cu)bot\b|crawl|spider|preview|lighthouse|facebookexternalhit/i;
/** 一個人一分鐘最多收幾次：正常大約四次。 */
const MOST = 30;
type Sent = { fp?: unknown; mine?: unknown; src?: unknown; open?: unknown; list?: unknown };
type Seen = [page: string, id: string, n: number];

/** [頁面種類, 編號, 幾次]；格式不對的丟掉。 */
export function cleanSeen(v: unknown): Seen[] {
  const out = new Map<string, Seen>();
  for (const x of Array.isArray(v) ? v.slice(0, 40) : []) {
    const [page, id, n] = Array.isArray(x) ? (x as unknown[]) : [];
    if (typeof page !== "string" || !/^[a-z][a-z0-9/-]{0,31}$/.test(page) || page === "open") continue;
    if (typeof id !== "string" || !(page === "admin" ? /^\/admin[\w/-]{0,60}$/ : /^[\w:.-]{0,64}$/).test(id)) continue;
    const times = typeof n === "number" && n >= 1 ? Math.min(50, Math.floor(n)) : 1;
    const had = out.get(`${page}:${id}`);
    if (had) had[2] += times;
    else out.set(`${page}:${id}`, [page, id, times]);
  }
  return [...out.values()];
}

/** 伺服器自己知道的事（播了哪一筆教材），直接記一筆，前台不用再送；裝置和是不是杜杜龍自己，照他今天打開網站那一筆。 */
export async function seen(c: Ctx, page: string, id: string): Promise<void> {
  if (!c.who || c.unknown || c.viewing) return;
  await run(
    c.events,
    `INSERT INTO views (day, who, page, target_id, n, first_at, last_at, device, self)
     SELECT ?1, ?2, ?3, ?4, 1, ?5, ?5, COALESCE(o.device, ''), MAX(COALESCE(o.self, 0), ?6) FROM (SELECT 1) LEFT JOIN views o ON o.day = ?1 AND o.who = ?2 AND o.page = 'open' AND o.target_id = '' WHERE true
     ON CONFLICT(day, who, page, target_id) DO UPDATE SET n = n + 1, last_at = excluded.last_at`,
    twDay(c.ms), c.who, page, id, c.now, Number(!!c.viewer && isSuper(c.viewer)),
  );
}
export async function track(c: Ctx): Promise<{ ok: true }> {
  const who = c.who;
  // 剛好查不到是誰（會員中心沒回答）就不算，不要記成訪客。
  if (!who || c.unknown || ROBOT.test(c.req.headers.get("user-agent") ?? "")) return { ok: true };
  const key = `track:${who}`;
  const had = c.mem.note<number>(key) ?? 0;
  if (had >= MOST) return { ok: true };
  c.mem.keep(key, had + 1, 60_000);
  const b = await c.body<Sent>();
  const list = cleanSeen(b.list);
  const open = b.open === 1;
  if (!open && !list.length) return { ok: true };
  c.after(save(c, who, { fp: isFp(b.fp) ? b.fp : null, mine: b.mine === 1, src: isSource(b.src) ? b.src : "", open, list }), "記下打開了哪一頁");
  return { ok: true };
}
type Clean = { fp: string | null; mine: boolean; src: Source; open: boolean; list: Seen[] };
async function save(c: Ctx, who: string, x: Clean): Promise<void> {
  const me = c.viewer;
  const admin = !!me && isSuper(me);
  const self = Number(admin || x.mine || (!me && !!x.fp && (await isOwn(c, x.fp))));
  if (admin && x.fp) await rememberOwn(c, x.fp);
  const day = twDay(c.ms);
  const device = x.fp ? deviceOf(x.fp) : "";
  const country = (c.req as { cf?: { country?: string } }).cf?.country ?? "";
  const seen: Seen[] = [...(x.open ? [["open", "", 1] as Seen] : []), ...x.list.filter(([page]) => page !== "admin")];
  await write(c.events, [
    seen.length > 0 && st(
      c.events,
      `INSERT INTO views (day, who, page, target_id, n, first_at, last_at, device, self)
       SELECT ?1, ?2, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?3, ?3, ?4, ?5 FROM json_each(?6) WHERE true
       ON CONFLICT(day, who, page, target_id) DO UPDATE SET n = n + excluded.n, last_at = excluded.last_at, device = excluded.device, self = MAX(self, excluded.self)`,
      day, who, c.now, device, self, JSON.stringify(seen),
    ),
    x.open && st(
      c.events,
      "INSERT INTO visits (day, hour, device, src, country, self, n) VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT(day, hour, device, src, country, self) DO UPDATE SET n = n + 1",
      day, twHour(c.ms), device, x.src, /^[A-Z]{2}$/.test(country) ? country : "", self,
    ),
    x.open && me && st(c.events, "INSERT OR IGNORE INTO first_days (member_id, day) VALUES (?, ?)", me.id, day),
  ]);
  const codes = me ? x.list.flatMap(([page, path, n]) => (page === "admin" ? PAGES.filter((p) => p.path === path).map((p) => [p.code, n] as const) : [])) : [];
  if (me && codes.length) {
    await run(
      c.db,
      `INSERT INTO page_uses (member_id, code, n, last_at) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), ?2 FROM json_each(?3) WHERE true
       ON CONFLICT(member_id, code) DO UPDATE SET n = n + excluded.n, last_at = excluded.last_at`,
      me.id, c.now, JSON.stringify(codes),
    );
  }
}
