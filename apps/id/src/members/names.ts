/** 名字的每一種寫法、搜尋用的拆字、上手自動接上。改名字、換代碼、綁夫妻以後，都從這裡重做一次。 */
import { NEW_NAME } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { NameMatch } from "../../../../packages/shared/src/id-api.ts";
import type { Ctx } from "../env.ts";
import { inChunks, marks, rows, type Stmt, st } from "../lib/db.ts";

/** 「林示範」→ 林示範、示範、範：打後面幾個字也找得到人。 */
export function suffixes(text: string): string[] {
  const n = [...norm(text)];
  return [...new Set(n.map((_, i) => n.slice(i).join("")))];
}

export type NameKind = "name" | "legal" | "alias" | "old" | "couple";
/** 還沒填本名的會員：畫面上暫時顯示登入帳號的名稱，那不是真名。 */
export const isNoName = (p: { registered: number; legal_name: string | null }): boolean => p.registered === 1 && !p.legal_name?.trim();
/** 同一件事寫成查詢；t＝persons 的代號。 */
export const noNameSql = (t: string): string => `(${t}.registered = 1 AND trim(COALESCE(${t}.legal_name, '')) = '')`;
/** 給畫面的記號：有才放。 */
export const noNameMark = (yes: unknown): { noName?: true } => (yes ? { noName: true } : {});
/** 登入帳號的名稱不拿來認人（比對、接上手只用本名）；人名簿的人，name 就是他的名字。 */
const VISIBLE = "NOT (p.registered = 1 AND n.kind = 'name')";

/** 記一種寫法（已經有就換成新的原文）。 */
export const nameWork = (member: string, kind: NameKind, name: string): Stmt =>
  st("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, ?) ON CONFLICT (norm, member_id, kind) DO UPDATE SET name = excluded.name", norm(name), member, name, kind);

export type NameState = { id: string; name: string; legal_name: string | null };
/** 名字換了以後重做：兩種寫法、搜尋拆字、用這個名字填的上手。要排在改 persons 那一句後面。 */
export function namesWork(p: NameState): Stmt[] {
  return [
    st("DELETE FROM person_names WHERE member_id = ? AND kind IN ('name', 'legal')", p.id),
    nameWork(p.id, "name", p.name),
    ...(p.legal_name ? [nameWork(p.id, "legal", p.legal_name)] : []),
    ...partsWork(p.id),
    linkUplines(p.id),
  ];
}
/** 夫妻寫在一起的名字（甲&乙）；解除就拿掉。兩個人各記一份。 */
export const coupleWork = (member: string, label: string | null): Stmt[] => [st("DELETE FROM person_names WHERE member_id = ? AND kind = 'couple'", member), ...(label ? [nameWork(member, "couple", label)] : [])];

/**
 * 重做一個人的搜尋拆字：大家看得到的名字（沒填本名的是登入帳號的名稱）、其他寫法，加上現在的公開代碼（含去掉國碼的）。
 * 直接從資料庫裡的寫法算，不靠手上的值，復原以後再做一次也是對的。以前的名字、系統配的號碼不放；
 * 「甲&乙」也不放（不然找甲，乙也會跑出來），自己取的夫妻簡稱才放。
 */
const LABELLED = "(n.kind <> 'couple' OR EXISTS (SELECT 1 FROM dists d WHERE d.id = p.dist AND d.label IS NOT NULL))";
export function partsWork(member: string): Stmt[] {
  return [
    st("DELETE FROM person_parts WHERE member_id = ?", member),
    st(
      `INSERT OR IGNORE INTO person_parts (part, member_id)
       WITH RECURSIVE s(part) AS (
         SELECT n.norm FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.member_id = ? AND n.kind <> 'old' AND (${VISIBLE} OR (${noNameSql("p")} AND p.display <> '${NEW_NAME}')) AND ${LABELLED}
         UNION SELECT substr(part, 2) FROM s WHERE length(part) > 1)
       SELECT part, ? FROM s WHERE part <> ''
       UNION SELECT lower(code), member_id FROM person_codes WHERE member_id = ? AND now = 1 AND kind <> 'auto'
       UNION SELECT lower(substr(code, 3)), member_id FROM person_codes WHERE member_id = ? AND now = 1 AND kind <> 'auto'`,
      member, member, member, member,
    ),
  ];
}
/**
 * 別人填上手時打的名字，剛好是這個人（而且只有他這樣叫）：接上。
 * 還沒有人按過「對」，所以狀態仍然是文字；按過「不對」的不再猜。
 */
export const linkUplines = (member: string): Stmt =>
  st(
    `UPDATE uplines SET target_id = ? WHERE state = 'text' AND target_id IS NULL AND member_id <> ?
       AND norm IN (SELECT n.norm FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.member_id = ? AND ${VISIBLE})
       AND NOT EXISTS (SELECT 1 FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.norm = uplines.norm AND p.state = 'ok' AND ${VISIBLE} AND p.dist <> (SELECT dist FROM persons WHERE id = ?))
       AND NOT EXISTS (SELECT 1 FROM name_links l WHERE l.norm = uplines.norm AND l.state = 'no' AND l.suggest_id = ?)`,
    member, member, member, member, member,
  );
/** 一批名字各是誰（App 用）。寫法一樣而且只有一位才給編號；不只一位的只說有沒有人已經綁夫妻。找不到的不列。members＝只看已經註冊的會員。 */
export async function namesMatch(c: Ctx, names: string[], members = false): Promise<{ list: NameMatch[] }> {
  const asked = new Map(names.map((n) => [norm(n), n]).filter(([k]) => k) as [string, string][]);
  const found = await inChunks([...asked.keys()], 90, (part) => rows<{ norm: string; id: string; dist: string; registered: number }>(c.roster, FIND_NAMES(marks(part.length)), ...part));
  const bound = new Set((await inChunks([...new Set(found.map((x) => x.dist))], 90, (part) => rows<{ id: string }>(c.roster, `SELECT id FROM dists WHERE id IN (${marks(part.length)}) AND bound_at IS NOT NULL`, ...part))).map((x) => x.id));
  return {
    list: [...asked].flatMap(([k, name]): NameMatch[] => {
      const mine = found.filter((x) => x.norm === k && (!members || x.registered === 1));
      const [one, ...more] = mine;
      return one ? [{ name, id: more.length ? null : one.id, registered: one.registered === 1, coupled: mine.some((x) => bound.has(x.dist)) }] : [];
    }),
  };
}
/** 用名字找人：大家看得到的每一種寫法都算。回每個寫法對到的人（夫妻兩位都會在）。CROSS JOIN＝先用名字找再看人，不可以先看過全部會員。 */
export const FIND_NAMES = (marks: string): string =>
  `SELECT n.norm, p.id, p.dist, p.display, p.registered FROM person_names n CROSS JOIN persons p ON p.id = n.member_id WHERE n.norm IN (${marks}) AND p.state = 'ok' AND ${VISIBLE} GROUP BY n.norm, p.id ORDER BY p.registered DESC, p.id`;
