/**
 * App 的伺服器來查會員資料：只給「用過這款 App、而且帳號好好的」人。
 * 舊接法（members/lookup）和對外窗口（outside.ts）用同一份；欄位有沒有登記由呼叫的人先擋好。
 */
import type { Ctx } from "../env.ts";
import { batch, inChunks, marks, rows, st } from "../lib/db.ts";
import { fieldBook } from "../members/fields.ts";
import { publicCode } from "../members/number.ts";
import { loadPeople, type Person } from "../members/person.ts";
import { type Book, hglobalOf, placeBook, rankName } from "../members/place.ts";
import { rankEnglish, shortRank } from "../members/rank-names.ts";
import { identityOf, isAmway, nickOf, numberOf, plainValue } from "./me.ts";

/** 電話、生日、信箱：看了要留紀錄。 */
export const SECRET: readonly string[] = ["phone", "birthday", "contact_email"];
/** 不是欄位表裡的、但查得到的。 */
export const EXTRA: readonly string[] = ["avatar", "member_number", "public_code", "display_name", "hglobal", "identity"];

export const usersOf = async (c: Ctx, app: string, ids: string[]): Promise<string[]> =>
  (await inChunks(ids, 90, (part) => rows<{ id: string }>(c.roster, `SELECT p.id FROM app_members m JOIN persons p ON p.id = m.member_id WHERE m.app = ? AND m.member_id IN (${marks(part.length)}) AND p.state = 'ok' AND p.registered = 1`, app, ...part))).map((r) => r.id);

export type Looked = { member_id: string; fields: Record<string, unknown> };
export async function fieldsOf(c: Ctx, app: string, ids: string[], fields: string[], why: string): Promise<Looked[]> {
  const secret = fields.filter((k) => SECRET.includes(k));
  const users = await usersOf(c, app, ids);
  const [f, people, b] = await Promise.all([fieldBook(c), loadPeople(c, users, { secret: secret.length > 0 }), placeBook(c)]);
  // 看了誰的電話、生日、信箱要留紀錄（只記是誰，不記內容）
  if (secret.length && users.length) c.after(batch(c.vault, [st("INSERT INTO access_log (member_id, app, what, why, at) SELECT value, ?, ?, ?, ? FROM json_each(?)", app, secret.join(","), why, c.at, JSON.stringify(users))]));
  const one = (p: Person): Looked => {
    const n = numberOf(p);
    const code = n.own || n.auto ? publicCode(n.list[0]!) : null;
    const more: Record<string, unknown> = { avatar: p.p.avatar, member_number: code, public_code: code && (p.code?.code ?? code), display_name: nickOf(p), hglobal: hglobalOf(b, p.p), identity: p.p.identity, passed: p.p.passed === 1 };
    const get = (k: string): unknown => (Object.hasOwn(more, k) ? more[k] : isAmway(k) && identityOf(p) === "non_amway" ? null : plainValue(f.map.get(k)!, p, b));
    return { member_id: p.p.id, fields: Object.fromEntries(fields.map((k) => [k, get(k)])), ...(fields.includes("member_number") || fields.includes("public_code") ? { auto: n.auto } : {}), ...(fields.includes("rank") ? rankWords(p, b) : {}) };
  };
  return ids.flatMap((m) => (people.has(m) ? [one(people.get(m)!)] : []));
}
/** 獎銜的三種寫法。獎章圖沒有一款 App 在用，不給。 */
function rankWords(p: Person, b: Book) {
  const code = identityOf(p) === "non_amway" ? null : (p.p.rank_own ?? p.dist.rank);
  const label = rankName(b, code);
  return { rank_label: label, rank_label_short: label && shortRank(label), rank_label_en: code && rankEnglish(code) };
}
