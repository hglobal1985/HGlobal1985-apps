/** 後台和協助窗口的會員清單：一次最多 500 位，沒看完再拿下一頁；排序在畫面做。電話、生日、信箱不在清單裡；信箱只拿來比對搜尋。 */
import type { PersonRow as ListRow, PersonPage as ListPage } from "../../../../packages/shared/src/id-api.ts";
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { MemberKind } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";
import { uplineJoin, uplineName } from "../roster/card.ts";
import type { Identity } from "./fields.ts";
import { noNameMark, noNameSql } from "./names.ts";
import { type Book, centerOf, pickName, placeBook, rankName, systemOf } from "./place.ts";
export type { ListPage };

/** 一段條件和它的值。 */
export type Cond = { sql: string; args: SqlValue[] };

const COLUMNS = `p.id, p.display AS name, ${noNameSql("p")} AS no_name, p.avatar, p.registered, p.state, p.identity, p.kind, p.passed, p.passed_by, p.unit, p.unit_text, p.system, p.system_text, COALESCE(p.rank_own, d.rank) AS rank, p.titles_json, p.since, p.created_at, p.setup_at, p.founder,
  (SELECT c.code FROM person_codes c WHERE c.member_id = p.id AND c.now = 1 AND c.kind <> 'auto' LIMIT 1) AS code, ${uplineName("1")} AS platinum, ${uplineName("2")} AS diamond, ${uplineName("3", false)} AS meeting,
  (SELECT s.display FROM persons s WHERE s.dist = p.dist AND s.id <> p.id AND s.state <> 'gone' LIMIT 1) AS spouse,
  (SELECT json_group_array(json_object('role', r.role, 'unit', NULLIF(r.unit, ''))) FROM roles r WHERE r.member_id = p.id) AS roles_json, (SELECT MAX(m.last_at) FROM app_members m WHERE m.member_id = p.id) AS seen`;
const FROM = `persons p LEFT JOIN dists d ON d.id = p.dist LEFT JOIN ranks k ON k.code = COALESCE(p.rank_own, d.rank)`;

/** cond＝要符合的條件（每一段都要成立）。第一頁多給總數。 */
export async function listPeople(c: Ctx, cond: Cond[], q: { after?: string; limit?: number; names?: boolean } = {}): Promise<ListPage> {
  const limit = Math.min(500, Math.max(1, Math.trunc(q.limit ?? 500)));
  const where = cond.map((x) => `(${x.sql})`).join(" AND ") || "1";
  const args = cond.flatMap((x) => x.args);
  const [b, list, total] = await Promise.all([
    placeBook(c),
    rows<Raw>(c.roster, `SELECT ${COLUMNS} FROM ${FROM} ${uplineJoin("1", "platinum")} ${uplineJoin("2", "diamond")} ${uplineJoin("3", "meeting")} WHERE ${where} AND p.id > ? ORDER BY p.id LIMIT ?`, ...args, q.after ?? "", limit + 1),
    q.after ? null : rows<{ n: number }>(c.roster, `SELECT COUNT(*) AS n FROM ${FROM} WHERE ${where}`, ...args),
  ]);
  const page = list.slice(0, limit).map((x) => view(b, x));
  if (q.names) await addNames(c, page);
  return { list: page, next: list.length > limit ? list[limit - 1]!.id : null, total: total?.[0]?.n ?? null };
}
/** 符合條件的只要編號（「全選這次篩選出來的」用），最多 limit 位。 */
export const idsOf = async (c: Ctx, cond: Cond[], limit: number): Promise<string[]> =>
  (await rows<{ id: string }>(c.roster, `SELECT p.id FROM ${FROM} WHERE ${cond.map((x) => `(${x.sql})`).join(" AND ") || "1"} ORDER BY p.id LIMIT ?`, ...cond.flatMap((x) => x.args), limit)).map((x) => x.id);
/** 人名簿的「其他寫法」（匯出、整理名字用）。 */
async function addNames(c: Ctx, page: ListRow[]): Promise<void> {
  const all = new Map<string, string[]>();
  for (const x of await rows<{ member_id: string; name: string }>(c.roster, "SELECT n.member_id, n.name FROM json_each(?) j CROSS JOIN person_names n ON n.member_id = j.value WHERE n.kind = 'alias' ORDER BY n.name", JSON.stringify(page.map((x) => x.id)))) all.set(x.member_id, [...(all.get(x.member_id) ?? []), x.name]);
  for (const x of page) x.aliases = all.get(x.id) ?? [];
}
type Raw = {
  id: string; name: string; no_name: number; avatar: string | null; registered: number; state: "ok" | "off"; identity: Identity | null; kind: MemberKind; passed: number; passed_by: string | null; unit: string | null; unit_text: string | null; system: string | null; system_text: string | null;
  rank: string | null; titles_json: string; since: string | null; created_at: string; setup_at: string | null; founder: number; code: string | null; platinum: string | null; diamond: string | null; meeting: string | null; spouse: string | null; roles_json: string; seen: string | null;
};
const view = (b: Book, x: Raw): ListRow => ({
  id: x.id, name: x.name, ...noNameMark(x.no_name), avatar: x.avatar, code: x.code, registered: x.registered === 1, state: x.state, identity: x.identity, kind: x.kind, passed: x.passed === 1, legacy: x.passed_by === "legacy",
  center: pickName(b, centerOf(x)), unit: x.unit, system: pickName(b, systemOf(x)), rank: rankName(b, x.rank), rankCode: x.rank, rankLevel: b.ranks.get(x.rank ?? "")?.level ?? 0, titles: JSON.parse(x.titles_json) as string[], since: x.since,
  platinum: x.platinum, diamond: x.diamond, meeting: x.meeting, spouse: x.spouse, roles: JSON.parse(x.roles_json) as ListRow["roles"], joined: x.created_at, seen: x.seen, setup: !!x.setup_at, founder: x.founder === 1,
});

const marksOf = (l: readonly unknown[]): string => l.map(() => "?").join(",");
const texts = (v: unknown): string[] => (Array.isArray(v) ? v : v ? [v] : []).filter((x): x is string => typeof x === "string" && x.length <= 100).slice(0, 60);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
/** 人名簿、後台「缺什麼資料」的篩選。 */
const LACK: Record<string, string> = {
  avatar: "p.avatar IS NULL", titles: "p.titles_json = '[]'", rank: "COALESCE(p.rank_own, d.rank) IS NULL", center: "p.unit IS NULL AND p.unit_text IS NULL", name: "p.registered = 1 AND p.legal_name IS NULL", setup: "p.registered = 1 AND p.setup_at IS NULL",
  platinum: "NOT EXISTS (SELECT 1 FROM uplines z WHERE z.member_id = p.id AND z.kind = 'platinum')", number: "NOT EXISTS (SELECT 1 FROM dist_numbers z WHERE z.dist = p.dist)", since: "p.since IS NULL",
};
/** 打的是英文、數字（和信箱會有的符號）就順便比對登入信箱、聯絡信箱（杜杜龍 2026-12-28：看得到清單的管理者都可以）。只回是哪幾位。找中間的字用不到索引，只有管理者找人時才掃。 */
async function mailHits(c: Ctx, text: string): Promise<string[]> {
  if (!/^[a-z0-9@._+-]+$/.test(text)) return [];
  const list = await rows<{ member_id: string }>(c.vault, "SELECT member_id FROM identities WHERE instr(lower(email), ?) > 0 UNION SELECT member_id FROM private_values WHERE key = 'contact_email' AND instr(lower(value), ?) > 0", text, text);
  return list.map((x) => x.member_id);
}
/** 畫面上選的篩選 → 條件。 */
export async function filters(c: Ctx, q: Record<string, unknown>): Promise<Cond[]> {
  const list: Cond[] = [{ sql: q.state === "off" ? "p.state = 'off'" : q.state === "all" ? "p.state IN ('ok', 'off')" : "p.state = 'ok'", args: [] }, { sql: q.book === true ? "p.registered = 0" : q.book === "all" ? "p.registered IN (0, 1)" : "p.registered = 1", args: [] }];
  const add = (sql: string, ...args: SqlValue[]) => void list.push({ sql, args });
  const typed = norm(typeof q.text === "string" ? q.text : "").slice(0, 254);
  const text = typed.slice(0, 40); // 名字、編號最多比 40 個字；信箱比整串
  if (text) add("p.id IN (SELECT t.member_id FROM person_parts t WHERE t.part >= ? AND t.part < ? UNION SELECT value FROM json_each(?))", text, `${text}\u{10FFFF}`, JSON.stringify(await mailHits(c, typed)));
  const oneOf = (sql: string, v: unknown) => { const l = texts(v); if (l.length) add(`${sql} IN (${marksOf(l)})`, ...l); };
  oneOf("p.unit", q.units);
  oneOf("p.kind", q.kinds);
  oneOf("p.identity", q.identities);
  oneOf("p.system", q.systems);
  const roles = texts(q.roles);
  if (roles.length) add(`p.id IN (SELECT z.member_id FROM roles z WHERE z.role IN (${marksOf(roles)}))`, ...roles);
  const [min, max] = [num(q.minLevel), num(q.maxLevel)];
  if (min !== null) add("COALESCE(k.level, 0) >= ?", min);
  if (max !== null) add("COALESCE(k.level, 0) <= ?", max);
  if (typeof q.lack === "string" && LACK[q.lack]) add(LACK[q.lack]!);
  if (q.waiting === true) add("p.id IN (SELECT z.member_id FROM requests z WHERE z.state = 'waiting')");
  if (q.coupled === true) add("p.dist <> p.id");
  if (q.founder === true) add("p.founder = 1");
  if (q.legacy === true) add("p.passed_by = 'legacy'");
  return list;
}
export const inUnits = (units: string[]): Cond => (units.length ? { sql: `p.unit IN (${marksOf(units)})`, args: units } : { sql: "0", args: [] });
