/** 中央會員串接：獎銜選項與徽章、資料補填視窗（讀取與寫回欄位、Amway 勾選、會員編號）、關聯詞建議、職稱（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
import { CENTRAL, cached, callCentral, centralFetch, memo } from "./central-base.ts";
import { amwayMe, fieldDefinitions, hglobalCenterWords, profileDoc, rankFieldOf, rankValue } from "./central-member.ts";
import { type CentralBadgeRaw, type RankBadgeInfo, type SharerRank, badgeArtOf, parseCentralBadge, serviceToken } from "./central-lookups.ts";

export type RankOption = { value: string; label: string };
/** 獎銜選項清單（依階梯順序）。 */
export async function rankOptionList(token: string): Promise<RankOption[]> {
  return (rankFieldOf(await fieldDefinitions(token))?.options ?? []).filter((o): o is RankOption => typeof o.value === "string" && typeof o.label === "string");
}


/** 從 field-definitions 回應取出每個獎銜的徽章（沒有徽章＝null）。網址一律用中央給的完整網址（必須是 https）。 */
export function parseRankBadges(b: unknown): Map<string, RankBadgeInfo | null> {
  const out = new Map<string, RankBadgeInfo | null>();
  const list: unknown[] = Array.isArray(b) ? b : b && typeof b === "object" ? Object.values((b as { fields?: unknown }).fields ?? b) : [];
  const rank = list.find((f) => f && typeof f === "object" && (f as { key?: unknown }).key === "rank") as { options?: { value?: unknown; badge_url?: unknown; badge?: CentralBadgeRaw }[] } | undefined;
  for (const o of rank?.options ?? []) if (typeof o.value === "string") out.set(o.value, parseCentralBadge(o.badge_url, o.badge));
  return out;
}

/**
 * 這位會員看到的 field-definitions（串接指令 2026-12-09.12：獎章圖是「會員自己選的獎章版本」，每個人可能不同，
 * 所以徽章不能用全站共用的那份快取；這份依會員分開放記憶體 5 分鐘，換版本後立刻清掉）。
 */
function memberFieldDefs(sub: string, token: string): Promise<unknown | undefined> {
  return cached(`fdefs:${sub}`, 300_000, async () => {
    const res = await callCentral(token, "/v1/amway/field-definitions");
    if (!res?.ok) return undefined;
    return (await res.json().catch(() => null)) ?? undefined;
  });
}

/** 獎銜徽章清單（中央是唯一來源）；給 sub 就是那位會員選的獎章版本。讀不到回 undefined（呼叫端暫用備援）。 */
export async function rankBadges(token: string, sub?: string): Promise<Map<string, RankBadgeInfo | null> | undefined> {
  const b = sub ? await memberFieldDefs(sub, token) : await fieldDefinitions(token);
  if (b === undefined) return undefined;
  const m = parseRankBadges(b);
  return m.size ? m : undefined;
}

/** 「我的獎章樣式」畫面：每個獎章版本＋這位會員目前獎銜在那個版本的示意圖（沒有獎銜或沒有徽章時用鑽石 Diamond 示意）。 */
/**
 * 獎章樣式只有自己看得到（串接指令 2026-12-09.13，杜杜龍 2026-12-09）：顯示別人的獎章時，用「看的人」自己選的版本。
 * 回傳一個對照函式：給獎銜代碼（中央 fields.rank）或獎銜中文名稱，就得到看的人那一套裡的圖（沒有徽章回 null）；讀不到看的人的資料回 null（呼叫端維持原樣）。
 */
export type ViewerBadge = (code: string | null | undefined, label: string) => RankBadgeInfo | null;
export async function viewerBadgeLookup(token: string, sub: string): Promise<ViewerBadge | null> {
  const [badges, opts] = await Promise.all([rankBadges(token, sub).catch(() => undefined), rankOptionList(token).catch(() => [] as RankOption[])]);
  if (!badges) return null;
  const byLabel = new Map(opts.map((o) => [o.label.trim(), o.value] as const));
  return (code, label) => {
    const c = code && badges.has(code) ? code : byLabel.get(label.trim());
    return c ? (badges.get(c) ?? null) : null;
  };
}
/** 把查到的別人的獎銜換成看的人那一套的獎章圖；沒有對照函式（訪客、讀不到）就原樣回傳。 */
export function restyleRank(rank: SharerRank | null, f: ViewerBadge | null): SharerRank | null {
  if (!rank || !f) return rank;
  const b = f(rank.rankCode, rank.rankLabel);
  return { ...rank, rankBadge: b?.url ?? null, rankBadgeArt: badgeArtOf(b) };
}

export type BadgeSetChoice = { id: string; label: string; isDefault: boolean; preview: RankBadgeInfo | null };
export type BadgeSetView = { set: string; chosen: boolean; defaultSet: string; sample: boolean; sets: BadgeSetChoice[] };

type CentralBadge = { set?: unknown; badge_url?: unknown; badge?: CentralBadgeRaw };
const badgeInfoOf = (o: CentralBadge | undefined): RankBadgeInfo | null => (o ? parseCentralBadge(o.badge_url, o.badge) : null);

/** 讀會員目前的獎章版本（GET /v1/me/badge-set，需要 amway.read）；版本清單一律以中央回的為準，不寫死。讀不到回 null。 */
export async function badgeSetView(sub: string, token: string): Promise<BadgeSetView | null> {
  const [res, defs, rv] = await Promise.all([callCentral(token, "/v1/me/badge-set"), memberFieldDefs(sub, token).catch(() => undefined), rankValue(sub, token).catch(() => undefined)]);
  if (!res?.ok) return null;
  const b = (await res.json().catch(() => null)) as { set?: unknown; chosen?: unknown; default?: unknown; sets?: { id?: unknown; label?: unknown; is_default?: unknown }[] } | null;
  if (!b || typeof b.set !== "string" || !Array.isArray(b.sets)) return null;
  const opts = (rankFieldOf(defs)?.options ?? []) as { value?: unknown; badges?: CentralBadge[] }[];
  const hasArt = (o: { badges?: CentralBadge[] } | undefined) => !!o?.badges?.some((x) => badgeInfoOf(x));
  const mine = opts.find((o) => o.value === rv);
  const pick = hasArt(mine) ? mine : opts.find((o) => o.value === "Diamond" && hasArt(o)) ?? opts.find(hasArt);
  const defaultSet = typeof b.default === "string" ? b.default : "";
  const byset = (id: string) => badgeInfoOf(pick?.badges?.find((x) => x.set === id));
  const sets = b.sets.flatMap((x) => (typeof x.id === "string" && typeof x.label === "string" ? [{ id: x.id, label: x.label.slice(0, 40), isDefault: x.is_default === true, preview: byset(x.id) ?? byset(defaultSet) }] : []));
  return { set: b.set, chosen: b.chosen === true, defaultSet, sample: pick !== mine, sets };
}

/** 變更會員的獎章版本（PUT /v1/me/badge-set，需要 amway.write；null＝回到預設）。成功後清掉這位會員的徽章快取，畫面立刻換新版本。 */
export async function centralSetBadgeSet(sub: string, token: string, set: string | null): Promise<{ ok: true; set: string } | { ok: false; status: number; message: string }> {
  const res = await callCentral(token, "/v1/me/badge-set", { method: "PUT", body: JSON.stringify({ set }) });
  if (!res) return { ok: false, status: 502, message: "會員中心暫時無法連線，請稍後再試" };
  const b = (await res.json().catch(() => null)) as { set?: unknown; error?: { message?: string } } | null;
  if (!res.ok) return { ok: false, status: res.status === 403 ? 403 : res.status === 422 ? 422 : 502, message: b?.error?.message ?? "會員中心拒絕了這次修改" };
  memo.delete(`fdefs:${sub}`);
  return { ok: true, set: typeof b?.set === "string" ? b.set : (set ?? "") };
}

export type AmwayFieldView = { value: string; pending: string | null; status: string };
/**
 * 安麗新朋友（串接指令 2026-12-14.1 第 25 項，杜杜龍 2026-12-14）：全部讀中央，不寫死。
 * on＝fields.amway_newcomer.value；fields＝勾了之後必填的欄位（field-definitions 的 newcomer.fields）；
 * unknown＝專用值「不知道」（newcomer.unknown_value）；unknownFields＝可以用「不知道」的欄位。中央還沒有這些定義時整個沒有。
 */
export type NewcomerView = { on: boolean; fields: string[]; unknown: string; unknownFields: string[] };
/** 如何得知此 App？（app_referral，單選）＋補充說明（app_referral_detail）；選項、問句、建議詞庫都讀 field-definitions。 */
export type AppReferralView = { value: string; detail: string; options: { value: string; label: string }[]; detailWhen: { option: string; label: string; suggest: string }[] };
export type CentralProfileView = { /** 夫妻獎銜同步（2026-12-11.3）：配偶 id 或名字，沒有夫妻是 null。 */ awardSyncedWith?: string | null; /** 會後會小組白金領導人的欄位名稱（一律用中央 field-definitions 回的 label，串接指令 2026-12-08.2）；讀不到就沒有。 */ amgLabel?: string; /** 中央提供的「自訂系統含這些詞」清單與提醒範本（{word} 換成命中的詞）；讀不到就沒有。 */ hglobalCenterWords?: string[]; hglobalCenterMessage?: string; legalName: string; nickname: string; email: string; /** 會員自己的 Google 登入信箱（中央 info.google_email）；聯絡信箱還空著時，面板用它預先帶入。只即時回給本人，不保存。 */ googleEmail: string; enabled: boolean; hglobal: boolean; hglobalSystems: string[]; fields: Record<"education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "join_date", AmwayFieldView>; rankOptions: RankOption[]; /** 會員編號（中央 member_number 清單的第一組；只顯示編號，國家由伺服器背景判斷，杜杜龍 2026-12-03）。 */ memberNumber: string; /** 會員編號新規則（串接指令 2026-12-15.1，三、26）：numberAuto＝目前用的是系統自動編號（非安麗會員、或勾了「不知道編號」的消費者；不可顯示、不能改）；numberUnknown＝消費者勾了「不知道編號」；numberIdentity＝business 安麗事業經營者｜consumer 安麗會員消費者｜non_amway 非安麗會員。memberNumber 有值或 numberAuto 為 true 才算「有可用的編號」。 */ numberAuto?: boolean; numberUnknown?: boolean; numberIdentity?: "business" | "consumer" | "non_amway" | null; /** 會員編號的國碼（ISO 二碼，中央依會員註冊國家帶入；杜杜龍 2026-12-12 儲存櫃網址要顯示）。 */ memberCountry?: string; /** 「非安麗會員」勾勾的文字（中央 non_amway_label，不寫死）。 */ nonAmwayLabel?: string; newcomer?: NewcomerView; appReferral?: AppReferralView; /** 職稱（中央 job_title 標籤陣列，用「、」接成一個字串；杜杜龍 2026-12-10 加進會員資料面板）。 */ jobTitle: string };
/** 加入日期（串接指令 2026-12-07.3，type "date"）：值是 "YYYY-MM-DD"；格式不對（或中央以後換成沒見過的格式）一律當空白，不讓畫面壞掉。 */
const isoDate = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
function dateField(x: { value?: unknown; pending_value?: unknown; status?: string } | undefined): AmwayFieldView {
  return { value: isoDate(x?.value), pending: x?.pending_value != null ? isoDate(x.pending_value) || null : null, status: x?.status ?? "not_required" };
}
const textOf = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { option?: unknown }).option === "string" ? (v as { option: string }).option : "");

/** 會員編號預設空白、必填（杜杜龍 2026-12-03）：中央 member_number.customized 為 false ＝ 仍是系統的隨機編號，畫面留空要會員自己填；true（或中央舊版沒有這個欄位）照常顯示。 */
/** 中央 member_number 欄位的值是 [{country, number}] 清單；取第一組（預設編號）。 */
function firstMemberNumber(v: unknown): { country: string; number: string } | null {
  const list = memberNumberList(v);
  return list[0] ?? null;
}
function memberNumberList(v: unknown): { country: string; number: string }[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is { country: string; number: string } => !!x && typeof (x as { country?: unknown }).country === "string" && typeof (x as { number?: unknown }).number === "string");
}

/** 可以顯示的會員編號（串接指令 2026-12-15.1）：只有本人輸入的才顯示；系統自動編號（auto）與還沒輸入（customized＝false）一律空白。 */
function numberShown(f: { value?: unknown; customized?: boolean; auto?: boolean } | undefined): string {
  return f?.customized === false || f?.auto === true ? "" : displayNumber(firstMemberNumber(f?.value));
}
const numberIdentity = (v: unknown): "business" | "consumer" | "non_amway" | null => (v === "business" || v === "consumer" || v === "non_amway" ? v : null);

/** 畫面只顯示不含國碼的編號（系統產生的編號開頭帶國碼，例如 TW0569612 → 0569612；杜杜龍 2026-12-03）。 */
function displayNumber(e: { country: string; number: string } | null): string {
  if (!e) return "";
  return e.number.startsWith(e.country) ? e.number.slice(e.country.length) : e.number;
}

/** field-definitions 裡某個欄位的整份定義；讀不到回 undefined。 */
function fieldDefOf(b: unknown, key: string): Record<string, unknown> | undefined {
  const list: unknown[] = Array.isArray(b) ? b : b && typeof b === "object" ? Object.values((b as { fields?: unknown }).fields ?? b) : [];
  return list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === key) as Record<string, unknown> | undefined;
}
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** 安麗新朋友與「如何得知此 App？」（串接指令 2026-12-14.1）：中央的定義＋這位會員目前的值。中央還沒有定義時回空物件（畫面照舊）。 */
export function newcomerParts(defs: unknown, fields: Record<string, { value?: unknown }> | undefined): { nonAmwayLabel?: string; newcomer?: NewcomerView; appReferral?: AppReferralView } {
  const top = (defs && typeof defs === "object" && !Array.isArray(defs) ? defs : {}) as { non_amway_label?: unknown; newcomer?: { fields?: unknown; unknown_value?: unknown; unknown_fields?: unknown } };
  const out: { nonAmwayLabel?: string; newcomer?: NewcomerView; appReferral?: AppReferralView } = {};
  if (typeof top.non_amway_label === "string" && top.non_amway_label.trim()) out.nonAmwayLabel = top.non_amway_label.trim().slice(0, 20);
  const nc = top.newcomer;
  if (nc && typeof nc === "object" && Array.isArray(nc.fields)) {
    out.newcomer = { on: fields?.amway_newcomer?.value === true, fields: strList(nc.fields), unknown: typeof nc.unknown_value === "string" && nc.unknown_value.trim() ? nc.unknown_value.trim() : "不知道", unknownFields: strList(nc.unknown_fields) };
  }
  const rf = fieldDefOf(defs, "app_referral");
  if (rf && Array.isArray(rf.options)) {
    const options = (rf.options as { value?: unknown; label?: unknown }[]).flatMap((o) => (typeof o?.value === "string" && typeof o.label === "string" ? [{ value: o.value, label: o.label.slice(0, 30) }] : []));
    const dw = fieldDefOf(defs, "app_referral_detail")?.detail_when;
    const detailWhen = Array.isArray(dw) ? (dw as { option?: unknown; label?: unknown; suggest?: unknown }[]).flatMap((d) => (typeof d?.option === "string" && typeof d.label === "string" && typeof d.suggest === "string" && /^[a-z_]{2,40}$/.test(d.suggest) ? [{ option: d.option, label: d.label.slice(0, 40), suggest: d.suggest }] : [])) : [];
    out.appReferral = { value: textOf(fields?.app_referral?.value), detail: textOf(fields?.app_referral_detail?.value), options, detailWhen };
  }
  return out;
}

/** field-definitions 裡某個欄位的名稱（label）；讀不到回 undefined。 */
function fieldLabelOf(b: unknown, key: string): string | undefined {
  const list: unknown[] = Array.isArray(b) ? b : b && typeof b === "object" ? Object.values((b as { fields?: unknown }).fields ?? b) : [];
  const f = list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === key) as { label?: unknown } | undefined;
  return typeof f?.label === "string" && f.label.trim() ? f.label.trim() : undefined;
}

const AMWAY_SUGGEST_FIELDS = new Set(["upline_platinum", "upline_diamond", "after_meeting_group", "education_system", "education_center"]);
/** field-definitions 裡某個欄位的建議詞庫（suggest）；沒有或格式不對就用欄位名稱本身。 */
export function suggestPoolOf(defs: unknown, key: string): string {
  const list: unknown[] = Array.isArray(defs) ? defs : defs && typeof defs === "object" ? Object.values((defs as { fields?: unknown }).fields ?? defs) : [];
  const f = list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === key) as { suggest?: unknown } | undefined;
  return typeof f?.suggest === "string" && /^[a-z_]{2,40}$/.test(f.suggest) ? f.suggest : key;
}

/** 夫妻模式（串接指令 2026-12-11.2，三、21）：field-definitions 的 couple_mode（"force"｜"optional"），沒有就回空字串（不帶參數）。 */
export function coupleModeOf(defs: unknown, key: string): string {
  const list: unknown[] = Array.isArray(defs) ? defs : defs && typeof defs === "object" ? Object.values((defs as { fields?: unknown }).fields ?? defs) : [];
  const f = list.find((x) => x && typeof x === "object" && (x as { key?: unknown }).key === key) as { couple_mode?: unknown } | undefined;
  return f?.couple_mode === "force" || f?.couple_mode === "optional" ? f.couple_mode : "";
}

/** 中央 job_title（字串陣列）→ 面板顯示用的一個字串（「、」隔開）。 */
export function jobTitleText(v: unknown): string {
  const list = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return list.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).join("、");
}
/** 面板輸入的職稱字串 → 中央要的陣列：逗號、頓號、分號、斜線分開，去空白、去重複，最多 10 項、每項最長 50 字。 */
export function jobTitleList(v: string | null): string[] {
  if (!v) return [];
  return [...new Set(v.split(/[,，、;；/／\n]+/).map((x) => x.trim().slice(0, 50)).filter(Boolean))].slice(0, 10);
}

/** 資料補填視窗要顯示的欄位（即時讀取、不快取、不保存）：真實姓名、培訓系統、地區教育中心、獎銜。 */
export async function centralProfileView(sub: string, token: string): Promise<CentralProfileView | null> {
  const [p, a0, opts, hw, defs] = await Promise.all([profileDoc(sub, token), amwayMe(sub, token), rankOptionList(token), hglobalCenterWords(token).catch(() => undefined), fieldDefinitions(token).catch(() => undefined)]);
  const amgLabel = fieldLabelOf(defs, "after_meeting_group");
  const a = a0 as { award_synced_with?: unknown; enabled?: boolean; hglobal?: boolean; hglobal_systems?: string[]; fields?: Record<string, { value?: unknown; pending_value?: unknown; status?: string }> } | undefined;
  if (!p || !a) return null;
  const f = (k: string): AmwayFieldView => ({ value: textOf(a.fields?.[k]?.value), pending: a.fields?.[k]?.pending_value != null ? textOf(a.fields[k].pending_value) : null, status: a.fields?.[k]?.status ?? "not_required" });
  const em = p.fields?.contact_email?.value;
  const nn = p.fields?.display_name?.value;
  return { awardSyncedWith: typeof a.award_synced_with === "string" && a.award_synced_with ? a.award_synced_with : null, ...(amgLabel ? { amgLabel } : {}), legalName: typeof p.fields?.legal_name?.value === "string" ? p.fields.legal_name.value : "", nickname: typeof nn === "string" ? nn : "", email: typeof em === "string" ? em.trim() : "", googleEmail: typeof p.info?.google_email === "string" ? p.info.google_email.trim() : "", enabled: a.enabled === true, hglobal: a.hglobal === true, hglobalSystems: Array.isArray(a.hglobal_systems) ? a.hglobal_systems.filter((x): x is string => typeof x === "string") : [], fields: { education_system: f("education_system"), education_center: f("education_center"), rank: f("rank"), upline_platinum: f("upline_platinum"), upline_diamond: f("upline_diamond"), after_meeting_group: f("after_meeting_group"), join_date: dateField(a.fields?.join_date) }, rankOptions: opts, memberNumber: numberShown(p.fields?.member_number), numberAuto: p.fields?.member_number?.auto === true, numberUnknown: p.fields?.member_number?.number_unknown === true, numberIdentity: numberIdentity(p.fields?.member_number?.identity), memberCountry: firstMemberNumber(p.fields?.member_number?.value)?.country ?? "", jobTitle: jobTitleText(p.fields?.job_title?.value), ...newcomerParts(defs, a.fields), ...(hw ? { hglobalCenterWords: hw.words, hglobalCenterMessage: hw.message } : {}) };
}

/**
 * 頭像資訊卡第二行（杜杜龍 2026-12-07）：本人的會員編號（第一組、不含國碼）與加入日期。
 * 只有勾了 Amway 會員才有（非會員的編號是系統的隨機編號，不顯示）；會員編號還是系統隨機產生的（customized＝false）也不顯示。
 * 來源都是已經在記憶體快取的 /v1/me/profile、/v1/me/amway；不保存、不寫日誌。
 */
export async function centralCardInfo(sub: string, token: string): Promise<{ memberNo: string; joinDate: string; /** 系統（education_system，資訊卡第二行「系統＋中心」，杜杜龍 2026-12-11）。 */ system?: string } | undefined> {
  const [p, a0] = await Promise.all([profileDoc(sub, token), amwayMe(sub, token)]);
  const a = a0 as { enabled?: boolean; fields?: Record<string, { value?: unknown }> } | undefined;
  if (!p || !a) return undefined;
  if (a.enabled !== true) return { memberNo: "", joinDate: "" };
  const sv = a.fields?.education_system?.value;
  const system = (typeof sv === "string" ? sv : sv && typeof sv === "object" ? String((sv as Record<string, unknown>).label ?? (sv as Record<string, unknown>).value ?? "") : "").trim().slice(0, 60);
  return { memberNo: numberShown(p.fields?.member_number), joinDate: isoDate(a.fields?.join_date?.value), system };
}

/**
 * 更換大頭照（杜杜龍 2026-12-07）：用會員本人的 Token 把已裁切、縮好的方形 JPEG（≤128 KB）原封不動送到中央
 * POST /v1/me/profile/avatar；google＝true 改用 POST /v1/me/profile/avatar/google（改回 Google 大頭照）。成功回中央給的新頭像網址。
 */
export async function centralSetAvatar(token: string, body: ArrayBuffer | null): Promise<{ ok: true; url: string } | { ok: false; status: number; message: string }> {
  try {
    const res = await centralFetch(`${CENTRAL}/v1/me/profile/avatar${body ? "" : "/google"}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "image/jpeg" } : {}) },
      body: body ?? undefined,
      signal: AbortSignal.timeout(10000),
    });
    const b = (await res.json().catch(() => null)) as { avatar?: { url?: unknown }; error?: { message?: string; details?: { reason?: string } } } | null;
    if (!res.ok) {
      const reason = b?.error?.details?.reason;
      const message = reason === "no_google_picture" ? "你的 Google 帳號沒有大頭照" : res.status === 413 ? "照片太大，請換一張或裁小一點" : res.status === 401 || res.status === 403 ? "沒有權限更換大頭照，請重新登入後再試" : (b?.error?.message ?? "會員中心拒絕了這張照片");
      return { ok: false, status: res.status === 413 || res.status === 422 ? 422 : res.status === 401 || res.status === 403 ? 403 : 502, message };
    }
    const url = typeof b?.avatar?.url === "string" && /^https:\/\//.test(b.avatar.url) ? b.avatar.url.slice(0, 500) : "";
    return { ok: true, url };
  } catch {
    return { ok: false, status: 502, message: "會員中心暫時無法連線，請稍後再試" };
  }
}

/** 夫妻獎銜同步（串接指令 2026-12-11.3）：寫入回應的 updated_members（含配偶）全部清掉記憶體快取，畫面重讀時拿到中央最新的值；App 不自己推算。 */
export function forgetUpdated(v: unknown): string[] {
  const ids = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x).slice(0, 20) : [];
  for (const id of ids) for (const k of [...memo.keys()]) if (k.includes(`:${id}`)) memo.delete(k);
  return ids;
}

/** 把一個欄位寫回會員中心（用會員本人的 token）。失敗時回中央的錯誤訊息。 */
export async function centralWriteField(token: string, key: "job_title" | "legal_name" | "display_name" | "education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "join_date" | "amway_newcomer" | "app_referral" | "app_referral_detail", value: string | boolean | null, /** 邀請註冊的中心免審核（串接指令 2026-12-15.3）：只有 education_center 會帶；邀請人的中央會員代號，由伺服器依邀請紀錄查出來。 */ referrerMemberId?: string): Promise<{ ok: true; status: string | null } | { ok: false; status: number; message: string; /** 中央 error.details.reason（例如 use_hglobal_center）。 */ reason?: string }> {
  const path = key === "legal_name" || key === "display_name" || key === "job_title" ? `/v1/me/profile/fields/${key}` : `/v1/me/amway/fields/${key}`;
  // 職稱是多項標籤（中央 job_title 為文字陣列）：面板的一個字串拆成陣列再送；空白＝清空（空陣列）。
  const res = await callCentral(token, path, { method: "PUT", body: JSON.stringify({ value: key === "job_title" ? jobTitleList(typeof value === "string" ? value : null) : value, ...(key === "education_center" && referrerMemberId ? { referrer_member_id: referrerMemberId } : {}) }) });
  if (!res) return { ok: false, status: 502, message: "會員中心暫時無法連線，請稍後再試" };
  const b = (await res.json().catch(() => null)) as { status?: string; updated_members?: unknown; error?: { message?: string; details?: { reason?: string } } } | null;
  if (!res.ok) return { ok: false, status: res.status === 403 ? 403 : res.status === 422 ? 422 : 502, message: b?.error?.message ?? "會員中心拒絕了這次修改", reason: b?.error?.details?.reason };
  forgetUpdated(b?.updated_members);
  return { ok: true, status: b?.status ?? null };
}

/** 打勾或取消「我是 Amway 會員」（杜杜龍 2026-12-03：取消也在這裡做；取消後中央把會員編號換回固定的那一組隨機編號）。成功回 null，失敗回中央的錯誤訊息。 */
export async function centralSetAmway(token: string, enabled: boolean): Promise<string | null> {
  const res = await callCentral(token, "/v1/me/amway/enabled", { method: "PUT", body: JSON.stringify({ enabled }) });
  if (!res) return "會員中心暫時無法連線，請稍後再試";
  if (res.ok) return null;
  const b = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return b?.error?.message ?? "會員中心拒絕了這次修改";
}

/**
 * 修改會員編號（杜杜龍 2026-12-03）：只改第一組（預設編號），其餘組別照舊；國家＝會員原本編號的國家（中央依註冊國家產生，會員看不到也不用選）；
 * 沒有原本編號時才用呼叫端依所在地判斷的國碼。編號格式與每天 3 次的限制由中央把關，錯誤訊息原樣回給畫面。
 */
export async function centralWriteMemberNumber(token: string, sub: string, number: string, detectedCountry: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const p = await profileDoc(sub, token);
  const list = memberNumberList(p?.fields?.member_number?.value);
  const rest = list.slice(1);
  const put = async (country: string) => {
    const res = await callCentral(token, "/v1/me/profile/fields/member_number", { method: "PUT", body: JSON.stringify({ value: [{ country, number }, ...rest] }) });
    if (!res) return { ok: false as const, status: 502, reason: "", message: "會員中心暫時無法連線，請稍後再試" };
    if (res.ok) return { ok: true as const };
    const b = (await res.json().catch(() => null)) as { error?: { message?: string; details?: { reason?: string } } } | null;
    return { ok: false as const, status: res.status, reason: b?.error?.details?.reason ?? "", message: b?.error?.message ?? "會員中心拒絕了這次修改" };
  };
  const first = await put(list[0]?.country ?? (/^[A-Z]{2}$/.test(detectedCountry) ? detectedCountry : "TW"));
  if (first.ok) return first;
  if (first.reason === "country" && list[0]?.country) {
    const again = await put(list[0].country);
    return again.ok ? again : { ok: false, message: again.message };
  }
  return { ok: false, message: first.message };
}

/** 關聯詞建議（培訓系統、地區教育中心、職稱；上手白金、上手鑽石、會後會小組：中央會先列出達門檻的已註冊會員名字，q 空也回名單，串接指令 2026-12-08.1）。職稱不強迫選，只是建議，會員可自己輸入。 */
export async function centralSuggest(token: string, pool: "education_system" | "education_center" | "job_title" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "app_referral_friend" | "app_referral_line_group", q: string): Promise<string[]> {
  // Amway 欄位的建議一律照 field-definitions 的 suggest 呼叫（串接指令 2026-12-09.8：會後會小組白金領導人不再有自己的詞庫，suggest＝upline_platinum）；讀不到定義就用欄位名稱。
  const defs = AMWAY_SUGGEST_FIELDS.has(pool) ? await fieldDefinitions(token).catch(() => undefined) : undefined;
  const real = AMWAY_SUGGEST_FIELDS.has(pool) ? suggestPoolOf(defs, pool) : pool;
  // 夫妻模式照欄位定義帶 &couple=（上手白金／鑽石＝force 只顯示夫妻 display；會後會＝optional 單人與夫妻都顯示），不寫死。
  const couple = AMWAY_SUGGEST_FIELDS.has(pool) ? coupleModeOf(defs, pool) : "";
  const res = await callCentral(token, `/v1/vocab/suggestions?pool=${encodeURIComponent(real)}&q=${encodeURIComponent(q.slice(0, 30))}${couple ? `&couple=${couple}` : ""}`);
  if (!res?.ok) return [];
  const b = (await res.json().catch(() => null)) as { suggestions?: unknown[]; member_suggestions?: unknown[] } | null;
  // 「哪一位朋友介紹？」（app_referral_friend，串接指令 2026-12-14.1）：中央另外回 member_suggestions（已註冊會員的名字），排在關聯詞前面。
  const names = (b?.member_suggestions ?? []).map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? (x as { name?: unknown; display?: unknown; value?: unknown }).display ?? (x as { name?: unknown }).name ?? (x as { value?: unknown }).value : null));
  return [...new Set([...names, ...(b?.suggestions ?? [])].filter((x): x is string => typeof x === "string" && !!x.trim()))].slice(0, q.trim() ? 50 : 100);
}

/**
 * 把新職稱送到中央的職稱詞庫（服務對服務憑證，不用會員個人登入）：POST /v1/vocab/suggestions {pool:"job_title", value}。
 * 中央已開放（串接指令版本 2026-11-15.5）：200 回 {pool, value, created}；新詞是「待核可」，杜杜龍在中央後台核可後才出現在別人的建議；
 * 只開放 job_title（其他詞庫 403）；value 去空白、最長 50 字；每個 App 每分鐘 30 次、待核可上限 200（429）。
 * 回傳：「ok」＝中央已收下（含已存在）；「rejected」＝400／403，內容本身有問題，不重送；
 * 「retry」＝401／429／5xx／逾時，暫存稍後重送；「unsupported」＝404／405／501（中央沒有這支 API），之後再補送。永遠不丟例外。
 */
export async function centralAddJobTitle(secret: string | undefined, value: string): Promise<"ok" | "retry" | "unsupported" | "rejected"> {
  if (!secret) return "unsupported";
  try {
    const token = await serviceToken(secret);
    if (!token) return "retry";
    const res = await centralFetch(`${CENTRAL}/v1/vocab/suggestions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ pool: "job_title", value }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return "ok";
    if (res.status === 404 || res.status === 405 || res.status === 501) return "unsupported";
    if (res.status === 400 || res.status === 403) return "rejected"; // 空白、過長或不是 job_title：重送也沒用
    return "retry";
  } catch {
    return "retry";
  }
}

/**
 * 安麗會員消費者勾／取消「不知道編號」（串接指令 2026-12-15.1，三、26）：勾了改用系統自動編號，照常使用需要編號的功能。
 * 只有消費者可以勾，其他身分中央回 422；錯誤訊息原樣回給畫面。
 */
export async function centralSetNumberUnknown(token: string, value: boolean): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await callCentral(token, "/v1/me/profile/fields/number_unknown", { method: "PUT", body: JSON.stringify({ value }) });
  if (!res) return { ok: false, message: "會員中心暫時無法連線，請稍後再試" };
  if (res.ok) return { ok: true };
  const b = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return { ok: false, message: b?.error?.message ?? "會員中心拒絕了這次修改" };
}
