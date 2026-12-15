/**
 * 會員「是不是寰宇」的長期紀錄（串接指令 2026-12-16.1 三、29，杜杜龍 2026-12-16）：
 * - 中央直接回答 hglobal，行動大學不再自己判斷；結果長期存在 member_hglobal（中央 2026-12-16.1 准許 hglobal／identity 長期存）。
 * - 會員中心事件 member.profile_changed 欄位含 hglobal 或 identity → 立刻重查這位；每天凌晨（台北 03:00）整批重查全部；member.deleted → 刪掉。
 * - 中央第一次算出來不會發通知，所以上線時要整批查一次全部會員（refreshAllHglobal）。
 */
import type { D1Database, Env } from "../d1.ts";
import { lookupHglobal } from "../central.ts";

/** 重查幾位會員並寫回資料庫；回傳實際寫入幾位（中央整批失敗回 0，舊資料不動）。 */
export async function refreshHglobal(db: D1Database, env: Env, subs: string[]): Promise<number> {
  const ids = [...new Set(subs)].filter((s) => s && !s.startsWith("demo-"));
  if (!ids.length) return 0;
  const got = await lookupHglobal(env.CENTRAL_SERVICE_SECRET, ids);
  if (!got) return 0;
  const stmts = [...got].map(([sub, v]) =>
    db
      .prepare("INSERT INTO member_hglobal (member_sub, hglobal, identity, checked_at) VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(member_sub) DO UPDATE SET hglobal = ?2, identity = ?3, checked_at = excluded.checked_at")
      .bind(sub, v.hglobal === null ? null : v.hglobal ? 1 : 0, v.identity),
  );
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

/** 本站認得的全部會員（登入過的會員＋綁定上台者的會員）。 */
async function allMemberSubs(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT sub FROM member_profiles WHERE sub NOT LIKE 'demo-%' UNION SELECT member_sub FROM sharer_links WHERE member_sub IS NOT NULL AND member_sub <> ''")
    .all<{ sub: string }>();
  return results.map((r) => r.sub);
}

/** 整批重查全部會員（每批 100 人）；回傳 { total 會員數, saved 寫入數 }。 */
export async function refreshAllHglobal(db: D1Database, env: Env): Promise<{ total: number; saved: number }> {
  const subs = await allMemberSubs(db);
  let saved = 0;
  for (let i = 0; i < subs.length; i += 100) saved += await refreshHglobal(db, env, subs.slice(i, i + 100));
  await refreshNonHglobalCache(env).catch(() => undefined);
  return { total: subs.length, saved };
}

/**
 * 重算相簿「人物封面照」的非寰宇名單並存進共用 KV（杜杜龍 2026-12-16：重算一律由伺服器排程做，打開相簿只讀 KV，任何人都不必等）。
 * 每 10 分鐘的排程、事件重查、整批重查之後都會呼叫。回傳非寰宇的名字鍵。
 */
export async function refreshNonHglobalCache(env: Env): Promise<string[]> {
  const { personAlbum, nonHglobalPeople } = await import("./sharers.ts");
  const people = await personAlbum(env.DB);
  const keys = [...(await nonHglobalPeople(env.DB, env, people))];
  await env.SHARED?.put(NON_HG_CACHE, JSON.stringify({ at: Date.now(), keys }), { expirationTtl: 7 * 86400 });
  return keys;
}
export const NON_HG_CACHE = "albums:non-hg";

/** 每天凌晨台北 03:00～03:09（UTC 19:00～19:09）那一次排程才做整批重查。 */
export async function dailyHglobal(env: Env, now = new Date()): Promise<void> {
  await refreshNonHglobalCache(env).catch((e) => console.error("non-hg cache", e instanceof Error ? e.message : "error"));
  // 上線後第一次排程：整批查一次全部會員（中央第一次算出來不會發通知），結果數記在 ui_settings.hglobal_initial。
  const done = await env.DB.prepare("SELECT value FROM ui_settings WHERE key = 'hglobal_initial'").first<{ value: string }>().catch(() => null);
  if (!done) {
    const r = await refreshAllHglobal(env.DB, env);
    if (r.saved || !r.total) await env.DB.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES ('hglobal_initial', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO NOTHING").bind(JSON.stringify({ ...r, at: now.toISOString() })).run();
    return;
  }
  if (now.getUTCHours() !== 19 || now.getUTCMinutes() >= 10) return;
  await refreshAllHglobal(env.DB, env);
}

/** 讀資料庫裡的結果；資料庫還沒有的會員先向中央查一次再讀。回傳 sub → hglobal（true／false／null）。 */
export async function hglobalOf(db: D1Database, env: Env, subs: string[]): Promise<Map<string, boolean | null>> {
  const ids = [...new Set(subs)].filter(Boolean);
  const out = new Map<string, boolean | null>();
  if (!ids.length) return out;
  const read = async (list: string[]) => {
    for (let i = 0; i < list.length; i += 90) {
      const part = list.slice(i, i + 90);
      const { results } = await db.prepare(`SELECT member_sub, hglobal FROM member_hglobal WHERE member_sub IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ member_sub: string; hglobal: number | null }>();
      for (const r of results) out.set(r.member_sub, r.hglobal === null ? null : r.hglobal === 1);
    }
  };
  await read(ids);
  const missing = ids.filter((s) => !out.has(s));
  if (missing.length && (await refreshHglobal(db, env, missing))) await read(missing);
  return out;
}
