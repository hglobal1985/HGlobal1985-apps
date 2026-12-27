/**
 * 每天凌晨三點整理：過期的代碼、結束的登入、說好只留一陣子的紀錄。每一種一次最多清幾千筆，清不完明天再清，
 * 才不會有一天突然做很久、讀很多。會員資料、同意紀錄、停用和刪除的名單不在這裡，永遠不會被清掉。
 */
import { type Ctx, later } from "../env.ts";
import { batch, event, marks, row, rows, type Stmt, st } from "../lib/db.ts";
import { ERROR_DAYS, errorDay } from "./errors.ts";

const DAY = 86_400;
/** 一種一次最多幾筆。 */
const MOST = 2000;
/** 紀錄留三個月（杜杜龍 2026-11-27）；電話、生日、信箱的舊值和合併的留底只留三十天；改成「訪客（無安麗會員）」滿一年，安麗的資料拿掉。 */
export const KEEP = { log: 90, secret: 30, amway: 365 } as const;

/** [哪個資料庫, 表, 主鍵, 條件（? ＝那個時間）, 幾天前]。條件都要用得到索引；沒有時間索引的表照編號從最舊的看起。 */
type Rule = readonly [db: "vault" | "roster", tbl: string, key: string, where: string, days: number];
const RULES: readonly Rule[] = [
  ["vault", "codes", "hash", "expires_at < ?", 1],
  ["vault", "oauth_codes", "hash", "expires_at < ?", 1],
  ["vault", "oauth_tokens", "hash", "expires_at < ?", 1],
  ["vault", "logins", "id", "ended_at < ?", 30],
  ["vault", "private_changes", "id", "at < ?", KEEP.secret],
  ["vault", "access_log", "id", "at < ?", KEEP.log],
  ["vault", "claims", "id", "state IN ('done', 'no') AND at < ?", KEEP.log],
  ["roster", "events", "seq", "at < ?", KEEP.log],
  ["roster", "signed_out", "sid", "at < ?", KEEP.log],
  ["roster", "hooks", "id", "state IN ('sent', 'failed') AND next_at < ?", 30],
];
const OLDEST: readonly Rule[] = [
  ["roster", "changes", "id", "at < ?", KEEP.log],
  ["roster", "notices", "seq", "at < ?", KEEP.log],
];

export async function clean(c: Ctx): Promise<object> {
  const cut = (days: number): string => later(c, -days * DAY);
  const list: { db: "vault" | "roster"; tbl: string; stmt: Stmt }[] = [
    ...RULES.map(([db, tbl, key, where, days]) => ({ db, tbl, stmt: st(`DELETE FROM ${tbl} WHERE ${key} IN (SELECT ${key} FROM ${tbl} WHERE ${where} LIMIT ${MOST})`, cut(days)) })),
    ...OLDEST.map(([db, tbl, key, where, days]) => ({ db, tbl, stmt: st(`DELETE FROM ${tbl} WHERE ${key} IN (SELECT ${key} FROM ${tbl} ORDER BY ${key} LIMIT ${MOST}) AND ${where}`, cut(days)) })),
    { db: "vault", tbl: "merge_rows", stmt: st("DELETE FROM merge_rows WHERE merge IN (SELECT id FROM merges WHERE at < ?)", cut(KEEP.secret)) },
    { db: "vault", tbl: "job_runs", stmt: st("DELETE FROM job_runs WHERE at < ?", cut(KEEP.log)) },
    { db: "vault", tbl: "error_counts", stmt: st("DELETE FROM error_counts WHERE day < ?", errorDay(c, ERROR_DAYS)) },
    { db: "vault", tbl: "login_counts", stmt: st("DELETE FROM login_counts WHERE hour < ?", cut(35).slice(0, 13)) },
    { db: "vault", tbl: "service_uses", stmt: st("DELETE FROM service_uses WHERE day < ?", cut(KEEP.log).slice(0, 10)) },
  ];
  const n: Record<string, number> = {};
  // 兩個資料庫各自一批；哪一批失敗就整件重做（重做沒有壞處：清過的不會再有）
  for (const db of ["vault", "roster"] as const) {
    const mine = list.filter((x) => x.db === db);
    const got = await batch(c[db], mine.map((x) => x.stmt));
    mine.forEach((x, i) => { if (got[i]?.meta?.changes) n[x.tbl] = got[i].meta.changes; });
  }
  const [left, files] = [await leftAmway(c), await oldAvatars(c)];
  return { cleaned: n, ...(left ? { left } : {}), files };
}

/** 一次最多幾位。 */
const PEOPLE = 50;
/**
 * 自己改成「訪客（無安麗會員）」、整整一年沒有再改過資料的人：安麗的資料（中心、系統、獎銜、上手、加入日期）拿掉。
 * 隱私權頁答應的。會員編號是他個人頁的網址，留到他自己改或刪除帳號。拿掉的內容不寫進紀錄，不然等於沒拿掉。
 */
async function leftAmway(c: Ctx): Promise<number> {
  const list = await rows<{ id: string; dist: string }>(
    c.roster,
    `SELECT p.id, p.dist FROM persons p WHERE p.registered = 1 AND p.state = 'ok' AND p.identity = 'non_amway' AND p.updated_at < ?
       AND (p.system IS NOT NULL OR p.system_text IS NOT NULL OR p.unit IS NOT NULL OR p.unit_text IS NOT NULL OR p.rank_own IS NOT NULL OR p.since IS NOT NULL OR p.titles_json <> '[]'
         OR EXISTS (SELECT 1 FROM uplines u WHERE u.member_id = p.id) OR EXISTS (SELECT 1 FROM dists d WHERE d.id = p.dist AND d.rank IS NOT NULL AND NOT EXISTS (SELECT 1 FROM persons o WHERE o.dist = p.dist AND o.id <> p.id)))
     LIMIT ${PEOPLE}`,
    later(c, -KEEP.amway * DAY),
  );
  if (!list.length) return 0;
  const [ids, q] = [list.map((x) => x.id), marks(list.length)];
  await batch(c.roster, [
    st(`UPDATE persons SET system = NULL, system_text = NULL, unit = NULL, unit_text = NULL, rank_own = NULL, since = NULL, titles_json = '[]', ver = ver + 1 WHERE id IN (${q})`, ...ids),
    st(`DELETE FROM uplines WHERE member_id IN (${q})`, ...ids),
    st(`DELETE FROM requests WHERE member_id IN (${q})`, ...ids),
    // 配偶還在用的獎銜不動
    st(`UPDATE dists SET rank = NULL WHERE id IN (SELECT p.dist FROM persons p WHERE p.id IN (${q})) AND NOT EXISTS (SELECT 1 FROM persons o WHERE o.dist = dists.id AND o.id NOT IN (${q}))`, ...ids, ...ids),
    ...ids.map((id) => event(c, "card", id)),
  ]);
  return ids.length;
}

/** 一次看幾個檔。 */
const FILES = 500;
/** 換掉的舊頭像檔：三個月內換過的還留著（改錯可以退回），再久的刪掉。看到第幾個記在排程紀錄裡，每天接著看。 */
async function oldAvatars(c: Ctx): Promise<{ dropped: number; cursor?: string }> {
  if (!c.env.FILES) return { dropped: 0 };
  const last = await row<{ cursor: string | null }>(c.vault, "SELECT json_extract(note_json, '$.files.cursor') AS cursor FROM job_runs WHERE name = 'clean' AND state = 'ok' ORDER BY slot DESC LIMIT 1");
  const page = await c.env.FILES.list({ prefix: "avatars/", limit: FILES, ...(last?.cursor ? { cursor: last.cursor } : {}) });
  const old = page.objects.filter((o) => o.uploaded.getTime() < c.now.getTime() - KEEP.log * DAY * 1000).map((o) => o.key);
  if (old.length) {
    const [used, before, held] = await Promise.all([
      // 名冊是空的（剛還原、還沒搬好）就一個都不刪
      row<{ list: string | null; n: number }>(c.roster, "SELECT (SELECT json_group_array(avatar_key) FROM persons WHERE avatar_key IS NOT NULL) AS list, (SELECT COUNT(*) FROM persons) AS n"),
      rows<{ k: string }>(c.roster, "SELECT json_extract(old_json, '$.avatar_key') AS k FROM changes WHERE what = 'me.avatar' AND tbl = 'persons' AND json_extract(old_json, '$.avatar_key') IS NOT NULL"),
      // 刪除帳號、還在期限內的人：回來要用
      rows<{ k: string }>(c.vault, "SELECT json_extract(j.value, '$.avatar_key') AS k FROM held_rows h, json_each(h.rows_json) j WHERE h.tbl = 'persons' AND h.col = '' AND k IS NOT NULL"),
    ]);
    const keep = new Set([...(JSON.parse(used?.list ?? "[]") as string[]), ...[...before, ...held].map((x) => x.k)]);
    const drop = used?.n ? old.filter((k) => !keep.has(k)) : [];
    if (drop.length) await c.env.FILES.delete(drop);
    return { dropped: drop.length, ...(page.truncated ? { cursor: page.cursor } : {}) };
  }
  return { dropped: 0, ...(page.truncated ? { cursor: page.cursor } : {}) };
}
