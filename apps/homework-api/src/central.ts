/**
 * 中央會員串接（串接指令 https://id.hglobal1985.com/handoff/homework）。
 * - 驗證 Access Token：RS256、typ=at+jwt、iss/aud＝中央網址、app_id＝check、exp。會員主鍵只用 sub（member_id）。
 * - 超級管理員：以 GET /v1/apps/homework/handoff 確認（中央只接受超級管理員從本 App 呼叫）。
 * - 不保存任何 Amway 資料；日誌不得出現 Token、信箱、姓名。
 */
import { createTokenVerifier, SIGNATURE_TOLERANCE_SECONDS, verifyWebhook } from "../../../packages/server-shared/src/central-verify.ts";
import { createErrorDigest } from "../../../packages/server-shared/src/error-digest.ts";
import { fetchBackupConfig } from "../../../packages/server-shared/src/weekly-backup.ts";
import { createServiceClient } from "../../../packages/server-shared/src/central-service.ts";
export const CENTRAL = "https://id.hglobal1985.com";
export const APP_ID = "homework";
/** 採用的串接指令版本（每次依新版指令更新完才改）。 */
export const INTEGRATED_VERSION = "2026-12-09.11";
/** 已做到的平台標準（只列真的做到的）。 */
export const STANDARDS = ["webhook", "delete_copy", "no_email_copy", "least_scope", "in_app_delete"];

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
let centralFetch: Fetch = (input, init) => fetch(input, init);
/** 前台錯誤統計 → 中央（生態系統功能 3；只送種類、頁面路徑、次數）。 */
export const errorDigest = createErrorDigest({ central: CENTRAL, appId: APP_ID, version: "0.1.0", getFetch: () => centralFetch });
/** 每週備份設定（生態系統功能 4）：讀中央 config.eco_features.weekly_backup；沒有、關閉或連不上回 null（這次不備份）。 */
export const fetchEcoBackupConfig = () => fetchBackupConfig(CENTRAL, APP_ID, () => centralFetch);
/** 測試用：替換對中央的網路請求。 */
export function setCentralFetch(f: Fetch): void {
  centralFetch = f;
  keys.clear();
  memo.clear();
}

// Access Token 驗證：伺服器共用模組（packages/server-shared/src/central-verify.ts，兩個 App 同一份）。
const verifier = createTokenVerifier(CENTRAL, APP_ID, () => centralFetch);
const keys = { clear: verifier.reset };
/** 驗證 Access Token，成功回傳 member_id，失敗回傳 null。 */
export const verifyAccessToken = (token: string): Promise<string | null> => verifier.verify(token);
/** 寄 Email 前向中央查聯絡信箱（伺服器共用模組 central-service.ts；用完即丟，不寫入資料庫或日誌）。 */
const serviceClient = createServiceClient(CENTRAL, APP_ID, () => centralFetch);
export const lookupContactEmails = serviceClient.lookupContactEmails;
/**
 * 一批會員的獎銜與中心（杜杜龍 2026-12-02：後花園點同學的資訊卡不能等很久，也不能時有時無）：後花園一開就整批查好（一次 members/lookup，最多 100 人一包），
 * 記憶體快取 10 分鐘；整批都沒回應（逾時、中央暫時忙碌）時立刻再試一次。查不到的人這次不快取，下次再查。
 */
export async function memberCardInfos(secret: string | undefined, subs: string[]): Promise<Map<string, { rank: string | null; center: string | null; code: string | null }>> {
  const out = new Map<string, { rank: string | null; center: string | null; code: string | null }>();
  const todo: string[] = [];
  for (const sub of new Set(subs)) {
    const hit = memo.get(`cardinfo2:${sub}`);
    if (hit && hit.until > Date.now()) out.set(sub, hit.value as { rank: string | null; center: string | null; code: string | null });
    else todo.push(sub);
  }
  if (!todo.length) return out;
  let got = await serviceClient.lookupMembers(secret, todo, ["rank", "education_center"], "display");
  if (!got.size && secret) got = await serviceClient.lookupMembers(secret, todo, ["rank", "education_center"], "display");
  const text = (v: unknown): string | null => {
    const raw = v && typeof v === "object" && "value" in v ? (v as { value?: unknown }).value : v;
    const first = Array.isArray(raw) ? raw[0] : raw;
    const t = typeof first === "string" ? first : first && typeof first === "object" ? String((first as { label?: unknown }).label ?? (first as { custom_text?: unknown }).custom_text ?? (first as { option?: unknown }).option ?? "") : "";
    const c = t.trim().slice(0, 40);
    return c && c !== "無" && c !== "none" ? c : null;
  };
  for (const sub of todo) {
    const m = got.get(sub);
    const f = (m?.fields ?? {}) as Record<string, unknown>;
    const rankLabel = typeof m?.rank_label === "string" && m.rank_label ? m.rank_label.slice(0, 20) : null;
    const rawCode = f.rank && typeof f.rank === "object" && "value" in f.rank ? (f.rank as { value?: unknown }).value : f.rank;
    const v = { rank: rankLabel, center: text(f.education_center), code: typeof rawCode === "string" && rawCode ? rawCode : null };
    if (m) {
      if (memo.size > 5000) memo.clear();
      memo.set(`cardinfo2:${sub}`, { value: v, until: Date.now() + 600_000 });
    }
    out.set(sub, v);
  }
  return out;
}

let lastCenters: string[] = [];
/**
 * 主辦單位清單（杜杜龍 2026-12-02）：**唯一的正本是會員中心**（地區教育中心詞庫 GET /v1/vocab/suggestions?pool=education_center）。
 * 本 App 不可自行新增名稱；查不到時回傳最近一次成功取得的清單（還沒成功過就是空陣列）；失敗不快取。
 */
export async function centerList(token: string): Promise<string[]> {
  const fresh = await cached("centers", 300_000, async (): Promise<string[] | undefined> => {
    const res = await callCentral(token, "/v1/vocab/suggestions?pool=education_center&q=");
    if (!res?.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { suggestions?: unknown[] } | null;
    const list = (b?.suggestions ?? []).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 300);
    return list.length ? list : undefined;
  });
  if (fresh?.length) lastCenters = fresh;
  return lastCenters;
}

/** 記憶體快取（只放記憶體，不落地）。失敗不快取。 */
const memo = new Map<string, { value: unknown; until: number }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T | undefined>): Promise<T | undefined> {
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const value = await load();
  if (value !== undefined) {
    if (memo.size > 5000) memo.clear();
    memo.set(key, { value, until: Date.now() + ttlMs });
  }
  return value;
}
export function forgetMember(sub: string): void {
  for (const k of [...memo.keys()]) if (k.endsWith(`:${sub}`)) memo.delete(k);
}

async function callCentral(token: string, path: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await centralFetch(CENTRAL + path, {
      ...init,
      headers: { accept: "application/json", authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  }
}

/** 會員本人的顯示名稱與頭像（用本人的 Token 讀；給班主任、組員顯示用）。讀不到回 undefined。 */
export async function ownProfile(sub: string, token: string): Promise<{ name: string; legalName: string; avatarUrl: string | null } | undefined> {
  return cached(`profile:${sub}`, 600_000, async () => {
    const res = await callCentral(token, "/v1/me/profile");
    if (!res?.ok) return undefined;
    const b = (await res.json()) as { fields?: Record<string, { value?: unknown }>; avatar?: { url?: unknown } };
    const v = b.fields?.display_name?.value;
    const a = typeof b.avatar?.url === "string" ? b.avatar.url : "";
    const avatarUrl = a.startsWith("/") ? `${CENTRAL}${a}` : /^https:\/\//.test(a) ? a : null;
    const lg = b.fields?.legal_name?.value;
    return { name: typeof v === "string" ? v.trim().slice(0, 60) : "", legalName: typeof lg === "string" ? lg.trim().slice(0, 60) : "", avatarUrl };
  });
}

/**
 * 會員本人安麗會員編號的國家代碼（ISO 兩碼，例如 TW9475831 → TW）。只給本人看自己的；
 * 即時向中央讀、只放記憶體 10 分鐘，不存資料庫。讀不到回 null（畫面改用台灣）。
 */
export async function ownCountry(sub: string, token: string): Promise<string | null> {
  const r = await cached(`country:${sub}`, 600_000, async () => {
    try {
      const res = await callCentral(token, "/v1/me/profile");
      if (!res?.ok) return null;
      const b = (await res.json()) as { fields?: { member_number?: { value?: unknown } } };
      const v = b.fields?.member_number?.value;
      const first = (Array.isArray(v) ? v[0] : v) as { country?: unknown; number?: unknown } | string | undefined;
      const raw = typeof first === "string" ? first : typeof first?.country === "string" && first.country ? first.country : typeof first?.number === "string" ? first.number : "";
      const m = raw.trim().toUpperCase().match(/^[A-Z]{2}/);
      return m ? m[0] : null;
    } catch {
      return null;
    }
  });
  return r ?? null;
}

/**
 * 另一位會員的國家代碼（參觀同學花園時，旗桿掛他的國旗；杜杜龍 2026-12-02）：服務金鑰＋members/lookup（fields member_number，use=display），
 * 取編號開頭的 ISO 兩碼。要杜杜龍在中央「平台設定」替繳作業勾選 member_number（沒勾中央回 403，這裡回 null＝畫面用台灣旗）。
 * 獨立查詢，不跟獎銜／中心合在一起（欄位沒勾會讓整批失敗）。只放記憶體 10 分鐘，不存資料庫。
 */
export async function memberCountry(secret: string | undefined, sub: string): Promise<string | null> {
  const hit = memo.get(`mcountry:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string | null;
  const got = (await serviceClient.lookupMembers(secret, [sub], ["member_number"], "display")).get(sub);
  if (!got) return null;
  const v = (got.fields as { member_number?: unknown } | undefined)?.member_number;
  const raw0 = v && typeof v === "object" && "value" in v ? (v as { value?: unknown }).value : v;
  const first = (Array.isArray(raw0) ? raw0[0] : raw0) as { country?: unknown; number?: unknown } | string | undefined;
  const raw = typeof first === "string" ? first : typeof first?.country === "string" && first.country ? first.country : typeof first?.number === "string" ? first.number : "";
  const m = raw.trim().toUpperCase().match(/^[A-Z]{2}/);
  const out = m ? m[0] : null;
  memo.set(`mcountry:${sub}`, { value: out, until: Date.now() + 600_000 });
  return out;
}

const asText = (v: unknown, max = 60): string | null => {
  const raw = (v && typeof v === "object" && "value" in v ? (v as { value?: unknown }).value : v) as unknown;
  const first = Array.isArray(raw) ? raw[0] : raw;
  const t = typeof first === "string" ? first : first && typeof first === "object" ? String((first as { number?: unknown }).number ?? "") : "";
  const c = t.trim().slice(0, max);
  return c && c !== "無" ? c : null;
};
/**
 * 「我的」頁要顯示的本人資料（杜杜龍 2026-12-02）：安麗會員編號、中心、上手白金、上手鑽石。
 * 只給本人看自己的；即時向中央讀、只放記憶體 10 分鐘，不存資料庫。讀不到的欄位回 null。
 */
export async function ownAmwayInfo(sub: string, token: string): Promise<{ memberNo: string | null; center: string | null; uplinePlatinum: string | null; uplineDiamond: string | null }> {
  const r = await cached(`amwayinfo:${sub}`, 600_000, async () => {
    const [prof, amway] = await Promise.all([callCentral(token, "/v1/me/profile").catch(() => null), callCentral(token, "/v1/me/amway").catch(() => null)]);
    let memberNo: string | null = null;
    if (prof?.ok) {
      const b = (await prof.json().catch(() => ({}))) as { fields?: { member_number?: { value?: unknown } } };
      const v = b.fields?.member_number?.value;
      const first = (Array.isArray(v) ? v[0] : v) as { country?: unknown; number?: unknown } | string | undefined;
      if (typeof first === "string") memberNo = first.trim().slice(0, 30) || null;
      else if (first && typeof first.number === "string") {
        const c = typeof first.country === "string" ? first.country : "";
        memberNo = (first.number.toUpperCase().startsWith(c.toUpperCase()) ? first.number : `${c}${first.number}`).trim().slice(0, 30) || null;
      }
    }
    const f = amway?.ok ? (((await amway.json().catch(() => ({}))) as { fields?: Record<string, unknown> }).fields ?? {}) : {};
    return { memberNo, center: asText(f.education_center), uplinePlatinum: asText(f.upline_platinum), uplineDiamond: asText(f.upline_diamond) };
  });
  return r ?? { memberNo: null, center: null, uplinePlatinum: null, uplineDiamond: null };
}

/**
 * 會員本人的獎銜中文名稱（只給本人看自己的；Amway 資料不存資料庫，只放記憶體 10 分鐘）。
 * 讀不到（沒有 amway 權限、不是 Amway 會員、沒填、選「無」）一律回 null，不影響其他功能。
 */
export async function ownRankLabel(sub: string, token: string): Promise<string | null> {
  const r = await cached(`rank:${sub}`, 600_000, async () => {
    try {
      const me = await callCentral(token, "/v1/me/amway");
      if (!me?.ok) return null;
      const b = (await me.json()) as { fields?: { rank?: { value?: unknown } | unknown } };
      const raw = (b.fields?.rank as { value?: unknown } | undefined)?.value ?? b.fields?.rank;
      const code = typeof raw === "string" ? raw : "";
      if (!code || code === "none") return null;
      const df = await callCentral(token, "/v1/amway/field-definitions");
      if (!df?.ok) return null;
      const d = (await df.json()) as any;
      const list: any[] = Array.isArray(d?.fields) ? d.fields : Object.values(d?.fields ?? d ?? {});
      const rank = list.find((f: any) => f?.key === "rank" || f?.field_key === "rank") ?? d?.fields?.rank ?? d?.rank;
      const opt = (rank?.options ?? []).find((o: any) => o?.value === code || o?.code === code);
      const label = typeof opt?.label === "string" ? opt.label : "";
      return label.replace(/^創辦人$/, "F").slice(0, 20) || null;
    } catch {
      return null;
    }
  });
  return r ?? null;
}

/**
 * 是否為中央的超級管理員：GET /v1/apps/homework/handoff 只有超級管理員、而且只有本 App 的登入能呼叫成功。
 * 順便完成「回報串接版本與標準符合度」。查不到一律當作不是（fail closed），成功結果快取 10 分鐘。
 */
export async function isSuperAdmin(sub: string, token: string): Promise<boolean> {
  const r = await cached(`super:${sub}`, 600_000, async () => {
    const res = await callCentral(token, `/v1/apps/${APP_ID}/handoff?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`);
    if (!res) return undefined;
    if (res.ok) return true;
    if (res.status === 401 || res.status === 403) return false;
    return undefined;
  });
  return r === true;
}

export { SIGNATURE_TOLERANCE_SECONDS, verifyWebhook };

/**
 * 「鑽石以上」的獎銜代碼集合（杜杜龍 2026-12-03：一律以中央會員的獎銜階梯順序判斷，不用名稱猜）。
 * field-definitions 的 rank 選項由低到高；從「鑽石」那一階（依中央給的名稱 label_en／label 找，不看代碼）起往後都算。讀不到回 undefined（不快取失敗）。
 */
export async function diamondUpCodes(token: string): Promise<Set<string> | undefined> {
  return cached("diamond-up", 300_000, async () => {
    const df = await callCentral(token, "/v1/amway/field-definitions");
    if (!df?.ok) return undefined;
    const d = (await df.json().catch(() => null)) as any;
    const list: any[] = Array.isArray(d?.fields) ? d.fields : Object.values(d?.fields ?? d ?? {});
    const rank = list.find((f: any) => f?.key === "rank" || f?.field_key === "rank") ?? d?.fields?.rank ?? d?.rank;
    const opts: any[] = rank?.options ?? [];
    const codes: string[] = opts.map((o: any) => (typeof o?.value === "string" ? o.value : typeof o?.code === "string" ? o.code : ""));
    // 不寫死獎銜代碼（串接指令 2026-12-09.11 第 62 項）：用中央給的名稱找「鑽石」那一階
    const at = diamondIndex(opts);
    return at < 0 ? undefined : new Set(codes.slice(at).filter(Boolean));
  });
}
/** rank 選項裡「鑽石」那一階的位置：比對中央給的名稱（label_en「Diamond」或中文 label「鑽石」），不看代碼；找不到回 -1。 */
export function diamondIndex(options: { value?: unknown; label?: unknown; label_en?: unknown }[]): number {
  return options.findIndex((o) => o?.label_en === "Diamond" || (typeof o?.label === "string" && o.label.trim() === "鑽石"));
}
/** 本人的獎銜代碼（只放記憶體；沒有或選「無」為 null）。 */
export async function ownRankCode(sub: string, token: string): Promise<string | null> {
  const r = await cached(`rankcode:${sub}`, 600_000, async () => {
    const me = await callCentral(token, "/v1/me/amway");
    if (!me?.ok) return undefined;
    const b = (await me.json().catch(() => null)) as { fields?: { rank?: { value?: unknown } | unknown } } | null;
    const raw = (b?.fields?.rank as { value?: unknown } | undefined)?.value ?? b?.fields?.rank;
    return typeof raw === "string" && raw !== "none" ? raw : "";
  });
  return r || null;
}
