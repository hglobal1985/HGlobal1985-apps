/** 誰可以用雲端檔案、有多大、用了多少、新的檔案預設誰看得到。 */
import { type Card, DEPOT, DEPOT_NAME, type DefaultFor, type LevelChoice, type LockerQuota, cleanRule, emptyRule, gbText, isLevel, isSuper, quotaByRank, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import { parse, row } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";

const GB = 1024 ** 3;
type Own = { code_ok: number; terms: number; def_line_json: string | null; def_upload_json: string | null; scope: string; quota_gb: number | null };
/** 一位主人：他是誰、可不可以用、容量、自己的設定。 */
export type Owner = { id: string; card: Card; can: boolean; /** 要到哪一級才能用（名稱）。 */ minRank: string; quota: LockerQuota; own: Own | null };

export const ownRow = (b: Base, member: string): Promise<Own | null> => row<Own>(b.db, "SELECT code_ok, terms, def_line_json, def_upload_json, scope, quota_gb FROM lockers WHERE member_id = ?", member);
/** 課程檔案下載：沒有主人，也沒有容量上限。 */
const DEPOT_CARD: Card = {
  id: DEPOT, code: null, name: DEPOT_NAME, avatar: null, kind: "outsider", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null, registered: true, state: "ok", ver: 0,
};
const DEPOT_OWNER: Owner = { id: DEPOT, card: DEPOT_CARD, can: true, minRank: "", quota: { from: "given", gb: 0 }, own: null };
/** 會員中心沒回答、或這次查不到他：丟出 RosterDown。不可以當成「不能用」，也不可以先用「公開」存（他可能是創辦人）。 */
export async function ownerOf(b: Base, id: string): Promise<Owner> {
  if (id === DEPOT) return DEPOT_OWNER;
  const [card, own, set, steps] = await Promise.all([b.roster.card(id), ownRow(b, id), b.settings("locker"), ranksOf(b)]);
  if (!card) throw new RosterDown("這次查不到這位會員");
  const levelOf = (code: string): number | undefined => steps.find((s) => s.code === code)?.level;
  const lowest = set.tiers.flatMap((t) => levelOf(t.rank) ?? []).sort((a, z) => a - z)[0] ?? 0;
  const gate = Math.max(levelOf(set.minRank) ?? 0, lowest);
  const quota: LockerQuota = card.founder
    ? { from: "founder", gb: 0 }
    : own?.quota_gb != null
      ? { from: "given", gb: own.quota_gb }
      : quotaByRank(set.tiers, set.bonus, levelOf, { level: card.rankLevel, since: card.since, today: twDay(b.ms) });
  const can = card.founder || isSuper(card) || own?.quota_gb != null || (card.rankLevel > 0 && card.rankLevel >= gate);
  return { id, card, can, minRank: steps.find((s) => s.level === gate)?.name ?? "指定獎銜", quota, own };
}
/** 用了多少（回收桶裡的不算）。 */
export const usedBytes = async (b: Base, owner: string): Promise<number> => (await row<{ n: number }>(b.db, "SELECT COALESCE(SUM(bytes), 0) AS n FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL", owner))?.n ?? 0;
/** 還放得下才往下做。 */
export async function mustFit(b: Base, o: Owner, bytes: number): Promise<void> {
  if (o.id === DEPOT) return; // 上傳那一段（files/upload.ts）已經擋過太大的
  const max = (await b.settings("locker")).fileMaxMb;
  if (bytes > max * 1024 * 1024) return fail(413, "too_big", `檔案超過單檔上限 ${max}MB`);
  if (o.quota.gb === null) return fail(403, "no_space", "你的獎銜目前沒有對應的雲端檔案容量，暫時不能存檔");
  if (o.quota.gb > 0 && (await usedBytes(b, o.id)) + bytes > o.quota.gb * GB) return fail(409, "full", `雲端檔案空間已滿（上限 ${gbText(o.quota.gb)}）`);
}

/** 送來的「誰看得到」：不認得的、不能選的回 null。會員不能選「白金以上」；課程檔案下載沒有「團隊」和「有連結的人」。 */
export function cleanChoice(v: unknown, owner = ""): LevelChoice | null {
  const s = (v ?? {}) as { level?: unknown; rule?: unknown };
  if (!isLevel(s.level) || (owner === DEPOT ? s.level === "team" || s.level === "link" : s.level === "platinum")) return null;
  if (s.level !== "custom") return { level: s.level };
  const rule = cleanRule(s.rule);
  return { level: "custom", ...(emptyRule(rule) ? {} : { rule }) };
}
export const defaultOf = (own: Own | null, use: DefaultFor): LevelChoice | null => cleanChoice(parse(use === "line" ? own?.def_line_json : own?.def_upload_json, null));
/**
 * 【永久，不可以改】寰宇系統創辦人的檔案、連結，不管從 LINE、App 還是聊天傳進來，一律「寰宇白金以上」：不問、不確認，畫面送什麼都不理。
 * 其他人：聊天傳的是私密；有選的照他選的；沒選的照他自己設的預設；都沒有就是公開。
 */
export function levelFor(o: Pick<Owner, "card" | "own">, use: DefaultFor | "chat", asked?: LevelChoice | null): LevelChoice {
  if (o.card.founder) return { level: "platinum" };
  if (use === "chat") return { level: "private" };
  return asked ?? defaultOf(o.own, use) ?? { level: "public" };
}
/** 創辦人的檔案不能改權限（改等級、整批改、改預設都先問這一支）。 */
export const levelLocked = (o: Pick<Owner, "card">): void => {
  if (o.card.founder) fail(403, "level_fixed", "寰宇系統創辦人的檔案固定「寰宇白金以上」，不能改");
};
