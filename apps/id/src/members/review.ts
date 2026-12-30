/**
 * 審核：安麗事業經營者的中心、獎銜，每一件都要有人按過才算。
 * 例外只有兩個：中心和邀請人一樣（自動過）、配偶共用獎銜。
 * 誰可以按：總部（超級管理員、總部祕書）看全部；審核員、會長只看自己的中心。不能審自己。
 */
import type { Card } from "../../../../packages/shared/src/member.ts";
import { holds, isHq, type RoleCode } from "../../../../packages/shared/src/member.ts";
import { chiefHere } from "../roster/card.ts";
import type { Ctx } from "../env.ts";
import type { Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { type Person, type RequestRow, rankOf } from "./person.ts";
import { type Book, pickName, rankName, samePick, systemOfOurs, unitAt } from "./place.ts";

export type AskField = RequestRow["field"];
/** 還在等的申請，這幾欄一定是空的（復原時要放回空的）。 */
const undecided = (r: RequestRow): RequestRow => Object.assign(r, { decided_at: null, decided_by: null, why: null });
export const ASK_LABEL: Record<AskField, string> = { center: "中心", rank: "獎銜", consumer: "安麗會員消費者" };
export type Want = { value: string | null; text: string | null; unit: string | null };

/** 這一件要通知誰：負責這個中心的審核員、會長、主編；沒有人負責就通知總部。一個人只會有一則。 */
export async function reviewersOf(c: Ctx, unit: string | null, except: string): Promise<string[]> {
  const list = await rows<{ member_id: string; role: RoleCode; unit: string }>(
    c.roster,
    `SELECT r.member_id, r.role, r.unit FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE p.state = 'ok' AND (r.role IN ('super_admin', 'secretary') OR (r.role IN ('reviewer', 'president', 'chief') AND r.unit = ? AND ${chiefHere("r")}))`,
    unit ?? "",
  );
  const own = list.filter((r) => unit && r.unit === unit && holds(r, ["reviewer", "president"]) && r.member_id !== except);
  return [...new Set((own.length ? own : list.filter((r) => r.role === "super_admin" || r.role === "secretary")).map((r) => r.member_id))].filter((id) => id !== except);
}
/** 這件申請的說明：「中心：示範一中心」。 */
export const askText = (b: Book, field: AskField, v: { value: string | null; text: string | null }): string =>
  field === "consumer" ? "安麗會員消費者" : `${ASK_LABEL[field]}：${(field === "rank" ? rankName(b, v.value) : pickName(b, { id: v.value, text: v.text })) ?? "無"}`;

const LINK = "/admin/reviews";
/** 送審（want＝要改成什麼）；同樣的內容已經在等就不重送。 */
export async function askWork(w: Work, b: Book, x: Person, field: AskField, want: Want): Promise<void> {
  const had = x.waiting[field];
  if (had && had.value === want.value && had.text === want.text) {
    if (had.unit !== want.unit) w.set(x.p.id, "requests", { id: had.id }, had, { unit: want.unit });
    return;
  }
  const [c, id] = [w.c, newUuid(w.c.now.getTime())];
  if (had) closeWork(w, x, field, "replaced");
  w.add(x.p.id, "requests", { id }, { member_id: x.p.id, field, ...want, state: "waiting", app: w.who.app, created_at: c.at });
  x.waiting[field] = { id, member_id: x.p.id, field, ...want, state: "waiting", app: w.who.app, created_at: c.at };
  // 同一位會員的中心和獎銜算同一件事：審核的人只收到一則
  const to = await reviewersOf(c, want.unit, x.p.id);
  for (const m of to) w.tell(m, "review.ask", { title: `${x.p.display}等你審核`, body: askText(b, field, want), link: LINK, group: `review:${x.p.id}` }, `review:${id}`);
}
/** 不等了：本人改回原本的、換成別的身分、換成新的申請。還沒看的通知一起收回。 */
export function closeWork(w: Work, x: Person, field: AskField, state: "replaced" | "withdrawn"): void {
  const had = x.waiting[field];
  if (!had) return;
  w.set(x.p.id, "requests", { id: had.id }, undecided(had), { state, decided_at: w.c.at });
  delete x.waiting[field];
  settled(w, x, had.id);
}
/** 中心換了，還在等的獎銜改由新中心的人審。 */
export function moveRank(w: Work, x: Person, unit: string | null): void {
  const rank = x.waiting.rank;
  if (rank && rank.unit !== unit) w.set(x.p.id, "requests", { id: rank.id }, rank, { unit });
}

/** 把中心寫成算數的。系統還不知道是哪一個的，跟著這個中心所屬的系統。 */
export function passCenter(w: Work, b: Book, x: Person, v: { value: string | null; text: string | null }, how: "review" | "invite" | "staff"): void {
  const unit = unitAt(b, v.value);
  w.set(x.p.id, "persons", { id: x.p.id }, x.p, { unit: unit?.id ?? null, unit_text: unit ? null : v.text, passed: 1, passed_by: how, ...(unit && !x.p.system ? { system: unit.kind === "hq" ? systemOfOurs(b) : unit.parent, system_text: null } : {}) });
  w.touch(x.p.id, "education_center", "education_system", "hglobal");
}
/** 把獎銜寫成算數的。夫妻共用時兩個人一起變；自己原本那一筆也寫一份，解除以後才不會少。 */
export function passRank(w: Work, b: Book, x: Person, code: string | null): void {
  if (x.dist.id !== x.own.id) w.set(x.p.id, "dists", { id: x.own.id }, x.own, { rank: code });
  if (x.mate && x.dist.rank_mode === "separate") {
    if (w.set(x.p.id, "persons", { id: x.p.id }, x.p, { rank_own: code ?? "none" })) w.touch(x.p.id, "rank");
    return;
  }
  if (!w.set(x.p.id, "dists", { id: x.dist.id }, x.dist, { rank: code })) return;
  w.touch(x.p.id, "rank");
  if (!x.mate) return;
  w.touch(x.mate.id, "rank");
  w.tell(x.mate.id, "couple.rank", { title: `你的獎銜跟著${x.p.display}更新了`, body: `現在是「${rankName(b, code) ?? "無"}」`, link: "/me/settings/profile" });
}

export type Decider = Pick<Card, "id" | "roles">;
/** 這個人可以按哪幾個中心的審核；all＝全部。 */
export function reviewScope(me: Decider): { all: boolean; units: string[] } {
  // 同時是總部又是某個中心審核員的人：看全部就好，不必再列中心
  if (isHq(me)) return { all: true, units: [] };
  return { all: false, units: [...new Set(me.roles.filter((r) => holds(r, ["reviewer", "president"]) && r.unit).map((r) => r.unit!))] };
}
export const canReview = (me: Decider, unit: string | null): boolean => {
  const s = reviewScope(me);
  return s.all || (!!unit && s.units.includes(unit));
};

/** 按一件：通過或退回。 */
export function decideWork(w: Work, b: Book, x: Person, me: Decider, r: RequestRow, ok: boolean, why: string | null): void {
  if (x.p.id === me.id) fail(403, "self", "不能審核自己的申請，請總部或其他審核員幫忙");
  if (!canReview(me, r.unit)) fail(403, "forbidden", "這個申請不屬於你負責的中心");
  w.must("SELECT 1 FROM requests WHERE id = ? AND state = 'waiting'", r.id);
  w.set(x.p.id, "requests", { id: r.id }, undecided(r), { state: ok ? "approved" : "rejected", decided_at: w.c.at, decided_by: me.id, why });
  delete x.waiting[r.field];
  const what = askText(b, r.field, r);
  if (ok && r.field === "center") passCenter(w, b, x, r, "review");
  else if (ok && r.field === "rank") passRank(w, b, x, r.value);
  else if (ok) (w.set(x.p.id, "persons", { id: x.p.id }, x.p, { passed: 1, passed_by: "review" }), w.touch(x.p.id));
  // 搬家前從來沒有人按過、先照舊看得到的人：現在有人看過、退回了，就不能再照舊
  else if (r.field === "center" && x.p.passed_by === "legacy") (w.set(x.p.id, "persons", { id: x.p.id }, x.p, { passed: 0, passed_by: null }), w.touch(x.p.id, "hglobal"));
  w.tell(x.p.id, "review.done", { title: ok ? "資料審核通過了" : "資料沒有通過審核", body: ok ? what : `${what}${why ? `（${why}）` : ""}，已經維持原本的資料。可以改好再送一次。`, link: "/me/settings/profile", group: `asked:${x.p.id}:${ok ? "ok" : "no"}` });
  settled(w, x, r.id);
}
/** 關掉「安麗會員消費者要先審核」：還在等的直接算數。 */
export function releaseConsumer(w: Work, b: Book, x: Person): void {
  const r = x.waiting.consumer;
  if (!r) return;
  w.set(x.p.id, "requests", { id: r.id }, undecided(r), { state: "approved", decided_at: w.c.at, decided_by: w.who.by, why: "release" });
  delete x.waiting.consumer;
  if (w.set(x.p.id, "persons", { id: x.p.id }, x.p, { passed: 1, passed_by: "auto" })) w.touch(x.p.id);
  w.tell(x.p.id, "review.done", { title: "資料審核通過了", body: askText(b, "consumer", r), link: "/me/settings/profile", group: `asked:${x.p.id}:ok` });
  settled(w, x, r.id);
}
/** 這一件不用再看了：還沒送出去的收回；這位會員沒有別的在等，就把大家手上那一則標成看過。 */
function settled(w: Work, x: Person, id: string): void {
  w.derive(st("DELETE FROM notices WHERE same = ?", `review:${id}`));
  if (!Object.keys(x.waiting).length) w.settled(`review:${x.p.id}`);
}

/** 還沒通過的中心和現在的一樣嗎（有沒有真的要改）。 */
export const sameCenter = (x: Person, want: { value: string | null; text: string | null }): boolean => samePick({ id: x.p.unit, text: x.p.unit_text }, { id: want.value, text: want.text });
export const sameRank = (x: Person, code: string | null): boolean => rankOf(x) === (code === "none" ? null : code) && !(code === "none" && x.dist.rank === null && !x.p.rank_own);
