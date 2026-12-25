/** 審核頁要的清單：等我按的、按過的、從來沒人按過的；旁邊標「名冊有沒有這個人、編號對不對得上、誰邀請、上手是誰」，只幫忙看，不會自己按。 */
import type { Card } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { inChunks, marks, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { publicCode } from "./number.ts";
import { loadPeople, type Person, type RequestRow } from "./person.ts";
import { type Book, centerOf, pickName, placeBook, rankName } from "./place.ts";
import { askText, decideWork, type Decider, passCenter, reviewScope } from "./review.ts";
import { uplineText } from "./uplines.ts";
import { numberText } from "./view.ts";

type Small = { id: string; name: string };
export type Review = {
  id: string; field: "center" | "rank" | "consumer"; member: Small & { avatar: string | null; code: string | null; numbers: string[]; center: string | null; rank: string | null; joined: string };
  from: string | null; to: string; since: string; unit: string | null;
  /** 幫忙看的：只給人參考。 */
  hints: { book: (Small & { rank: string | null; center: string | null }) | null; sameNumber: Small[]; invitedBy: (Small & { sameCenter: boolean }) | null; platinum: string | null; diamond: string | null; spouse: string | null };
};
const LIMIT = 200;

/** 等我按的（總部看全部，審核員、會長只看自己中心的）。自己的申請不會列出來。 */
export async function waitingFor(c: Ctx, me: Decider): Promise<Review[]> {
  const s = reviewScope(me);
  if (!s.all && !s.units.length) return fail(403, "forbidden", "你沒有要審核的中心");
  const cond = s.all ? "" : `AND unit IN (${marks(s.units.length)})`;
  const asks = await rows<RequestRow>(c.roster, `SELECT id, member_id, field, value, text, state, unit, app, created_at FROM requests WHERE state = 'waiting' ${cond} AND member_id <> ? ORDER BY created_at LIMIT ${LIMIT}`, ...s.units, me.id);
  return describe(c, await placeBook(c), asks);
}
/** 還有幾件等我按（後台選單、底部選單的數字用）。 */
export async function waitingCount(c: Ctx, me: Decider): Promise<number> {
  const s = reviewScope(me);
  if (!s.all && !s.units.length) return 0;
  const cond = s.all ? "" : `AND unit IN (${marks(s.units.length)})`;
  return (await rows<{ n: number }>(c.roster, `SELECT COUNT(DISTINCT member_id) AS n FROM requests WHERE state = 'waiting' ${cond} AND member_id <> ?`, ...s.units, me.id))[0]?.n ?? 0;
}

async function describe(c: Ctx, b: Book, asks: RequestRow[]): Promise<Review[]> {
  const people = await loadPeople(c, asks.map((a) => a.member_id));
  const all = [...people.values()];
  const names = [...new Set(all.map((x) => norm(x.p.display)))];
  const numbers = [...new Set(all.flatMap((x) => x.numbers.map((n) => n.number)))];
  const inviters = [...new Set(all.flatMap((x) => (x.p.invited_by ? [x.p.invited_by] : [])))];
  const [book, same, by] = await Promise.all([
    inChunks(names, 80, (part) =>
      rows<{ norm: string; id: string; name: string; rank: string | null; unit: string | null; unit_text: string | null; system: null; system_text: null }>(
        c.roster,
        `SELECT n.norm, p.id, p.display AS name, COALESCE(p.rank_own, d.rank) AS rank, p.unit, p.unit_text FROM person_names n JOIN persons p ON p.id = n.member_id AND p.registered = 0 AND p.state = 'ok' LEFT JOIN dists d ON d.id = p.dist WHERE n.norm IN (${marks(part.length)}) AND n.kind IN ('name', 'alias', 'old')`,
        ...part,
      )),
    inChunks(numbers, 80, (part) => rows<{ number: string; country: string; id: string; name: string; dist: string }>(c.roster, `SELECT n.number, n.country, p.id, p.display AS name, p.dist FROM dist_numbers n JOIN persons p ON p.dist = n.dist AND p.state = 'ok' WHERE n.number IN (${marks(part.length)})`, ...part)),
    inChunks(inviters, 80, (part) => rows<{ id: string; name: string; unit: string | null }>(c.roster, `SELECT id, display AS name, unit FROM persons WHERE id IN (${marks(part.length)})`, ...part)),
  ]);
  return asks.flatMap((a) => {
    const x = people.get(a.member_id);
    if (!x || x.p.state !== "ok") return [];
    const hit = book.find((r) => r.norm === norm(x.p.display));
    const who = by.find((p) => p.id === x.p.invited_by);
    const codes = new Set(x.numbers.map(publicCode));
    return [{
      id: a.id, field: a.field, member: smallOf(b, x), from: fromText(b, x, a.field), to: askText(b, a.field, a).replace(/^[^：]*：/, ""), since: a.created_at, unit: a.unit,
      hints: {
        book: hit ? { id: hit.id, name: hit.name, rank: rankName(b, hit.rank), center: pickName(b, centerOf(hit)) } : null,
        sameNumber: same.filter((s) => s.dist !== x.dist.id && codes.has(publicCode(s))).map(({ id, name }) => ({ id, name })),
        invitedBy: who ? { id: who.id, name: who.name, sameCenter: !!who.unit && who.unit === (x.waiting.center?.unit ?? x.p.unit) } : null,
        platinum: uplineText("platinum", x.uplines.platinum), diamond: uplineText("diamond", x.uplines.diamond), spouse: x.mate?.display ?? null,
      },
    }];
  });
}
const smallOf = (b: Book, x: Person): Review["member"] => ({ id: x.p.id, name: x.p.display, avatar: x.p.avatar, code: x.code?.code ?? null, numbers: x.numbers.map(numberText), center: pickName(b, centerOf(x.p)), rank: rankName(b, x.p.rank_own ?? x.dist.rank), joined: x.p.created_at });
const fromText = (b: Book, x: Person, field: Review["field"]): string | null => (field === "center" ? pickName(b, centerOf(x.p)) : field === "rank" ? rankName(b, x.p.rank_own ?? x.dist.rank) : null);

/** 一次按好幾件（可以先勾好再一起按）：同一個批號，按錯可以整批復原。有人先按過的那幾件跳過，回跳過幾件。 */
export async function decide(c: Ctx, me: Decider, ids: string[], ok: boolean, why: string | null, who: Who): Promise<{ batch: string | null; members: string[]; done: number; skipped: number }> {
  if (!ids.length) return fail(422, "invalid_field", "請先選要審核的");
  const [b, asks] = await Promise.all([placeBook(c), inChunks(ids, 80, (part) => rows<RequestRow>(c.roster, `SELECT id, member_id, field, value, text, state, unit, app, created_at FROM requests WHERE id IN (${marks(part.length)}) AND state = 'waiting'`, ...part))]);
  if (!asks.length) return fail(409, "done", "這幾件已經有人處理過了");
  const people = await loadPeople(c, asks.map((a) => a.member_id));
  const w = new Work(c, ok ? "review.approve" : "review.reject", who);
  // 中心先按：獎銜的審核人、「是不是寰宇夥伴」才會跟著對
  for (const a of asks.sort((p, q) => (p.field === "center" ? 0 : 1) - (q.field === "center" ? 0 : 1))) {
    const x = people.get(a.member_id);
    if (x) decideWork(w, b, x, me, a, ok, why);
  }
  return { ...(await w.save()), done: asks.length, skipped: ids.length - asks.length };
}

export type Decided = { id: string; member: Small; field: string; to: string; ok: boolean | null; by: string | null; at: string; /** 什麼時候送的（看更早的用這個當 before）。 */ asked: string; why: string | null };
/** 按過的紀錄：看得到誰處理的。 */
export async function history(c: Ctx, me: Decider, q: { before?: string; member?: string }): Promise<Decided[]> {
  const s = reviewScope(me);
  if (!s.all && !s.units.length) return fail(403, "forbidden", "你沒有要審核的中心");
  const b = await placeBook(c);
  const cond = [s.all ? "" : `AND r.unit IN (${marks(s.units.length)})`, q.member ? "AND r.member_id = ?" : "", q.before ? "AND r.created_at < ?" : ""].join(" ");
  const list = await rows<{ id: string; member_id: string; name: string; field: "center" | "rank" | "consumer"; value: string | null; text: string | null; state: string; by_name: string | null; created_at: string; decided_at: string | null; why: string | null }>(
    c.roster,
    `SELECT r.id, r.member_id, p.display AS name, r.field, r.value, r.text, r.state, z.display AS by_name, r.created_at, r.decided_at, r.why
     FROM requests r JOIN persons p ON p.id = r.member_id LEFT JOIN persons z ON z.id = r.decided_by WHERE r.state IN ('approved', 'rejected') ${cond} ORDER BY r.created_at DESC LIMIT 100`,
    ...(s.all ? [] : s.units), ...(q.member ? [q.member] : []), ...(q.before ? [q.before] : []),
  );
  return list.map((r) => ({
    id: r.id, member: { id: r.member_id, name: r.name }, field: r.field, to: askText(b, r.field, r), ok: r.state === "approved",
    by: r.by_name ?? (r.why === "invite" ? "和邀請人同中心，自動通過" : r.why === "release" ? "關掉「會員消費者要先審核」，自動通過" : "系統"), at: r.decided_at ?? r.created_at, asked: r.created_at, why: r.why === "invite" || r.why === "release" ? null : r.why,
  }));
}

/** 從來沒有人按過、照舊會員中心的樣子搬過來的人：按「對」就算審過；按「不對」回到還沒通過。沒按之前照舊。 */
export async function legacyList(c: Ctx, after: string): Promise<{ list: Review["member"][]; next: string | null; total: number }> {
  const [ids, total] = await Promise.all([
    rows<{ id: string }>(c.roster, "SELECT id FROM persons WHERE passed_by = 'legacy' AND id > ? AND state = 'ok' AND registered = 1 ORDER BY id LIMIT 101", after),
    rows<{ n: number }>(c.roster, "SELECT COUNT(*) AS n FROM persons WHERE passed_by = 'legacy' AND state = 'ok' AND registered = 1"),
  ]);
  const [b, people] = await Promise.all([placeBook(c), loadPeople(c, ids.slice(0, 100).map((x) => x.id))]);
  return { list: [...people.values()].map((x) => smallOf(b, x)), next: ids.length > 100 ? ids[99]!.id : null, total: total[0]?.n ?? 0 };
}
export async function legacyDecide(c: Ctx, me: Decider, members: string[], ok: boolean, who: Who): Promise<{ batch: string | null; members: string[]; done: number }> {
  const [b, people] = await Promise.all([placeBook(c), loadPeople(c, members.slice(0, 100))]);
  const w = new Work(c, ok ? "review.approve" : "review.reject", who);
  let done = 0;
  for (const x of people.values()) {
    if (x.p.passed_by !== "legacy" || x.p.id === me.id) continue;
    done++;
    if (ok) passCenter(w, b, x, { value: x.p.unit, text: x.p.unit_text }, "review");
    else {
      w.set(x.p.id, "persons", { id: x.p.id }, x.p as never, { passed: 0, passed_by: null });
      w.touch(x.p.id, "education_center");
      w.tell(x.p.id, "review.done", { title: "請再確認一次你的中心", body: `「${pickName(b, centerOf(x.p)) ?? "無"}」沒有通過審核，請打開重新選一次。`, link: "/me/settings/profile", group: `asked:${x.p.id}:no` });
    }
  }
  return { ...(await w.save()), done };
}
