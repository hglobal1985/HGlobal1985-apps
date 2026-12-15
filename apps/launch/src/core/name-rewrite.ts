/**
 * 合併寫法時，直接把會員資料欄位改成保留的寫法（杜杜龍 2026-12-15：「為了資料庫的乾淨，合併時，直接修改會員的資料欄位」）。
 * 會員中心的「合併寫法」（assist/groups/alias）本身不改會員填的內容，所以行動大學在合併成功後，
 * 用超級管理員本人的 Token 逐頁讀全部會員（assist/members），欄位值是被合併寫法的，就用代改（PUT members/{id}/profile）改成保留的名字。
 * 超級管理員本人不會出現在名單裡，另外用 members/{自己}/profile 讀、改（中央允許超級管理員改自己）。
 */
import { assistCall, forgetMember } from "../central.ts";
import { nearNorm } from "./upline-hints.ts";

/** 群組種類 → 會員資料欄位代碼。 */
const FIELD_OF: Record<string, string> = { center: "education_center", upline_platinum: "upline_platinum", upline_diamond: "upline_diamond", after_meeting_group: "after_meeting_group" };
const MAX_PAGES = 200; // 每頁 50 位，最多 1 萬位會員

export type RewriteResult = { changed: number; failed: number; failedNames: string[] };

export async function rewriteMemberValues(token: string, selfSub: string, type: string, from: string[], to: string): Promise<RewriteResult> {
  const field = FIELD_OF[type];
  const res: RewriteResult = { changed: 0, failed: 0, failedNames: [] };
  if (!field || !to.trim()) return res;
  const target = nearNorm(to);
  const olds = new Set(from.map(nearNorm).filter((x) => x && x !== target));
  // 保留的寫法本身若只差空白／大小寫，也統一成保留的那個字（例如「王 小明」→「王小明」）。
  const needs = (v: unknown) => typeof v === "string" && v.trim() !== "" && v.trim() !== to.trim() && (olds.has(nearNorm(v)) || nearNorm(v) === target);
  const fix = async (id: string, name: string) => {
    const w = await assistCall(token, `members/${encodeURIComponent(id)}/profile`, { method: "PUT", body: JSON.stringify({ [field]: to.trim() }) });
    if (w.status === 200) {
      forgetMember(id);
      res.changed++;
    } else {
      res.failed++;
      if (res.failedNames.length < 10) res.failedNames.push(name || "（沒有名字）");
    }
  };
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({ limit: "50", order: "oldest" });
    if (cursor) qs.set("cursor", cursor);
    const r = await assistCall(token, `assist/members?${qs}`);
    if (r.status !== 200 || !r.body) throw new Error(`讀不到會員名單（${r.status}）`);
    const rows = Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : [];
    for (const m of rows) if (typeof m.member_id === "string" && needs(m[field])) await fix(m.member_id, typeof m.display_name === "string" ? m.display_name : "");
    cursor = typeof r.body.next_cursor === "string" && r.body.next_cursor ? r.body.next_cursor : null;
    if (!cursor) break;
  }
  // 超級管理員本人（名單不含自己）。
  const me = await assistCall(token, `members/${encodeURIComponent(selfSub)}/profile`);
  if (me.status === 200 && me.body && needs((me.body as Record<string, unknown>)[field])) await fix(selfSub, "你自己");
  return res;
}
