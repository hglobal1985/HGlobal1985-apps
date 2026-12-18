/**
 * 逐字稿改錯字（杜杜龍 2026-12-18）：改過的句子請 AI 找出「哪些是專有名詞被聽錯」，納入逐字稿詞庫；
 * 會員幫忙改的不會馬上生效，杜杜龍審核通過才更新。規則見 docs/rules/media-transcribe.md「改錯字自動進詞庫」。
 */
import { GLOSSARY_KINDS, GLOSSARY_TERM_MAX, type GlossaryKind } from "./glossary.ts";

/** AI 找出的一個詞：wrong＝聽錯的寫法、right＝標準寫法。 */
export type TrTerm = { wrong: string; right: string; kind: GlossaryKind };
export type TrEditKind = "auto" | "owner" | "member";
export type TrEditStatus = "pending" | "approved" | "rejected" | "auto";
export type TrEdit = {
  id: string;
  itemId: string;
  itemName: string;
  kind: TrEditKind;
  status: TrEditStatus;
  /** AI 分析：wait／run＝還在分析、done＝好了、fail＝這次沒分析成功（可以再試）。 */
  ai: "wait" | "run" | "done" | "fail";
  before: string;
  after: string;
  byName: string;
  terms: TrTerm[];
  /** 實際加進詞庫的詞。 */
  added: TrTerm[];
  createdAt: string;
};
/** 會員一次最多可以有幾筆還沒審核的建議。 */
export const TR_SUGGEST_PENDING_MAX = 30;
/** 送給 AI 分析的文字上限（改動的地方前後各留一點）。 */
export const TR_EDIT_WINDOW_MAX = 3000;

/** 只留有改到的那一段（前後一樣的地方去掉，各留 ctx 個字當上下文）：省 AI 用量，也避免 AI 被沒改的字干擾。 */
export function changedWindow(before: string, after: string, ctx = 24, max = TR_EDIT_WINDOW_MAX): { before: string; after: string } {
  const a = [...before];
  const b = [...after];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  if (head === a.length && head === b.length) return { before: "", after: "" };
  const from = Math.max(0, head - ctx);
  const cut = (x: string[]) => x.slice(from, Math.max(from, x.length - Math.max(0, tail - ctx))).slice(0, max).join("");
  return { before: cut(a), after: cut(b) };
}

const len = (s: string) => [...s].length;
/** 檢查一個詞能不能進詞庫：錯字至少 2 個字（太短會亂改別的句子）、不能和標準寫法一樣。 */
export function cleanTrTerm(v: unknown): TrTerm | null {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const wrong = typeof r.wrong === "string" ? r.wrong.replace(/\s+/g, " ").trim() : "";
  const right = typeof r.right === "string" ? r.right.replace(/\s+/g, " ").trim() : "";
  if (len(wrong) < 2 || len(wrong) > GLOSSARY_TERM_MAX || !right || len(right) > GLOSSARY_TERM_MAX || wrong === right) return null;
  return { wrong, right, kind: GLOSSARY_KINDS.includes(r.kind as GlossaryKind) ? (r.kind as GlossaryKind) : "other" };
}
/**
 * 讀 AI 的回覆（JSON 陣列）。每個詞都要對得上真的改動才收：錯字真的出現在修改前、標準寫法真的出現在修改後，
 * 而且修改後已經沒有那個錯字（還留著＝它在別的地方是正常的字，收了會亂改；「紐崔→紐崔萊」這種包含關係除外）。
 */
export function parseTrTerms(reply: string, before: string, after: string): TrTerm[] {
  const m = /\[[\s\S]*\]/.exec(reply);
  if (!m) return [];
  let list: unknown;
  try {
    list = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out = new Map<string, TrTerm>();
  for (const raw of list) {
    const t = cleanTrTerm(raw);
    if (!t || !before.includes(t.wrong) || !after.includes(t.right)) continue;
    if (after.split(t.right).join("").includes(t.wrong)) continue;
    if (!out.has(t.wrong.toLowerCase())) out.set(t.wrong.toLowerCase(), t);
  }
  return [...out.values()].slice(0, 12);
}
