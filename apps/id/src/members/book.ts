/** 人名簿：還沒註冊的人（上台的人、上手）。和會員同一張表，註冊以後把兩筆合起來（members/merge.ts）。 */
import { norm, splitList } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { inChunks, marks, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cleanName } from "./create.ts";
import { namesWork } from "./names.ts";
import { mustPerson } from "./person.ts";
import { savePerson } from "./save.ts";

type Done = { batch: string | null; members: string[] };

/** 新增一筆（只有名字；其他欄位用 savePerson 接著存）。回新的編號。 */
export function addToBook(w: Work, v: { name: string }): string {
  const id = newUuid(w.c.now.getTime());
  const name = cleanName(v.name) || fail(422, "invalid_field", "請輸入名字", { field: "name", reason: "required" });
  w.add(id, "dists", { id }, { rank: null, rank_mode: "shared", first_id: null, label: null, bound_at: null, bound_by: null, created_at: w.c.at, updated_at: w.c.at });
  w.add(id, "persons", { id }, { registered: 0, name, dist: id, source: w.who.app, created_at: w.c.at, updated_at: w.c.at });
  w.derive(...namesWork({ id, name, legal_name: null }));
  w.touch(id);
  return id;
}

/** 這些寫法已經是誰的（自己的不算）。會員的暱稱不算。 */
async function taken(c: Ctx, names: string[], own: string | null): Promise<Map<string, { id: string; name: string }>> {
  const norms = [...new Set(names.map(norm))].filter(Boolean);
  const list = await inChunks(norms, 90, (part) => rows<{ norm: string; id: string; display: string }>(c.roster, `SELECT n.norm, p.id, p.display FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.norm IN (${marks(part.length)}) AND p.state = 'ok' AND p.registered = 0 AND n.kind IN ('name', 'alias')`, ...part));
  return new Map(list.filter((x) => x.id !== own).map((x) => [x.norm, { id: x.id, name: x.display }]));
}
const aliasesOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw : splitList(String(raw ?? ""))).map(cleanName).filter(Boolean).slice(0, 20);

export type BookInput = { id?: unknown; name?: unknown; aliases?: unknown; fields?: Record<string, unknown>; identity?: unknown };
/** 新增或修改一筆。改名：舊名字自動留成其他寫法，填過他當上手的人也跟著變。 */
export async function bookSave(c: Ctx, v: BookInput, who: Who): Promise<Done & { id: string }> {
  const old = v.id ? await mustPerson(c, v.id) : null;
  if (old && old.p.registered === 1) return fail(409, "is_member", "他已經是會員了，請到會員資料裡改");
  const name = v.name === undefined ? old?.p.name : cleanName(v.name);
  if (!name) return fail(422, "invalid_field", "請輸入名字", { field: "name", reason: "required" });
  const now = old ? await rows<{ norm: string; name: string }>(c.roster, "SELECT norm, name FROM person_names WHERE member_id = ? AND kind = 'alias'", old.p.id) : [];
  const want = [...(v.aliases === undefined ? now.map((x) => x.name) : aliasesOf(v.aliases)), ...(old && norm(old.p.name) !== norm(name) ? [old.p.name] : [])];
  const used = await taken(c, [name, ...want], old?.p.id ?? null);
  for (const x of [name, ...want]) {
    const other = used.get(norm(x));
    if (other) return fail(409, "same_name", `「${x}」已經是「${other.name}」的名字或其他寫法`, { member: other.id });
  }
  const w = new Work(c, old ? "person.save" : "person.add", who);
  const id = old?.p.id ?? addToBook(w, { name });
  if (old && w.set(id, "persons", { id }, old.p as unknown as Row, { name })) w.touch(id, "legal_name");
  aliasWork(w, id, now, want.filter((x) => norm(x) !== norm(name)));
  if (old) w.derive(...namesWork(old.p));
  const first = await w.save();
  const fields = v.fields ?? {};
  // 新增和後面的欄位用同一個批號：按復原會一起退
  const more = Object.keys(fields).length || v.identity !== undefined ? await savePerson(c, id, { fields, ...(v.identity !== undefined ? { identity: v.identity } : {}) }, { mode: "staff", who, what: w.what, batch: w.batch }) : null;
  return { batch: first.batch ?? more?.batch ?? null, members: [id], id };
}
function aliasWork(w: Work, id: string, now: { norm: string; name: string }[], want: string[]): void {
  const next = new Map(want.map((x) => [norm(x), x]));
  for (const x of now) if (!next.has(x.norm)) w.drop(id, "person_names", { norm: x.norm, member_id: id, kind: "alias" }, { name: x.name });
  for (const [key, name] of next) if (!now.some((x) => x.norm === key)) w.add(id, "person_names", { norm: key, member_id: id, kind: "alias" }, { name });
}

/** 試算表一列。空白＝不改。 */
export type BookRow = { name: string; aliases?: string; legal_name?: string; titles?: string; rank?: string; system?: string; center?: string; platinum?: string; diamond?: string; meeting?: string; since?: string; non_amway?: string };
export type BookResult = { row: number; name: string; result: "added" | "changed" | "same" | "skipped" | "failed"; why?: string };
const MAP: [keyof BookRow, string][] = [["legal_name", "legal_name"], ["titles", "job_title"], ["rank", "rank"], ["system", "education_system"], ["center", "education_center"], ["platinum", "upline_platinum"], ["diamond", "upline_diamond"], ["meeting", "after_meeting_group"], ["since", "join_date"]];
/** 匯入（一次最多 100 列，畫面分批送）：已經在的只改有填的，已經是會員的跳過，同名重複只處理第一筆。 */
export async function bookImport(c: Ctx, list: BookRow[], who: Who): Promise<{ results: BookResult[] }> {
  const all = list.slice(0, 100).map((r, i) => ({ r, row: i, name: cleanName(r.name) }));
  const found = await inChunks([...new Set(all.map((x) => norm(x.name)))].filter(Boolean), 90, (part) =>
    rows<{ norm: string; id: string; registered: number }>(c.roster, `SELECT n.norm, p.id, p.registered FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.norm IN (${marks(part.length)}) AND p.state = 'ok' AND NOT (p.registered = 1 AND n.kind = 'name') AND n.kind <> 'old' AND n.kind <> 'couple'`, ...part));
  const seen = new Set<string>();
  const results: BookResult[] = [];
  for (const { r, row, name } of all) {
    const key = norm(name);
    const add = (result: BookResult["result"], why?: string) => void results.push({ row, name, result, ...(why ? { why } : {}) });
    if (!key) { add("skipped", "沒有名字"); continue; }
    if (seen.has(key)) { add("skipped", "這份檔案裡有同樣的名字，只處理第一筆"); continue; }
    seen.add(key);
    const hits = found.filter((x) => x.norm === key);
    if (hits.some((x) => x.registered === 1)) { add("skipped", "已經是會員了"); continue; }
    try {
      add(...(await importOne(c, hits[0]?.id ?? null, name, r, who)));
    } catch (e) {
      const m = e as { message?: string; status?: number };
      if (!m.status || m.status >= 500) throw e;
      add("failed", m.message);
    }
  }
  return { results };
}
async function importOne(c: Ctx, id: string | null, name: string, r: BookRow, who: Who): Promise<["added" | "changed" | "same"]> {
  const fields: Record<string, unknown> = {};
  for (const [from, to] of MAP) {
    const text = String(r[from] ?? "").trim();
    if (text) fields[to] = to === "job_title" ? splitList(text) : text;
  }
  const identity = /^(是|1|y|yes|true|v|✓)$/i.test(String(r.non_amway ?? "").trim()) ? { identity: "non_amway" } : {};
  const more = aliasesOf(r.aliases);
  // 其他寫法是加上去，不是整份換掉
  const had = id ? (await rows<{ name: string }>(c.roster, "SELECT name FROM person_names WHERE member_id = ? AND kind = 'alias'", id)).map((a) => a.name) : [];
  const done = await bookSave(c, { ...(id ? { id } : { name }), aliases: [...had, ...more], fields, ...identity }, who);
  return [id ? (done.batch ? "changed" : "same") : "added"];
}
