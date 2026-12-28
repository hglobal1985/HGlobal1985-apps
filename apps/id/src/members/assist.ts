/**
 * 協助窗口：幫自己負責的會員改資料，直接生效、不用審核，會員會收到通知。
 * 誰負責誰只有超級管理員可以指定（中心、上手鑽石、上手白金、會後會小組、個別會員）；審核員自動負責自己的中心，總部可以幫全部的人。
 */
import type { HelpScope as ScopeKind, HelpGroup as Group, MyScope } from "../../../../packages/shared/src/id-api.ts";
import { holds, isHq } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import type { Mine } from "../route.ts";
import { type Cond, filters, idsOf, listPeople, type ListPage } from "./people-list.ts";
import { mustPerson, type Person } from "./person.ts";
import { type Book, placeBook, unitAt } from "./place.ts";
export type { Group, MyScope };

export type GroupKind = "platinum" | "diamond" | "meeting";
export const SCOPE_LABEL: Record<ScopeKind, string> = { center: "中心", diamond: "上手鑽石", platinum: "上手白金", meeting: "會後會小組", member: "個別會員" };
const isGroup = (v: unknown): v is GroupKind => v === "platinum" || v === "diamond" || v === "meeting";
/** target：中心＝中心編號；會員＝會員編號；三種群組＝「p:上手的編號」或「t:整理過的名字」。 */
export type Helper = { member_id: string; scope: ScopeKind; target: string; label: string; at: string; by_id: string | null };

type MergeRow = { scope: string; norm: string; to_norm: string; to_label: string; at: string; by_id: string | null };
const mergesOf = (c: Ctx, scope: string): Promise<MergeRow[]> => rows<MergeRow>(c.roster, "SELECT scope, norm, to_norm, to_label, at, by_id FROM name_merges WHERE scope = ?", scope);
/** 併到最後是哪一組。 */
const finalKey = (merges: MergeRow[], key: string): string => merges.find((m) => m.norm === key)?.to_norm ?? key;

type GroupRow = { target: string | null; dist: string | null; label: string | null; norm: string | null; text: string | null; n: number };
/** 把同一欄實際填的分組：連到同一位（夫妻算同一組）的一組；還只有文字的，同樣寫法一組。 */
export async function groupsOf(c: Ctx, kind: GroupKind): Promise<Group[]> {
  const [list, merges] = await Promise.all([
    rows<GroupRow>(
      c.roster,
      `SELECT g.*, COALESCE((SELECT n.name FROM person_names n WHERE n.member_id = g.target AND n.kind = 'couple' LIMIT 1), (SELECT x.display FROM persons x WHERE x.id = g.target)) AS label FROM (
         SELECT MIN(u.target_id) AS target, t.dist, CASE WHEN u.target_id IS NULL THEN u.norm END AS norm, MIN(u.text) AS text, COUNT(*) AS n
         FROM uplines u CROSS JOIN persons p ON p.id = u.member_id LEFT JOIN persons t ON t.id = u.target_id WHERE u.kind = ? AND u.state IN ('linked', 'text') AND p.state = 'ok' GROUP BY COALESCE(t.dist, 't:' || u.norm)) g`,
      kind,
    ),
    mergesOf(c, kind),
  ]);
  const groups = new Map<string, Group & { most: number }>();
  for (const x of list) {
    const key = x.dist ? `p:${x.target}` : `t:${x.norm}`;
    const text = x.label ?? x.text ?? "";
    const to = finalKey(merges, key);
    const g = groups.get(to) ?? { key: to, label: merges.find((m) => m.to_norm === to)?.to_label ?? text, members: 0, writings: [], most: 0 };
    // 名稱用最多人寫的那一種
    if (to === key || x.n > g.most) (g.most = to === key ? Infinity : x.n), (g.label = to === key ? text : g.label);
    g.members += x.n;
    if (to !== key) g.writings.push({ key, text, members: x.n });
    groups.set(to, g);
  }
  return [...groups.values()].map(({ most: _most, ...g }) => g).sort((a, b) => b.members - a.members || a.label.localeCompare(b.label, "zh-Hant"));
}
/** 併：from 這一組（和以前併進 from 的）都算 to。攤平，不留一長串。 */
export async function groupMerge(c: Ctx, kind: unknown, from: string, to: string, who: Who): Promise<{ groups: Group[]; batch: string | null }> {
  if (!isGroup(kind)) return fail(422, "invalid_field", "要選上手鑽石、上手白金或會後會小組");
  const [groups, merges] = await Promise.all([groupsOf(c, kind), mergesOf(c, kind)]);
  const [a, b] = [groups.find((g) => g.key === from), groups.find((g) => g.key === to)];
  if (!a || !b || a === b) return fail(404, "not_found", "找不到這一組，請重新整理");
  const w = new Work(c, "name.merge", who);
  for (const key of [a.key, ...merges.filter((m) => m.to_norm === a.key).map((m) => m.norm)]) {
    const now = merges.find((m) => m.norm === key);
    w.put(null, "name_merges", { scope: kind, norm: key }, now ? { ...now } : null, { to_norm: b.key, to_label: b.label, at: c.at, by_id: who.by });
  }
  return { ...(await w.save()), groups: await groupsOf(c, kind) };
}
/** 拆開：key＝其中一種寫法，或整組。 */
export async function groupSplit(c: Ctx, kind: unknown, key: string, who: Who): Promise<{ groups: Group[]; batch: string | null }> {
  if (!isGroup(kind)) return fail(422, "invalid_field", "要選上手鑽石、上手白金或會後會小組");
  const merges = await mergesOf(c, kind);
  const w = new Work(c, "name.split", who);
  for (const m of merges.filter((x) => x.norm === key || x.to_norm === key)) w.drop(null, "name_merges", { scope: kind, norm: m.norm }, { to_norm: m.to_norm, to_label: m.to_label, at: m.at, by_id: m.by_id });
  return { ...(await w.save()), groups: await groupsOf(c, kind) };
}

/** 指定某一位會員的：用他現在的名字，不用設定那天記下來的。 */
const HELP_LABEL = "CASE WHEN h.scope = 'member' THEN COALESCE((SELECT z.display FROM persons z WHERE z.id = h.target), h.label) ELSE h.label END";
export async function myScope(c: Mine): Promise<MyScope> {
  if (isHq(c.me)) return { all: true, scopes: [] };
  const [mine, b] = await Promise.all([rows<Helper>(c.roster, `SELECT h.member_id, h.scope, h.target, ${HELP_LABEL} AS label, h.at, h.by_id FROM helpers h WHERE h.member_id = ?`, c.me.id), placeBook(c)]);
  const auto = c.me.roles.flatMap((r) => (holds(r, ["reviewer"]) && r.unit ? [{ scope: "center" as const, target: r.unit, label: unitAt(b, r.unit)?.name ?? "", auto: true as const }] : []));
  return { all: false, scopes: [...auto, ...mine.filter((m) => !auto.some((a) => m.scope === "center" && a.target === m.target)).map((m) => ({ scope: m.scope, target: m.target, label: m.scope === "center" ? (unitAt(b, m.target)?.name ?? m.label) : m.label }))] };
}
export async function mustAssist(c: Mine): Promise<MyScope> {
  const s = await myScope(c);
  return s.all || s.scopes.length ? s : fail(403, "forbidden", "你不是會員資料協助窗口");
}
/** 範圍 → 查會員的條件（符合其中一個就算）。 */
async function scopeCond(c: Ctx, s: MyScope): Promise<Cond[]> {
  if (s.all) return [];
  const of = (k: ScopeKind): string[] => s.scopes.filter((x) => x.scope === k).map((x) => x.target);
  const list: Cond[] = [
    { sql: "p.unit IN (SELECT value FROM json_each(?))", args: [JSON.stringify(of("center"))] },
    { sql: "p.id IN (SELECT value FROM json_each(?))", args: [JSON.stringify(of("member"))] },
  ];
  for (const kind of ["platinum", "diamond", "meeting"] as const) {
    const keys = of(kind);
    if (!keys.length) continue;
    const merges = await mergesOf(c, kind);
    const all = [...new Set(keys.flatMap((k) => { const to = finalKey(merges, k); return [k, to, ...merges.filter((m) => m.to_norm === to).map((m) => m.norm)]; }))];
    const pick = (mark: string): string => JSON.stringify(all.filter((k) => k.startsWith(mark)).map((k) => k.slice(2)));
    list.push({
      sql: `p.id IN (SELECT u.member_id FROM json_each(?) j CROSS JOIN persons a ON a.id = j.value CROSS JOIN persons t ON t.dist = a.dist CROSS JOIN uplines u ON u.target_id = t.id AND u.kind = '${kind}')
        OR p.id IN (SELECT u.member_id FROM json_each(?) j CROSS JOIN uplines u ON u.norm = j.value AND u.state = 'text' WHERE u.kind = '${kind}' AND u.target_id IS NULL)`,
      args: [pick("p:"), pick("t:")],
    });
  }
  return [{ sql: list.map((x) => `(${x.sql})`).join(" OR "), args: list.flatMap((x) => x.args) }];
}
/** 我負責的會員（自己不算：不能改自己的），加上畫面上選的篩選。清單和「全選這次篩選出來的」用同一份。 */
export const assistCond = async (c: Mine, q: Record<string, unknown>): Promise<Cond[]> => [...(await filters(c, { ...pick(q), state: "ok", book: false })), ...(await scopeCond(c, await mustAssist(c))), { sql: "p.id <> ?", args: [c.me.id] }];
export const assistList = async (c: Mine, q: Record<string, unknown>): Promise<ListPage> => listPeople(c, await assistCond(c, q), { after: String(q.after ?? ""), limit: Number(q.limit) || 500 });
/** 這幾位裡面，哪幾位是我負責的（一次改很多位時用；規則和 mustCover 一樣）。總部＝全部。 */
export async function covered(c: Mine, s: MyScope, ids: readonly string[]): Promise<Set<string>> {
  if (s.all) return new Set(ids);
  return new Set(await idsOf(c, [{ sql: "p.id IN (SELECT value FROM json_each(?)) AND p.state = 'ok' AND p.id <> ?", args: [JSON.stringify(ids), c.me.id] }, ...(await scopeCond(c, s))], ids.length));
}
const pick = (q: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(["text", "units", "kinds", "minLevel", "maxLevel", "lack"].filter((k) => q[k] !== undefined).map((k) => [k, q[k]]));

/** 這幾欄可以代改（編號、電話、生日、信箱、頭像只有本人）。 */
export const ASSIST_FIELDS = ["legal_name", "rank", "job_title", "education_system", "education_center", "upline_platinum", "upline_diamond", "after_meeting_group", "join_date", "app_referral", "app_referral_detail"];
/** 他是不是我負責的；不是就擋下。 */
export async function mustCover(c: Mine, id: unknown): Promise<{ x: Person; b: Book }> {
  const s = await mustAssist(c);
  const [x, b] = await Promise.all([mustPerson(c, id), placeBook(c)]);
  if (x.p.id === c.me.id) return fail(403, "self", "不能在這裡改自己的資料，請到「我的資料」");
  const { list } = await listPeople(c, [{ sql: "p.id = ? AND p.state = 'ok'", args: [x.p.id] }, ...(await scopeCond(c, s))], { limit: 1 });
  return list.length ? { x, b } : fail(403, "forbidden", "這不是你負責的會員");
}

/** 每一位協助窗口負責什麼（含自動負責自己中心的審核員）。 */
export async function helperList(c: Ctx): Promise<{ list: { id: string; name: string; avatar: string | null; center: string | null; scopes: MyScope["scopes"] }[] }> {
  const [b, set, reviewers] = await Promise.all([
    placeBook(c),
    rows<Helper & { name: string; avatar: string | null; center: string | null }>(c.roster, `SELECT h.member_id, h.scope, h.target, ${HELP_LABEL} AS label, h.at, h.by_id, p.display AS name, p.avatar, p.unit AS center FROM helpers h CROSS JOIN persons p ON p.id = h.member_id WHERE p.state = 'ok' ORDER BY h.member_id, h.scope, h.label`),
    rows<{ member_id: string; unit: string; name: string; avatar: string | null; center: string | null }>(c.roster, "SELECT r.member_id, r.unit, p.display AS name, p.avatar, p.unit AS center FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.role = 'reviewer' AND r.unit <> '' AND p.state = 'ok'"),
  ]);
  const people = new Map<string, { id: string; name: string; avatar: string | null; center: string | null; scopes: MyScope["scopes"] }>();
  const at = (x: { member_id: string; name: string; avatar: string | null; center: string | null }) => {
    const p = people.get(x.member_id) ?? { id: x.member_id, name: x.name, avatar: x.avatar, center: unitAt(b, x.center)?.name ?? null, scopes: [] };
    people.set(x.member_id, p);
    return p;
  };
  for (const r of reviewers) at(r).scopes.push({ scope: "center", target: r.unit, label: unitAt(b, r.unit)?.name ?? "", auto: true });
  for (const h of set) {
    const p = at(h);
    if (!p.scopes.some((s) => s.scope === h.scope && s.target === h.target)) p.scopes.push({ scope: h.scope, target: h.target, label: h.scope === "center" ? (unitAt(b, h.target)?.name ?? h.label) : h.label });
  }
  return { list: [...people.values()].sort((a, z) => a.name.localeCompare(z.name, "zh-Hant")) };
}
/** 整份取代：這個人負責哪些範圍；空的＝不再負責。 */
export async function helperSet(c: Ctx, id: unknown, raw: unknown, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const x = await mustPerson(c, id);
  if (x.p.registered !== 1 || x.p.state !== "ok") return fail(409, "not_member", "他還沒有註冊，或帳號停用中");
  const [b, now] = await Promise.all([placeBook(c), rows<Helper>(c.roster, "SELECT member_id, scope, target, label, at, by_id FROM helpers WHERE member_id = ?", x.p.id)]);
  const want = new Map<string, { scope: ScopeKind; target: string; label: string }>();
  for (const s of (Array.isArray(raw) ? raw : []).slice(0, 300) as { scope?: unknown; target?: unknown; label?: unknown }[]) {
    const scope = s.scope as ScopeKind;
    const target = String(s.target ?? "").trim();
    if (!Object.hasOwn(SCOPE_LABEL, scope) || !target || target.length > 100) return fail(422, "invalid_field", "範圍的值不能是空的", { field: "scopes", reason: "empty" });
    if (scope === "center" && unitAt(b, target)?.kind !== "center") return fail(422, "invalid_field", "找不到這個中心");
    if (isGroup(scope) && !/^[pt]:/.test(target)) return fail(422, "invalid_field", "請從清單選一組");
    const label = scope === "center" ? unitAt(b, target)!.name : String(s.label ?? "").trim().slice(0, 100) || target;
    want.set(`${scope} ${isGroup(scope) && target.startsWith("t:") ? `t:${norm(target.slice(2))}` : target}`, { scope, target, label });
  }
  const w = new Work(c, "helper.set", who);
  // 他的設定裡會多（或少）一列「我負責的會員」
  w.touch(x.p.id);
  const had = new Set(now.map((h) => `${h.scope} ${h.target}`));
  for (const h of now) if (!want.has(`${h.scope} ${h.target}`)) w.drop(x.p.id, "helpers", { member_id: x.p.id, scope: h.scope, target: h.target }, { label: h.label, at: h.at, by_id: h.by_id });
  for (const [key, s] of want) if (!had.has(key)) w.add(x.p.id, "helpers", { member_id: x.p.id, scope: s.scope, target: s.target }, { label: s.label, at: c.at, by_id: who.by } as Row);
  return w.save();
}
