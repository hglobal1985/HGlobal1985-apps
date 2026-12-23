/**
 * 中央會員串接（https://id.hglobal1985.com）：
 * - 驗證 Access Token（RS256、typ=at+jwt、iss/aud、app_id=learn、exp），會員主鍵只用 sub。
 * - 獎銜資格一律即時向中央查詢（fail closed），結果只放記憶體快取，不寫入資料庫或日誌。
 * - 管理員 = 中央「超級管理員」（以 /v1/apps/learn/handoff 確認，這是中央唯一接受 App 登入的職務查詢），
 *   或列在 LEARN_ADMIN_SUBS 的會員 ID。
 * 日誌不得出現 Token、信箱、姓名。
 */
import { createTokenVerifier, looksLikeJwt, SIGNATURE_TOLERANCE_SECONDS, verifyWebhook } from "../../../packages/server-shared/src/central-verify.ts";
import { validEmail } from "../../../packages/server-shared/src/central-service.ts";
import { createErrorDigest } from "../../../packages/server-shared/src/error-digest.ts";
import { fetchBackupConfig } from "../../../packages/server-shared/src/weekly-backup.ts";
import { APP_ID, CENTRAL, background, cached, callCentral, centralFetch, memo, setFetch, type Fetch } from "./central-base.ts";
import { profileDoc } from "./central-member.ts";
export { APP_ID, CENTRAL, cached, setBackground, takeCentralTimings } from "./central-base.ts";
export * from "./central-member.ts";
export * from "./central-staff.ts";
export * from "./central-profile.ts";
export * from "./central-lookups.ts";
export * from "./central-people.ts";
export * from "./central-assist.ts";

/** 前台錯誤統計 → 中央（生態系統功能 3；只送種類、頁面路徑、次數；版本號對應 apps/mobile/app.json）。 */
export const errorDigest = createErrorDigest({ central: CENTRAL, appId: APP_ID, version: "0.2.0", getFetch: () => centralFetch });
/** 每週備份設定（生態系統功能 4）：讀中央 config.eco_features.weekly_backup；沒有、關閉或連不上回 null（這次不備份）。 */
export const fetchEcoBackupConfig = () => fetchBackupConfig(CENTRAL, APP_ID, () => centralFetch);
/** 測試用：替換對中央的網路請求。 */
export function setCentralFetch(f: Fetch): void {
  setFetch(f);
  keys.clear();
  memo.clear();
  lastGoodContext.clear();
}

// Access Token 驗證：伺服器共用模組（packages/server-shared/src/central-verify.ts，兩個 App 同一份）。
const verifier = createTokenVerifier(CENTRAL, APP_ID, () => centralFetch);
const keys = { clear: verifier.reset };
export { looksLikeJwt };
/** 驗證 Access Token，成功回傳 member_id，失敗回傳 null。 */
export const verifyAccessToken = (token: string): Promise<string | null> => verifier.verify(token);

/**
 * 是否為本 App 管理員。中央的 /v1/admin/* 只接受會員中心網站本身的登入，App 的 token 一律被拒；
 * 中央提供給 App 的方式是 GET /v1/apps/learn/handoff：只有超級管理員會得到 200（不帶 integrated 參數時不寫入任何紀錄）。
 * 另可在 Worker 變數 LEARN_ADMIN_SUBS（逗號分隔的會員 ID）指定其他管理員。查不到一律否。
 */
export async function isAdmin(sub: string, token: string, extraAdmins = ""): Promise<boolean> {
  // 超級管理員、總部秘書由 memberContext 的職務判斷，不再每個請求多問一次會員中心；這裡只看 LEARN_ADMIN_SUBS。
  void token;
  return extraAdmins.split(",").map((x) => x.trim()).filter(Boolean).includes(sub);
}

/** 獎銜資格答案在記憶體裡記多久（10 分鐘）。 */
const ELIG_MEMO_MS = 600_000;
/** 獎銜資格（批次）：min_rank 為 none 的課程只需登入；其餘向中央查詢，失敗一律不符合。 */
async function askEligibility(sub: string, token: string, rules: string[]): Promise<Map<string, boolean> | null> {
  const res = await callCentral(token, "/v1/eligibility/check-batch", {
    method: "POST",
    body: JSON.stringify({ rules: rules.map((min_rank) => ({ audience: "hglobal_verified", min_rank })) }),
  });
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { results?: { allowed?: unknown }[] } | null;
  const results = Array.isArray(body?.results) ? body!.results : [];
  const out = new Map<string, boolean>();
  rules.forEach((r, i) => {
    const allowed = results[i]?.allowed === true;
    out.set(r, allowed);
    // 只快取成功的結果 10 分鐘（規範上限 1 日）；失敗不快取，下次重試。
    memo.set(`elig:${sub}:${r}`, { value: allowed, until: Date.now() + ELIG_MEMO_MS });
  });
  return out;
}
export async function rankEligibility(sub: string, token: string, minRanks: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const need = [...new Set(minRanks.filter((r) => r !== "none"))];
  for (const r of minRanks) if (r === "none") out.set(r, true);
  if (!need.length) return out;
  // 快取過期後 5 分鐘內：這次先用舊結果、背景更新（杜杜龍 2026-11-20；權限舊資料最長可用 5 分鐘）。
  const now = Date.now();
  const missing: string[] = [];
  const stale: string[] = [];
  for (const r of need) {
    const hit = memo.get(`elig:${sub}:${r}`);
    if (hit && hit.until > now) out.set(r, hit.value as boolean);
    else if (hit && hit.until + 300_000 > now && background) {
      out.set(r, hit.value as boolean);
      stale.push(r);
    } else missing.push(r);
  }
  if (stale.length) {
    const job = askEligibility(sub, token, stale).catch(() => null);
    try {
      background!(job);
    } catch {
      /* 照樣在背景跑完 */
    }
  }
  if (!missing.length) return out;
  const got = await askEligibility(sub, token, missing);
  for (const r of missing) out.set(r, got?.get(r) === true);
  return out;
}

/**
 * 單一獎銜資格，分清楚「不符合」和「問不到」（杜杜龍 2026-12-18 回報：還沒綁定 LINE 的人進儲存櫃卡在「誰可以擁有」資格表）：
 * true／false＝會員中心的答案；null＝會員中心這次沒回應（逾時、斷線、錯誤）——呼叫端不可以把它當成「不符合」顯示給會員。
 * noMaxAgeMs：快取裡記的「不符合」超過這麼久就不採用、重新問一次（會員剛補好獎銜或剛通過審核，不必等 10 分鐘快取過期才看得到）；
 *   不給＝照常用快取。「符合」一律照常用快取。儲存櫃頁會每幾秒自動再問，所以給 15 秒，不會每次都打擾會員中心。
 * 其他地方的獎銜判斷（課程、報名）不受影響，照舊用上面的 rankEligibility。
 */
export async function rankEligibilityChecked(sub: string, token: string, minRank: string, noMaxAgeMs = Infinity): Promise<boolean | null> {
  if (minRank === "none") return true;
  const hit = memo.get(`elig:${sub}:${minRank}`);
  // 快取存 10 分鐘（ELIG_MEMO_MS），所以「已經存了多久」＝10 分鐘 −（到期時間 − 現在）。
  if (hit && hit.until > Date.now() && (hit.value === true || ELIG_MEMO_MS - (hit.until - Date.now()) < noMaxAgeMs)) return hit.value as boolean;
  const got = await askEligibility(sub, token, [minRank]).catch(() => null);
  return got ? got.get(minRank) === true : null;
}

/** 會員在會員中心的第一組會員編號（安麗會員編號，用來當「我的最愛」網址前綴）；查不到回 null。 */
export async function memberNumberOf(sub: string, token: string): Promise<string | null> {
  const doc = await profileDoc(sub, token);
  // 會員編號新規則（串接指令 2026-12-15.1）：本人輸入的、或系統自動編號（auto：非安麗會員、勾了不知道編號的消費者）才算可用；
  // 兩個都不是＝還沒輸入，那組系統隨機編號不可以拿來用。
  const f = doc?.fields?.member_number;
  if (f?.customized === false && f?.auto !== true) return null;
  const v = f?.value;
  const first = Array.isArray(v) ? (v[0] as { number?: unknown } | undefined) : undefined;
  return typeof first?.number === "string" ? first.number : null;
}

/** unsure＝會員中心沒有回答（不是「沒有職務」）：呼叫端要改用最近一次記下的身分，不可以當成沒有權限。 */
export type MemberContext = { roles: string[]; hglobal: boolean; center: { key: string; label: string } | null; unsure?: boolean };
const NO_CONTEXT: MemberContext = { roles: [], hglobal: false, center: null, unsure: true };

/** 與會員中心相同的中心比對鍵（normTerm）。 */
export const centerKey = (label: string) => label.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** 登入者自己的職務、是否為已驗證的寰宇、已核准的中心（GET /v1/eligibility/context）。查不到時回 unsure（見 core/base.ts 的 storedContext）。 */
const lastGoodContext = new Map<string, MemberContext>();
export async function memberContext(sub: string, token: string): Promise<MemberContext> {
  // 查詢失敗（會員中心暫時連不上、逾時、5xx）時，不可把「沒有任何職務」記起來：
  // 否則超級管理員會被當成一般學員 60 秒（2026-11-19 杜杜龍回報：點通知「前往查看」顯示沒權限）。
  // 失敗時回「最近一次成功的結果」（沒有就暫時視為沒有職務），而且這次失敗不進快取，下個請求馬上重試。
  const fresh = await cached<MemberContext | undefined>(`ctx:${sub}`, 60_000, async () => {
    const res = await callCentral(token, "/v1/eligibility/context");
    if (!res?.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { member_id?: string; roles?: { role?: string }[]; hglobal_verified?: boolean; center?: { key?: string; label?: string } | null } | null;
    if (!b || b.member_id !== sub) return undefined;
    const label = typeof b.center?.label === "string" ? b.center.label.trim().slice(0, 100) : "";
    const ctx: MemberContext = {
      roles: (b.roles ?? []).map((r) => String(r.role ?? "")).filter(Boolean),
      hglobal: b.hglobal_verified === true,
      center: label ? { key: typeof b.center?.key === "string" && b.center.key ? b.center.key : centerKey(label), label } : null,
    };
    lastGoodContext.set(sub, ctx);
    if (lastGoodContext.size > 2000) lastGoodContext.delete(lastGoodContext.keys().next().value!);
    return ctx;
  }, 240_000);
  return fresh ?? lastGoodContext.get(sub) ?? NO_CONTEXT;
}

export type CenterMember = { memberId: string; name: string; avatarUrl: string | null; signedIn: boolean };
export type CenterMembersPage = { center: { key: string; label: string } | null; members: CenterMember[]; next: string | null };
/**
 * 同中心會員名單（指派小編用；串接指令 2026-11-15.4 三、14）：GET /v1/eligibility/center-members。
 * 用呼叫者本人的 Token；音控／會長只會拿到自己中心，總部可帶 center。名單不保存、不快取、搜尋字不寫日誌。
 * 失敗時丟出 { status, code }，由呼叫端轉成中文訊息。
 */
export async function centerMembers(token: string, opts: { q?: string; cursor?: string | null; center?: string | null; limit?: number }): Promise<CenterMembersPage> {
  const qs = new URLSearchParams();
  qs.set("q", (opts.q ?? "").slice(0, 30));
  qs.set("limit", String(Math.min(50, Math.max(1, opts.limit ?? 20))));
  if (opts.cursor) qs.set("cursor", opts.cursor.slice(0, 500));
  if (opts.center) qs.set("center", opts.center.slice(0, 100));
  const res = await callCentral(token, `/v1/eligibility/center-members?${qs.toString()}`);
  if (!res) throw { status: 503, code: "central_unavailable" };
  if (!res.ok) {
    const b = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    throw { status: res.status, code: b?.error?.code ?? "error" };
  }
  const b = (await res.json().catch(() => null)) as { center?: { key?: unknown; label?: unknown } | null; members?: unknown[]; next_cursor?: unknown } | null;
  const label = typeof b?.center?.label === "string" ? b.center.label : "";
  const members = (b?.members ?? []).flatMap((m): CenterMember[] => {
    const x = m as { member_id?: unknown; display_name?: unknown; avatar_url?: unknown; signed_in_app?: unknown };
    if (typeof x.member_id !== "string" || !x.member_id) return [];
    return [{ memberId: x.member_id, name: typeof x.display_name === "string" ? x.display_name.slice(0, 60) : "", avatarUrl: typeof x.avatar_url === "string" && /^https:\/\//.test(x.avatar_url) ? x.avatar_url : null, signedIn: x.signed_in_app === true }];
  });
  return { center: label ? { key: typeof b?.center?.key === "string" && b.center.key ? b.center.key : centerKey(label), label } : null, members, next: typeof b?.next_cursor === "string" && b.next_cursor ? b.next_cursor : null };
}

let lastCenters: string[] = [];
/**
 * 中心清單：**唯一的正本是會員中心**（地區教育中心詞庫）。行動大學不可自行新增、也不可把本地資料（報名紀錄、審核群組…）裡出現過的名稱混進來。
 * 查不到時回傳「最近一次成功取得的清單」（還沒成功過就是空陣列）；失敗不快取。
 */
export async function centerList(token: string): Promise<string[]> {
  const fresh = await cached("centers", 300_000, async (): Promise<string[] | undefined> => {
    const res = await callCentral(token, "/v1/vocab/suggestions?pool=education_center&q=");
    if (!res?.ok) return undefined; // 失敗不放進快取
    const b = (await res.json().catch(() => null)) as { suggestions?: unknown[] } | null;
    const list = (b?.suggestions ?? []).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 300);
    return list.length ? list : undefined;
  });
  if (fresh && fresh.length) lastCenters = fresh;
  return lastCenters;
}

export { validEmail };

/**
 * 登入者在會員中心的「聯絡信箱」（個人資料欄位 contact_email，正本在中央）。
 * 回傳 undefined＝查不到（中央無回應等），呼叫端不可因此清除已存的副本。
 */
export async function contactEmail(sub: string, token: string): Promise<string | null | undefined> {
  const body = await profileDoc(sub, token);
  if (!body) return undefined;
  const v = body.fields?.contact_email?.value;
  return typeof v === "string" && validEmail(v.trim()) ? v.trim().toLowerCase() : null;
}

/** 把聯絡信箱寫回會員中心（null＝清除）。成功才回 true。 */
export async function saveContactEmail(sub: string, token: string, email: string | null): Promise<boolean> {
  const res = await callCentral(token, "/v1/me/profile/fields/contact_email", { method: "PUT", body: JSON.stringify({ value: email }) });
  if (!res?.ok) return false;
  forgetMember(sub);
  return true;
}

/**
 * App 內直接刪除帳號（中央串接指令 2026-11-23.3，三、9）：用會員自己的 Access Token（2026-11-28.3 起不再重新驗證、不帶 reauth_token），
 * POST /v1/me/delete-account。成功＝中央帳號已匿名化、所有 App 登出、Amway 資料全清；失敗把中央的白話訊息原樣帶回（不寫日誌）。
 */
export async function centralDeleteAccount(sub: string, token: string): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const res = await callCentral(token, "/v1/me/delete-account", { method: "POST", body: JSON.stringify({}) });
  if (!res) return { ok: false, status: 502, code: "central_unavailable", message: "會員中心暫時連不上，帳號沒有刪除，請稍後再試" };
  if (res.ok) {
    forgetMember(sub);
    return { ok: true };
  }
  const e = ((await res.json().catch(() => null)) as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  const code = typeof e?.code === "string" ? e.code : "central_error";
  const message = typeof e?.message === "string" && e.message ? e.message : "帳號沒有刪除，請稍後再試";
  return { ok: false, status: res.status, code, message };
}

/** 寫入或查詢後，丟掉這位會員在記憶體裡的中央資料快取（下一次讀取會拿到最新的）。 */
export function forgetMember(sub: string): void {
  for (const k of [...memo.keys()]) if (k.includes(`:${sub}`)) memo.delete(k);
}

// ---------- 中央新標準（2026-11-12.10）：webhook 驗簽、服務金鑰查信箱、版本回報 ----------

/** 這份程式採用的中央串接指令版本，以及已做到的平台標準（least_scope 由杜杜龍在中央後台勾選，不在程式內宣稱）。 */
export const INTEGRATED_VERSION = "2026-12-21.1";
export const STANDARDS = ["webhook", "delete_copy", "no_email_copy", "snapshot_reconcile", "in_app_delete"];
export { SIGNATURE_TOLERANCE_SECONDS, verifyWebhook };

let lastReport = 0;
/** 向中央回報採用的串接指令版本與已符合的標準（只有超級管理員的 token 會被接受；每小時最多一次，失敗不影響任何功能）。 */
export async function reportIntegration(token: string): Promise<void> {
  if (Date.now() - lastReport < 3_600_000) return;
  lastReport = Date.now();
  await callCentral(token, `/v1/apps/${APP_ID}/handoff?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`);
}
