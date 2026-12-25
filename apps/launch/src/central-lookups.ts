/** 中央會員串接：服務金鑰查詢（聯絡信箱、上手、真實姓名、中心、分享者獎銜）（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
import { createServiceClient, type ContactPurpose } from "../../../packages/server-shared/src/central-service.ts";
import { APP_ID, CENTRAL, centralFetch, isUnknown, logCall, memo } from "./central-base.ts";
import type { RankBadgeArt } from "./contract/members-courses.ts";


// 服務 Token 與聯絡查詢：伺服器共用模組（packages/server-shared/src/central-service.ts，兩個 App 同一份）。
const svc = createServiceClient(CENTRAL, APP_ID, () => centralFetch);
export const serviceToken = svc.token;
export type { ContactPurpose };
export const lookupContactEmails = svc.lookupContactEmails;

/**
 * 報名名單的「上手白金、上手鑽石」（Amway 資料，杜杜龍 2026-11-20；串接指令 2026-11-20.2）：
 * 用服務 Token 呼叫 POST /v1/apps/learn/members/lookup（fields＝upline_platinum、upline_diamond，use＝display），一次最多 100 個會員。
 * **不寫資料庫、不寫日誌**；只放記憶體短暫快取 10 分鐘（含「沒填」的結果）。失敗、403、422、429、逾時一律當作沒有資料（畫面顯示「未提供」，不快取）。
 * 回傳 undefined＝這次中央沒有回應（整批「未提供」）。
 */
export type Upline = { platinum: string | null; diamond: string | null };
/** 最近一次讀不到上手資料的原因（只有狀態碼與中央的錯誤代碼，不含任何會員資料；報名名單畫面顯示給管理者除錯用）。 */
export let lastUplineError = "";
export async function lookupUplines(secret: string | undefined, subs: string[]): Promise<Map<string, Upline> | undefined> {
  const out = new Map<string, Upline>();
  const ids = [...new Set(subs)].slice(0, 5000);
  const need: string[] = [];
  const now = Date.now();
  lastUplineError = "";
  for (const id of ids) {
    const hit = memo.get(`upl:${id}`);
    if (hit && hit.until > now) out.set(id, hit.value as Upline);
    else need.push(id);
  }
  if (!need.length) return out;
  if (!secret) {
    lastUplineError = "沒有設定中央服務金鑰（CENTRAL_SERVICE_SECRET）";
    return undefined;
  }
  const token = await serviceToken(secret);
  if (!token) {
    lastUplineError = "向中央取得服務 Token 失敗";
    return undefined;
  }
  let failed = false;
  const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 100) : null);
  const none: Upline = { platinum: null, diamond: null };
  for (let i = 0; i < need.length; i += 100) {
    let chunk = need.slice(i, i + 100);
    // 中央只要有一個會員編號格式不合（422 member_ids.N）就整批退回：把那一筆剔除（當作沒有資料）後重送，最多重送 20 次。
    for (let attempt = 0; chunk.length && attempt < 20; attempt++) {
      const t0 = Date.now();
      try {
        const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ member_ids: chunk, fields: ["upline_platinum", "upline_diamond"], use: "display" }),
          signal: AbortSignal.timeout(8000),
        });
        logCall(token, "/v1/apps/learn/members/lookup", Date.now() - t0);
        if (res.status === 401) svc.forget();
        if (!res.ok) {
          const eb = (await res.json().catch(() => null)) as { error?: { code?: unknown; message?: unknown; details?: { field_key?: unknown } } } | null;
          const bad = res.status === 422 && typeof eb?.error?.details?.field_key === "string" ? /^member_ids\.(\d+)$/.exec(eb.error.details.field_key) : null;
          if (bad && Number(bad[1]) < chunk.length) {
            const dropped = chunk[Number(bad[1])]!;
            out.set(dropped, none);
            memo.set(`upl:${dropped}`, { value: none, until: Date.now() + 600_000 });
            chunk = chunk.filter((_, k) => k !== Number(bad[1]));
            continue;
          }
          failed = true;
          // 只顯示狀態碼、錯誤代碼與中央的錯誤說明（欄位名稱等，不含會員資料）；除錯用，長度有限制。
          const msg = typeof eb?.error?.message === "string" ? eb.error.message.slice(0, 200) : "";
          const det = eb?.error?.details !== undefined ? JSON.stringify(eb.error.details).slice(0, 200) : "";
          lastUplineError = `中央回應 ${res.status}${typeof eb?.error?.code === "string" ? `（${eb.error.code.slice(0, 40).replace(/[^\w.-]/g, "")}）` : ""}${msg ? `：${msg}` : ""}${det && det !== "{}" ? ` ${det}` : ""}`;
          break;
        }
        const b = (await res.json().catch(() => null)) as { members?: unknown[]; not_found?: unknown[] } | null;
        if (!Array.isArray(b?.members)) lastUplineError = "中央回傳的格式不是預期的（沒有 members 清單）";
        const notFound = new Set((b?.not_found ?? []).filter((x): x is string => typeof x === "string"));
        for (const raw of b?.members ?? []) {
          const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown>; upline_platinum?: unknown; upline_diamond?: unknown };
          const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
          if (!id) continue;
          const f = m.fields ?? {};
          const pick = (k: "upline_platinum" | "upline_diamond") => text(f[k] ?? m[k]);
          const val: Upline = { platinum: pick("upline_platinum"), diamond: pick("upline_diamond") };
          out.set(id, val);
          memo.set(`upl:${id}`, { value: val, until: Date.now() + 600_000 });
        }
        for (const id of notFound) out.set(id, none);
        break;
      } catch {
        failed = true;
        lastUplineError = "連線逾時或失敗";
        break;
      }
    }
  }
  return failed && !out.size ? undefined : out;
}

/**
 * 審核通知用：申請人的本名（杜杜龍 2026-11-23：通知裡的審核申請要顯示本名與上手白金／鑽石）。
 * 與上手分開查（欄位 legal_name 要杜杜龍在中央「平台設定」勾選，沒勾回 403 就整批當作沒有，不影響上手查詢）；
 * 只放記憶體 10 分鐘、不寫資料庫與日誌，失敗不快取。
 */
export async function lookupLegalNames(secret: string | undefined, subs: string[], /** 會員中心這次沒有回答（不是「沒有名字」）。 */ onUnknown?: () => void): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(subs)].slice(0, 100);
  const need: string[] = [];
  for (const id of ids) {
    const hit = memo.get(`lgl:${id}`);
    if (hit && hit.until > Date.now()) {
      if (hit.value) out.set(id, hit.value as string);
    } else need.push(id);
  }
  if (!need.length || !secret) return out;
  const token = await serviceToken(secret);
  if (!token) return onUnknown?.(), out;
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: need, fields: ["legal_name"], use: "display" }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) svc.forget();
    if (res.status === 401 || isUnknown(res.status)) onUnknown?.();
    if (!res.ok) return out;
    const b = (await res.json().catch(() => null)) as { members?: unknown[] } | null;
    for (const raw of b?.members ?? []) {
      const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown>; legal_name?: unknown };
      const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
      const v = m.fields?.legal_name ?? m.legal_name;
      const name = typeof v === "string" ? v.trim().slice(0, 50) : "";
      if (!id) continue;
      memo.set(`lgl:${id}`, { value: name, until: Date.now() + 600_000 });
      if (name) out.set(id, name);
    }
  } catch {
    onUnknown?.(); // 讀不到就只顯示暱稱
  }
  return out;
}

/**
 * 會員所屬教育中心（杜杜龍 2026-11-26，食譜「更換上傳者」時自動帶入新上傳者的中心）：用服務 Token 呼叫 members/lookup 讀 education_center（use＝display）；
 * 只放記憶體快取 10 分鐘。**需要杜杜龍在中央「平台設定」替這款 App 勾選 education_center**，沒勾（403）、失敗、逾時一律回空，呼叫端就不填中心。
 */
export async function lookupCenterLabels(secret: string | undefined, subs: string[], /** 會員中心這次沒有回答（不是「沒有中心」）。 */ onUnknown?: () => void): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(subs)].slice(0, 100);
  const need: string[] = [];
  for (const id of ids) {
    const hit = memo.get(`ctr:${id}`);
    if (hit && hit.until > Date.now()) {
      if (hit.value) out.set(id, hit.value as string);
    } else need.push(id);
  }
  if (!need.length || !secret) return out;
  const token = await serviceToken(secret);
  if (!token) return onUnknown?.(), out;
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: need, fields: ["education_center"], use: "display" }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) svc.forget();
    if (res.status === 401 || isUnknown(res.status)) onUnknown?.();
    if (!res.ok) return out;
    const b = (await res.json().catch(() => null)) as { members?: unknown[] } | null;
    for (const raw of b?.members ?? []) {
      const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown> };
      const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
      const v = m.fields?.education_center;
      const label = typeof v === "string" ? v : v && typeof v === "object" ? ([(v as Record<string, unknown>).label, (v as Record<string, unknown>).name, (v as Record<string, unknown>).value].find((x) => typeof x === "string" && x) as string | undefined) ?? "" : "";
      if (!id) continue;
      memo.set(`ctr:${id}`, { value: label.trim().slice(0, 60), until: Date.now() + 600_000 });
      if (label.trim()) out.set(id, label.trim().slice(0, 60));
    }
  } catch {
    onUnknown?.();
    /* 讀不到就不填中心 */
  }
  return out;
}

/**
 * 是不是寰宇（串接指令 2026-12-16.1 三、29，杜杜龍 2026-12-16）：中央直接回答 hglobal（true＝寰宇、false＝確定不是、null＝資料不足）與 identity。
 * 用服務 Token 呼叫 members/lookup（fields＝hglobal、identity），每批最多 100 人。查不到的會員不放進結果；整批失敗回 null（呼叫端就不動資料庫）。
 */
export async function lookupHglobal(secret: string | undefined, subs: string[]): Promise<Map<string, { hglobal: boolean | null; identity: string | null }> | null> {
  const out = new Map<string, { hglobal: boolean | null; identity: string | null }>();
  const ids = [...new Set(subs)].filter(Boolean);
  if (!ids.length) return out;
  if (!secret) return null;
  const token = await serviceToken(secret);
  if (!token) return null;
  for (let i = 0; i < ids.length; i += 100) {
    try {
      const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ member_ids: ids.slice(i, i + 100), fields: ["hglobal", "identity"], use: "display" }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 401) svc.forget();
      if (!res.ok) return i ? out : null;
      const b = (await res.json().catch(() => null)) as { members?: unknown[] } | null;
      for (const raw of b?.members ?? []) {
        const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown> };
        const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
        if (!id) continue;
        const h = m.fields?.hglobal;
        const idv = m.fields?.identity;
        const identity = typeof idv === "string" ? idv : idv && typeof idv === "object" ? ([(idv as Record<string, unknown>).value, (idv as Record<string, unknown>).code, (idv as Record<string, unknown>).label].find((x) => typeof x === "string" && x) as string | undefined) ?? null : null;
        out.set(id, { hglobal: h === true ? true : h === false ? false : null, identity: identity ? identity.slice(0, 40) : null });
      }
    } catch {
      return i ? out : null;
    }
  }
  return out;
}

/**
 * 清單分享者名片的獎銜與獎章圖（杜杜龍 2026-11-21；Amway 資料，**不寫資料庫、不寫日誌**，只放記憶體短暫快取 10 分鐘）：
 * 串接指令 2026-11-22.1：用服務 Token 呼叫 `POST /v1/apps/learn/members/lookup`（fields＝rank，use＝display），
 * 中央直接回 `rank_label`（獎銜中文名稱）與 `rank_badge`（`badge_url`＋`badge:{width,height,art_top,art_bottom}`）；
 * 服務 Token 讀不了 field-definitions，所以不再自己對照。沒開 Amway 或獎銜未審核＝全是 null，只顯示頭像與姓名。
 * 失敗、403（平台設定沒勾 rank）、422、429、逾時一律回 null，不快取失敗；失敗原因只記狀態碼與錯誤代碼。
 */
/** 中央提供的獎銜徽章：公開完整網址＋圖片寬高＋圖案本體的上下左右緣（串接指令 2026-12-09.13 補左右緣）＋同版本最高那張圖的高度。 */
export type RankBadgeInfo = { url: string; width: number; height: number; top: number; bottom: number; left: number; right: number; plate?: number; display?: number; ref: number };
/** 中央 badge 物件的原始格式。 */
export type CentralBadgeRaw = { width?: unknown; height?: unknown; art_top?: unknown; art_bottom?: unknown; art_left?: unknown; art_right?: unknown; plate_width?: unknown; plate_display?: unknown; ref_height?: unknown } | null | undefined;
const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
/**
 * 中央的 {badge_url, badge} 轉成 RankBadgeInfo（全站唯一一份）：網址必須是 https 完整網址、寬高與上下緣要齊全，否則當作沒有徽章。
 * 左右緣（2026-12-09.13 新增）沒給或不合理就當作整張寬；ref_height 沒給就等於圖高。
 */
export function parseCentralBadge(url: unknown, m: CentralBadgeRaw): RankBadgeInfo | null {
  if (typeof url !== "string" || !/^https:\/\//.test(url) || !m || ![m.width, m.height, m.art_top, m.art_bottom].every(num) || !((m.height as number) > 0) || !((m.width as number) > 0)) return null;
  const width = m.width as number;
  const sides = num(m.art_left) && num(m.art_right) && m.art_left >= 0 && m.art_right > m.art_left && m.art_right <= width;
  // 真實寬度與顯示寬度（串接指令 2026-12-09.15）：兩個都合理才帶，否則畫面退回「外框寬度一樣」。
  const real = num(m.plate_width) && m.plate_width > 0 && num(m.plate_display) && m.plate_display > 0 && m.plate_display <= 200;
  return { url, width, height: m.height as number, top: m.art_top as number, bottom: m.art_bottom as number, left: sides ? (m.art_left as number) : 0, right: sides ? (m.art_right as number) : width, ...(real ? { plate: m.plate_width as number, display: m.plate_display as number } : {}), ref: num(m.ref_height) && m.ref_height > 0 ? m.ref_height : (m.height as number) };
}
/** 給畫面用的尺寸資訊（不含網址）。 */
export const badgeArtOf = (b: RankBadgeInfo | null | undefined): RankBadgeArt | null => (b ? { width: b.width, height: b.height, top: b.top, bottom: b.bottom, left: b.left, right: b.right, ...(b.plate && b.display ? { plate: b.plate, display: b.display } : {}), ref: b.ref } : null);
/** rankCode：中央 fields.rank 的獎銜代碼（顯示別人的獎章時，用來對照「看的人」自己選的版本；只放記憶體）。 */
export type SharerRank = { rankLabel: string; rankBadge: string | null; rankBadgeArt: RankBadgeArt | null; rankCode?: string | null };
export let lastSharerError = "";
export function parseSharerRank(m: { rank_label?: unknown; rank_badge?: unknown; fields?: Record<string, unknown> }): SharerRank | null {
  const label = typeof m.rank_label === "string" ? m.rank_label.trim() : typeof m.fields?.rank_label === "string" ? (m.fields.rank_label as string).trim() : "";
  if (!label) return null;
  const rb = (m.rank_badge ?? m.fields?.rank_badge) as { badge_url?: unknown; badge?: CentralBadgeRaw } | null | undefined;
  const b = parseCentralBadge(rb?.badge_url, rb?.badge);
  const code = typeof m.fields?.rank === "string" && m.fields.rank.trim() ? m.fields.rank.trim().slice(0, 60) : null;
  return { rankLabel: label.slice(0, 30), rankBadge: b?.url ?? null, rankBadgeArt: badgeArtOf(b), rankCode: code };
}
export async function lookupSharerRank(secret: string | undefined, sub: string, /** 會員中心這次沒有回答（不是「沒有獎銜」）。 */ onUnknown?: () => void): Promise<SharerRank | null> {
  const hit = memo.get(`shr:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as SharerRank | null;
  lastSharerError = "";
  if (!secret) {
    lastSharerError = "沒有設定中央服務金鑰（CENTRAL_SERVICE_SECRET）";
    return null;
  }
  const token = await serviceToken(secret);
  if (!token) {
    onUnknown?.();
    lastSharerError = "向中央取得服務 Token 失敗";
    return null;
  }
  const t0 = Date.now();
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["rank"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    logCall(token, "/v1/apps/learn/members/lookup", Date.now() - t0);
    if (res.status === 401) svc.forget();
    if (res.status === 401 || isUnknown(res.status)) onUnknown?.();
    if (!res.ok) {
      const eb = (await res.json().catch(() => null)) as { error?: { code?: unknown } } | null;
      lastSharerError = `中央回應 ${res.status}${typeof eb?.error?.code === "string" ? `（${eb.error.code.slice(0, 40).replace(/[^\w.-]/g, "")}）` : ""}`;
      return null;
    }
    const b = (await res.json().catch(() => null)) as { members?: { member_id?: unknown; id?: unknown; fields?: Record<string, unknown>; rank_label?: unknown; rank_badge?: unknown }[] } | null;
    if (!Array.isArray(b?.members)) onUnknown?.(); // 內容讀到一半斷線＝沒有回答，不是「沒有獎銜」
    const m = (b?.members ?? []).find((x) => x.member_id === sub || x.id === sub);
    if (!m) {
      lastSharerError = "中央沒有回傳這位會員（沒在這款 App 登入過，或格式不是預期的）";
      return null;
    }
    const out = parseSharerRank(m);
    memo.set(`shr:${sub}`, { value: out, until: Date.now() + 600_000 });
    return out;
  } catch {
    onUnknown?.();
    lastSharerError = "連線逾時或失敗";
    return null;
  }
}

/**
 * 已綁定分享者的頭銜（欄位 job_title，多項標籤；杜杜龍 2026-12-06：教材沒手動填職稱時，前台自動顯示會員中央資料的頭銜）：
 * 服務 Token 呼叫 members/lookup 讀 job_title（use＝display），只放記憶體快取 10 分鐘，不寫資料庫、不寫日誌。
 * **需要杜杜龍在中央「平台設定」替這款 App 勾選 job_title**；沒勾（403）、失敗、逾時一律回空字串（只快取 2 分鐘，免得一直重試；會員中心沒回答的不快取）。取第一個標籤。
 */
export async function lookupSharerTitle(secret: string | undefined, sub: string): Promise<string> {
  const hit = memo.get(`jt:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string;
  if (!secret) return "";
  const token = await serviceToken(secret);
  if (!token) return "";
  let out = "";
  let ttl = 0; // 0＝這次會員中心沒有回答：「不知道」不可以存進快取（串接指令 2026-12-23.1）
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["job_title"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    else if (!isUnknown(res.status)) ttl = 120_000;
    if (res.ok) {
      const b = (await res.json().catch(() => null)) as { members?: { member_id?: unknown; id?: unknown; fields?: Record<string, unknown> }[] } | null;
      const m = (b?.members ?? []).find((x) => x.member_id === sub || x.id === sub);
      out = parseJobTitle(m?.fields?.job_title);
      memo.set(`jtall:${sub}`, { value: parseJobTitles(m?.fields?.job_title), until: Date.now() + 600_000 });
      ttl = 600_000;
    }
  } catch {
    /* 讀不到就不顯示 */
  }
  if (ttl) memo.set(`jt:${sub}`, { value: out, until: Date.now() + ttl });
  return out;
}

/**
 * 公開網址代碼（國碼二碼＋會員編號，例如 TW9475831）↔ 會員（杜杜龍 2026-12-06，串接指令 2026-12-06.1、檢查清單 51）。
 * 需杜杜龍在中央「平台設定」勾選 public_code。編號／代碼只放記憶體最多 10 分鐘，不寫資料庫、不寫日誌（失敗只快取 1 分鐘）。
 * resolvePublicCode：代碼 → 會員 sub 清單（夫妻共用同一編號會有兩位）；查不到、格式不對、沒登入過、沒勾欄位一律回空陣列。
 */
export async function resolvePublicCode(secret: string | undefined, code: string): Promise<string[]> {
  return (await resolvePublicCodeInfo(secret, code)).subs;
}
/**
 * 同上，另回 moved（串接指令 2026-12-09.5，檢查清單 57）：true＝這是會員「以前用過」的代碼（改過國碼或會員編號），
 * 要轉到他目前的代碼（movedCodeTarget）。新舊代碼對照不保存，只放記憶體 10 分鐘。
 */
export async function resolvePublicCodeInfo(secret: string | undefined, code: string): Promise<{ subs: string[]; moved: boolean; /** 會員中心這次沒有回答：不可以當成「沒有這個人」。 */ unknown?: boolean }> {
  const c = code.trim().toUpperCase();
  const none = { subs: [] as string[], moved: false };
  if (!/^[A-Z]{2}\d{3,20}$/.test(c) || !secret) return none;
  const hit = memo.get(`pc:${c}`);
  if (hit && hit.until > Date.now()) return hit.value as { subs: string[]; moved: boolean };
  const token = await serviceToken(secret);
  if (!token) return { ...none, unknown: true };
  let out: string[] = [];
  let moved = false;
  let ttl = 0; // 0＝這次會員中心沒有回答：不存進快取
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/resolve-code`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ code: c }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    if (res.ok) {
      const b = (await res.json().catch(() => null)) as { member_id?: unknown; member_ids?: unknown; moved?: unknown } | null;
      moved = b?.moved === true;
      out = (Array.isArray(b?.member_ids) ? b!.member_ids : typeof b?.member_id === "string" ? [b.member_id] : []).filter((x): x is string => typeof x === "string").slice(0, 4);
    }
    if (res.ok || res.status === 404) ttl = 600_000;
    else if (res.status !== 401 && !isUnknown(res.status)) ttl = 60_000;
  } catch {
    /* 查不到 */
  }
  const value = { subs: out, moved: moved && out.length > 0 };
  if (ttl) memo.set(`pc:${c}`, { value, until: Date.now() + ttl });
  return ttl ? value : { ...value, unknown: true };
}

/**
 * 舊代碼要轉去的新代碼（2026-12-09.5）：中央回 moved:true 時，用 members/lookup 的 public_code 讀會員目前的代碼；
 * 夫妻共用編號時兩位的新代碼相同才轉。不是舊代碼、讀不到、代碼沒變一律回 null（照原樣顯示）。
 */
export async function movedCodeTarget(secret: string | undefined, code: string): Promise<string | null> {
  const r = await resolvePublicCodeInfo(secret, code);
  if (!r.moved) return null;
  const codes = await lookupPublicCodes(secret, r.subs);
  const now = [...new Set(r.subs.map((x) => codes.get(x) ?? ""))];
  return now.length === 1 && now[0] && now[0] !== code.trim().toUpperCase() ? now[0] : null;
}

/** 會員 → 公開網址代碼（沒勾欄位、沒編號、失敗就不在結果裡）；一次最多 100 位。 */
export async function lookupPublicCodes(secret: string | undefined, subs: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const need: string[] = [];
  for (const id of [...new Set(subs)].slice(0, 100)) {
    const hit = memo.get(`pcs:${id}`);
    if (hit && hit.until > Date.now()) {
      if (hit.value) out.set(id, hit.value as string);
    } else need.push(id);
  }
  if (!need.length || !secret) return out;
  const token = await serviceToken(secret);
  if (!token) return out;
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: need, fields: ["public_code"], use: "display" }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401) svc.forget();
    if (res.ok) {
      const b = (await res.json().catch(() => null)) as { members?: { member_id?: unknown; id?: unknown; fields?: Record<string, unknown> }[] } | null;
      for (const m of b?.members ?? []) {
        const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
        const v = m.fields?.public_code;
        const code = typeof v === "string" && /^[A-Za-z]{2}\d+$/.test(v) ? v.toUpperCase() : "";
        if (id) {
          memo.set(`pcs:${id}`, { value: code, until: Date.now() + 600_000 });
          if (code) out.set(id, code);
        }
      }
    }
  } catch {
    /* 沒有就不顯示 */
  }
  return out;
}

/**
 * 會員頭像網址（個人頁用，杜杜龍 2026-12-06）：本站沒有存這位會員的頭像（沒登入過行動大學）時，向中央讀公開頭像網址。
 * 需杜杜龍在中央「平台設定」勾選 avatar；沒勾、失敗一律回空字串。只放記憶體 10 分鐘（失敗 2 分鐘），不寫資料庫。
 */
/** 最近一次讀頭像的結果說明（只給超級管理員除錯看，不含任何會員資料）。 */
export let lastAvatarNote = "";
export async function lookupAvatar(secret: string | undefined, sub: string): Promise<string> {
  const hit = memo.get(`av:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string;
  if (!secret) return "";
  const token = await serviceToken(secret);
  if (!token) return "";
  let out = "";
  let ttl = 0; // 0＝這次會員中心沒有回答：「不知道」不可以存進快取（串接指令 2026-12-23.1）
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["avatar"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    else if (!isUnknown(res.status)) ttl = 120_000;
    lastAvatarNote = `中央回應 ${res.status}`;
    if (!res.ok) {
      const eb = (await res.clone().json().catch(() => null)) as { error?: { code?: unknown } } | null;
      if (typeof eb?.error?.code === "string") lastAvatarNote += `（${eb.error.code.slice(0, 40).replace(/[^\w.-]/g, "")}）`;
    }
    if (res.ok) {
      const b = (await res.json().catch(() => null)) as { members?: { member_id?: unknown; id?: unknown; avatar_url?: unknown; fields?: Record<string, unknown> }[] } | null;
      const m = (b?.members ?? []).find((x) => x.member_id === sub || x.id === sub);
      const v = m?.fields?.avatar ?? m?.fields?.avatar_url ?? m?.avatar_url;
      out = parseAvatar(m);
      lastAvatarNote += m ? `；欄位 ${Object.keys(m.fields ?? {}).join(",") || "（空）"}；avatar 值類型 ${typeof v}${typeof v === "string" ? `、${v.startsWith("https://") ? "https 網址" : "非 https（" + v.slice(0, 12) + "…）"}` : ""}` : "；沒有回傳這位會員";
      ttl = 600_000;
    }
  } catch {
    /* 沒有就不顯示 */
  }
  if (ttl) memo.set(`av:${sub}`, { value: out, until: Date.now() + ttl });
  return out;
}

/** 整批預讀（prefetchMemberFields 的 education_system）後的教育系統文字；沒預讀到回 undefined。 */
export function cachedEducationSystem(sub: string): string | undefined {
  const hit = memo.get(`es:${sub}`);
  return hit && hit.until > Date.now() ? (hit.value as string) : undefined;
}
/** 單一會員的「教育系統」文字（職務指派頁詳細資料用；即時讀、不快取不保存；沒勾欄位或失敗回空字串）。 */
export async function lookupEducationSystem(secret: string | undefined, sub: string): Promise<string> {
  if (!secret) return "";
  const token = await serviceToken(secret);
  if (!token) return "";
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["education_system"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    if (!res.ok) return "";
    const b = (await res.json().catch(() => null)) as { members?: { fields?: Record<string, unknown> }[] } | null;
    const v = b?.members?.[0]?.fields?.education_system;
    const t = typeof v === "string" ? v : v && typeof v === "object" ? String((v as Record<string, unknown>).label ?? (v as Record<string, unknown>).value ?? "") : "";
    return t.trim().slice(0, 60);
  } catch {
    return "";
  }
}

/** 單一會員的顯示名稱（個人頁本站沒存過這位會員時的備援；10 分鐘記憶體快取、不保存；沒勾 display_name 或失敗回空字串）。 */
export async function lookupDisplayName(secret: string | undefined, sub: string): Promise<string> {
  const hit = memo.get(`dn:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string;
  if (!secret) return "";
  const token = await serviceToken(secret);
  if (!token) return "";
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["display_name"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    if (!res.ok) return "";
    const b = (await res.json().catch(() => null)) as { members?: { fields?: Record<string, unknown> }[] } | null;
    const v = b?.members?.[0]?.fields?.display_name;
    const t = (typeof v === "string" ? v : "").trim().slice(0, 60);
    memo.set(`dn:${sub}`, { value: t, until: Date.now() + (t ? 600_000 : 120_000) });
    return t;
  } catch {
    return "";
  }
}

/**
 * 單一會員的加入日期（個人頁頭像資訊卡的年資用，杜杜龍 2026-12-07；串接指令 2026-12-07.3）："YYYY-MM-DD"。
 * 要杜杜龍先在中央「平台設定」勾選 join_date；沒勾（403）、沒填、失敗一律回空字串（只是不顯示年資，不影響其他資料）。
 * 單獨一次查詢，避免沒勾時連帶讓其他欄位一起失敗；只放記憶體 10 分鐘（失敗 2 分鐘），不寫資料庫、不寫日誌。
 */
export async function lookupJoinDate(secret: string | undefined, sub: string): Promise<string> {
  const hit = memo.get(`jd:${sub}`);
  if (hit && hit.until > Date.now()) return hit.value as string;
  if (!secret) return "";
  const token = await serviceToken(secret);
  if (!token) return "";
  let out = "";
  let ttl = 0; // 0＝這次會員中心沒有回答：「不知道」不可以存進快取（串接指令 2026-12-23.1）
  try {
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: [sub], fields: ["join_date"], use: "display" }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 401) svc.forget();
    if (res.ok) {
      const b = (await res.json().catch(() => null)) as { members?: { member_id?: unknown; id?: unknown; fields?: Record<string, unknown> }[] } | null;
      const m = (b?.members ?? []).find((x) => x.member_id === sub || x.id === sub) ?? b?.members?.[0];
      const v = m?.fields?.join_date;
      out = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
      ttl = 600_000;
    } else if (res.status === 403) ttl = 600_000; // 還沒勾 join_date：10 分鐘內不再問
    else if (res.status !== 401 && !isUnknown(res.status)) ttl = 120_000;
  } catch {
    /* 沒有就不顯示 */
  }
  if (ttl) memo.set(`jd:${sub}`, { value: out, until: Date.now() + ttl });
  return out;
}

/** 頭像資訊卡第二行（杜杜龍 2026-12-07）：別人的加入日期、會員編號（公開網址代碼去掉國碼＝第一組編號）、中心；讀不到的就是 null。只放記憶體、不保存。 */
export type MemberCard = { joinDate: string | null; memberNo: string | null; center: string | null; system?: string | null };
export async function lookupMemberCard(secret: string | undefined, sub: string): Promise<MemberCard> {
  const [joinDate, codes, centers, system] = await Promise.all([lookupJoinDate(secret, sub).catch(() => ""), lookupPublicCodes(secret, [sub]).catch(() => new Map<string, string>()), lookupCenterLabels(secret, [sub]).catch(() => new Map<string, string>()), lookupEducationSystem(secret, sub).catch(() => "")]);
  const code = codes.get(sub);
  return { joinDate: joinDate || null, memberNo: code ? code.replace(/^[A-Za-z]{2}/, "") : null, center: centers.get(sub) ?? null, system: system || null };
}

/** 頭銜欄位（job_title，多項標籤）取第一個。 */
/** 全部職稱（「認識他」頁用，杜杜龍 2026-12-10：多個職稱獨立一行），用「、」接起來。 */
function parseJobTitles(v: unknown): string {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,，、]/) : [];
  return [...new Set(list.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 50)))].slice(0, 10).join("、");
}
/** 已綁定會員在中央的全部職稱（「、」隔開）；只放記憶體。 */
export async function lookupSharerTitles(secret: string | undefined, sub: string): Promise<string> {
  const first = await lookupSharerTitle(secret, sub);
  const all = memo.get(`jtall:${sub}`);
  return all && all.until > Date.now() && all.value ? (all.value as string) : first;
}
function parseJobTitle(v: unknown): string {
  const first = Array.isArray(v) ? v.find((x) => typeof x === "string" && x.trim()) : typeof v === "string" ? v.split(/[,，、]/).find((x) => x.trim()) : "";
  return typeof first === "string" ? first.trim().slice(0, 50) : "";
}
/** 頭像網址（只收 https）。 */
function parseAvatar(m: { avatar_url?: unknown; fields?: Record<string, unknown> } | undefined): string {
  const v = m?.fields?.avatar ?? m?.fields?.avatar_url ?? m?.avatar_url;
  return typeof v === "string" && /^https:\/\//.test(v) ? v.slice(0, 500) : "";
}

type LookupRow = { member_id?: unknown; id?: unknown; avatar_url?: unknown; rank_label?: unknown; rank_badge?: unknown; fields?: Record<string, unknown> };
/**
 * 一次查多位會員的多個欄位（串接指令 2026-12-09.9，檢查清單 61：同一批會員要用的欄位合成一次 members/lookup，中央查詢次數固定、不因欄位多而變慢；上限 100 位）。
 * 回傳 null＝這次中央沒有正常回應（呼叫端不快取）；"forbidden"＝有欄位沒授權（中央整批回 403 field_not_allowed）；否則是 會員 → 中央回的那一列。
 */
async function lookupFieldsBatch(secret: string, fields: string[], subs: string[]): Promise<Map<string, LookupRow> | null | "forbidden"> {
  const token = await serviceToken(secret);
  if (!token) return null;
  const out = new Map<string, LookupRow>();
  for (let i = 0; i < subs.length; i += 100) {
    try {
      const t0 = Date.now();
      const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ member_ids: subs.slice(i, i + 100), fields, use: "display" }),
        signal: AbortSignal.timeout(8000),
      });
      const ms = Date.now() - t0;
      logCall(token, "/v1/apps/learn/members/lookup", ms);
      logCentralTiming("members/lookup", ms, res.headers.get("server-timing"));
      if (res.status === 401) svc.forget();
      if (res.status === 403) return "forbidden";
      if (!res.ok) return null;
      const b = (await res.json().catch(() => null)) as { members?: LookupRow[] } | null;
      if (!Array.isArray(b?.members)) return null; // 內容讀到一半斷線＝沒有回答，不可以當成「沒有這些會員」（2026-12-25）
      for (const m of b.members) {
        const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
        if (id) out.set(id, m);
      }
    } catch {
      return null;
    }
  }
  return out;
}

/**
 * 分段量測（串接指令 2026-12-09.9 第 61 項，可選）：中央回應的 Server-Timing（app;dur＝中央處理毫秒，新執行個體第一個請求另加 cold）
 * 和我們這邊等的總時間一起寫進伺服器紀錄（Workers Observability），用來分辨「中央處理」與「網路」各花多久。**只記數字與路徑，不記會員資料。**
 */
export function logCentralTiming(path: string, totalMs: number, serverTiming: string | null): void {
  const dur = /app;dur=([\d.]+)/.exec(serverTiming ?? "")?.[1];
  const cold = /\bcold\b/.test(serverTiming ?? "");
  console.log(`central-timing ${path} total=${totalMs} central=${dur ?? "?"}${cold ? " cold" : ""}`);
}

/**
 * 整批預先讀（2026-12-09.5）：清單畫面要查很多位會員的獎銜、頭銜、頭像時，先呼叫這個一次查完放進記憶體快取（10 分鐘），
 * 之後照舊呼叫 lookupSharerRank／lookupSharerTitle／lookupAvatar 就會直接用快取，不再一位打一次。已在快取裡的不重查。
 */
export async function prefetchMemberFields(secret: string | undefined, subs: string[], fields: ("rank" | "job_title" | "avatar" | "join_date" | "education_system")[]): Promise<void> {
  if (!secret) return;
  const ids = [...new Set(subs.filter(Boolean))];
  const now = Date.now();
  const spec = { rank: "shr", job_title: "jt", avatar: "av", join_date: "jd", education_system: "es" } as const;
  const needOf = new Map(fields.map((f) => [f, ids.filter((id) => !((memo.get(`${spec[f]}:${id}`)?.until ?? 0) > now))] as const));
  const want = fields.filter((f) => needOf.get(f)!.length);
  if (!want.length) return;
  const store = (f: (typeof fields)[number], need: string[], got: Map<string, LookupRow>) => {
    const until = Date.now() + 600_000;
    for (const id of need) {
      const m = got.get(id);
      if (f === "rank") {
        // 會員中心有回答、但沒有這位會員：也短暫記住（1 分鐘），不然每次打開清單都會再一位一位去問。
        memo.set(`shr:${id}`, m ? { value: parseSharerRank(m), until } : { value: null, until: Date.now() + 60_000 });
      } else if (f === "job_title") {
        memo.set(`jt:${id}`, { value: parseJobTitle(m?.fields?.job_title), until });
        memo.set(`jtall:${id}`, { value: parseJobTitles(m?.fields?.job_title), until });
      }
      else if (f === "education_system") {
        // 教育系統（杜杜龍 2026-12-13：課程頁「人物」自動列表只列寰宇系統）：中央回字串或 {label,value}。
        const v = m?.fields?.education_system;
        const t = typeof v === "string" ? v : v && typeof v === "object" ? String((v as Record<string, unknown>).label ?? (v as Record<string, unknown>).value ?? "") : "";
        memo.set(`es:${id}`, { value: t.trim().slice(0, 60), until });
      } else if (f === "join_date") {
        const v = m?.fields?.join_date;
        memo.set(`jd:${id}`, { value: typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "", until });
      } else memo.set(`av:${id}`, { value: parseAvatar(m), until });
    }
  };
  // 合成一次呼叫（檢查清單 61）：要查的會員取聯集、欄位一起帶。
  const all = [...new Set(want.flatMap((f) => needOf.get(f)!))];
  const got = await lookupFieldsBatch(secret, want, all);
  if (got && got !== "forbidden") {
    for (const f of want) store(f, needOf.get(f)!, got);
    return;
  }
  if (got !== "forbidden") return;
  // 有欄位沒授權時中央整批回 403：退回每個欄位各查一次，有授權的照常顯示。
  await Promise.all(
    want.map(async (f) => {
      const one = want.length > 1 ? await lookupFieldsBatch(secret, [f], needOf.get(f)!) : got;
      if (one === "forbidden") {
        // 會員中心沒有開放加入日期給這款 App：和 lookupJoinDate 一樣記成「沒有」10 分鐘；這是明確的回答，不是「這次沒有回答」。
        if (f === "join_date") for (const id of needOf.get(f)!) memo.set(`jd:${id}`, { value: "", until: Date.now() + 600_000 });
      } else if (one) store(f, needOf.get(f)!, one);
    }),
  );
}

/** rank：null＝沒有獎銜；joinDate：""＝沒填。**沒有那一項＝會員中心這次沒有回答**，不可以當成沒有獎銜、年資 0（杜杜龍 2026-12-25）。 */
export type RankJoin = { rank?: SharerRank | null; joinDate?: string };
/**
 * 一批會員的獎銜與加入日期（儲存櫃容量、訂閱者名單、動態牆；杜杜龍 2026-12-25）：每 100 位只問會員中心一次，10 分鐘內不重問。
 * 這裡絕不會改成一位一位去問。
 */
export async function lookupRankJoin(secret: string | undefined, subs: string[]): Promise<Map<string, RankJoin>> {
  await prefetchMemberFields(secret, subs, ["rank", "join_date"]).catch(() => undefined);
  const out = new Map<string, RankJoin>();
  const now = Date.now();
  for (const id of new Set(subs)) {
    const rank = memo.get(`shr:${id}`);
    const join = memo.get(`jd:${id}`);
    const r: RankJoin = {
      ...(rank && rank.until > now ? { rank: rank.value as SharerRank | null } : {}),
      ...(join && join.until > now ? { joinDate: join.value as string } : {}),
    };
    if ("rank" in r || "joinDate" in r) out.set(id, r);
  }
  return out;
}

/**
 * 夫妻 display（串接指令 2026-12-11.2，三、21）：用服務 Token 呼叫 GET /v1/couples/resolve?name=，回 {display}；不在任何一對夫妻裡（404）或讀不到回 null。
 * 結果在記憶體快取 10 分鐘（中央允許的上限）；讀不到不快取。給行動大學自己存的舊上手名字（上台者預設資料）換成夫妻 display。
 */
export async function resolveCouple(secret: string | undefined, name: string): Promise<string | null> {
  return (await resolveCoupleKnown(secret, name)) ?? null;
}
/** 同 resolveCouple，但分得出「確定不是夫妻」（null）和「這次讀不到」（undefined，不要快取）。 */
export async function resolveCoupleKnown(secret: string | undefined, name: string): Promise<string | null | undefined> {
  const n = name.trim();
  if (!n || !secret || n === "無" || n === "不固定" || n === "同上") return null;
  const key = `couple:${n}`;
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.value as string | null;
  const token = await serviceToken(secret);
  if (!token) return undefined;
  try {
    const t0 = Date.now();
    const res = await centralFetch(`${CENTRAL}/v1/couples/resolve?name=${encodeURIComponent(n.slice(0, 60))}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    logCall(token, "/v1/couples/resolve", Date.now() - t0);
    if (res.status === 404) {
      memo.set(key, { value: null, until: Date.now() + 600_000 });
      return null;
    }
    if (!res.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { display?: unknown } | null;
    const d = typeof b?.display === "string" && b.display.trim() ? b.display.trim() : null;
    memo.set(key, { value: d, until: Date.now() + 600_000 });
    return d;
  } catch {
    return undefined;
  }
}

/** lookupLegalNames 剛查過、會員中心有回答的本名（空字串＝會員中心說沒填）；沒問到（失敗、沒這個人）回 undefined。 */
export function knownLegalName(id: string): string | undefined {
  const h = memo.get(`lgl:${id}`);
  return h && h.until > Date.now() ? (h.value as string) : undefined;
}

/** 從夫妻 display（例如「李宜錚&馬文修」）找出「另一位」：去掉和自己名字（暱稱或真實姓名）相同的那一半；分不出來回 null（畫面改顯示整個 display）。 */
export function couplePartner(display: string, myNames: string[]): string | null {
  const norm = (x: string) => x.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const mine = new Set(myNames.map(norm).filter(Boolean));
  const parts = display.split("&").map((x) => x.trim()).filter(Boolean);
  if (parts.length !== 2) return null;
  const rest = parts.filter((x) => !mine.has(norm(x)));
  return rest.length === 1 ? rest[0]! : null;
}


/**
 * 審核人員規則用（杜杜龍 2026-12-13）：學員的「會後會小組白金領導人」（after_meeting_group）。
 * 做法同 lookupUplines：服務 Token 呼叫 members/lookup，不寫資料庫、不寫日誌，只放記憶體 10 分鐘；失敗＝當作沒有資料、不快取。
 * 和上手分開查：中央「平台設定」沒開這個欄位時（403）只影響這一項，不會連累上手顯示。
 */
export async function lookupAfterMeeting(secret: string | undefined, subs: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const need: string[] = [];
  const now = Date.now();
  for (const id of [...new Set(subs)].slice(0, 5000)) {
    const hit = memo.get(`amg:${id}`);
    if (hit && hit.until > now) out.set(id, hit.value as string | null);
    else need.push(id);
  }
  if (!need.length || !secret) return out;
  const token = await serviceToken(secret);
  if (!token) return out;
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    try {
      const t0 = Date.now();
      const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ member_ids: chunk, fields: ["after_meeting_group"], use: "display" }),
        signal: AbortSignal.timeout(8000),
      });
      logCall(token, "/v1/apps/learn/members/lookup", Date.now() - t0);
      if (res.status === 401) svc.forget();
      if (!res.ok) break;
      const b = (await res.json().catch(() => null)) as { members?: unknown[]; not_found?: unknown[] } | null;
      for (const raw of b?.members ?? []) {
        const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown>; after_meeting_group?: unknown };
        const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
        if (!id) continue;
        const v = m.fields?.after_meeting_group ?? m.after_meeting_group;
        const val = typeof v === "string" && v.trim() ? v.trim().slice(0, 100) : null;
        out.set(id, val);
        memo.set(`amg:${id}`, { value: val, until: Date.now() + 600_000 });
      }
      for (const id of (b?.not_found ?? []).filter((x): x is string => typeof x === "string")) out.set(id, null);
    } catch {
      break;
    }
  }
  return out;
}

/**
 * 秘書群發篩選用（杜杜龍 2026-12-18）：一批會員（最多 100）的獎銜名稱與教育中心，用服務 Token 呼叫 members/lookup（fields＝rank、education_center，use＝process）。
 * 只放記憶體 10 分鐘（不寫資料庫、不寫日誌）。整批失敗回 undefined（呼叫端這批稍後重試）；查不到的會員給空字串。
 */
export type BroadcastAttrs = { rank: string; center: string; /** 培訓系統 */ system: string; /** 加入年份（四位數字，沒有就空字串） */ year: string; /** 三種身份（會員中心算好的 identity：business／consumer／non_amway；杜杜龍 2026-12-22 群發篩選用）。 */ ident: string };
export async function lookupRankCenter(secret: string | undefined, subs: string[]): Promise<Map<string, BroadcastAttrs> | undefined> {
  const out = new Map<string, BroadcastAttrs>();
  const need: string[] = [];
  for (const id of [...new Set(subs)].filter(Boolean).slice(0, 100)) {
    const hit = memo.get(`brc3:${id}`);
    if (hit && hit.until > Date.now()) out.set(id, hit.value as BroadcastAttrs);
    else need.push(id);
  }
  if (!need.length) return out;
  if (!secret) return undefined;
  const token = await serviceToken(secret);
  if (!token) return undefined;
  try {
    const t0 = Date.now();
    const res = await centralFetch(`${CENTRAL}/v1/apps/${APP_ID}/members/lookup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ member_ids: need, fields: ["rank", "education_center", "education_system", "join_date", "identity"], use: "process" }),
      signal: AbortSignal.timeout(8000),
    });
    logCall(token, "/v1/apps/learn/members/lookup", Date.now() - t0);
    if (res.status === 401) svc.forget();
    if (!res.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { members?: unknown[] } | null;
    const str = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" ? (([(v as Record<string, unknown>).label, (v as Record<string, unknown>).name, (v as Record<string, unknown>).option, (v as Record<string, unknown>).value].find((x) => typeof x === "string" && x) as string | undefined) ?? "") : "").trim().slice(0, 60);
    for (const raw of b?.members ?? []) {
      const m = raw as { member_id?: unknown; id?: unknown; fields?: Record<string, unknown>; rank_label?: unknown };
      const id = typeof m.member_id === "string" ? m.member_id : typeof m.id === "string" ? m.id : "";
      if (!id) continue;
      const jd = m.fields?.join_date;
      const year = /\b(19|20)\d{2}\b/.exec(typeof jd === "number" ? String(jd) : str(jd))?.[0] ?? "";
      const val: BroadcastAttrs = { rank: str(m.rank_label ?? m.fields?.rank_label), center: str(m.fields?.education_center), system: str(m.fields?.education_system), year, ident: str(m.fields?.identity) };
      out.set(id, val);
      memo.set(`brc3:${id}`, { value: val, until: Date.now() + 600_000 });
    }
    for (const id of need) if (!out.has(id)) out.set(id, { rank: "", center: "", system: "", year: "", ident: "" });
    return out;
  } catch {
    return undefined;
  }
}
/** 會員剛改了上手白金／上手鑽石：清掉記憶體裡他的舊上手，下次查詢讀最新的（聊天上下線自動連結用，杜杜龍 2026-12-18）。 */
export function forgetUpline(sub: string): void {
  memo.delete(`upl:${sub}`);
}
