/** 打字提示的詞庫：已經有的寫法優先（全形半形、大小寫不同算同一個），每存一次用過次數加一。 */
import type { Ctx } from "../env.ts";
import { inChunks, rows, type Stmt, st } from "../lib/db.ts";

export const POOLS = { occupation: "行業類別", job_title: "職業/職稱", organization: "公司／單位", interests: "興趣與專長", school: "學校", dept: "科系", app_referral_friend: "哪一位朋友介紹", app_referral_line_group: "哪一個Line群組" } as const;
export type Pool = keyof typeof POOLS;
export const isPool = (v: unknown): v is Pool => typeof v === "string" && Object.hasOwn(POOLS, v);
/** 照後台排的順序，不照用過幾次。 */
export const ORDERED_POOLS: Pool[] = ["occupation"];

/** 詞的比對寫法：全形變半形、連續空白變一個、小寫（詞裡的空白有意思，所以不去掉）。 */
export const termNorm = (s: string): string => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export type Use = { pool: string; text: string };
const at = (pool: string, norm: string): string => `${pool}\n${norm}`;

export type Terms = { write: (pool: string, text: string) => string; known: (pool: string, text: string) => boolean };
/** 這幾個詞在詞庫裡的寫法；沒有的照他打的。known＝詞庫裡有沒有（只能從清單選的欄位要擋下沒有的）。 */
export async function knownTerms(c: Ctx, list: Use[]): Promise<Terms> {
  const found = await inChunks(list, 45, (part) =>
    rows<{ pool: string; norm: string; term: string }>(c.roster, `SELECT pool, norm, term FROM terms WHERE (pool, norm) IN (VALUES ${part.map(() => "(?, ?)").join(", ")})`, ...part.flatMap((x) => [x.pool, termNorm(x.text)])),
  );
  const map = new Map(found.map((x) => [at(x.pool, x.norm), x.term]));
  return { write: (pool, text) => map.get(at(pool, termNorm(text))) ?? text, known: (pool, text) => map.has(at(pool, termNorm(text))) };
}
/** 記下用過（超過 100 個字的不收）。 */
export const usedTerms = (c: Ctx, list: Use[]): Stmt[] =>
  list.length
    ? [
        st(
          `INSERT INTO terms (pool, norm, term, uses, created_at, updated_at) SELECT json_extract(x.value, '$[0]'), json_extract(x.value, '$[1]'), json_extract(x.value, '$[2]'), 1, ?, ? FROM json_each(?) x WHERE length(json_extract(x.value, '$[2]')) <= 100
           ON CONFLICT (pool, norm) DO UPDATE SET uses = uses + 1, updated_at = excluded.updated_at`,
          c.at, c.at, JSON.stringify(list.map((x) => [x.pool, termNorm(x.text), x.text])),
        ),
      ]
    : [];

/** 打字時的建議：打的字出現在詞裡就算；沒打字就給最常用的（行業類別照排好的順序）。 */
export async function suggestTerms(c: Ctx, pool: Pool, text: string, limit = 20): Promise<string[]> {
  const q = termNorm(text).slice(0, 50);
  // 這一份是人名：打了兩個字以上才提示，不把別人的名字整排列給剛註冊的人看
  if (pool === "app_referral_friend" && q.length < 2) return [];
  const order = ORDERED_POOLS.includes(pool) ? "pos, uses DESC, term" : "uses DESC, term";
  const n = Math.min(500, Math.max(1, limit));
  const list = await rows<{ term: string }>(c.roster, `SELECT term FROM terms WHERE pool = ?${q ? " AND instr(norm, ?) > 0" : ""} ORDER BY ${order} LIMIT ?`, pool, ...(q ? [q] : []), n);
  return list.map((x) => x.term);
}
