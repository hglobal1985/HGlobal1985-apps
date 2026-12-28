/** 名片：一句話把一批人的名字、獎銜、中心、職務、配偶一起查出來，整理成每款 App 共用的格式。 */
import type { Card, Role } from "../../../../packages/shared/src/member.ts";
import { noNameMark, noNameSql } from "../members/names.ts";
import { type Ladder, badgeOf } from "./ladder.ts";

export type CardRow = {
  id: string; registered: number; state: Card["state"]; name: string; no_name: number; avatar: string | null; own: number; kind: Card["kind"]; identity: string | null;
  system_text: string | null; system_name: string | null; unit: string | null; unit_name: string | null;
  titles_json: string; founder: number; since: string | null; joined: string | null; ver: number;
  rank: string | null; rank_name: string | null; rank_level: number | null;
  code: string | null; spouse: string | null; roles_json: string;
};

/** 會員消費者、訪客（無安麗會員）沒有中心和獎銜：資料留著（換回來就會再出現），但名片上不顯示。 */
export const HAS_RANK = "(p.registered = 0 OR COALESCE(p.identity, 'business') = 'business')";
/** 總編輯只在他自己現在的中心算數：換了中心（或不再是事業經營者）就不算。x＝職務那張表、p＝人。 */
export const chiefHere = (x: string): string => `(${x}.role <> 'chief' OR (${x}.unit = p.unit AND ${HAS_RANK}))`;
/**
 * 獎銜存在直銷權（dists）那一筆，夫妻天生一樣；「各自維持」的人才有自己的 rank_own。
 * 名字一律用 display（本名；還沒填的是登入帳號的名稱，另外給 noName）；電話、生日、信箱都不在這一句裡，也不可以加進來。
 */
export const CARD_COLUMNS = `p.id, p.registered, p.state, p.display AS name, ${noNameSql("p")} AS no_name, p.avatar, (p.avatar IS NOT NULL AND p.avatar_from = 'upload') AS own, p.kind, p.identity, p.system_text, su.name AS system_name, p.unit, u.name AS unit_name,
  p.titles_json, p.founder, p.since, p.created_at AS joined, p.ver, r.code AS rank, r.name AS rank_name, r.level AS rank_level,
  (SELECT c.code FROM person_codes c WHERE c.member_id = p.id AND c.now = 1 LIMIT 1) AS code,
  (SELECT s.id FROM persons s WHERE s.dist = p.dist AND s.id <> p.id AND s.state = 'ok' LIMIT 1) AS spouse,
  (SELECT json_group_array(json_object('role', x.role, 'unit', NULLIF(x.unit, ''))) FROM roles x WHERE x.member_id = p.id AND ${chiefHere("x")}) AS roles_json`;
export const CARD_FROM = `persons p LEFT JOIN dists d ON d.id = p.dist LEFT JOIN ranks r ON r.code = COALESCE(p.rank_own, d.rank) AND ${HAS_RANK}
  LEFT JOIN units u ON u.id = p.unit AND ${HAS_RANK} LEFT JOIN units su ON su.id = p.system`;

/** 上手那一欄要顯示的字：接到哪個人就用他現在的名字（夫妻寫「甲&乙」），不然就是填的字。t＝第幾個上手，同一句裡不要重複。 */
export const uplineJoin = (t: string, kind: string): string => `LEFT JOIN uplines u${t} ON u${t}.member_id = p.id AND u${t}.kind = '${kind}' LEFT JOIN persons t${t} ON t${t}.id = u${t}.target_id`;
export const uplineName = (t: string, together = true): string =>
  `CASE u${t}.state WHEN 'none' THEN '無' WHEN 'unknown' THEN '不知道' WHEN 'varies' THEN '不固定' WHEN 'refused' THEN NULL ELSE COALESCE(${together ? `(SELECT n.name FROM person_names n WHERE n.member_id = u${t}.target_id AND n.kind = 'couple' LIMIT 1), ` : ""}t${t}.display, u${t}.text) END`;

/** 「無」「不知道」是會員填的答案，不是系統的名字。 */
const NOT_A_SYSTEM = new Set(["無", "不知道"]);

/** 獎章圖一律給預設那一套；每個人自己挑的樣式只改變他自己看到的，由他的畫面換（kit 的 RankBadge）。 */
export function toCard(issuer: string, l: Ladder, x: CardRow): Card {
  const rank = x.rank === "none" ? null : x.rank;
  return {
    id: x.id, code: x.code, name: x.name, ...noNameMark(x.no_name), avatar: x.avatar, ...(x.own === 1 ? { own: true as const } : {}), kind: x.kind,
    rank, rankName: rank ? x.rank_name : null, rankLevel: rank ? (x.rank_level ?? 0) : 0, badge: badgeOf(issuer, l, null, rank),
    center: x.unit && x.unit_name ? { id: x.unit, name: x.unit_name } : null,
    system: x.system_name ?? (x.system_text && !NOT_A_SYSTEM.has(x.system_text) ? x.system_text : null),
    titles: JSON.parse(x.titles_json) as string[], roles: JSON.parse(x.roles_json) as Role[], founder: x.founder === 1, spouse: x.spouse, since: x.since, ...(x.joined ? { joined: x.joined.slice(0, 10) } : {}),
    registered: x.registered === 1, state: x.state, ver: x.ver,
  };
}
