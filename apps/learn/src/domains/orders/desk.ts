/**
 * 誰可以審哪些報名、新的報名要通知誰：全站只有這一份。
 * 可以審：總部全部；會長、總編輯看自己中心的學員；這一堂的幫手（勾了審核）；「誰審核報名」那一頁指定的人；中心審核員可以審自己的報名。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { hqMembers, rolesList } from "../../kernel/org.ts";
import { type ReviewRuleKind, holds, isHq, twDay } from "../../shared.ts";
import { isOver } from "../catalog/access.ts";

export type RuleRow = { kind: ReviewRuleKind; target_id: string; member_id: string };
/** 指定審核人的規則（整張表很小；改了要 bump("settings")）。 */
export const rulesOf = (b: Base): Promise<RuleRow[]> => b.snapshot("review-rules", ["settings"], () => rows<RuleRow>(b.db, "SELECT kind, target_id, member_id FROM reviewer_rules ORDER BY kind, target_id, at"));
/** 這位上手的整個團隊（直接和間接帶的人，會員中心算的）。 */
const teamOf = async (b: Base, id: string): Promise<string[]> => (await b.roster.team(id)).all;

export type Scope = { all: boolean; units: string[]; courses: string[]; people: string[]; /** 中心審核員：可以審自己的（杜杜龍 2026-12-22）。 */ self: string | null };
export async function scopeOf(c: Ctx): Promise<Scope> {
  const me = c.me;
  if (isHq(me)) return { all: true, units: [], courses: [], people: [], self: null };
  const [reach, rules] = await Promise.all([c.reach(), rulesOf(c)]);
  const mine = rules.filter((r) => r.member_id === me.id);
  const teams = await Promise.all(mine.filter((r) => r.kind === "team").map((r) => teamOf(c, r.target_id)));
  return {
    all: false,
    units: [...new Set([...me.roles.flatMap((r) => (holds(r, ["president"]) && r.unit ? [r.unit] : [])), ...mine.filter((r) => r.kind === "center").map((r) => r.target_id)])],
    courses: [...reach.helps].filter(([, h]) => h.review).map(([id]) => id),
    people: [...new Set(teams.flat())],
    self: me.roles.some((r) => r.role === "reviewer") ? me.id : null,
  };
}
export const canReview = (s: Scope): boolean => s.all || !!s.self || s.units.length + s.courses.length + s.people.length > 0;

/** 這門課有沒有他要審的人（課程頁要不要放「報名名單」）。只看有沒有被指定，不去問團隊裡有誰：每次打開課程頁都會跑。 */
export async function reviews(c: Ctx, course: string): Promise<boolean> {
  const me = c.viewer;
  if (!me) return false;
  if (isHq(me) || me.roles.some((r) => r.role === "reviewer" || (holds(r, ["president"]) && r.unit))) return true;
  const [reach, rules] = await Promise.all([c.reach(), rulesOf(c)]);
  return !!reach.helps.get(course)?.review || rules.some((r) => r.member_id === me.id);
}

/** 審核範圍變成查詢條件（資料表要叫 o）。 */
export function scopeSql(s: Scope): { sql: string; args: string[] } {
  if (s.all) return { sql: "1 = 1", args: [] };
  const part = (col: string, list: string[]): [string, string][] => (list.length ? [[`o.${col} IN (SELECT value FROM json_each(?))`, JSON.stringify(list)]] : []);
  const parts = [...part("unit_id", s.units), ...part("course_id", s.courses), ...part("member_id", s.self ? [...s.people, s.self] : s.people)];
  return parts.length ? { sql: `(${parts.map((p) => p[0]).join(" OR ")})`, args: parts.map((p) => p[1]) } : { sql: "0 = 1", args: [] };
}

type Who = { member_id: string; course_id: string; unit_id: string | null; ours: number };
/** 一次算很多筆報名各由誰審：資料先拿齊，之後都在記憶體裡算。 */
export class Desk {
  private readonly rules: RuleRow[];
  private readonly teams: Map<string, Set<string>>;
  private readonly presidents: Map<string, string[]>;
  private readonly helpers: Map<string, string[]>;
  private readonly hq: string[];
  private constructor(o: { rules: RuleRow[]; teams: Map<string, Set<string>>; presidents: Map<string, string[]>; helpers: Map<string, string[]>; hq: string[] }) {
    this.rules = o.rules;
    this.teams = o.teams;
    this.presidents = o.presidents;
    this.helpers = o.helpers;
    this.hq = o.hq;
  }
  static async open(b: Base): Promise<Desk> {
    const [rules, roles, hq, cat] = await Promise.all([rulesOf(b), rolesList(b), hqMembers(b), b.catalog()]);
    const add = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
    const presidents = new Map<string, string[]>();
    for (const r of roles) if (holds(r, ["president"]) && r.unit) add(presidents, r.unit, r.member);
    const helpers = new Map<string, string[]>();
    const today = twDay(b.ms);
    for (const h of cat.helpers) if (h.review && !isOver(cat.courses.get(h.course), today)) add(helpers, h.course, h.member);
    const heads = [...new Set(rules.filter((r) => r.kind === "team").map((r) => r.target_id))];
    // 某一位的團隊剛好問不到：先當作沒有這條規則，總部還是會收到。
    const teams = new Map(await Promise.all(heads.map(async (id): Promise<[string, Set<string>]> => [id, new Set(await teamOf(b, id).catch(() => []))])));
    return new Desk({ rules, teams, presidents, helpers, hq });
  }
  /** 專門指定的人（這一堂的幫手、「誰審核報名」那一頁）。 */
  private named(o: Who): string[] {
    return [...(this.helpers.get(o.course_id) ?? []), ...this.rules.filter((r) => (r.kind === "center" ? r.target_id === o.unit_id : !!this.teams.get(r.target_id)?.has(o.member_id))).map((r) => r.member_id)];
  }
  /** 要通知的人：指定的人、他中心的會長；沒有專門指定、不是寰宇夥伴、沒有中心的，總部也要知道。報名的人自己不通知。 */
  of(o: Who): string[] {
    const named = this.named(o);
    const ours = o.ours === 1 && !!o.unit_id;
    return [...new Set([...named, ...(ours ? (this.presidents.get(o.unit_id!) ?? []) : []), ...(ours && named.length ? [] : this.hq)])].filter((m) => m !== o.member_id);
  }
  /** 寫給學員看的「由誰審核」：總部不列名字。 */
  faces(o: Who): string[] {
    return [...new Set([...this.named(o), ...(o.ours === 1 && o.unit_id ? (this.presidents.get(o.unit_id) ?? []) : [])])].filter((m) => m !== o.member_id).slice(0, 3);
  }
}
