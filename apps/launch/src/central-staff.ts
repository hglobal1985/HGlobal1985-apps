/** 中央會員串接：中央審核佇列（獎銜、中心申請）與職務指派（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
import type { CentralReviews, StaffMember, StaffRole, StaffSearch } from "./contract.ts";
import { callCentral, isUnknown } from "./central-base.ts";
import { forgetUpdated } from "./central-profile.ts";

/**
 * 中央的「獎銜、中心」新申請審核佇列（GET /v1/eligibility/reviews，杜杜龍 2026-11-17）：用會員本人的 Token 即時讀取，
 * 權限與中心範圍全由中央判斷（超級管理員、秘書看全部；審核員只看自己的中心）；這裡不判斷、不保存、不寫日誌。
 * 任何失敗（沒有權限、中央尚未開放、逾時）都回 available=false，畫面就不顯示審核區。
 */
/**
 * 審核清單與職務清單的短暫快取（杜杜龍 2026-11-27）：以前每開一次通知頁、設定頁就問中央一次，中央的稽核紀錄一天記上千筆。
 * 改成同一個人 60 秒內重複開只問一次（只放記憶體、不落地）；處理審核、指派職務後立刻清掉，畫面馬上看到最新結果。
 */
const LIST_TTL_MS = 60_000;
const listCache = new Map<string, { until: number; value: unknown; stamp: string }>();
const subOfToken = (token: string): string => {
  try {
    const p = token.split(".")[1] ?? "";
    return String((JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (p.length % 4)) % 4))) as { sub?: unknown }).sub ?? "");
  } catch {
    return "";
  }
};
async function listCached<T extends { available: boolean }>(kind: string, token: string, load: () => Promise<T>, stamp = ""): Promise<T> {
  const sub = subOfToken(token);
  const key = `${kind}:${sub}`;
  const hit = sub ? listCache.get(key) : undefined;
  // stamp：別人處理過或有新申請時會變（審核紀錄的最新時間），變了就不用快取，另一位審核人員馬上看到（杜杜龍 2026-12-19）。
  if (hit && hit.until > Date.now() && hit.stamp === stamp) return hit.value as T;
  const value = await load();
  if (sub && value.available) {
    if (listCache.size > 2000) listCache.clear();
    listCache.set(key, { until: Date.now() + LIST_TTL_MS, value, stamp });
  }
  return value;
}
const forgetLists = (token: string) => {
  const sub = subOfToken(token);
  for (const k of [...listCache.keys()]) if (k.endsWith(`:${sub}`)) listCache.delete(k);
};

/**
 * 先看職務再呼叫（串接指令 2026-12-09.5 效率建議）：eligibility/reviews 與 eligibility/staff 只在 eligibility/context 的 roles
 * 含該職務時才呼叫，一般會員開畫面不再每次被中央拒絕一次。roles 就是 session.roles（來自 eligibility/context）。
 * 審核佇列：超級管理員、秘書、審核員、會長（杜杜龍 2026-12-07：會長要自動可以審核自己中心；中央同步開放）；指派職務與搜尋會員（staff.manage）：目前只有超級管理員。
 */
export const mayReview = (roles: readonly string[]): boolean => roles.some((r) => r === "super_admin" || r === "secretary" || r === "reviewer" || r === "president");
export const mayManageStaff = (roles: readonly string[]): boolean => roles.includes("super_admin");

export async function centralReviews(token: string, stamp = ""): Promise<CentralReviews> {
  return listCached("reviews", token, () => loadCentralReviews(token), stamp);
}
async function loadCentralReviews(token: string): Promise<CentralReviews> {
  const none: CentralReviews = { available: false, scope: null, reviews: [] };
  const res = await callCentral(token, "/v1/eligibility/reviews");
  if (isUnknown(res?.status)) return { ...none, unknown: true }; // 會員中心暫時沒有回答：不是「沒有權限」（2026-12-23.1）
  if (!res?.ok) return none;
  const b = (await res.json().catch(() => null)) as { scope?: string; reviews?: unknown[] } | null;
  if (!b || !Array.isArray(b.reviews)) return none;
  return { available: true, scope: b.scope === "all" ? "all" : "center", reviews: b.reviews as CentralReviews["reviews"] };
}

/** 處理一筆申請；回傳中央的狀態碼（200 成功；403 不是你的中心；404 已被處理過）。 */
export async function centralDecide(token: string, id: string, decision: "approve" | "reject"): Promise<{ status: number; body: Record<string, unknown> | null }> {
  forgetLists(token);
  const res = await callCentral(token, `/v1/eligibility/reviews/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
  const body = res ? ((await res.json().catch(() => null)) as Record<string, unknown> | null) : null;
  // 夫妻獎銜同步（2026-12-11.3）：通過後連配偶一起改，清掉所有被改到的會員快取。
  if (res?.ok) forgetUpdated(body?.updated_members);
  return { status: res?.status ?? 503, body };
}

/**
 * App 內指派職務（杜杜龍 2026-11-21；中央串接指令 2026-11-21.1，第三章 17、檢查清單 31）：
 * - 查人 GET /v1/eligibility/staff：不帶 q 回「有職務的人」；q 要 2～30 字。
 * - 指派 PUT /v1/eligibility/staff/{member_id}，body {"roles":[...]} 是「事後完整清單」。
 * - 一律用呼叫者本人的 App 會員 Token（不可用服務 Token）；任何非 200 都當沒有權限。
 * - 職務選項用中央回傳的 assignable_roles；**不保存名單與搜尋字，也不寫日誌**（logCall 只記路徑、不含查詢字串）。
 * 回應欄位名稱依中央回傳寬鬆讀取（member_id／id、display_name／name、center／education_center、roles）。
 */
const roleOf = (x: unknown): StaffRole | null => {
  if (typeof x === "string" && x) return { value: x, label: x };
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    const value = [o.value, o.key, o.role, o.id, o.code].find((v) => typeof v === "string" && v) as string | undefined;
    const label = [o.label, o.name, o.title, o.display_name].find((v) => typeof v === "string" && v) as string | undefined;
    if (value) return { value, label: label ?? value };
  }
  return null;
};
const roleList = (v: unknown): StaffRole[] => (Array.isArray(v) ? v.map(roleOf).filter((r): r is StaffRole => !!r) : []);
const textOfStaff = (...vs: unknown[]): string => {
  for (const v of vs) {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const t = [o.label, o.name, o.display_name].find((x) => typeof x === "string" && x) as string | undefined;
      if (t) return t;
    }
  }
  return "";
};
/**
 * 2026-12-08.3：scope=all（不帶 q）＝全部啟用會員；order=newest|oldest 依加入中央時間；scope=all 與搜尋可用 limit＋cursor 分頁。
 * 不帶 q 也不帶 all＝有職務的人（不分頁，可快取）。
 */
export type StaffQuery = { all?: boolean; order?: "newest" | "oldest"; cursor?: string | null; limit?: number };
export async function staffSearch(token: string, q?: string, opt: StaffQuery = {}): Promise<StaffSearch> {
  // 只快取「有職務的人」清單；搜尋字與全部會員每次即時查（不保存搜尋字與名單）
  return q || opt.all || opt.cursor || opt.order ? loadStaff(token, q, opt) : listCached("staff", token, () => loadStaff(token));
}
async function loadStaff(token: string, q?: string, opt: StaffQuery = {}): Promise<StaffSearch> {
  const none: StaffSearch = { available: false, assignable: [], members: [] };
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  else if (opt.all) qs.set("scope", "all");
  if (opt.order) qs.set("order", opt.order);
  if ((q || opt.all) && opt.limit) qs.set("limit", String(opt.limit));
  if ((q || opt.all) && opt.cursor) qs.set("cursor", opt.cursor);
  const res = await callCentral(token, `/v1/eligibility/staff${qs.size ? `?${qs}` : ""}`);
  if (!res || isUnknown(res.status)) return { ...none, unknown: true }; // 會員中心暫時沒有回答：不是「沒有權限」（2026-12-23.1）
  if (res.status !== 200) return none;
  const b = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return none;
  const rows = [b.members, b.staff, b.items, b.results, b.data].find(Array.isArray) as unknown[] | undefined;
  const members: StaffMember[] = (rows ?? [])
    .map((r): StaffMember | null => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      const memberId = [o.member_id, o.id, o.sub].find((v) => typeof v === "string" && v) as string | undefined;
      if (!memberId) return null;
      return { memberId, name: textOfStaff(o.display_name, o.name), center: textOfStaff(o.education_center, o.center, o.center_label), roles: roleList(o.roles).map((x) => x.value), joinedAt: typeof o.joined_at === "string" ? o.joined_at : null };
    })
    .filter((m): m is StaffMember => !!m);
  return { available: true, assignable: roleList(b.assignable_roles), members, next: typeof b.next_cursor === "string" && b.next_cursor ? b.next_cursor : null };
}
/** 指派（事後完整清單）。回傳中央的狀態碼與最新的職務清單（成功才有；畫面用它更新）。 */
export async function staffAssign(token: string, memberId: string, roles: string[]): Promise<{ status: number; roles: string[] | null }> {
  forgetLists(token);
  const res = await callCentral(token, `/v1/eligibility/staff/${encodeURIComponent(memberId)}`, { method: "PUT", body: JSON.stringify({ roles }) });
  if (!res) return { status: 503, roles: null };
  const b = res.status === 200 ? ((await res.json().catch(() => null)) as Record<string, unknown> | null) : null;
  return { status: res.status, roles: b && Array.isArray(b.roles) ? roleList(b.roles).map((x) => x.value) : null };
}
