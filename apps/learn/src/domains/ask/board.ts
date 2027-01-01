/** 問 AI 的那一塊：能不能問、今天還剩幾次、問過什麼。 */
import { type AiLeft, type AskBoard, type AskCite, type AskHow, type AskRow, type Card, SOON, howSay, uniq, withHour } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, rows } from "../../kernel/db.ts";
import { restOf } from "../ai/ask.ts";
import { keyOf, leftOf, type User } from "../ai/uses.ts";
import { lessonPath } from "../social/talk.ts";
import { shelf, slotOf, wordOf } from "./bank.ts";
import { bagFor, sampleOf } from "./qs.ts";
import type { Mark } from "./read.ts";
import { tapsLeft } from "./taps.ts";
import { type Target, targetOf } from "./target.ts";

export type Row = {
  id: string; kind: string; target_id: string; member_id: string; follows: string | null; question: string; state: AskRow["state"]; answer: string; cites_json: string; uses_json: string; more: string; why: string; at: string; done_at: string | null;
  /** 用問答庫的哪一份；次數怎麼算的（空白＝以前問的）。 */
  bank_id: string | null; how: AskHow;
};
const PAGE = 20;
/** 還沒開始聊時，先放幾題當例子。 */
const SHOW = 5;
/** 超過這麼久還沒回答完＝中斷了（正式的收尾在 index.ts 的排程）。 */
export const STUCK_MS = 3 * 60_000;
export const CUT = "回答到一半中斷了，沒有扣次數";
export const userOf = (c: Ctx): User => ({ card: c.viewer, guest: c.guest });

/** 不能問的原因；空白＝可以問。rest＝AI 現在在休息的原因。done＝次數用完要說的話。 */
export function whyNot(t: Pick<Target, "off" | "lock" | "lessons" | "more" | "kind">, left: AiLeft, rest: string, done = ""): string {
  if (t.off) return "他沒有開放大家問";
  if (t.lock) return t.lock;
  if (!t.lessons.length) return t.more ? `可以看${t.kind === "person" ? "他的分享" : "這門課"}以後，就可以問` : SOON;
  if (left.unsure || left.max === null) return rest;
  if (left.max < 1) return left.use === "askPerson" || left.use === "askCourse" ? "你現在的獎銜還不能問 AI" : "你現在的獎銜還不能用";
  if ((left.left ?? 0) < 1) return done || `今天的 ${left.max} 次用完了，明天就會恢復`;
  return rest;
}
type BankMark = { id: string; add_text: string; vote: number | null };
/** 一題 → 給畫面的樣子。出處指到的教材已經拿掉、沒有上架的，那一個出處不列；他還不能播的照樣列，寫原因（那一句話給不給看照後台）。 */
export async function rowsOf(c: Ctx, t: Target, list: readonly Row[], left?: AiLeft): Promise<AskRow[]> {
  const key = keyOf(userOf(c));
  const [rules, banks, kept] = await Promise.all([
    c.settings("ask"),
    banksOf(c, list, key),
    c.viewer && list.length ? rows<{ ask_id: string }>(c.db, "SELECT ask_id FROM ask_keeps WHERE member_id = ? AND ask_id IN (SELECT value FROM json_each(?))", key, JSON.stringify(list.map((r) => r.id))) : [],
  ]);
  const keeps = new Set(kept.map((x) => x.ask_id));
  // 還剩幾次只寫在最新的那一題：舊的那幾題寫了就不對。
  const last = list.find((r) => r.member_id === key && r.state === "done")?.id;
  // 名字查不到就先不寫名字：AI 已經回答了，不可以因為這個讓前台再問一次（又多用一次次數）。
  const cards = await c.roster.cards(uniq(list.map((r) => r.member_id).filter((id) => !id.startsWith("guest:")))).catch(() => new Map<string, Card>());
  return list.map((r): AskRow => {
    const who = cards.get(r.member_id);
    const mine = r.member_id === key;
    const stuck = r.state === "work" && c.ms - Date.parse(r.at) > STUCK_MS;
    return {
      id: r.id, question: r.question, at: r.at, who: { id: who?.id ?? null, name: who?.name ?? (r.member_id.startsWith("guest:") ? "訪客" : "寰宇會員"), avatar: who?.avatar ?? null }, mine, drop: !!c.viewer && (mine || t.own),
      follows: r.follows, state: stuck ? "failed" : r.state, why: stuck ? CUT : r.why, answer: r.answer, more: r.more, fixed: r.how === "fixed", kept: keeps.has(r.id), bank: banks.get(r.bank_id ?? "") ?? null,
      note: mine && r.state === "done" ? howSay(r.how, rules.says, r.id === last && left && !left.unsure && rules.showLeft ? left.left : undefined) : "",
      cites: parse<Mark[]>(r.cites_json, []).flatMap((m): AskCite[] => {
        const at = t.cite(m.lesson);
        const l = at?.l;
        return l ? [{ gate: at.gate || null, lesson: l.id, title: l.title, path: lessonPath(l), course: l.course.id, series: l.course.title, sec: m.sec, start: l.start ?? 0, doc: m.doc, text: at.gate && !rules.quoteLocked ? "" : m.text }] : [];
      }),
    };
  });
}
async function banksOf(c: Ctx, list: readonly Row[], key: string): Promise<Map<string, NonNullable<AskRow["bank"]>>> {
  const ids = uniq(list.map((r) => r.bank_id).filter((x): x is string => !!x));
  if (!ids.length) return new Map();
  const got = await rows<BankMark>(c.db, "SELECT b.id, b.add_text, v.good AS vote FROM ask_bank b LEFT JOIN ask_votes v ON v.bank_id = b.id AND v.member_id = ?1 WHERE b.id IN (SELECT value FROM json_each(?2))", key, JSON.stringify(ids));
  return new Map(got.map((x) => [x.id, { id: x.id, vote: x.vote === null ? null : !!x.vote, add: x.add_text }]));
}
/** GET /ask/:kind/:id?after=&mine=1。只給自己問過的；上台者本人和超級管理員不加 mine=1 才看得到大家的（杜杜龍 2026-12-28）。 */
export async function askBoard(c: Ctx, t?: Target): Promise<AskBoard> {
  const on = t ?? (await targetOf(c));
  const user = userOf(c);
  const key = keyOf(user);
  const after = c.q("after") ?? "";
  // 別人問的一題都不給：在伺服器就擋掉，不是畫面藏起來。
  const mine = c.q("mine") === "1" || !on.sees;
  const [list, [left], rest, bag, ai, rules] = await Promise.all([
    mine
      ? rows<Row>(c.db, `SELECT * FROM asks INDEXED BY asks_by WHERE member_id = ?1 AND at < ?2 AND kind = ?3 AND target_id IN (SELECT value FROM json_each(?4)) ORDER BY at DESC LIMIT ${PAGE + 1}`, key, after || "9", on.kind, JSON.stringify(on.ids))
      : rows<Row>(
        // 幾乎都只有一個編號：直接用等於，照索引的順序讀到 20 筆就停。
        c.db, `SELECT * FROM asks WHERE kind = ?1 AND target_id ${on.ids.length === 1 ? "= ?2" : "IN (SELECT value FROM json_each(?2))"} AND (state = 'done' OR member_id = ?3) AND (how NOT IN ('hit', 'mine', 'old', 'paid', 'fixed') OR member_id = ?3) AND (bank_id IS NULL OR member_id = ?3 OR EXISTS (SELECT 1 FROM ask_bank b WHERE b.id = asks.bank_id)) AND at < ?4 ORDER BY at DESC LIMIT ${PAGE + 1}`,
        on.kind, on.ids.length === 1 ? on.ids[0] : JSON.stringify(on.ids), key, after || "9",
      ),
    leftOf(c, user, [on.use]),
    restOf(c, "ask"),
    // 看更早的那幾頁不用再給一次。
    after ? { groups: [], list: [] } : bagFor(c, on, key),
    c.settings("ai"),
    c.settings("ask"),
  ]);
  // 獎銜還不能問的，送了也用不到：不數給他看。
  const taps = !after && left!.max !== 0 ? await tapsLeft(c) : 0;
  const all = bag.list.map((x) => x.q);
  const starts = sampleOf(bag, SHOW);
  const no = !rules.on ? rules.offWhy : !c.viewer && !left!.max && !on.barred ? "登入以後就可以問" : whyNot(on, left!, rest, withHour(rules.says.done, rules.hour));
  const { ready, some } = on.lessons.length && !on.off ? await shelf(c, await slotOf(c, on, rules), all, rules) : { ready: new Set<string>(), some: false };
  // 次數用完、AI 在休息：有存好答案的照樣拿得到，所以還是可以送出。
  const soft = no && some && rules.on && rules.spentOk && !rules.chargeHit && !on.lock && !left!.unsure && (left!.max === null || left!.max > 0) ? no : "";
  const why = soft ? "" : no;
  const free = rules.showFree && !rules.chargeHit ? all.filter((q) => ready.has(wordOf(q))) : [];
  // 上台者看大家的：只有用到草稿、封存、私密連結的那幾題不列。
  const shown = list.slice(0, PAGE).filter((r) => r.member_id === key || parse<string[]>(r.uses_json, []).every((id) => !!on.cite(id)));
  return {
    open: !why, why, soft, free, tools: { addon: rules.addon, course: rules.course, listen: rules.listen, keep: rules.keep, vote: rules.vote }, shake: { hard: rules.shakeHard, sec: rules.shakeSec }, volume: { song: rules.songVol, sfx: rules.sfxVol }, eggs: rules.eggs, ranks: rules.tapRank, taps: { per: rules.tapPer, gap: rules.tapGap, boom: rules.tapBoom, give: rules.tapGive, rest: taps }, face: on.face, reads: on.lessons.length, more: on.more, left: left!, notice: ai.askNotice, starts, ...(on.kind === "person" && !after ? { bag } : {}),
    own: on.own, off: on.off, ...(on.sees ? { sees: true as const } : {}), ...(on.barred ? { barred: on.barred } : {}), items: await rowsOf(c, on, shown, after ? undefined : left!), next: list.length > PAGE ? list[PAGE - 1]!.at : null,
  };
}
