/**
 * 會員資料協助窗口（杜杜龍 2026-12-08 決定；中央串接指令 2026-12-09.1，三、17、檢查清單第 56 項）。
 * - 窗口＝可查看並代改負責範圍內會員基本資料的人：中心已審核的審核員自動負責自己中心；超級管理員可指定中心、上手鑽石、上手白金、會後會小組白金領導人或個別會員。
 * - 一律用呼叫者本人在這款 App 的 Token（amway.read），權限全由中央判斷；任何非 200 一律當作沒有權限。
 * - 名單、搜尋字、窗口範圍只即時轉給畫面，不保存、不寫日誌（logCall 只記路徑）。中央已有稽核，行動大學不另外記。
 */
import type { AssistMember, AssistScope, AssistScopeType } from "./contract.ts";
import { callCentral } from "./central-base.ts";

export type AssistResult = { status: number; body: Record<string, unknown> | null };
export const ASSIST_GROUP_TYPES = ["center", "upline_diamond", "upline_platinum", "after_meeting_group"] as const;
export const ASSIST_SCOPE_TYPES = [...ASSIST_GROUP_TYPES, "member"] as const;
export const isAssistScopeType = (v: unknown): v is AssistScopeType => typeof v === "string" && (ASSIST_SCOPE_TYPES as readonly string[]).includes(v);

/** 呼叫中央 /v1/eligibility/<path>；連不上回 503。 */
export async function assistCall(token: string, path: string, init: RequestInit = {}): Promise<AssistResult> {
  const res = await callCentral(token, `/v1/eligibility/${path}`, init);
  if (!res) return { status: 503, body: null };
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, body: body && typeof body === "object" ? body : null };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
/** 中央回的一位會員 → 畫面用的格式（欄位名稱寬鬆讀取）。 */
export function toAssistMember(o: Record<string, unknown>): AssistMember | null {
  const memberId = str(o.member_id);
  if (!memberId) return null;
  const jt = o.job_title;
  return {
    memberId,
    name: str(o.display_name),
    legalName: str(o.legal_name),
    avatarUrl: str(o.avatar_url) || null,
    joinedAt: str(o.joined_at) || null,
    center: str(o.education_center),
    rank: str(o.rank),
    rankLabel: str(o.rank_label) || str(o.rank),
    system: str(o.education_system),
    uplinePlatinum: str(o.upline_platinum),
    uplineDiamond: str(o.upline_diamond),
    afterMeetingGroup: str(o.after_meeting_group),
    joinDate: str(o.join_date),
    jobTitle: Array.isArray(jt) ? jt.filter((x): x is string => typeof x === "string" && !!x) : typeof jt === "string" && jt ? [jt] : [],
    roles: roleLabels(o.roles),
    awardSyncedWith: str(o.award_synced_with) || null,
    // 安麗新朋友、如何得知此 App？（串接指令 2026-12-14.1）：中央還沒回這些欄位時是 false／空白。
    amwayNewcomer: o.amway_newcomer === true,
    appReferral: str(o.app_referral),
    appReferralDetail: str(o.app_referral_detail),
  };
}

/** 職務：中央給 [{role,label}] 或字串陣列都接受，只留名稱。 */
function roleLabels(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? str((x as { label?: unknown }).label) || str((x as { role?: unknown }).role) : "")).filter(Boolean);
}

/** 中央回的範圍清單 → 畫面格式；個別會員的 label 先放 ID，路由再換成姓名。 */
export function toAssistScopes(v: unknown): AssistScope[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x): AssistScope | null => {
      const o = (x ?? {}) as Record<string, unknown>;
      if (!isAssistScopeType(o.type) || !str(o.value)) return null;
      return { type: o.type, value: str(o.value), source: o.source === "auto" ? "auto" : "assigned", label: str(o.value) };
    })
    .filter((x): x is AssistScope => !!x);
}

/** 中央錯誤的原因代碼與訊息（中文，可直接顯示）。 */
export function assistError(r: AssistResult): { code: string; message: string; reason: string } {
  const e = (r.body?.error ?? {}) as { code?: unknown; message?: unknown; details?: { reason?: unknown } };
  return { code: str(e.code), message: str(e.message), reason: str(e.details?.reason) };
}
