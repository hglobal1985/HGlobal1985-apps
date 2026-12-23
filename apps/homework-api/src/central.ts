/**
 * 中央會員串接（串接指令 https://id.hglobal1985.com/handoff/homework）。
 * - 驗證 Access Token：RS256、typ=at+jwt、iss/aud＝中央網址、app_id＝check、exp。會員主鍵只用 sub（member_id）。
 * - 超級管理員：以 GET /v1/apps/homework/handoff 確認（中央只接受超級管理員從本 App 呼叫）。
 * - 不保存任何 Amway 資料；日誌不得出現 Token、信箱、姓名。
 */
import { createTokenVerifier, SIGNATURE_TOLERANCE_SECONDS, verifyWebhook } from "../../../packages/server-shared/src/central-verify.ts";
import { createErrorDigest } from "../../../packages/server-shared/src/error-digest.ts";
import { fetchBackupConfig } from "../../../packages/server-shared/src/weekly-backup.ts";
import { createCentralFetch, isUnknown } from "../../../packages/server-shared/src/central-ask.ts";
import { createTurns } from "../../../packages/server-shared/src/request-scope.ts";
import { createServiceClient } from "../../../packages/server-shared/src/central-service.ts";
export const CENTRAL = "https://id.hglobal1985.com";
export const APP_ID = "homework";
/** 採用的串接指令版本（每次依新版指令更新完才改）。 */
export const INTEGRATED_VERSION = "2026-12-09.11";
/** 已做到的平台標準（只列真的做到的）。 */
export const STANDARDS = ["webhook", "delete_copy", "no_email_copy", "least_scope", "in_app_delete"];

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
let innerFetch: Fetch = (input, init) => fetch(input, init);
/** 對會員中心的請求（三款 App 同一份 central-ask.ts）：查詢類照 Retry-After 自動再問，寫入類只送一次；5xx、429、逾時＝「暫時不知道」（2026-12-23.1）。 */
const centralFetch = createCentralFetch(() => innerFetch);
/** 前台錯誤統計 → 中央（生態系統功能 3；只送種類、頁面路徑、次數）。 */
export const errorDigest = createErrorDigest({ central: CENTRAL, appId: APP_ID, version: "0.1.0", getFetch: () => centralFetch });
/** 每週備份設定（生態系統功能 4）：讀中央 config.eco_features.weekly_backup；沒有、關閉或連不上回 null（這次不備份）。 */
export const fetchEcoBackupConfig = () => fetchBackupConfig(CENTRAL, APP_ID, () => centralFetch);
/** 測試用：替換對中央的網路請求。 */
export function setCentralFetch(f: Fetch): void {
  innerFetch = f;
  centralFetch.reset();
  keys.clear();
  memo.clear();
  supers.clear();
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
 * 記憶體快取 10 分鐘；中央沒有回答（5xx、429、逾時）的人這次不快取、下次再查，並用 onUnknown 告訴呼叫端這份還不完整。
 */
export async function memberCardInfos(secret: string | undefined, subs: string[], onUnknown?: () => void): Promise<Map<string, { rank: string | null; center: string | null; code: string | null }>> {
  const out = new Map<string, { rank: string | null; center: string | null; code: string | null }>();
  const todo: string[] = [];
  for (const sub of new Set(subs)) {
    const hit = memo.get(`cardinfo2:${sub}`);
    if (hit && hit.until > Date.now()) out.set(sub, hit.value as { rank: string | null; center: string | null; code: string | null });
    else todo.push(sub);
  }
  if (!todo.length) return out;
  const unknown = new Set<string>();
  const got = await serviceClient.lookupMembers(secret, todo, ["rank", "education_center"], "display", (ids) => ids.forEach((id) => unknown.add(id)));
  if (unknown.size) onUnknown?.();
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
    if (secret && !unknown.has(sub)) {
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

/** 記憶體快取（只放記憶體，不落地）。load 回 undefined＝暫時不知道，不快取；同時好幾個地方要同一份時只問一次。 */
const memo = new Map<string, { value: unknown; until: number }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T | undefined>): Promise<T | undefined> {
  const peek = () => {
    const hit = memo.get(key);
    return hit && hit.until > Date.now() ? { v: hit.value as T | undefined } : undefined;
  };
  return turn(key, peek, async () => {
    const value = await load();
    if (value !== undefined) {
      if (memo.size > 5000) memo.clear();
      memo.set(key, { value, until: Date.now() + ttlMs });
    }
    return value;
  });
}
const turn = createTurns();
/** 會員中心的回答：res＝有明確回答（含 403、404）；undefined＝暫時不知道（5xx、429、逾時、401 憑證要換）。 */
const answered = (res: Response | null): res is Response => !!res && !isUnknown(res.status) && res.status !== 401;
export function forgetMember(sub: string): void {
  for (const k of [...memo.keys()]) if (k.endsWith(`:${sub}`)) memo.delete(k);
  supers.delete(sub);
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
  return (await ownFacts(sub, token))?.who ?? undefined;
}

type MemberNumber = { country?: unknown; number?: unknown } | string | undefined;
type OwnFacts = { who: { name: string; legalName: string; avatarUrl: string | null } | null; country: string | null; memberNo: string | null };
/**
 * 本人的基本資料（/v1/me/profile）：姓名、頭像、會員編號、國家一次讀好共用（原本每個用途各問一次，會員中心回報太頻繁，2026-12-23）。
 * undefined＝暫時不知道（不快取）；會員中心明確說不能讀就是空的。
 */
async function ownFacts(sub: string, token: string): Promise<OwnFacts | undefined> {
  return cached(`profile:${sub}`, 600_000, async (): Promise<OwnFacts | undefined> => {
    const res = await callCentral(token, "/v1/me/profile");
    if (!answered(res)) return undefined;
    if (!res.ok) return { who: null, country: null, memberNo: null };
    const b = (await res.json().catch(() => null)) as { fields?: Record<string, { value?: unknown }>; avatar?: { url?: unknown } } | null;
    if (!b) return undefined;
    const mv = b.fields?.member_number?.value;
    const first = (Array.isArray(mv) ? mv[0] : mv) as MemberNumber;
    const v = b.fields?.display_name?.value;
    const a = typeof b.avatar?.url === "string" ? b.avatar.url : "";
    const avatarUrl = a.startsWith("/") ? `${CENTRAL}${a}` : /^https:\/\//.test(a) ? a : null;
    const lg = b.fields?.legal_name?.value;
    return { who: { name: typeof v === "string" ? v.trim().slice(0, 60) : "", legalName: typeof lg === "string" ? lg.trim().slice(0, 60) : "", avatarUrl }, country: countryOf(first), memberNo: memberNoOf(first) };
  });
}

/** 會員編號開頭的國家代碼（ISO 兩碼，例如 TW9475831 → TW）；看不出來回 null。 */
function countryOf(first: MemberNumber): string | null {
  const raw = typeof first === "string" ? first : typeof first?.country === "string" && first.country ? first.country : typeof first?.number === "string" ? first.number : "";
  return raw.trim().toUpperCase().match(/^[A-Z]{2}/)?.[0] ?? null;
}
function memberNoOf(first: MemberNumber): string | null {
  if (typeof first === "string") return first.trim().slice(0, 30) || null;
  if (!first || typeof first.number !== "string") return null;
  const c = typeof first.country === "string" ? first.country : "";
  return (first.number.toUpperCase().startsWith(c.toUpperCase()) ? first.number : `${c}${first.number}`).trim().slice(0, 30) || null;
}

/** 會員本人安麗會員編號的國家代碼。只給本人看自己的；只放記憶體 10 分鐘，不存資料庫。沒有＝null（畫面改用台灣）；undefined＝暫時不知道。 */
export async function ownCountry(sub: string, token: string): Promise<string | null | undefined> {
  return (await ownFacts(sub, token))?.country;
}

/**
 * 另一位會員的國家代碼（參觀同學花園時，旗桿掛他的國旗；杜杜龍 2026-12-02）：服務金鑰＋members/lookup（fields member_number，use=display），
 * 取編號開頭的 ISO 兩碼。要杜杜龍在中央「平台設定」替繳作業勾選 member_number（沒勾中央回 403，這裡回 null＝畫面用台灣旗）。
 * 獨立查詢，不跟獎銜／中心合在一起（欄位沒勾會讓整批失敗）。只放記憶體 10 分鐘，不存資料庫。
 */
export async function memberCountry(secret: string | undefined, sub: string): Promise<string | null> {
  const hit = memo.get(`mcountry:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string | null;
  let unknown = false;
  const got = (await serviceClient.lookupMembers(secret, [sub], ["member_number"], "display", () => (unknown = true))).get(sub);
  if (!secret || unknown) return null; // 暫時不知道：先用台灣旗，不快取
  const v = (got?.fields as { member_number?: unknown } | undefined)?.member_number;
  const raw0 = v && typeof v === "object" && "value" in v ? (v as { value?: unknown }).value : v;
  const out = countryOf((Array.isArray(raw0) ? raw0[0] : raw0) as MemberNumber);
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
type OwnAmway = { rankCode: string; center: string | null; uplinePlatinum: string | null; uplineDiamond: string | null };
/** 本人的 Amway 資料（/v1/me/amway；獎銜、中心、上手一次讀好共用；只放記憶體 10 分鐘，不存資料庫）。undefined＝暫時不知道；沒有權限或不是 Amway 會員＝空的。 */
async function ownAmway(sub: string, token: string): Promise<OwnAmway | undefined> {
  return cached(`amway:${sub}`, 600_000, async (): Promise<OwnAmway | undefined> => {
    const res = await callCentral(token, "/v1/me/amway");
    if (!answered(res)) return undefined;
    const b = res.ok ? ((await res.json().catch(() => null)) as { fields?: Record<string, unknown> } | null) : {};
    if (!b) return undefined;
    const f = b.fields ?? {};
    const raw = (f.rank as { value?: unknown } | undefined)?.value ?? f.rank;
    return { rankCode: typeof raw === "string" && raw !== "none" ? raw : "", center: asText(f.education_center), uplinePlatinum: asText(f.upline_platinum), uplineDiamond: asText(f.upline_diamond) };
  });
}
/**
 * 「我的」頁要顯示的本人資料（杜杜龍 2026-12-02）：安麗會員編號、中心、上手白金、上手鑽石。
 * 只給本人看自己的；即時向中央讀、只放記憶體 10 分鐘，不存資料庫。讀不到的欄位回 null；unsure＝會員中心有一項暫時沒有回答。
 */
export async function ownAmwayInfo(sub: string, token: string): Promise<{ memberNo: string | null; center: string | null; uplinePlatinum: string | null; uplineDiamond: string | null; unsure: boolean }> {
  const [p, a] = await Promise.all([ownFacts(sub, token), ownAmway(sub, token)]);
  return { memberNo: p?.memberNo ?? null, center: a?.center ?? null, uplinePlatinum: a?.uplinePlatinum ?? null, uplineDiamond: a?.uplineDiamond ?? null, unsure: !p || !a };
}

/** 獎銜選項（/v1/amway/field-definitions；大家都一樣，記憶體 5 分鐘）。undefined＝暫時不知道。 */
type RankOption = { value?: unknown; code?: unknown; label?: unknown; label_en?: unknown };
async function rankOptions(token: string): Promise<RankOption[] | undefined> {
  return cached("rank-options", 300_000, async () => {
    const df = await callCentral(token, "/v1/amway/field-definitions");
    if (!df?.ok) return undefined;
    const d = (await df.json().catch(() => null)) as any;
    const list: any[] = Array.isArray(d?.fields) ? d.fields : Object.values(d?.fields ?? d ?? {});
    const rank = list.find((f: any) => f?.key === "rank" || f?.field_key === "rank") ?? d?.fields?.rank ?? d?.rank;
    const opts = rank?.options;
    return Array.isArray(opts) && opts.length ? (opts as RankOption[]) : undefined;
  });
}
const codeOf = (o: RankOption): string => (typeof o?.value === "string" ? o.value : typeof o?.code === "string" ? o.code : "");

/**
 * 會員本人的獎銜中文名稱（只給本人看自己的；Amway 資料不存資料庫，只放記憶體 10 分鐘）。
 * 沒有 amway 權限、不是 Amway 會員、沒填、選「無」回 null；undefined＝暫時不知道。
 */
export async function ownRankLabel(sub: string, token: string): Promise<string | null | undefined> {
  const me = await ownAmway(sub, token);
  if (!me) return undefined;
  if (!me.rankCode) return null;
  const opts = await rankOptions(token);
  if (!opts) return undefined;
  const opt = opts.find((o) => o?.value === me.rankCode || o?.code === me.rankCode);
  return (typeof opt?.label === "string" ? opt.label : "").replace(/^創辦人$/, "F").slice(0, 20) || null;
}

/** 超級管理員的答案（只放記憶體；at＝問到的時間）。「暫時不知道」不會放進來。 */
const supers = new Map<string, { yes: boolean; at: number }>();
const SUPER_FRESH_MS = 60_000;
const SUPER_KEEP_MS = 300_000;
const NOT_SUPER_MS = 600_000;
/**
 * 是否為中央的超級管理員：GET /v1/apps/homework/handoff 只有超級管理員、而且只有本 App 的登入能呼叫成功。
 * 順便完成「回報串接版本與標準符合度」。
 * 回 undefined＝會員中心這次沒有回答（5xx、429、逾時），不可以當成「不是」（2026-12-23.1）；"expired"＝登入憑證要先換新再問。
 * live＝真的要執行管理動作：只認 1 分鐘內問到的答案；只是決定畫面時，問不到可以沿用 5 分鐘內的「是」。
 */
export async function isSuperAdmin(sub: string, token: string, live: boolean): Promise<boolean | undefined | "expired"> {
  const hit = supers.get(sub);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < (hit.yes ? SUPER_FRESH_MS : NOT_SUPER_MS)) return hit.yes;
  const res = await callCentral(token, `/v1/apps/${APP_ID}/handoff?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`);
  if (res?.status === 401) return "expired";
  if (answered(res)) {
    if (supers.size > 5000) supers.clear();
    supers.set(sub, { yes: res.ok, at: Date.now() });
    return res.ok;
  }
  return hit?.yes && age < SUPER_KEEP_MS && !live ? true : undefined;
}

export { SIGNATURE_TOLERANCE_SECONDS, verifyWebhook };

/**
 * 「鑽石以上」的獎銜代碼集合（杜杜龍 2026-12-03：一律以中央會員的獎銜階梯順序判斷，不用名稱猜）。
 * field-definitions 的 rank 選項由低到高；從「鑽石」那一階（依中央給的名稱 label_en／label 找，不看代碼）起往後都算。讀不到回 undefined（不快取失敗）。
 */
export async function diamondUpCodes(token: string): Promise<Set<string> | undefined> {
  const opts = await rankOptions(token);
  // 不寫死獎銜代碼（串接指令 2026-12-09.11 第 62 項）：用中央給的名稱找「鑽石」那一階
  const at = opts ? diamondIndex(opts) : -1;
  return at < 0 ? undefined : new Set(opts!.map(codeOf).slice(at).filter(Boolean));
}
/** rank 選項裡「鑽石」那一階的位置：比對中央給的名稱（label_en「Diamond」或中文 label「鑽石」），不看代碼；找不到回 -1。 */
export function diamondIndex(options: { value?: unknown; label?: unknown; label_en?: unknown }[]): number {
  return options.findIndex((o) => o?.label_en === "Diamond" || (typeof o?.label === "string" && o.label.trim() === "鑽石"));
}
/** 本人的獎銜代碼（只放記憶體；沒有或選「無」為 null；undefined＝暫時不知道）。 */
export async function ownRankCode(sub: string, token: string): Promise<string | null | undefined> {
  const me = await ownAmway(sub, token);
  return me ? me.rankCode || null : undefined;
}
