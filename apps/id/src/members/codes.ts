/**
 * 公開代碼（個人頁網址，也是通行證的條碼）。規則：
 * - 一個人自己的編號：TW123（number，現在用）。沒有填編號：系統配的（auto，打得開頁面，但畫面上不顯示這串數字）。
 * - 夫妻共用一個編號：每人各有固定的一個，TW123-1、TW123-2（會員編號小的是 -1）；不帶尾巴的 TW123 留著（now=0），打開時列出兩位。
 * - 夫妻自己可以換誰是 -1（dists.code_first，杜杜龍 2026-12-27），另一位自動變 -2。換過的，-1、-2 後面接的東西（清單、檔案）兩位都找，舊網址才打得開。
 * - 換掉的、解除以後的都留著（old）：分享出去的網址、印出來的條碼永遠打得開；除了上面那一種，永遠是同一個人。
 */
import type { Ctx } from "../env.ts";
import { marks, rows, type Stmt, st } from "../lib/db.ts";
import { autoCodeWork, type NumberEntry, publicCode } from "./number.ts";
import { partsWork } from "./names.ts";

export type CodeRow = { code: string; member_id: string; kind: "auto" | "number" | "old"; now: number };
/** 一筆直銷權：第一組編號（沒有是 null）、裡面已經註冊的人（照會員編號排）。 */
export type CodeInput = { first: NumberEntry | null; members: string[]; country: string; /** 夫妻指定誰是 -1。 */ one?: string | null };

/** 每個人應該用哪一個代碼；null＝用系統配的。算不出來（別人正在用）就維持現在的。 */
export function planCodes(x: CodeInput, have: CodeRow[]): { member: string; code: string | null }[] {
  const owner = new Map(have.map((r) => [r.code, r.member_id]));
  const base = x.first ? publicCode(x.first) : null;
  if (!base) return x.members.map((member) => ({ member, code: null }));
  // 這個編號是不相干的人的：不搶，後台會列出來請人看
  const free = (code: string, member: string) => !owner.has(code) || owner.get(code) === member;
  if (x.members.length < 2) {
    const member = x.members[0];
    if (!member) return [];
    // 以前是夫妻、編號留在自己這裡：不帶尾巴的那一列就算登記在對方名下，也回到現在的主人
    return free(base, member) || have.some((r) => r.code.startsWith(`${base}-`) && r.member_id === member) ? [{ member, code: base }] : [];
  }
  const taken = new Set(have.filter((r) => r.code.startsWith(`${base}-`)).map((r) => r.code));
  const mine = (member: string) => have.find((r) => r.member_id === member && r.code.startsWith(`${base}-`))?.code;
  const next = () => {
    for (let i = 1; i < 10; i++) if (!taken.has(`${base}-${i}`)) return taken.add(`${base}-${i}`), `${base}-${i}`;
    return null;
  };
  const plan = x.members.flatMap((member) => {
    const code = mine(member) ?? next();
    return code ? [{ member, code }] : [];
  });
  // 指定了誰排前面：兩個人手上的那兩個代碼對調（以前的配偶還拿著的不動）
  const other = plan.find((p) => p.member !== x.one);
  if (plan.length !== 2 || !other || !plan.some((p) => p.member === x.one)) return plan;
  const [low, high] = plan.map((p) => p.code!).sort() as [string, string];
  return plan.map((p) => ({ member: p.member, code: p.member === x.one ? low : high }));
}

const HAVE = "SELECT code, member_id, kind, now FROM person_codes WHERE";
const tailsOf = (base: string): string[] => (base ? [base, ...Array.from({ length: 9 }, (_, i) => `${base}-${i + 1}`)] : []);
const holding = (c: Ctx, x: CodeInput, tails: string[]): Promise<CodeRow[]> =>
  rows<CodeRow>(c.roster, `${HAVE} member_id IN (${marks(x.members.length)})${tails.length ? ` UNION ${HAVE} code IN (${marks(tails.length)})` : ""}`, ...x.members, ...tails);
/** 先看看會給什麼代碼，不寫進去。 */
export const peekCodes = async (c: Ctx, x: CodeInput): Promise<Map<string, string | null>> =>
  new Map(planCodes(x, await holding(c, x, tailsOf(x.first ? publicCode(x.first) : ""))).map((p) => [p.member, p.code]));

/** 重算這一筆直銷權裡每個人的代碼。要排在改編號、改夫妻那幾句後面。 */
export async function codesWork(c: Ctx, list: CodeInput[]): Promise<Stmt[]> {
  const out: Stmt[] = [];
  for (const x of list) {
    if (!x.members.length) continue;
    const base = x.first ? publicCode(x.first) : "";
    const have = await holding(c, x, tailsOf(base));
    const plan = planCodes(x, have);
    if (base && x.members.length > 1) out.push(st("INSERT OR IGNORE INTO person_codes (code, member_id, kind, now, created_at) VALUES (?, ?, 'number', 0, ?)", base, x.members[0]!, c.at));
    for (const p of plan) out.push(...takeCode(c, p.member, p.code, x.country));
    for (const m of x.members) out.push(...partsWork(m));
  }
  return out;
}
/** 換成這個代碼；舊的留著、標成以前用過。 */
function takeCode(c: Ctx, member: string, code: string | null, country: string): Stmt[] {
  const retire = (keep: string, ...args: string[]) => st(`UPDATE person_codes SET now = 0, kind = CASE kind WHEN 'number' THEN 'old' ELSE kind END WHERE member_id = ? AND now = 1 AND ${keep}`, member, ...args);
  if (!code) {
    return [
      retire("kind <> 'auto'"),
      st("UPDATE person_codes SET now = 1 WHERE code = (SELECT code FROM person_codes WHERE member_id = ? AND kind = 'auto' ORDER BY created_at, code LIMIT 1) AND NOT EXISTS (SELECT 1 FROM person_codes WHERE member_id = ? AND now = 1)", member, member),
      autoCodeWork(c, member, country),
    ];
  }
  return [
    retire("code <> ?", code),
    st("INSERT INTO person_codes (code, member_id, kind, now, created_at) VALUES (?, ?, 'number', 1, ?) ON CONFLICT (code) DO UPDATE SET member_id = excluded.member_id, kind = 'number', now = 1", code, member, c.at),
  ];
}
