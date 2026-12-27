/**
 * 刪除帳號以後的「寬限期」：從名冊、保險箱拿掉的每一筆，先原樣鎖在保險箱的 held_rows，幾天內回來就一筆一筆放回去。
 * 名冊那邊從刪除那一刻起就和真的刪掉一樣，所以名單、搜尋、人數、審核都不用另外排除他，也不會漏掉哪一處。
 * 拿掉哪些表、哪些欄，照 tables.ts 的登記（和 state.ts 的 goneWork 同一份）。
 */
import type { Ctx } from "../env.ts";
import type { Row } from "../lib/changes.ts";
import { rows, type Stmt, st } from "../lib/db.ts";
import { type DbName, KEYS, TABLES } from "../tables.ts";
import type { DistRow } from "./person.ts";

/** 不用鎖的：回來以後要重新登入，舊的登入、一次性的代碼本來就不能再用；改電話以前的值只是方便復原。 */
const NEVER = new Set(["logins", "codes", "oauth_codes", "oauth_tokens", "signed_out", "private_changes", "person_parts"]);
/** 管理員刪掉的人：這幾樣回來也不恢復，免得被移除的管理人員重新登入就拿回權限。 */
const POWERS = new Set(["roles", "helpers", "admin_keys"]);
const LOGS = ["row_json", "old_json", "new_json"];
/** 一份最多幾筆。 */
const PART = 300;
/** 「最近改過什麼」最多鎖幾筆：只是給復原用的，很久以前的不用。 */
const LATEST = 500;
/** 別人那一筆裡只清空一欄的：只記是哪一筆、原本指到誰，不把別人的資料也抄一份。 */
const pointer = (tbl: string, col: string): string => (tbl === "changes" ? ["id", ...LOGS] : [...KEYS[tbl]!, col, ...(tbl === "uplines" ? ["state", "text"] : [])]).join(", ");

/** 一批鎖著的資料。col 空的＝整筆；有寫＝別人那一筆裡只清空這一欄（或操作紀錄的內容）。 */
export type Held = { db: DbName | "note"; tbl: string; col: string; list: Row[] };
/** 原本的配偶、兩個人共用的那一筆是什麼樣子、各自維持獎銜時他自己的獎銜。 */
export type CoupleNote = { mate: string; dist: DistRow; rankOwn: string | null };

/** 現在要拿掉的每一筆（還沒拿掉以前先讀）。兩個資料庫各問一趟。 */
export async function heldNow(c: Ctx, all: readonly string[], couple: CoupleNote | null): Promise<Held[]> {
  const [ids, IN] = [JSON.stringify(all), "IN (SELECT value FROM json_each(?))"];
  const ask = async (db: DbName, more: [tbl: string, where: string, col?: string][]): Promise<Held[]> => {
    const own = Object.entries(TABLES[db]).flatMap(([tbl, rule]) =>
      NEVER.has(tbl) ? [] : Object.entries(rule.members ?? {}).flatMap(([col, m]): typeof more => (m.gone === "stay" ? [] : [[tbl, `${col} ${IN}`, m.gone === "delete" ? "" : col]])),
    );
    const what = [...own, ...more];
    const r = await c[db].batch<Row>(what.map(([tbl, where, col]) => c[db].prepare(`SELECT ${col ? pointer(tbl, col) : "*"} FROM ${tbl} WHERE ${where}`).bind(ids)));
    return what.map(([tbl, , col], k) => ({ db, tbl, col: col ?? "", list: r[k]!.results }));
  };
  const list = (await Promise.all([
    ask("roster", [["persons", `id ${IN}`], ["dists", `id ${IN}`], ["dist_numbers", `dist ${IN}`], ["changes", `member_id ${IN} AND (old_json IS NOT NULL OR new_json IS NOT NULL OR row_json <> '{}') ORDER BY id DESC LIMIT ${LATEST}`, "row_json"]]),
    ask("vault", [["merge_rows", "merge IN (SELECT m.id FROM json_each(?1) j JOIN merges m ON m.kept = j.value UNION SELECT m.id FROM json_each(?1) j JOIN merges m ON m.dropped = j.value)"]]),
  ])).flat();
  if (couple) list.push({ db: "note", tbl: "couple", col: "", list: [{ ...couple, dist: JSON.stringify(couple.dist) }] });
  // 同一張表有兩欄都整筆拿掉的，合成一份
  const out = new Map<string, Held>();
  for (const h of list.filter((x) => x.list.length)) {
    const key = `${h.db}.${h.tbl}.${h.col}`;
    out.set(key, { ...h, list: [...(out.get(key)?.list ?? []), ...h.list] });
  }
  return [...out.values()];
}
export const holdWork = (id: string, list: readonly Held[]): Stmt[] =>
  list.flatMap((h) =>
    Array.from({ length: Math.ceil(h.list.length / PART) }, (_, i) => st("INSERT OR REPLACE INTO held_rows (member_id, db, tbl, col, part, rows_json) VALUES (?, ?, ?, ?, ?, ?)", id, h.db, h.tbl, h.col, i, JSON.stringify(h.list.slice(i * PART, (i + 1) * PART)))),
  );
export const dropHeld = (ids: readonly string[]): Stmt => st("DELETE FROM held_rows WHERE member_id IN (SELECT value FROM json_each(?))", JSON.stringify(ids));

/** 這個人鎖著的資料；沒有就是空的（沒有寬限期、已經清除，或已經回來了）。 */
export async function heldOf(c: Ctx, id: string): Promise<Held[]> {
  const list = await rows<{ db: Held["db"]; tbl: string; col: string; rows_json: string }>(c.vault, "SELECT db, tbl, col, rows_json FROM held_rows WHERE member_id = ? ORDER BY db, tbl, col, part", id);
  return list.map((x) => ({ db: x.db, tbl: x.tbl, col: x.col, list: JSON.parse(x.rows_json) as Row[] }));
}
const of = (list: readonly Held[], tbl: string): Row[] => list.filter((h) => h.tbl === tbl && !h.col).flatMap((h) => h.list);
/** 一起刪的每一個編號：本人在第一個，後面是以前併進來的。 */
export const idsOf = (id: string, list: readonly Held[]): string[] => [...new Set([id, ...of(list, "persons").map((p) => String(p.id))])];
export const coupleOf = (list: readonly Held[]): CoupleNote | null => {
  const x = of(list, "couple")[0];
  return x ? { mate: String(x.mate), dist: JSON.parse(String(x.dist)) as DistRow, rankOwn: (x.rankOwn as string | null) ?? null } : null;
};
/** 刪除那時候在用的公開代碼。 */
export const codesOf = (list: readonly Held[]): string[] => of(list, "person_codes").filter((x) => x.now === 1).map((x) => String(x.code));
/** 真的清除時要跟著刪的檔案：頭像、自己上傳的社群圖示。 */
export const filesOf = (list: readonly Held[]): string[] => [...of(list, "persons").map((p) => p.avatar_key), ...of(list, "social_links").map((x) => x.icon_key)].filter((k): k is string => typeof k === "string" && !!k);
/** 他用過哪幾款 App（舊接法的通知要送給誰）。 */
export const appsOfHeld = (list: readonly Held[]): string[] => [...new Set(of(list, "app_members").map((x) => String(x.app)))];

/** 鎖著的這段時間，中心可能合併了、上手可能併到別的帳號了：放回去以前換成現在的。 */
async function current(c: Ctx, list: Held[]): Promise<Held[]> {
  const people = [...new Set([...of(list, "uplines").map((u) => u.target_id), ...of(list, "persons").map((p) => p.invited_by)].filter((x): x is string => typeof x === "string"))];
  const [units, now] = await Promise.all([
    rows<{ id: string; to: string }>(c.roster, 'SELECT id, merged_into AS "to" FROM units WHERE merged_into IS NOT NULL'),
    rows<{ id: string; to: string | null }>(c.roster, "SELECT id, CASE WHEN merged_into IS NOT NULL THEN merged_into WHEN state = 'gone' THEN NULL ELSE id END AS \"to\" FROM persons WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(people)),
  ]);
  const unit = new Map(units.map((u) => [u.id, u.to]));
  const alive = new Map(now.map((p) => [p.id, p.to]));
  const place = (x: Row): Row => {
    const out = { ...x };
    for (const k of ["unit", "system"]) for (let n = 0; n < 10 && typeof out[k] === "string" && unit.has(out[k]); n++) out[k] = unit.get(out[k])!;
    return out;
  };
  return list.map((h) => {
    if (h.col) return h;
    if (["persons", "roles", "requests"].includes(h.tbl)) return { ...h, list: h.list.map(place).map((x) => (typeof x.invited_by === "string" ? { ...x, invited_by: alive.get(x.invited_by) ?? null } : x)) };
    if (h.tbl !== "uplines") return h;
    return { ...h, list: h.list.map((u) => (typeof u.target_id !== "string" ? u : alive.get(u.target_id) ? { ...u, target_id: alive.get(u.target_id)! } : { ...u, target_id: null, ...(u.state === "linked" ? { state: "text" } : {}) })) };
  });
}

/** 放回去要做的每一句。powers＝職務、協助窗口、後台的通行金鑰要不要一起恢復。別人在這段時間改過的那幾筆，照別人的。 */
export async function backWork(c: Ctx, id: string, held: Held[], powers: boolean): Promise<{ vault: Stmt[]; roster: Stmt[] }> {
  const out = { vault: [] as Stmt[], roster: [] as Stmt[] };
  const todo = (await current(c, held)).flatMap((h) => (h.db === "note" || (!powers && POWERS.has(h.tbl)) ? [] : [{ ...h, db: h.db }]));
  // 資料庫自己算的欄位（display、kind）不能寫；鎖起來以後才新增的欄位用預設值
  const real = new Map<string, string[]>();
  for (const db of ["roster", "vault"] as const) {
    const tables = [...new Set(todo.filter((h) => h.db === db).map((h) => h.tbl))];
    const r = tables.length ? await c[db].batch<{ name: string }>(tables.map((t) => c[db].prepare(`SELECT name FROM pragma_table_info('${t}')`))) : [];
    tables.forEach((t, i) => real.set(t, r[i]!.results.map((x) => x.name)));
  }
  for (const h of todo) {
    for (let i = 0; i < h.list.length; i += PART) {
      const list = h.list.slice(i, i + PART);
      const cols = real.get(h.tbl)!.filter((k) => k in list[0]!);
      const pick = (k: string): string => `json_extract(j.value, '$.${k}')`;
      if (h.tbl === "changes") {
        out.roster.push(st(`UPDATE changes SET ${LOGS.map((k) => `${k} = ${pick(k)}`).join(", ")} FROM json_each(?) j WHERE changes.id = ${pick("id")} AND changes.row_json = '{}' AND changes.old_json IS NULL AND changes.new_json IS NULL`, JSON.stringify(list)));
      } else if (h.col) {
        const key = KEYS[h.tbl]!.map((k) => `${h.tbl}.${k} = ${pick(k)}`).join(" AND ");
        const up = h.tbl === "uplines";
        out[h.db].push(st(`UPDATE ${h.tbl} SET ${h.col} = ${pick(h.col)}${up ? `, state = ${pick("state")}` : ""} FROM json_each(?) j WHERE ${key} AND ${h.tbl}.${h.col} IS NULL${up ? ` AND uplines.state = 'text' AND uplines.text IS ${pick("text")}` : ""}`, JSON.stringify(list)));
      } else {
        const mine = h.tbl === "persons" ? list.filter((p) => p.id === id) : [];
        const more = list.filter((p) => !mine.includes(p));
        // 版本接著空殼往上加、登出的時間點照現在的：手機裡存的名片才會更新，刪除以前的登入也不會復活
        const skip = ["id", "ver", "updated_at", "signed_out_before"];
        if (mine.length) out.roster.push(st(`UPDATE persons SET ${cols.filter((k) => !skip.includes(k)).map((k) => `${k} = ${pick(k)}`).join(", ")}, ver = ver + 1, updated_at = ? FROM json_each(?) j WHERE persons.id = ${pick("id")} AND persons.state = 'gone'`, c.at, JSON.stringify(mine)));
        if (more.length) out[h.db].push(st(`INSERT OR IGNORE INTO ${h.tbl} (${cols.join(", ")}) SELECT ${cols.map(pick).join(", ")} FROM json_each(?) j`, JSON.stringify(more)));
      }
    }
  }
  return out;
}
