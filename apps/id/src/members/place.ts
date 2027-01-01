/** 系統和中心：會員打的字、選的編號，對到清單上的哪一個。中心只能從清單選（資料正本在這裡，不收清單以外的）。 */
import type { D1PreparedStatement } from "../../../../packages/shared/src/cloud.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import { centerTitle } from "../../../../packages/shared/src/walk/center.ts";
import type { Ctx } from "../env.ts";
import { fail } from "../lib/errors.ts";
import { cleanText, must } from "./check.ts";
import { NONE, UNKNOWN } from "./fields.ts";
import { rankCode } from "./rank-names.ts";

export type UnitRow = { id: string; kind: "hq" | "system" | "center" | "group"; name: string; parent: string | null; pos: number; active: number; hglobal: number; merged_into: string | null; updated_at: string };
export type RankRow = { code: string; name: string; level: number; active: number };
export type Book = {
  units: Map<string, UnitRow>;
  names: Map<string, string>;
  ranks: Map<string, RankRow>;
  /** 開關「安麗會員消費者要先審核」。 */
  consumerReview: boolean;
  /** 這個人的國家在「安麗公司」底下是哪一個中心（home-place.ts 算好）。 */
  home?: string | null;
};

/** 整份組織、獎銜階梯和審核開關：幾十筆而已，改資料時都拿最新的。 */
export async function placeBook(c: Ctx): Promise<Book> {
  const q = (sql: string): D1PreparedStatement => c.roster.prepare(sql);
  const [units, names, ranks, set] = await c.roster.batch<unknown>([
    q("SELECT id, kind, name, parent, pos, active, hglobal, merged_into, updated_at FROM units ORDER BY pos, id"),
    q("SELECT norm, kind, unit FROM unit_names ORDER BY kind, norm"),
    q("SELECT code, name, level, active FROM ranks ORDER BY level, code"),
    q("SELECT value_json FROM settings WHERE key = 'consumer_review'"),
  ]);
  return {
    units: new Map((units!.results as UnitRow[]).map((u) => [u.id, u])),
    names: new Map((names!.results as { norm: string; kind: string; unit: string }[]).map((n) => [`${n.kind} ${n.norm}`, n.unit])),
    ranks: new Map((ranks!.results as RankRow[]).map((r) => [r.code, r])),
    consumerReview: (set!.results[0] as { value_json: string } | undefined)?.value_json === "true",
  };
}
/** 併到別的單位的，一路跟到最後那一個。 */
export function unitAt(b: Book, id: string | null): UnitRow | null {
  let u = id ? b.units.get(id) : undefined;
  for (let i = 0; u?.merged_into && i < 5; i++) u = b.units.get(u.merged_into);
  return u ?? null;
}
export const findUnit = (b: Book, kind: UnitRow["kind"], text: string): UnitRow | null => {
  const direct = b.units.get(text);
  return unitAt(b, direct?.kind === kind ? direct.id : (b.names.get(`${kind} ${norm(text)}`) ?? null));
};
/** 中心：清單上的中心，或寰宇總部（在總部上班的人選這個）。 */
export const findCenter = (b: Book, text: string): UnitRow | null => findUnit(b, "center", text) ?? findUnit(b, "hq", text) ?? plainCenter(b, text);
/** 畫面和匯出的試算表都不寫名字後面的數字代碼（杜杜龍 2026-12-29）：只寫「示範中心」時，剛好一個中心對得上才算。 */
function plainCenter(b: Book, text: string): UnitRow | null {
  const hits = [...b.units.values()].filter((u) => u.kind === "center" && !u.merged_into && norm(centerTitle(u.name)) === norm(text));
  return hits.length === 1 ? hits[0]! : null;
}
/** 寰宇自己的那個系統：新開的中心、選了寰宇總部的人都算這個系統。 */
export const systemOfOurs = (b: Book): string | null => [...b.units.values()].find((u) => u.kind === "system" && u.hglobal === 1 && !u.merged_into)?.id ?? null;
/** 這個中心是不是這個系統底下的（別的系統也可以有自己的中心，例如「安麗公司」底下的各個國家；杜杜龍 2027-01-01）。 */
export const isUnder = (b: Book, system: string | null, unit: string | null): boolean => !!system && !!unit && unitAt(b, unitAt(b, unit)?.parent ?? null)?.id === unitAt(b, system)?.id;
export const unitName = (b: Book, id: string | null): string | null => unitAt(b, id)?.name ?? null;

/** 這幾個字是寰宇的中心，不是別的系統：請他改選寰宇，再選中心。 */
export const CENTER_WORDS = ["飛登", "蓁分享", "有賢社", "聚冠"];
export const CENTER_WORD_MSG = "「{word}」屬於寰宇系統：請把「系統」改選「寰宇」，再從「中心」切換選擇。";

/** 選到清單上的，或只有文字（無、不知道、清單以外的系統）。 */
export type Pick = { id: string | null; text: string | null };
export const EMPTY: Pick = { id: null, text: null };
export const samePick = (a: Pick, b: Pick): boolean => a.id === b.id && a.text === b.text;
/** 畫面送 { id } 或一段字，舊接法只會送字：兩種都收。 */
const textOf = (raw: unknown): unknown => (raw && typeof raw === "object" && !Array.isArray(raw) ? ((raw as { id?: unknown; text?: unknown }).id ?? (raw as { text?: unknown }).text ?? null) : raw);

export function pickSystem(b: Book, raw: unknown): Pick {
  const v = must("系統", "education_system", cleanText(textOf(raw) ?? "", 80)) as string | null;
  if (!v) return EMPTY;
  if (v === NONE || v === UNKNOWN) return { id: null, text: v };
  const u = findUnit(b, "system", v);
  if (u) return { id: u.id, text: null };
  if ([...v].length > 50) return fail(422, "invalid_field", "系統：最多 50 字", { field: "education_system", reason: "too_long" });
  const word = CENTER_WORDS.find((w) => v.toLowerCase().includes(w.toLowerCase()));
  if (word) return fail(422, "use_hglobal_center", CENTER_WORD_MSG.replace("{word}", word), { field: "education_system", reason: "use_hglobal_center" });
  return { id: null, text: v };
}
export function pickCenter(b: Book, raw: unknown): Pick {
  const v = must("中心", "education_center", cleanText(textOf(raw) ?? "", 80)) as string | null;
  if (!v) return EMPTY;
  if (v === NONE || v === UNKNOWN) return { id: null, text: v };
  const u = findCenter(b, v);
  return u ? { id: u.id, text: null } : fail(422, "not_in_list", "找不到這個中心，請從清單中選擇", { field: "education_center", reason: "not_in_vocabulary" });
}
/** 兩個獎銜比較高的那一個（夫妻共用時用）。 */
export const higherRank = (b: Book, x: string | null, y: string | null): string | null => {
  const level = (r: string | null) => (r ? (b.ranks.get(r)?.level ?? 0) : -1);
  return level(y) > level(x) ? y : x;
};
export const rankName = (b: Book, code: string | null): string | null => (code ? (b.ranks.get(code)?.name ?? code) : null);
/** 獎銜代碼（以前的寫法也收，也可以給名稱）；「無」是 none。 */
export function pickRank(b: Book, raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const v = typeof raw === "string" ? raw.trim() : "";
  if (v === NONE) return "none";
  const code = rankCode(v);
  const hit = b.ranks.get(code) ?? [...b.ranks.values()].find((r) => norm(r.name) === norm(v));
  return hit?.active ? hit.code : fail(422, "invalid_field", "獎銜：請從選項中選擇", { field: "rank", reason: "not_an_option" });
}

export const systemOf = (p: Pick2): Pick => ({ id: p.system, text: p.system_text });
export const centerOf = (p: Pick2): Pick => ({ id: p.unit, text: p.unit_text });
type Pick2 = { system: string | null; system_text: string | null; unit: string | null; unit_text: string | null };
/** 是不是寰宇的系統。 */
export const isOurs = (b: Book, s: Pick): boolean => !!s.id && unitAt(b, s.id)?.hglobal === 1;
/** 給人看的名字：系統、中心。 */
export const pickName = (b: Book, x: Pick): string | null => unitName(b, x.id) ?? x.text;
/** 「是不是寰宇的人」（舊接法的 hglobal）：系統是寰宇的才算；沒填過是 null。 */
export const hglobalOf = (b: Book, p: { system: string | null; system_text: string | null }): boolean | null => (p.system ? isOurs(b, { id: p.system, text: null }) : p.system_text === null || p.system_text === UNKNOWN ? null : false);
