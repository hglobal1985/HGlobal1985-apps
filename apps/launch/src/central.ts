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
import { APP_ID, CENTRAL, background, cached, callCentral, centralFetch, centralTurn, isUnknown, memo, setFetch, type Fetch } from "./central-base.ts";
import { profileDoc } from "./central-member.ts";
import type { Need } from "./core/request-need.ts";
export { APP_ID, CENTRAL, cached, inBackground, isUnknown, runInRequest, takeCentralTimings } from "./central-base.ts";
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
  ctxMemory.clear();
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
/** 獎銜資格（批次）：min_rank 為 none 的課程只需登入；其餘向中央查詢。回 null＝會員中心沒有回答（5xx、429、逾時，或登入憑證要換一張），不進快取；403＝明確不行。 */
async function askEligibility(sub: string, token: string, rules: string[]): Promise<Map<string, boolean> | null> {
  const res = await callCentral(token, "/v1/eligibility/check-batch", {
    method: "POST",
    body: JSON.stringify({ rules: rules.map((min_rank) => ({ audience: "hglobal_verified", min_rank })) }),
  });
  if (res?.status === 403) return new Map(rules.map((r) => [r, false]));
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { results?: { allowed?: unknown }[] } | null;
  if (!Array.isArray(body?.results)) return null; // 內容讀不懂＝不知道，不可以當成全部不符合
  const results = body!.results;
  const out = new Map<string, boolean>();
  rules.forEach((r, i) => {
    const allowed = results[i]?.allowed === true;
    out.set(r, allowed);
    // 只快取成功的結果 10 分鐘（規範上限 1 日）；失敗不快取，下次重試。
    memo.set(`elig:${sub}:${r}`, { value: allowed, until: Date.now() + ELIG_MEMO_MS, at: Date.now() });
  });
  return out;
}
/**
 * 回傳裡**沒有**的獎銜＝會員中心這次沒有回答（不是「不符合」）：呼叫端用 .get(r) === true 判斷可以，但不可以把沒有的當成「獎銜不符」告訴會員。
 */
export async function rankEligibility(sub: string, token: string, minRanks: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const need = [...new Set(minRanks.filter((r) => r !== "none"))];
  for (const r of minRanks) if (r === "none") out.set(r, true);
  if (!need.length) return out;
  // 快取過期後 5 分鐘內：這次先用舊結果、背景更新（杜杜龍 2026-11-20；權限舊資料最長可用 5 分鐘）。
  const now = Date.now();
  const bg = background();
  const missing: string[] = [];
  const stale: string[] = [];
  for (const r of need) {
    const hit = memo.get(`elig:${sub}:${r}`);
    if (hit && hit.until > now) out.set(r, hit.value as boolean);
    else if (hit && hit.until + 300_000 > now && bg) {
      out.set(r, hit.value as boolean);
      stale.push(r);
    } else missing.push(r);
  }
  const ask = (rules: string[]) => {
    const done = () => {
      const hits = rules.map((r) => [r, memo.get(`elig:${sub}:${r}`)] as const);
      return hits.every(([, h]) => h && h.until > Date.now()) ? { v: new Map(hits.map(([r, h]) => [r, h!.value as boolean])) } : undefined;
    };
    return centralTurn<Map<string, boolean> | null>(`elig:${sub}:${[...rules].sort().join(",")}`, done, () => askEligibility(sub, token, rules));
  };
  if (stale.length) bg!(ask(stale).catch(() => null));
  if (!missing.length) return out;
  const got = await ask(missing).catch(() => null);
  for (const r of missing) {
    const v = got?.get(r);
    if (v !== undefined) out.set(r, v);
  }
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

/**
 * unsure＝會員中心暫時沒有回答（不是「沒有職務」）；refused＝會員中心明確說這張登入憑證無效（401），要請 App 換一張再來。
 */
export type MemberContext = { roles: string[]; hglobal: boolean; center: { key: string; label: string } | null; unsure?: boolean; /** 連 5 分鐘內的舊結果都沒有：這時的「沒有職務」完全不能當真。 */ blank?: boolean; refused?: boolean };
const NO_CONTEXT: MemberContext = { roles: [], hglobal: false, center: null, unsure: true, blank: true };

/** 與會員中心相同的中心比對鍵（normTerm）。 */
export const centerKey = (label: string) => label.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** 職務答案：這麼久以內直接用，不再問。 */
const CTX_FRESH_MS = 60_000;
/** 最近一次成功的職務最多用這麼久（串接指令 2026-12-23.1：只放記憶體、最多 5 分鐘）。 */
const CTX_KEEP_MS = 300_000;
/** 每位會員最近一次「成功查到」的職務（只放讀好的資料）；failed＝在那之後有一次沒問到；old＝資料剛改過，下次一定要重問。 */
const ctxMemory = new Map<string, { value: MemberContext; at: number; failed?: boolean; old?: boolean }>();

/**
 * 登入者自己的職務、是否為已驗證的寰宇、已核准的中心（GET /v1/eligibility/context）。
 * need：這次拿來做什麼——
 * - "show"（決定畫面）：5 分鐘內問過就先用、背景更新；問不到就沿用 5 分鐘內最近一次的結果。
 * - "content"、"manage"（給看限定內容、管理資料）：同上，但最近一次沒問到時，這次要當場問到。
 * - "act"（寫入、管理動作）：超過 1 分鐘就當場問。
 * 問不到時回 unsure:true（呼叫端 core/base.ts、api.ts 會擋下管理動作，回「請稍後再試」，不可以說「沒有權限」）。「沒有回答」不存進快取。
 */
export async function memberContext(sub: string, token: string, need: Need = "show"): Promise<MemberContext> {
  const peek = () => {
    const h = ctxMemory.get(sub);
    return h && !h.old && Date.now() - h.at < CTX_FRESH_MS ? { v: h.value as MemberContext | undefined } : undefined;
  };
  const ready = peek();
  if (ready?.v) return ready.v;
  const ask = () => centralTurn<MemberContext | undefined>(`ctx:${sub}`, peek, () => askContext(sub, token));
  const hit = ctxMemory.get(sub);
  const bg = background();
  if (hit && !hit.old && bg && need !== "act" && !(need !== "show" && hit.failed) && Date.now() - hit.at < CTX_KEEP_MS) {
    if (!centralTurn.busy(`ctx:${sub}`)) bg(ask().catch(() => undefined));
    return hit.value;
  }
  const got = await ask().catch(() => undefined);
  if (got) return got;
  const kept = ctxMemory.get(sub);
  return kept && Date.now() - kept.at < CTX_KEEP_MS ? { ...kept.value, unsure: true } : NO_CONTEXT;
}
async function askContext(sub: string, token: string): Promise<MemberContext | undefined> {
  const res = await callCentral(token, "/v1/eligibility/context");
  const unknown = () => {
    const h = ctxMemory.get(sub);
    if (h) h.failed = true;
    return undefined;
  };
  if (!res || isUnknown(res.status)) return unknown();
  if (res.status === 401) return { roles: [], hglobal: false, center: null, refused: true };
  if (res.status === 403) return { roles: [], hglobal: false, center: null };
  if (!res.ok) return unknown();
  const b = (await res.json().catch(() => null)) as { member_id?: string; roles?: { role?: string }[]; hglobal_verified?: boolean; center?: { key?: string; label?: string } | null } | null;
  if (!b || b.member_id !== sub) return unknown();
  const label = typeof b.center?.label === "string" ? b.center.label.trim().slice(0, 100) : "";
  const value: MemberContext = {
    roles: (b.roles ?? []).map((r) => String(r.role ?? "")).filter(Boolean),
    hglobal: b.hglobal_verified === true,
    center: label ? { key: typeof b.center?.key === "string" && b.center.key ? b.center.key : centerKey(label), label } : null,
  };
  ctxMemory.delete(sub);
  ctxMemory.set(sub, { value, at: Date.now() });
  if (ctxMemory.size > 2000) ctxMemory.delete(ctxMemory.keys().next().value!);
  return value;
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

/**
 * 寫入後，丟掉這位會員在記憶體裡的中央資料快取（下一次讀取會拿到最新的）。職務只標成「要重問」，問不到時還有 5 分鐘內的可以決定畫面。
 * minAgeMs：剛讀到還不到這麼久的不丟（打開 App 帶 fresh=1 時用：短時間一直重新整理不必每次都重問，2026-12-22 一分鐘被擋 1,021 次）。
 */
export function forgetMember(sub: string, minAgeMs = 0): void {
  const keep = (at: number | undefined) => minAgeMs > 0 && at !== undefined && Date.now() - at < minAgeMs;
  for (const [k, h] of [...memo]) if (k.includes(`:${sub}`) && !keep(h.at)) memo.delete(k);
  const c = ctxMemory.get(sub);
  if (c && !keep(c.at)) c.old = true;
}

// ---------- 中央新標準（2026-11-12.10）：webhook 驗簽、服務金鑰查信箱、版本回報 ----------

/** 這份程式採用的中央串接指令版本，以及已做到的平台標準（least_scope 由杜杜龍在中央後台勾選，不在程式內宣稱）。 */
export const INTEGRATED_VERSION = "2026-12-23.1";
export const STANDARDS = ["webhook", "delete_copy", "no_email_copy", "snapshot_reconcile", "in_app_delete"];
export { SIGNATURE_TOLERANCE_SECONDS, verifyWebhook };

let lastReport = 0;
/** 向中央回報採用的串接指令版本與已符合的標準（只有超級管理員的 token 會被接受；每小時最多一次，失敗不影響任何功能）。不等結果的呼叫：一定要用 inBackground() 包住（ctx.waitUntil），否則 App 一回應完連線就被切斷（2026-12-23.1）。 */
export async function reportIntegration(token: string): Promise<void> {
  if (Date.now() - lastReport < 3_600_000) return;
  lastReport = Date.now();
  await callCentral(token, `/v1/apps/${APP_ID}/handoff?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`);
}
