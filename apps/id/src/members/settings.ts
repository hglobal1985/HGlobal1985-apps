/** 會員中心的幾個開關和對照表。每一個都登記在這裡：預設值、怎麼檢查、改了以後要做什麼。 */
import type { D1Database } from "../../../../packages/shared/src/cloud.ts";
import { KEEP_DAYS } from "../../../../packages/shared/src/member.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { row, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { loadPeople } from "./person.ts";
import { placeBook } from "./place.ts";
import { releaseConsumer } from "./review.ts";

/** consumer_review：安麗會員消費者也要有人按過才算；name_rules：特殊關聯詞，同一組的名字算同一個人（打一個，其他的也列出來）；keep_days：刪除帳號以後，幾天內回來可以全部恢復（-1＝不限天數、0＝馬上清除）；chief_max：每個中心最多幾位主編。 */
export type Settings = { consumer_review: boolean; name_rules: string[][]; keep_days: number; chief_max: number };
const DEFAULTS: Settings = { consumer_review: false, name_rules: [], keep_days: KEEP_DAYS.normal, chief_max: 2 };
const KEYS = Object.keys(DEFAULTS) as (keyof Settings)[];

const kept = new WeakMap<D1Database, { at: number; all: Settings }>();
export const forgetSettings = (db: D1Database): void => void kept.delete(db);
export async function settingsOf(c: Ctx): Promise<Settings> {
  const had = kept.get(c.roster);
  if (had && Math.abs(c.now.getTime() - had.at) < 30_000) return had.all;
  const list = await rows<{ key: keyof Settings; value_json: string }>(c.roster, "SELECT key, value_json FROM settings WHERE key IN ('consumer_review', 'name_rules', 'keep_days', 'chief_max')");
  const all = { ...DEFAULTS, ...Object.fromEntries(list.map((x) => [x.key, JSON.parse(x.value_json) as unknown])) } as Settings;
  kept.set(c.roster, { at: c.now.getTime(), all });
  return all;
}

const check: { [K in keyof Settings]: (v: unknown) => Settings[K] } = {
  consumer_review: (v) => v === true,
  keep_days: (v) => (v === KEEP_DAYS.forever || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= KEEP_DAYS.most) ? (v as number) : fail(422, "invalid_field", `請選「不限天數」，或填 0 到 ${KEEP_DAYS.most} 天`)),
  chief_max: (v) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 20 ? (v as number) : fail(422, "invalid_field", "請填 1 到 20 位")),
  name_rules: (v) => {
    if (!Array.isArray(v)) return fail(422, "invalid_field", "格式不正確");
    const groups = v.map((g) => [...new Map((Array.isArray(g) ? g : []).filter((x): x is string => typeof x === "string" && !!norm(x)).map((x) => [norm(x), x.trim().slice(0, 50)])).values()].slice(0, 20)).filter((g) => g.length > 1);
    return groups.length <= 500 ? groups : fail(422, "invalid_field", "最多 500 組");
  },
};
export async function saveSetting(c: Ctx, key: unknown, value: unknown, who: Who): Promise<{ batch: string | null; members: string[]; settings: Settings; released: number }> {
  const k = KEYS.find((x) => x === key) ?? fail(404, "not_found", "沒有這個設定");
  const next = JSON.stringify(check[k](value));
  const now = await row<{ value_json: string; updated_at: string; by_id: string | null }>(c.roster, "SELECT value_json, updated_at, by_id FROM settings WHERE key = ?", k);
  const w = new Work(c, "setting.save", who);
  if ((now?.value_json ?? JSON.stringify(DEFAULTS[k])) !== next) w.put(null, "settings", { key: k }, now, { value_json: next, updated_at: c.at, by_id: who.by });
  const r = await w.save();
  kept.delete(c.roster);
  // 關掉「安麗會員消費者要先審核」：還在等的一起放行
  const released = k === "consumer_review" && next === "false" ? await releaseAll(c, who) : 0;
  return { ...r, settings: await settingsOf(c), released };
}
async function releaseAll(c: Ctx, who: Who): Promise<number> {
  const waiting = await rows<{ member_id: string }>(c.roster, "SELECT member_id FROM requests WHERE state = 'waiting' AND field = 'consumer' LIMIT 500");
  if (!waiting.length) return 0;
  const [b, people] = await Promise.all([placeBook(c), loadPeople(c, waiting.map((x) => x.member_id))]);
  const w = new Work(c, "review.release", who);
  for (const x of people.values()) releaseConsumer(w, b, x);
  await w.save();
  return people.size;
}
/** 打的字和哪幾組有關：回同一組的其他名字。 */
export function related(rules: string[][], text: string): string[] {
  const t = norm(text);
  if ([...t].length < 2) return [];
  const hit = rules.filter((g) => g.some((n) => norm(n).includes(t) || t.includes(norm(n))));
  return [...new Set(hit.flat())].filter((n) => !norm(n).includes(t)).slice(0, 5);
}
