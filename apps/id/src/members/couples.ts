/**
 * 夫妻：兩個人指到同一筆直銷權，編號、獎銜天生就一樣。
 * - 綁定馬上生效、不用對方同意，對方會收到一則通知；任何一方可以解除。
 * - 每個人自己原本那一筆（編號＝會員編號）一直留著：綁定期間自己通過的獎銜、自己加的編號也寫一份回去，解除後才不會少。
 */
import type { Ctx } from "../env.ts";
import type { Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { type CodeInput, codesWork } from "./codes.ts";
import { coupleWork, isNoName, partsWork } from "./names.ts";
import { type NumberEntry, publicCode } from "./number.ts";
import { type DistRow, mustPerson, type Mate, type Person, rankOf } from "./person.ts";
import { type Book, higherRank } from "./place.ts";

type Side = { id: string; display: string; short: string | null; registered: number; legal_name: string | null };
type Label = Pick<DistRow, "label" | "first_id">;
const shortOf = (x: Side): string => x.short || (isNoName(x) ? "" : x.display);
/** 夫妻寫在一起的名字：甲&乙；自己取了簡稱就用簡稱。有一位還沒填本名就先不寫。 */
export function coupleLabel(dist: Label, a: Side, b: Side): string | null {
  if (dist.label) return dist.label;
  const [one, two] = dist.first_id === b.id ? [b, a] : [a, b];
  return shortOf(one) && shortOf(two) ? `${shortOf(one)}&${shortOf(two)}` : null;
}

export type Owner = { id: string; display: string; registered: number; dist: string; country: string; number: string };
/** 這幾個編號現在是誰在用（自己這一筆直銷權不算）。 */
export async function ownersOf(c: Ctx, numbers: NumberEntry[], dist: string): Promise<Owner[]> {
  if (!numbers.length) return [];
  const list = await rows<Owner>(
    c.roster,
    `SELECT p.id, p.display, p.registered, p.dist, n.country, n.number FROM dist_numbers n JOIN persons p ON p.dist = n.dist AND p.state <> 'gone' WHERE n.number IN (${numbers.map(() => "?").join(",")}) AND n.dist <> ? ORDER BY p.id`,
    ...numbers.map((x) => x.number), dist,
  );
  const mine = new Set(numbers.map(publicCode));
  return list.filter((x) => mine.has(publicCode(x)));
}

const joined = (...lists: NumberEntry[][]): NumberEntry[] => [...new Map(lists.flat().map((x) => [publicCode(x), x])).values()].slice(0, 50);
/** 把一筆直銷權的編號換成這一份。 */
export function numbersWork(w: Work, member: string, dist: string, before: NumberEntry[], after: NumberEntry[]): void {
  for (let pos = 0; pos < Math.max(before.length, after.length); pos++) {
    const [a, b] = [before[pos], after[pos]];
    const was = a ? { country: a.country, number: a.number, updated_at: w.c.at } : null;
    w.put(member, "dist_numbers", { dist, pos }, was, b ? { country: b.country, number: b.number, updated_at: w.c.at } : null);
  }
}
/** 重算公開代碼要的東西。人名簿的人沒有個人頁，不給代碼；訪客（無安麗會員）用系統配的，以前填的編號留著不用。 */
export const codeInput = (numbers: NumberEntry[], people: Person[]): CodeInput => ({ first: people.every((x) => x.p.identity === "non_amway") ? null : (numbers[0] ?? null), members: people.filter((x) => x.p.registered === 1).map((x) => x.p.id).sort(), country: people[0]?.p.country ?? "TW", one: people.length > 1 ? people[0]!.dist.code_first : null });

const single = (x: Person): void => {
  if (x.mate) fail(409, "coupled", `${x.p.display}已經和${x.mate.display}綁定夫妻，請先解除`);
};
const mateOf = (x: Person): Mate => ({ id: x.p.id, registered: x.p.registered, state: x.p.state, display: x.p.display, short: x.p.short, legal_name: x.p.legal_name, avatar: x.p.avatar, dist: x.p.dist, rank_own: x.p.rank_own, created_at: x.p.created_at, code: null });
const labelWork = (dist: Label, a: Side, b: Side): Stmt[] => {
  const label = coupleLabel(dist, a, b);
  return [...coupleWork(a.id, label), ...coupleWork(b.id, label)];
};
/** 寫在一起的名字換了，兩個人的搜尋拆字都要重做。 */
const relabelWork = (dist: Label, a: Side, b: Side): Stmt[] => [...labelWork(dist, a, b), ...partsWork(a.id), ...partsWork(b.id)];
const BIND_LINK = "/me/settings/profile?open=couple";

/** 兩個人綁成夫妻。a＝動手的人（或後台選的第一位）；mine＝a 這次填的編號（重複的那一組排第一）。 */
export async function bindWork(w: Work, book: Book, a: Person, b: Person, by: "member" | "staff", more: { mine?: NumberEntry[]; first?: string } = {}): Promise<void> {
  if (a.p.id === b.p.id) return fail(409, "self", "不能和自己綁定");
  single(a);
  single(b);
  const c = w.c;
  const mine = more.mine ?? a.numbers;
  const both = mine.filter((x) => b.numbers.some((y) => publicCode(x) === publicCode(y)));
  const numbers = joined(both, mine, b.numbers);
  const dist: DistRow = { id: newUuid(c.now.getTime()), rank: higherRank(book, rankOf(a), rankOf(b)), rank_mode: "shared", first_id: more.first ?? b.p.id, label: null, bound_at: c.at, bound_by: by, code_first: null };
  // 兩個人都還是單身才可以做：同時有人按了別的，這一批就整批不做
  w.must("SELECT 1 FROM persons a, persons b WHERE a.id = ? AND a.dist = ? AND b.id = ? AND b.dist = ?", a.p.id, a.p.dist, b.p.id, b.p.dist);
  // 這次自己新填的編號也記在自己原本那一筆，解除以後才不會少（和對方重複的那一組是對方的，不記）；
  // 只填了對方那一組的，自己原本的編號留著不動，解除以後才回得去
  const others = new Set(b.numbers.map(publicCode));
  const keep = mine.filter((x) => !others.has(publicCode(x)));
  if (keep.length) {
    numbersWork(w, a.p.id, a.own.id, a.ownNumbers, keep);
    a.ownNumbers = keep;
  }
  const { id, ...rest } = dist;
  w.add(a.p.id, "dists", { id }, { ...rest, created_at: c.at, updated_at: c.at });
  numbersWork(w, a.p.id, id, [], numbers);
  for (const x of [a, b]) w.set(x.p.id, "persons", { id: x.p.id }, x.p, { dist: id, rank_own: null });
  [a.mate, b.mate] = [mateOf(b), mateOf(a)];
  for (const x of [a, b]) Object.assign(x, { dist, numbers });
  w.derive(...labelWork(dist, a.p, b.p), ...(await codesWork(c, [codeInput(numbers, [a, b])])));
  for (const x of [a, b]) w.touch(x.p.id, "rank", "member_number", "spouse");
  const body = "會員編號和獎銜從現在起一起用。不是你的配偶的話，打開就可以一鍵解除。";
  w.tell(b.p.id, "couple.bound", { title: `${a.p.display}和你綁定為夫妻了`, body, link: BIND_LINK });
  if (by === "staff") w.tell(a.p.id, "couple.bound", { title: `你和${b.p.display}綁定為夫妻了`, body, link: BIND_LINK });
}

/**
 * 人名簿的人併進剛註冊的帳號（merge.ts）：夫妻綁定整筆搬到留下的帳號（杜杜龍 2026-12-28「我要合并」）。
 * 獎銜照綁定的規則取高的；編號兩邊都留；兩邊「自己原本的」併在留下那一筆，以後解除才回得去。
 */
export async function moveCouple(w: Work, book: Book, kept: Person, dropped: Person, numbers: NumberEntry[]): Promise<void> {
  const c = w.c;
  const [id, gone, shared] = [kept.p.id, dropped.p.id, dropped.dist];
  const mate = await mustPerson(c, dropped.mate!.id);
  const rank = higherRank(book, rankOf(kept), rankOf(dropped));
  w.must("SELECT 1 FROM persons a, persons b WHERE a.id = ? AND a.dist = ? AND b.id = ? AND b.dist = ?", id, kept.p.dist, mate.p.id, shared.id);
  numbersWork(w, id, kept.own.id, kept.ownNumbers, joined(kept.ownNumbers, dropped.ownNumbers));
  if (!kept.own.rank && dropped.own.rank) w.set(id, "dists", { id: kept.own.id }, kept.own, { rank: dropped.own.rank });
  numbersWork(w, id, shared.id, dropped.numbers, numbers);
  // 併掉的那一筆回到自己的直銷權（沒有就補一筆空的），配偶才不會對到兩個人
  if (shared.id !== gone) {
    if (dropped.own.id === gone) numbersWork(w, gone, gone, dropped.ownNumbers, []);
    else w.add(gone, "dists", { id: gone }, { created_at: c.at, updated_at: c.at });
    w.set(gone, "persons", { id: gone }, dropped.p, { dist: gone, rank_own: null });
  }
  const moved = (x: string | null) => (x === gone ? id : x);
  const dist: DistRow = { ...shared, first_id: moved(shared.first_id), code_first: moved(shared.code_first) };
  const patch: Partial<DistRow> = dist.rank_mode === "shared" && rank !== shared.rank ? { rank } : {};
  if (Object.keys(patch).length) w.set(id, "dists", { id: shared.id }, dist, patch);
  w.set(id, "persons", { id }, kept.p, { dist: shared.id, rank_own: dist.rank_mode === "separate" ? rank : null });
  Object.assign(kept, { dist, numbers, mate: mateOf(mate) });
  Object.assign(mate, { dist, numbers, mate: mateOf(kept) });
  w.derive(...coupleWork(gone, null), ...relabelWork(dist, kept.p, mate.p), ...(await codesWork(c, [codeInput(numbers, [kept, mate])])));
  for (const x of [kept, mate]) w.touch(x.p.id, "rank", "member_number", "spouse");
}

/** 解除：兩個人都回到自己原本那一筆。共用的那一筆拿掉（復原時會放回來）。 */
export async function unbindWork(w: Work, a: Person, b: Person): Promise<void> {
  if (a.mate?.id !== b.p.id) return fail(409, "not_coupled", "沒有綁定夫妻");
  const c = w.c;
  const [shared, numbers] = [a.dist, a.numbers];
  w.must("SELECT 1 FROM persons a, persons b WHERE a.id = ? AND b.id = ? AND a.dist = ? AND b.dist = ?", a.p.id, b.p.id, shared.id, shared.id);
  for (const x of [a, b]) {
    // 自己原本那一筆一定要在；很早以前的資料沒有的話，補一筆
    if (x.own.id !== x.p.id) {
      x.own = { id: x.p.id, rank: null, rank_mode: "shared", first_id: null, label: null, bound_at: null, bound_by: null, code_first: null };
      w.add(x.p.id, "dists", { id: x.p.id }, { created_at: c.at, updated_at: c.at });
    }
    w.set(x.p.id, "persons", { id: x.p.id }, x.p, { dist: x.p.id, rank_own: null });
    Object.assign(x, { dist: x.own, numbers: x.ownNumbers, mate: null });
    w.touch(x.p.id, "rank", "member_number", "spouse");
  }
  numbersWork(w, a.p.id, shared.id, numbers, []);
  const { id, ...rest } = shared;
  w.drop(a.p.id, "dists", { id }, { ...rest, created_at: rest.bound_at ?? c.at, updated_at: c.at });
  w.derive(...coupleWork(a.p.id, null), ...coupleWork(b.p.id, null), ...(await codesWork(c, [codeInput(a.numbers, [a]), codeInput(b.numbers, [b])])));
  const body = "獎銜和會員編號回到你自己原本的。";
  w.tell(b.p.id, "couple.unbound", { title: `你和${a.p.display}的夫妻綁定解除了`, body, link: "/me/settings/profile" });
  w.tell(a.p.id, "couple.unbound", { title: `你和${b.p.display}的夫妻綁定解除了`, body, link: "/me/settings/profile" });
}

export type CoupleSet = { mode?: unknown; first?: unknown; label?: unknown; /** 誰的對外編號是 -1。 */ one?: unknown };
const TAIL = /-[1-9]$/;
/** 兩個人現在的對外編號；還沒分成 -1、-2 的是 null（只有一位註冊、沒填編號）。 */
export const pairCodes = (x: Person): { me: string; mate: string } | null =>
  x.mate?.code && x.code && TAIL.test(x.code.code) && TAIL.test(x.mate.code) ? { me: x.code.code, mate: x.mate.code } : null;
/** 共用獎銜或各自維持、誰排前面、寫在一起的簡稱、誰的對外編號是 -1。 */
export async function setCouple(w: Work, book: Book, a: Person, b: Person, v: CoupleSet): Promise<void> {
  if (a.mate?.id !== b.p.id) return fail(409, "not_coupled", "沒有綁定夫妻");
  const patch: Partial<DistRow> = {};
  const own = (rank: (x: Person) => string | null) => [a, b].forEach((x) => w.set(x.p.id, "persons", { id: x.p.id }, x.p, { rank_own: rank(x) }));
  if (v.mode === "separate" && a.dist.rank_mode !== "separate") {
    patch.rank_mode = "separate";
    own((x) => x.own.rank ?? "none");
  } else if (v.mode === "shared" && a.dist.rank_mode !== "shared") {
    Object.assign(patch, { rank_mode: "shared", rank: higherRank(book, rankOf(a), rankOf(b)) });
    own(() => null);
  }
  if (v.first === a.p.id || v.first === b.p.id) patch.first_id = v.first as string;
  if (v.label !== undefined) patch.label = typeof v.label === "string" && v.label.trim() ? [...v.label.trim()].slice(0, 30).join("") : null;
  if (v.one === a.p.id || v.one === b.p.id) {
    const now = pairCodes(a) ?? fail(409, "one_code", "兩個人都註冊、也填了會員編號以後，才會分成 -1 和 -2");
    // 沒有人改過的：先記下現在是誰，按復原才換得回來
    if (!a.dist.code_first) {
      a.dist.code_first = now.me < now.mate ? a.p.id : b.p.id;
      w.also(st("UPDATE dists SET code_first = ? WHERE id = ? AND code_first IS NULL", a.dist.code_first, a.dist.id));
    }
    patch.code_first = v.one as string;
  }
  const swap = !!patch.code_first && patch.code_first !== a.dist.code_first;
  if (!w.set(a.p.id, "dists", { id: a.dist.id }, a.dist, patch)) return;
  Object.assign(b.dist, patch);
  w.derive(...relabelWork(a.dist, a.p, b.p), ...(swap ? await codesWork(w.c, [codeInput(a.numbers, [a, b])]) : []));
  for (const x of [a, b]) w.touch(x.p.id, "rank", "spouse", ...(swap ? ["member_number"] : []));
}
/** 改名字、改簡稱以後，寫在一起的名字也要跟著變。 */
export const relabel = (w: Work, x: Person): void => {
  if (x.mate) w.derive(...relabelWork(x.dist, x.p, x.mate));
};
