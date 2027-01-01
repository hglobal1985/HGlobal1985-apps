/**
 * 批次修改會員資料：一次把同樣的幾欄改到很多位身上。
 * - 檢查和寫入就是改一位時的那一套（save.ts 的 changeWork），這裡只管很多位怎麼分段、哪幾位不改、為什麼。
 * - 先看（plan）和真的存（save）跑的是同一段程式，差別只有最後寫不寫進去，所以看到的就是會存的。
 * - 一段最多 40 位、一次寫進去，一起成功或一起失敗；同一批共用一個批號，每一位各有自己的紀錄。
 *   中途斷掉：帶著同一個批號再送一次，已經改好的不會再改一次。
 * - 不發通知給會員、不寄信、不發 LINE；舊接法的 App 照樣收到「資料變了」（每分鐘最多送 60 筆，不會塞住）。
 */
import { BULK, type BulkDone, type BulkPick, type BulkPlan, type BulkWhy, canBulk, canClear } from "../../../../packages/shared/src/bulk.ts";
import type { MyScope } from "../../../../packages/shared/src/id-api.ts";
import { FOUNDER_LABEL } from "../../../../packages/shared/src/member.ts";
import { type Who, Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { marks, rows } from "../lib/db.ts";
import { Fail, fail } from "../lib/errors.ts";
import type { Once } from "../lib/once.ts";
import type { Mine } from "../route.ts";
import { list, obj, self, str } from "../who.ts";
import { ASSIST_FIELDS, covered, mustAssist } from "./assist.ts";
import { codesWork } from "./codes.ts";
import { codeInput } from "./couples.ts";
import { findDups } from "./dups.ts";
import { type FieldBook, fieldBook, fits, type Identity, IDENTITY_LABEL, NONE, type UplineKind } from "./fields.ts";
import { type Cond, idsOf } from "./people-list.ts";
import { type DistRow, loadPeople, type Person } from "./person.ts";
import { type Book, placeBook } from "./place.ts";
import { changeWork, type Job, told } from "./save.ts";
import { usedTerms } from "./terms.ts";
import { uplineStops } from "./uplines.ts";

type Want = { identity?: Identity; fields: Record<string, unknown> };
/** 這一次要用到的：誰在改、能改誰、改成什麼。dists＝看過的直銷權（夫妻是同一筆，先改的那位後面那位要看得到）。 */
type Kit = { c: Mine; scope: MyScope; b: Book; f: FieldBook; want: Want; batch: string; who: Who; once: Once; dists: Map<string, DistRow> };
/** 一位的結果。stop＝整位都不改的原因；part＝只有這幾欄不改。 */
type One = { x: Person; w: Work; j: Job | null; stop: string | null; part: { key: string; why: string }[]; waits: number };

const SAME = "本來就是這樣";
const MATE = "和配偶共用獎銜，會跟著配偶一起變";
/** 他的設定只有本人或杜杜龍同意才能改：批次一律略過（要改到他的頁單獨改）。 */
const FOUNDER = FOUNDER_LABEL;
const tooMany = (): never => fail(422, "too_many", `一次最多改 ${BULK.most} 位，現在超過了，請再篩選一下，分幾次改`);
const empty = (v: unknown): boolean => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.values(v as object).some(Boolean));

/** 欄位叫什麼（「我的獎銜」在這裡是別人的，寫「獎銜」）。 */
const labelOf = (f: FieldBook, key: string): string => (key === "identity" ? "身分" : (f.map.get(key)?.label ?? key).replace(/^我的/, ""));

/** 全選這次篩選出來的：和清單用同一份條件，不是只選畫面上看得到的。 */
export async function bulkPick(c: Mine, cond: Cond[]): Promise<BulkPick> {
  await mustAssist(c);
  const ids = await idsOf(c, cond, BULK.most + 1);
  return ids.length > BULK.most ? tooMany() : { ids };
}

/** 要改哪幾欄、改成什麼。權限和改一位時一樣：總部都可以；協助窗口只有可以代改的那幾欄。 */
function wanted(hq: boolean, f: FieldBook, raw: Record<string, unknown>): Want {
  const fields = obj(raw.fields);
  for (const [k, v] of Object.entries(fields)) {
    const one = f.map.get(k);
    if (!one?.active || !canBulk(one)) return fail(422, "not_editable", `${labelOf(f, k)}不能批次改`, { field: k });
    if (!hq && !ASSIST_FIELDS.includes(k)) return fail(403, "not_editable", "這個欄位協助窗口不能改", { field: k });
    if (empty(v)) canClear(one) ? (fields[k] = null) : fail(422, "invalid_field", `${labelOf(f, k)}還沒選`, { field: k, reason: "required" });
  }
  const who = raw.identity;
  if (who === undefined || who === null) return Object.keys(fields).length ? { fields } : fail(422, "nothing", "還沒選要改哪一欄");
  if (typeof who !== "string" || !Object.hasOwn(IDENTITY_LABEL, who)) return fail(422, "invalid_field", "請選一種身分", { field: "identity" });
  if (!hq && who === "non_amway") return fail(422, "invalid_field", `身分只能改成${IDENTITY_LABEL.business}或${IDENTITY_LABEL.consumer}`, { field: "identity" });
  return { identity: who as Identity, fields };
}
async function kitOf(c: Mine, raw: Record<string, unknown>, batch: string): Promise<Kit> {
  const [scope, b, f] = await Promise.all([mustAssist(c), placeBook(c), fieldBook(c)]);
  return { c, scope, b, f, want: wanted(scope.all, f, obj(raw.set)), batch, who: { ...self(c), quiet: true }, once: new Map(), dists: new Map() };
}

/** 一段一段算（還沒寫進去）。lost＝找不到的。 */
async function tryAll(k: Kit, ids: readonly string[]): Promise<{ ones: One[]; lost: number }> {
  const ones: One[] = [];
  const mineOnly = await covered(k.c, k.scope, ids);
  for (let i = 0; i < ids.length; i += BULK.at) {
    const found = await loadPeople(k.c, ids.slice(i, i + BULK.at));
    const people = [...found.values()].filter((x) => x.p.state !== "gone");
    for (const x of people) {
      const was = x.dist;
      const seen = k.dists.get(was.id);
      if (seen) x.dist = seen;
      else k.dists.set(was.id, was);
      if (x.own === was) x.own = x.dist;
    }
    const boss = await foundersBeside(k, people);
    for (const x of people) ones.push(await tryOne(k, x, mineOnly.has(x.p.id), boss));
  }
  return { ones, lost: ids.length - ones.length };
}
/** 配偶是創辦人、兩個人共用獎銜：改了會連他的一起變。 */
async function foundersBeside(k: Kit, people: Person[]): Promise<Set<string>> {
  const mates = "rank" in k.want.fields ? people.flatMap((x) => (x.mate && x.dist.rank_mode !== "separate" ? [x.mate.id] : [])) : [];
  return new Set(mates.length ? (await rows<{ id: string }>(k.c.roster, `SELECT id FROM persons WHERE id IN (${marks(mates.length)}) AND founder = 1`, ...mates)).map((x) => x.id) : []);
}
/** 每一位都一樣會不行的（選的上手同名、中心不在清單上…）：直接說是哪一欄，不要變成「五百位都不行」。 */
const FORALL = new Set(["same_name", "no_member", "invalid_field", "not_in_list", "use_hglobal_center", "unknown_field"]);
async function tryOne(k: Kit, x: Person, mayEdit: boolean, boss: Set<string>): Promise<One> {
  const { c, f, want } = k;
  const one: One = { x, w: new Work(c, "person.bulk", k.who, k.batch), j: null, stop: null, part: [], waits: Object.keys(x.waiting).length };
  if (!mayEdit) return { ...one, stop: "不是你負責的會員" };
  if (x.p.founder === 1) return { ...one, stop: `${FOUNDER}的資料不能批次改` };
  const fields = { ...want.fields };
  const drop = (key: string, why: string): void => (delete fields[key], void one.part.push({ key, why }));
  const identity = want.identity ?? x.p.identity;
  for (const key of Object.keys(fields)) if (!fits(f.map.get(key)!, identity)) drop(key, `${IDENTITY_LABEL[identity ?? "business"]}沒有這一欄`);
  if ("rank" in fields && x.mate && boss.has(x.mate.id)) drop("rank", `和${FOUNDER}共用獎銜`);
  const ups = Object.keys(fields).flatMap((key) => (f.map.get(key)!.kind ? [f.map.get(key)!] : []));
  const stops = ups.length ? await uplineStops(c, x, Object.fromEntries(ups.map((u) => [u.kind!, fields[u.key]])) as Partial<Record<UplineKind, unknown>>, k.once) : [];
  for (const s of stops) drop(ups.find((u) => u.kind === s.kind)!.key, s.why);
  const only = one.part[0] ? `${labelOf(f, one.part[0].key)}：${one.part[0].why}` : SAME;
  if (!Object.keys(fields).length && want.identity === undefined) return { ...one, stop: only };
  const was = [{ ...x.p }, { ...x.dist }, { ...x.own }] as const;
  try {
    const j = await changeWork(one.w, x, k.b, f, { fields, ...(want.identity ? { identity: want.identity } : {}) }, { mode: k.scope.all ? "staff" : "assist", who: k.who, whole: !k.scope.all, once: k.once });
    return one.w.changed ? { ...one, j } : { ...one, stop: only };
  } catch (e) {
    if (!(e instanceof Fail) || FORALL.has(e.code)) throw e;
    // 這一位不行：手上改到一半的放回去，共用同一筆的配偶才不會算錯
    Object.assign(x.p, was[0]);
    Object.assign(x.dist, was[1]);
    Object.assign(x.own, was[2]);
    return { ...one, w: new Work(c, "person.bulk", k.who, k.batch), stop: e.message };
  }
}

const sharedRank = (o: One): boolean => !!o.j?.changed.has("rank") && !!o.x.mate && o.x.dist.rank_mode !== "separate";
/** 同一個原因的放在一起，多的在前面。 */
function grouped(all: { why: string; x: Pick<Person["p"], "id" | "display"> | null }[]): BulkWhy[] {
  const by = new Map<string, BulkWhy>();
  for (const { why, x } of all) {
    const g = by.get(why) ?? { why, n: 0, people: [] };
    by.set(why, g);
    g.n++;
    if (x && g.people.length < 30) g.people.push({ id: x.id, name: x.display });
  }
  return [...by.values()].sort((a, z) => z.n - a.n);
}
/** 不會改的那幾位和原因。moved＝獎銜跟著配偶一起變的。 */
const skipped = (ones: One[], lost: number, moved: Set<string>): BulkWhy[] => grouped([...ones.flatMap((o) => (o.stop ? [{ why: o.stop === SAME && o.x.mate && moved.has(o.x.mate.id) ? MATE : o.stop, x: o.x.p }] : [])), ...Array.from({ length: lost }, () => ({ why: "找不到，可能剛剛刪除了", x: null }))]);

export async function bulkPlan(c: Mine, raw: Record<string, unknown>): Promise<BulkPlan> {
  const ids = list(raw.ids, BULK.most + 1);
  if (!ids.length) return fail(422, "nobody", "還沒選要改哪幾位");
  if (ids.length > BULK.most) return tooMany();
  const k = await kitOf(c, raw, newUuid(c.now.getTime()));
  const { ones, lost } = await tryAll(k, ids);
  const go = ones.filter((o) => o.j);
  const label = (key: string): string => labelOf(k.f, key);
  const asked = (key: string): boolean => key in k.want.fields;
  const chosen = new Set(ids);
  const typed = Object.keys(k.want.fields).flatMap((key) => k.f.map.get(key)!.kind ?? []);
  const also = go.flatMap((o) => {
    const hit = (key: string): boolean => !asked(key) && o.j!.changed.has(key);
    const [me, mate] = [o.x.p, o.x.mate];
    return [
      ...(sharedRank(o) && !chosen.has(mate!.id) ? [{ why: "配偶共用獎銜，會一起變", x: mate! }] : []),
      ...(hit("education_system") ? [{ why: "系統會跟著中心一起換", x: me }] : []),
      ...(hit("education_center") ? [{ why: me.unit ? "不是寰宇的系統，換成他自己那個系統的中心" : `不是寰宇的系統，中心會變成「${NONE}」`, x: me }] : []),
      ...(hit("after_meeting_group") ? [{ why: `還沒填過${label("after_meeting_group")}，會先跟著上手白金`, x: me }] : []),
      ...typed.flatMap((kind) => (o.x.uplines[kind]?.state === "text" && !o.x.uplines[kind]!.target_id ? [{ why: `名冊上還沒有「${o.x.uplines[kind]!.text}」，先照字記著，他註冊以後會自動接上`, x: me }] : [])),
      ...(Object.keys(o.x.waiting).length < o.waits ? [{ why: "正在等審核的會一起收掉，不用再審", x: me }] : []),
    ];
  });
  return {
    batch: k.batch, total: ids.length, ids: go.map((o) => o.x.p.id),
    fields: [...(k.want.identity ? ["identity"] : []), ...Object.keys(k.want.fields)].map((key) => ({ key, label: label(key), n: go.filter((o) => o.j!.changed.has(key)).length })),
    skip: skipped(ones, lost, new Set(go.filter(sharedRank).map((o) => o.x.p.id))),
    part: Object.keys(k.want.fields).flatMap((key) => grouped(go.flatMap((o) => o.part.filter((p) => p.key === key).map((p) => ({ why: p.why, x: o.x.p })))).map((g) => ({ ...g, label: label(key) }))),
    also: grouped(also),
  };
}

type Kept = { member_id: string; what: string; by_id: string | null; back: number };
/** 存一段。同一個批號接著送；已經改好的那幾位直接算做好，不會改第二次。 */
export async function bulkSave(c: Mine, raw: Record<string, unknown>): Promise<BulkDone> {
  const batch = str(raw.batch, 40);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(batch)) return fail(422, "invalid_field", "批號不對，請關掉重新選一次");
  const ids = list(raw.ids, BULK.at + 1);
  if (!ids.length || ids.length > BULK.at) return fail(422, "too_many", `一段要 1 到 ${BULK.at} 位`);
  const k = await kitOf(c, raw, batch);
  const had = await rows<Kept>(c.roster, "SELECT member_id, what, by_id, MIN(undone_at IS NOT NULL) AS back FROM changes WHERE batch = ? GROUP BY member_id", batch);
  if (had.some((h) => h.what !== "person.bulk" || h.by_id !== c.me.id)) return fail(403, "forbidden", "這一批不是你在改的");
  if (had.length && had.every((h) => h.back)) return fail(409, "undone", "這一批已經復原了，請重新選要改的人");
  const kept = new Set(had.map((h) => h.member_id));
  const all = new Set([...kept, ...ids]).size;
  if (all > BULK.most) return tooMany();

  const { ones, lost } = await tryAll(k, ids.filter((id) => !kept.has(id)));
  const go = ones.filter((o) => o.j);
  const w = new Work(c, "person.bulk", k.who, batch);
  const done = go.map((o) => o.x.p.id);
  // 同一段送了兩次、兩邊同時在做：只有一邊寫得進去
  w.must("SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM changes WHERE batch = ? AND member_id IN (SELECT value FROM json_each(?)))", batch, JSON.stringify(done));
  await codes(k, go);
  for (const o of go) {
    told(o.j!);
    w.join(o.w);
  }
  w.derive(...usedTerms(c, go.flatMap((o) => o.j!.uses)));
  const { members } = await w.save();
  const renumbered = go.filter((o) => o.j!.codes).map((o) => o.x.p.id);
  if (renumbered.length) c.after(renumbered.reduce((p, id) => p.then(() => findDups(c, id)), Promise.resolve(0)));
  return { batch, done: [...ids.filter((id) => kept.has(id)), ...done], skip: skipped(ones, lost, new Set([...kept, ...go.filter(sharedRank).map((o) => o.x.p.id)])), members };
}
/** 身分換了，公開代碼跟著換：夫妻兩個人放在一起算一次。 */
async function codes(k: Kit, go: One[]): Promise<void> {
  const jobs = go.filter((o) => o.j!.codes);
  if (!jobs.length) return;
  const here = new Map(go.map((o) => [o.x.p.id, o.x]));
  const away = await loadPeople(k.c, jobs.flatMap((o) => (o.x.mate && !here.has(o.x.mate.id) ? [o.x.mate.id] : [])));
  const done = new Set<string>();
  for (const o of jobs) {
    const mate = o.x.mate ? (here.get(o.x.mate.id) ?? away.get(o.x.mate.id)) : undefined;
    o.j!.changed.add("member_number");
    if (mate) o.w.touch(mate.p.id, "member_number");
    if (done.has(o.x.dist.id)) continue;
    done.add(o.x.dist.id);
    o.w.derive(...(await codesWork(k.c, [codeInput(o.x.numbers, mate ? [o.x, mate] : [o.x])])));
  }
}
