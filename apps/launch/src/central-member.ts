import { NO_LEGAL_NAME, realEmail } from "./contract.ts";
/** 中央會員串接：會員資料（顯示名稱、頭像、獎銜、資料完整度、欄位定義、獎銜選項）（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
import { CENTRAL, cached, callCentral } from "./central-base.ts";

/** 顯示名稱與頭像網址（頭像在會員中心本來就是公開的；只放記憶體快取，不寫入資料庫）。不是 Amway 資料。 */
type ProfileDoc = { fields?: Record<string, { value?: unknown; customized?: boolean; /** 會員編號新規則（2026-12-15.1）：auto＝系統自動編號、number_unknown＝消費者勾了不知道編號、identity＝三種身分。 */ auto?: boolean; number_unknown?: boolean; identity?: unknown }>; avatar?: { url?: unknown }; info?: { google_email?: unknown } };
/** GET /v1/me/profile 只打一次（名稱、頭像、聯絡信箱、真實姓名共用；放記憶體 2 分鐘）。查不到回 undefined。 */
export async function profileDoc(sub: string, token: string): Promise<ProfileDoc | undefined> {
  return cached(`pdoc:${sub}`, 120_000, async () => {
    const res = await callCentral(token, "/v1/me/profile");
    if (!res?.ok) return undefined;
    const b = (await res.json().catch(() => null)) as ProfileDoc | null;
    return b?.fields ? b : undefined;
  }, 180_000);
}

/** 名稱與頭像；會員中心這次沒有回答時回 undefined（呼叫端改用本站記下的名字，不可以當成「沒有名字」寫回去）。 */
export async function profileKnown(sub: string, token: string): Promise<{ name: string; avatarUrl: string | null } | undefined> {
  const body = await profileDoc(sub, token);
  if (!body) return undefined;
  // 全站只用本名（杜杜龍 2026-12-12）：名稱＝會員中心的真實姓名（legal_name）；暱稱（display_name）只建檔在會員中心、本站不使用。沒填本名＝NO_LEGAL_NAME。
  const v = body.fields?.legal_name?.value;
  const a = typeof body.avatar?.url === "string" ? body.avatar.url : "";
  const avatarUrl = a.startsWith("/") ? `${CENTRAL}${a}` : /^https:\/\//.test(a) ? a : null;
  return { name: typeof v === "string" && v.trim() ? v.trim().slice(0, 50) : NO_LEGAL_NAME, avatarUrl };
}

export async function profileSummary(sub: string, token: string): Promise<{ name: string; avatarUrl: string | null }> {
  return (await profileKnown(sub, token)) ?? { name: "會員", avatarUrl: null };
}

/** 會員在會員中心的獎銜（只放記憶體快取供首頁顯示，不寫入資料庫；杜杜龍 2026-11-12 授權讀取）。查不到回 undefined。 */
type AmwayMe = { enabled?: boolean; hglobal_systems?: string[]; fields?: Record<string, { value?: unknown; pending_value?: unknown }> };
/** GET /v1/me/amway 只打一次（獎銜顯示與資料補填提醒共用；放記憶體 2 分鐘）。 */
export async function amwayMe(sub: string, token: string): Promise<AmwayMe | undefined> {
  return cached(`amway:${sub}`, 120_000, async () => {
    const res = await callCentral(token, "/v1/me/amway");
    if (!res?.ok) return undefined;
    return ((await res.json().catch(() => null)) as AmwayMe | null) ?? undefined;
  }, 180_000);
}

export async function rankValue(sub: string, token: string): Promise<string | null | undefined> {
  return (async () => {
    const b = await amwayMe(sub, token);
    if (!b) return undefined;
    const v = b.fields?.rank?.value;
    const s = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { option?: unknown }).option === "string" ? (v as { option: string }).option : null;
    return s && s.trim() ? s.trim() : null;
  })();
}

/** 會員本人在會員中心的「真實姓名」（legal_name）。每次即時讀取、不快取；查不到或空白回 ""。 */
export async function legalNameOf(token: string): Promise<string> {
  const res = await callCentral(token, "/v1/me/profile");
  if (!res?.ok) return "";
  const b = (await res.json().catch(() => null)) as { fields?: Record<string, { value?: unknown }> } | null;
  const v = b?.fields?.legal_name?.value;
  return typeof v === "string" ? v.trim().slice(0, 50) : "";
}

/** 會員中心資料是否完整（只回「缺什麼」的名稱，不保存任何值）：聯絡信箱；勾選「我是 Amway 會員」時，Amway 欄位有沒有空白。 */
export async function profileGaps(sub: string, token: string, email: string | null | undefined): Promise<string[] | undefined> {
  // 會員中心暫時查不到（例如剛註冊、資料還沒建好）時回 undefined：不快取，下次進來再問，才不會把「沒有缺漏」記住。
  return cached(`gaps:${sub}:${email ? 1 : 0}`, 60_000, async (): Promise<string[] | undefined> => {
    const gaps: string[] = [];
    // Email：只有安麗事業經營者必填（杜杜龍 2026-12-20，取代 2026-11-23「不列入提醒」），在下面職稱旁一起檢查。
    void email;
    {
      const [b, doc] = await Promise.all([amwayMe(sub, token), profileDoc(sub, token)]);
      if (!b) return undefined;
      // 非安麗會員全部選填（杜杜龍 2026-12-14）：Amway 沒開就什麼都不提醒（本名也不必填）。
      // 本名必填（杜杜龍 2026-11-23）只限安麗事業經營者、安麗會員消費者；暫時讀不到個人資料時不誤報。
      if (doc && b.enabled === true) {
        const ln = doc.fields?.legal_name?.value;
        if (typeof ln !== "string" || !ln.trim()) gaps.push("本名");
      }
      // 沒勾「我是 Amway 會員」＝非會員（杜杜龍 2026-12-03）：Amway 欄位不用填，不提醒；勾了才檢查獎銜、系統、中心與上手白金、上手鑽石，會員編號一定有值。
      if (b.enabled === true) {
        const has = (k: string) => !!b.fields && k in b.fields;
        const blank = (k: string) => {
          const f = b.fields?.[k];
          return !f || ((f.value == null || f.value === "") && (f.pending_value == null || f.pending_value === ""));
        };
        // 和畫面的必填規則（member-fields.tsx 的 memberMissing）一致，杜杜龍 2026-12-14「除了職稱，其餘空白都要彈出提醒」：
        // 安麗新朋友＝加入年份、系統、中心、上手白金、上手鑽石（獎銜、會後會畫面上沒有，不提醒，否則會一直彈出卻填不到）；
        // 安麗會員＝再加獎銜、會後會小組白金領導人（中央有這個欄位才檢查，可填「無」「不固定」）。加入年份中央有才檢查。
        const newcomer = b.fields?.amway_newcomer?.value === true;
        // 安麗會員消費者的系統、中心已隱藏（杜杜龍 2026-12-14），不提醒。
        const core = ["upline_platinum", "upline_diamond", ...(newcomer ? [] : ["education_system", "education_center", "rank", ...(has("after_meeting_group") ? ["after_meeting_group"] : [])]), ...(has("join_date") ? ["join_date"] : [])];
        // 會員編號欄位已從基本資料面板移除（杜杜龍 2026-12-10），不再因為編號沒填而提醒。
        if (core.some(blank)) gaps.push("Amway 會員資料");
        // 安麗事業經營者的職業/職稱也必填（杜杜龍 2026-12-14）；暫時讀不到個人資料時不誤報。
        if (!newcomer && doc) {
          const jt = doc.fields?.job_title?.value;
          const filled = Array.isArray(jt) ? jt.some((x) => typeof x === "string" && x.trim()) : typeof jt === "string" && !!jt.trim();
          if (!filled) gaps.push("職業/職稱");
          // Email（杜杜龍 2026-12-20）：安麗事業經營者必填。聯絡信箱或登入帶來的信箱有一個是「真的 Email」就算有（Apple 代轉信箱不算）；
          // 和畫面的 memberMissing（email 參數）一致。
          const ce = doc.fields?.contact_email?.value;
          const ge = doc.info?.google_email;
          if (!realEmail(typeof ce === "string" ? ce : "") && !realEmail(typeof ge === "string" ? ge : "")) gaps.push("Email");
        }
        // 「如何得知此 App？」（三種身份都必填，杜杜龍 2026-12-14）：中央有定義才檢查；選了要補充的選項（朋友介紹、Line群組）補充說明也要填。
        // 已經是非安麗會員的人中央不讓寫這個欄位（403 amway_disabled），所以只在 Amway 開著時提醒。
        const defs = await fieldDefinitions(token).catch(() => undefined);
        const list: unknown[] = Array.isArray(defs) ? defs : defs && typeof defs === "object" ? Object.values((defs as { fields?: unknown }).fields ?? defs) : [];
        const def = (key: string) => list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === key) as Record<string, unknown> | undefined;
        if (def("app_referral")) {
          const txt = (k: string) => {
            const v = b.fields?.[k]?.value ?? b.fields?.[k]?.pending_value;
            return typeof v === "string" ? v.trim() : v && typeof v === "object" && typeof (v as { option?: unknown }).option === "string" ? (v as { option: string }).option.trim() : "";
          };
          const ref = txt("app_referral");
          // 補充說明（哪一位朋友、哪一個 Line 群組）三種身份都選填（杜杜龍 2026-12-14 晚），只檢查有沒有選。
          if (!ref) gaps.push("如何得知此 App");
        }
      }
    }
    return gaps;
  });
}

/**
 * GET /v1/amway/field-definitions 全站只問這一次（獎銜名稱、獎銜選項、獎銜徽章共用；杜杜龍 2026-11-20：以前三個函式各問一次）。
 * 快取最長 5 分鐘（串接指令 2026-11-15.5 標準 13）、只放記憶體；讀不到回 undefined（不快取）。
 */
export async function fieldDefinitions(token: string): Promise<unknown | undefined> {
  return cached("field-defs", 300_000, async () => {
    const res = await callCentral(token, "/v1/amway/field-definitions");
    if (!res?.ok) return undefined;
    return (await res.json().catch(() => null)) ?? undefined;
  });
}
type RankFieldDef = { options?: { value?: unknown; label?: unknown }[] };
export function rankFieldOf(b: unknown): RankFieldDef | undefined {
  const list: unknown[] = Array.isArray(b) ? b : b && typeof b === "object" ? Object.values((b as { fields?: unknown }).fields ?? b) : [];
  return list.find((f) => f && typeof f === "object" && (f as { key?: unknown }).key === "rank") as RankFieldDef | undefined;
}

/** 自訂系統含這些詞要提醒／被中央擋下（串接指令 2026-11-24.3 第 39 項）：一律讀 field-definitions 的 education_system，不寫死；讀不到就是沒有。 */
export async function hglobalCenterWords(token: string): Promise<{ words: string[]; message: string } | undefined> {
  const b = await fieldDefinitions(token);
  const list: unknown[] = Array.isArray(b) ? b : b && typeof b === "object" ? Object.values((b as { fields?: unknown }).fields ?? b) : [];
  const f = list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === "education_system") as { hglobal_center_words?: unknown; hglobal_center_message?: unknown } | undefined;
  const words = Array.isArray(f?.hglobal_center_words) ? f.hglobal_center_words.filter((w): w is string => typeof w === "string" && !!w.trim()) : [];
  return words.length && typeof f?.hglobal_center_message === "string" ? { words, message: f.hglobal_center_message } : undefined;
}

/** 獎銜選項（代碼→名稱）：不寫死，向中央讀取 key=rank 的 options。讀不到回空 Map。 */
export async function rankOptions(token: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const o of rankFieldOf(await fieldDefinitions(token))?.options ?? []) if (typeof o.value === "string" && typeof o.label === "string") out.set(o.value, o.label);
  return out;
}

/** 顯示名稱（供訂單審核辨識）。 */
export async function displayName(sub: string, token: string): Promise<string> {
  return (await profileSummary(sub, token)).name;
}
