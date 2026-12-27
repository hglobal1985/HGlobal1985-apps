/** 像同一個人的兩個帳號：系統只列出來，由杜杜龍決定要不要合起來；說過「不是同一個人」的不再列。 */
import { type Dup, type DupSide as Side, SAME_NUMBER } from "../../../../packages/shared/src/id-api.ts";
import { emailNorm } from "../auth/identity.ts";
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { batch, inChunks, marks, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { peekCodes } from "./codes.ts";
import { codeInput } from "./couples.ts";
import { isNoName, noNameMark } from "./names.ts";
import { publicCode } from "./number.ts";
import { loadPeople, type Person } from "./person.ts";
import { type Book, centerOf, pickName, placeBook, rankName } from "./place.ts";
import { numberText } from "./view.ts";

export type Why = "name" | "legal" | "number" | "contact";
export const WHY_LABEL: Record<Why, string> = { name: "名字一樣", legal: "本名一樣", number: SAME_NUMBER, contact: "登入的信箱一樣" };
/** 記一對（編號小的在前）。已經決定過的不動。 */
export const pairWork = (c: Ctx, x: string, y: string, why: Why): Stmt => st("INSERT INTO dup_pairs (a, b, why, state, at) VALUES (?, ?, ?, 'waiting', ?) ON CONFLICT (a, b) DO NOTHING", ...(x < y ? [x, y] : [y, x]), why, c.at);
export const dupPair = (c: Ctx, x: string, y: string, why: Why): Promise<unknown> => batch(c.roster, [pairWork(c, x, y, why)]);

/** 剛註冊、剛改名字或編號的人：找找看有沒有像同一個人的（夫妻不算；同名超過 20 位的不列，那是菜市場名）。 */
export async function findDups(c: Ctx, member: string): Promise<number> {
  const [names, numbers, mails] = await Promise.all([
    rows<{ id: string; registered: number }>(
      c.roster,
      `SELECT DISTINCT p.id, p.registered FROM persons me JOIN person_names n ON n.member_id = me.id AND n.kind IN ('legal', 'alias', 'name') AND NOT (me.registered = 1 AND n.kind = 'name')
       JOIN person_names o ON o.norm = n.norm AND o.member_id <> me.id AND o.kind IN ('legal', 'alias', 'name') JOIN persons p ON p.id = o.member_id AND p.state = 'ok' AND p.dist <> me.dist AND NOT (p.registered = 1 AND o.kind = 'name')
       WHERE me.id = ? LIMIT 21`,
      member,
    ),
    rows<{ id: string }>(c.roster, "SELECT DISTINCT p.id FROM persons me JOIN dist_numbers n ON n.dist = me.dist JOIN dist_numbers o ON o.number = n.number AND o.country = n.country AND o.dist <> n.dist JOIN persons p ON p.dist = o.dist AND p.state = 'ok' WHERE me.id = ? LIMIT 20", member),
    rows<{ email: string }>(c.vault, "SELECT email FROM identities WHERE member_id = ? AND email IS NOT NULL AND email_relay = 0", member),
  ]);
  const same = await inChunks([...new Set(mails.flatMap((x) => emailNorm(x.email) ?? []))], 50, (part) => rows<{ member_id: string }>(c.vault, `SELECT DISTINCT member_id FROM identities WHERE lower(email) IN (${marks(part.length)}) AND email IS NOT NULL AND email_relay = 0 AND member_id <> ? LIMIT 20`, ...part, member));
  const found = new Map<string, Why>();
  for (const x of same) found.set(x.member_id, "contact");
  if (names.length <= 20) for (const x of names) found.set(x.id, x.registered ? "legal" : "name");
  for (const x of numbers) found.set(x.id, "number");
  await batch(c.roster, [...found].map(([id, why]) => pairWork(c, member, id, why)));
  return found.size;
}

const side = (b: Book, x: Person): Side => ({ id: x.p.id, name: x.p.display, ...noNameMark(isNoName(x.p)), avatar: x.p.avatar, code: x.code?.code ?? null, registered: x.p.registered === 1, center: pickName(b, centerOf(x.p)), rank: rankName(b, x.p.rank_own ?? x.dist.rank), numbers: x.numbers.map(numberText), joined: x.p.created_at });
export async function dupList(c: Ctx): Promise<Dup[]> {
  const list = await rows<{ a: string; b: string; why: Why; at: string }>(c.roster, "SELECT a, b, why, at FROM dup_pairs WHERE state = 'waiting' ORDER BY at DESC LIMIT 200");
  const [b, people] = await Promise.all([placeBook(c), loadPeople(c, list.flatMap((x) => [x.a, x.b]))]);
  const found = await Promise.all(list.map(async (x): Promise<Dup | null> => {
    const [p, q] = [people.get(x.a), people.get(x.b)];
    // 後來停用、刪除、綁成夫妻的就不用看了
    if (!p || !q || p.p.state !== "ok" || q.p.state !== "ok" || p.dist.id === q.dist.id) return null;
    // 編號一樣的：先算好綁成夫妻以後誰是 -1、誰是 -2，卡片上看得到
    const same = x.why === "number" ? p.numbers.find((n) => q.numbers.some((m) => publicCode(m) === publicCode(n))) : undefined;
    const codes = same && !p.mate && !q.mate ? await peekCodes(c, { ...codeInput([same], [p, q]), one: null }) : null;
    const [one, two] = [codes?.get(p.p.id), codes?.get(q.p.id)];
    return { a: side(b, p), b: side(b, q), why: WHY_LABEL[x.why] ?? x.why, at: x.at, ...(one && two ? { codes: { a: one, b: two } } : {}) };
  }));
  return found.filter((x) => x !== null);
}
/** 「不是同一個人」：永久記住。 */
export async function dupDecide(c: Ctx, x: string, y: string, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const [a, b] = x < y ? [x, y] : [y, x];
  const now = (await row<{ state: string; at: string; by_id: string | null }>(c.roster, "SELECT state, at, by_id FROM dup_pairs WHERE a = ? AND b = ?", a, b)) ?? fail(404, "not_found", "找不到這一對");
  const w = new Work(c, "dup.different", who);
  w.set(null, "dup_pairs", { a, b }, now, { state: "different", at: c.at, by_id: who.by });
  return w.save();
}
