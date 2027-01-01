/**
 * 舊接法：會員看自己的資料、刪除自己的帳號。繳作業、點餐在用，格式照舊會員中心。
 * 哪一款 App 讀哪一欄、和舊的差在哪，記在 docs/new/notes/會員中心舊接法.md。
 * 兩款都沒有讀的（每一欄的更新時間、欄位說明、獎章圖）不做：欄位留著、內容是 null，或直接不列。
 */
import { IDENTITY_LABEL } from "../../../../packages/shared/src/id-api.ts";
import { ROLE_LABEL } from "../../../../packages/shared/src/member.ts";
import { fail } from "../lib/errors.ts";
import { dropCookie } from "../lib/http.ts";
import type { Ctx } from "../env.ts";
import { type Field, fieldBook } from "../members/fields.ts";
import { NO_NAME } from "../members/create.ts";
import { isPool, suggestTerms, termNorm } from "../members/terms.ts";
import type { NumberEntry } from "../members/number.ts";
import { mustPerson, type Person } from "../members/person.ts";
import { isOurs, type Book, hglobalOf, pickName, placeBook } from "../members/place.ts";
import { rankEnglish, shortRank } from "../members/rank-names.ts";
import { missingFor } from "../members/save.ts";
import { erase } from "../members/leave.ts";
import { isShown, lifeOf, valueOf } from "../members/view.ts";
import type { Mine } from "./call.ts";

/** 舊的把這幾欄放在「安麗資料」，和基本資料分兩個網址。 */
const AMWAY = ["rank", "education_system", "education_center", "referrer", "upline_crown_ambassador", "upline_diamond", "upline_platinum", "after_meeting_group", "join_date", "app_referral", "app_referral_detail"];
export const isAmway = (key: string): boolean => AMWAY.includes(key);
const shown = (on: boolean): "public" | "private" => (on ? "public" : "private");
const filled = (v: unknown): unknown => (Array.isArray(v) && !v.length ? null : (v ?? null));

/** 還沒選身分的人，舊的一律當作事業經營者。 */
export const identityOf = (x: Person): "business" | "consumer" | "non_amway" => x.p.identity ?? "business";
/**
 * 會員編號：自己填的；沒有就給系統配的那一個（own＝自己填的，auto＝系統配的、可以用在網址但不可以顯示）。
 * 事業經營者還沒填編號時兩個都不是：看得到系統配的那一個，但算「還沒有編號」。
 */
export function numberOf(x: Person): { list: NumberEntry[]; own: boolean; auto: boolean; unknown: boolean } {
  const kind = identityOf(x);
  const unknown = kind === "consumer" && x.p.number_unknown === 1;
  const own = kind !== "non_amway" && !unknown && x.numbers.length > 0;
  const code = x.code?.kind === "auto" ? x.code.code : null;
  return { list: own ? x.numbers : code ? [{ country: code.slice(0, 2), number: code }] : [], own, auto: !own && !!code && (unknown || kind === "non_amway"), unknown };
}
export const nickOf = (x: Person): string | null => (x.p.name === NO_NAME ? null : x.p.name);
/** 舊接法的一欄：系統、中心、上手給名字；獎銜給代碼；沒有是 null。 */
export function plainValue(f: Field, x: Person, b: Book): unknown {
  const v = valueOf(f, x, b);
  return f.where === "upline" || f.type === "system" || f.type === "center" ? v.text : filled(v.value);
}
const load = (c: Ctx, id: string, secret: boolean) => Promise.all([mustPerson(c, id, { secret }), placeBook(c), fieldBook(c)]);

/** GET /me/profile */
export async function profile(x: Mine) {
  const [p, b, f] = await load(x.c, x.who.member, true);
  const n = numberOf(p);
  const amway = identityOf(p) !== "non_amway";
  const fields: Record<string, unknown> = {
    member_number: {
      value: n.list, visibility: "public", updated_at: null, label: amway ? "Amway會員編號" : "會員編號", max_items: amway ? 50 : 1, public_url: p.code && (n.own || n.auto) ? `${x.c.issuer}/${p.code.code}` : null,
      customized: n.own, auto: n.auto, number_unknown: n.unknown, identity: identityOf(p),
    },
    // 登入帶來的暱稱：新的畫面一律用本名，只有舊接法還給；登入時沒帶名字的（Apple 常這樣）照舊是空的
    display_name: { value: nickOf(p), visibility: "public", updated_at: null },
  };
  for (const d of f.list) if (!isAmway(d.key)) fields[d.key] = { value: plainValue(d, p, b), visibility: shown(isShown(d, p)), updated_at: null };
  const life = lifeOf(p.secret.get("birthday"));
  return {
    member_id: p.p.id, fields, avatar: { url: p.p.avatar, source: !p.p.avatar ? "none" : p.p.avatar_from === "upload" ? "upload" : "google", always_public: true },
    info: { member_id: p.p.id, registration_country: p.p.country ?? "TW", account_status: "active", zodiac: life?.zodiac ?? null, life_path_number: life?.chart?.life_number ?? null, talent_number: life?.chart?.talent_numbers.join("、") || null },
    derived: { visibility: "public" }, life_chart: life?.chart ?? null,
  };
}

/** GET /me/amway */
export async function amway(x: Mine) {
  const [p, b, f] = await load(x.c, x.who.member, false);
  const fields: Record<string, unknown> = { amway_newcomer: { value: identityOf(p) === "consumer", pending_value: null, status: "not_required", updated_at: null, visibility: "private" } };
  for (const key of AMWAY) {
    const d = f.map.get(key)!;
    const w = key === "rank" ? p.waiting.rank : key === "education_center" ? p.waiting.center : undefined;
    const value = plainValue(d, p, b);
    const reviewed = value !== null && (key === "rank" || key === "education_center");
    fields[key] = { value, pending_value: w ? (key === "rank" ? w.value : pickName(b, { id: w.value, text: w.text })) : null, status: w ? "pending" : reviewed ? "approved" : "not_required", updated_at: null, visibility: shown(isShown(d, p)) };
  }
  const ours = [...b.units.values()].filter((u) => u.kind === "system" && u.hglobal === 1 && !u.merged_into).map((u) => u.name);
  return { enabled: identityOf(p) !== "non_amway", hglobal: hglobalOf(b, p.p) === true, hglobal_systems: ours, missing: missingFor(b, p).filter(isAmway), fields, award_synced_with: sharedWith(p) };
}
/** 和誰共用獎銜：會員編號；配偶還沒註冊就給名字。 */
export const sharedWith = (x: Person): string | null => (x.mate && x.dist.rank_mode === "shared" ? (x.mate.registered === 1 ? x.mate.id : x.mate.display) : null);

/** GET /amway/field-definitions：只給獎銜的選項（由低到高）。其他欄位沒有 App 在讀。 */
export async function amwayFields(x: Mine): Promise<Response> {
  const options = [...(await placeBook(x.c)).ranks.values()].filter((r) => r.active).map((r) => ({ value: r.code, label: r.name, short_label: shortRank(r.name), label_en: rankEnglish(r.code) }));
  return Response.json({ enabled_label: "我是Amway會員", non_amway_label: IDENTITY_LABEL.non_amway, fields: [{ key: "rank", label: "獎銜", type: "select", options }] }, { headers: { "cache-control": "private, max-age=300" } });
}

/** GET /vocab/suggestions?pool=&q=：中心、系統的清單以組織為準，其他是打字提示的詞庫。 */
export async function suggestions(x: Mine) {
  const [pool, q] = [x.q.get("pool") ?? "", termNorm(x.q.get("q") ?? "").slice(0, 50)];
  const kind = pool === "education_center" ? "center" : pool === "education_system" ? "system" : null;
  if (!kind) return isPool(pool) ? { pool, suggestions: q ? await suggestTerms(x.c, pool, q, 8) : [] } : fail(422, "invalid_field", "沒有這個詞庫", { field_key: "pool", reason: "unknown_pool" });
  const b = await placeBook(x.c);
  const names = [...b.units.values()].filter((u) => u.kind === kind && u.active && !u.merged_into && (kind === "system" || b.units.get(u.parent ?? "")?.kind !== "system" || isOurs(b, { id: u.parent, text: null }))).map((u) => u.name);
  return { pool, suggestions: q ? names.filter((n) => termNorm(n).includes(q)).slice(0, 8) : names.slice(0, 100) };
}

/** GET /eligibility/context：我的職務、是不是寰宇的安麗會員（第一次填的中心還在等人按就先不算）、我的中心。 */
export async function context(x: Mine) {
  const [p, b] = await Promise.all([mustPerson(x.c, x.who.member), placeBook(x.c)]);
  const ours = identityOf(p) !== "non_amway" && hglobalOf(b, p.p) === true && (!!p.p.unit || !p.waiting.center);
  const label = ours && p.p.unit ? pickName(b, { id: p.p.unit, text: null }) : null;
  const roles = [...new Set(p.roles.map((r) => r.role))];
  return { member_id: p.p.id, roles: roles.map((role) => ({ role, label: ROLE_LABEL[role] })), hglobal_verified: ours, center: label ? { key: termNorm(label), label } : null };
}

/** POST /me/delete-account：馬上生效（App 的畫面已經請他打過 ok）。 */
export async function deleteAccount(x: Mine) {
  if (!x.who.app) return fail(403, "forbidden", "這個登入方式不能刪除帳號");
  await erase(x.c, x.who.member, { by: x.who.member, app: x.who.app });
  x.cookies.push(dropCookie(x.c.issuer, "session"), dropCookie(x.c.issuer, "sso"));
  return { deleted: true };
}
