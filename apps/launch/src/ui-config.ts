import { readSharedUpload, SHARED_UPLOAD_KEYS, writeSharedUpload, type SharedKv } from "../../../packages/server-shared/src/upload-settings.ts";
/** 超級管理員可調整的畫面設定：存在 ui_settings 一筆 JSON；讀取時和預設值合併，缺的欄位自動補上。 */
import { normalizeLockerMenuOrder, normalizeYtAudio, THUMB_WIDTH_CHOICES, type ThumbSettings, DEFAULT_APP_SETTINGS, DEFAULT_CONTENT_GATE, type ContentGate, ZONES, DEFAULT_EMAIL_MODES, isEmailMode, DEFAULT_SHARE_SETTINGS, SHARE_TYPE_KEYS, DEFAULT_UI_CONFIG, LOCKER_LEVEL_MAX, normalizeCenterTabs, type AppSettings, type ShareSettings, RIBBON_KEYS, RIBBON_PALETTE, SORT_GROUPS, STATS_ROLE_OPTIONS, type RibbonColor, type SortGroup, type UiConfig } from "./contract.ts";
import type { D1Database } from "./d1.ts";

const KEY = "ui_config";

/** 把任意輸入整理成合法設定（不合法的欄位退回預設，排序分組自動補齊缺的）。 */
const BAND_KEYS = ["success", "hglobal", "centers", "amway_material", "amway_brand", "album", "recipe", "files", "homework"];

export function normalizeConfig(raw: unknown): UiConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof UiConfig, unknown>>;
  const groups = Array.isArray(r.sortGroups) ? (r.sortGroups as unknown[]).filter((g): g is SortGroup => (SORT_GROUPS as readonly string[]).includes(g as string)) : [];
  const sortGroups: SortGroup[] = [...new Set([...groups, ...SORT_GROUPS])];
  // 後來新增的分組「費用尚未公布」：舊設定裡沒有時，放在「符合資格・尚未開課」後面，而不是最後面。
  if (!groups.includes("eligible_tba") && groups.includes("eligible_upcoming")) {
    sortGroups.splice(sortGroups.indexOf("eligible_tba"), 1);
    sortGroups.splice(sortGroups.indexOf("eligible_upcoming") + 1, 0, "eligible_tba");
  }
  const given = (r.ribbons && typeof r.ribbons === "object" ? r.ribbons : {}) as Record<string, { label?: unknown; color?: unknown; enabled?: unknown } | undefined>;
  const ribbons = { ...DEFAULT_UI_CONFIG.ribbons };
  for (const k of RIBBON_KEYS) {
    const g = given[k];
    if (!g) continue;
    let label = typeof g.label === "string" ? g.label.trim().slice(0, 20) : "";
    if (k === "countdown" && label === "剩餘 {n} 天") label = ""; // 舊預設文字，改用新預設「倒數 {n} 天」
    ribbons[k] = {
      label: label || DEFAULT_UI_CONFIG.ribbons[k].label,
      color: (RIBBON_PALETTE as readonly string[]).includes(g.color as string) ? (g.color as RibbonColor) : DEFAULT_UI_CONFIG.ribbons[k].color,
      enabled: g.enabled === undefined ? DEFAULT_UI_CONFIG.ribbons[k].enabled : g.enabled === true,
    };
  }
  const roles = Array.isArray(r.statsRoles) ? (r.statsRoles as unknown[]).filter((x): x is string => STATS_ROLE_OPTIONS.some((o) => o.key === x)) : [];
  // 系列手動排序：只收「s:」「c:」開頭的字串，去重、限長、最多 1000 筆。
  const so = Array.isArray(r.seriesOrder) ? (r.seriesOrder as unknown[]).filter((x): x is string => typeof x === "string" && /^[sc]:.{1,120}$/.test(x)) : [];
  const ao = Array.isArray(r.albumOrder) ? (r.albumOrder as unknown[]).filter((x): x is string => typeof x === "string" && ["edm", "schedule", "cover", "series", "course", "block", "person", "recipe"].includes(x)) : [];
  const bo = Array.isArray(r.bandOrder) ? (r.bandOrder as unknown[]).filter((x): x is string => typeof x === "string" && BAND_KEYS.includes(x)) : [];
  return { sortGroups, seriesOrder: [...new Set(so)].slice(0, 1000), albumOrder: [...new Set(ao)], bandOrder: [...new Set(bo)], centerTabs: normalizeCenterTabs(r.centerTabs), ribbons, statsRoles: [...new Set(roles)], app: normalizeApp(r.app), share: normalizeShare(r.share) };
}


/** 整理分享預設值：文字去頭尾空白（保留中間換行）、限制長度，空白或不合法的欄位退回預設（備註退回文字與兩個開關例外，可以是空白）。 */
export function normalizeShare(raw: unknown): ShareSettings {
  const d = DEFAULT_SHARE_SETTINGS;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, def: string, max: number, allowEmpty = false) => {
    if (typeof v !== "string") return def;
    const t = v.replace(/\r/g, "").trim().slice(0, max);
    return t || allowEmpty ? t : def;
  };
  return {
    shareLine: (() => {
      // 舊預設「{名稱}（寰宇行動大學）」2026-12-21 起拿掉括弧（杜杜龍）：存過舊預設的一起換成新的
      const t = str(r.shareLine === "{名稱}（寰宇行動大學）" ? d.shareLine : r.shareLine, d.shareLine, 100);
      return t.includes("{名稱}") ? t : `{名稱}${t}`;
    })(),
    // 分隔符號前後的空白要保留，所以不 trim。
    nameSeparator: typeof r.nameSeparator === "string" && r.nameSeparator.length <= 10 && r.nameSeparator.trim() ? r.nameSeparator : d.nameSeparator,
    emptyLine: str(r.emptyLine, d.emptyLine, 100),
    linkLead: str(r.linkLead === "按此開啟網址 👉" ? d.linkLead : r.linkLead, d.linkLead, 60), // 舊預設 2026-12-21 改「按此開啟 👉」
    siteName: str(r.siteName, d.siteName, 30),
    // 分隔符號前後的空白要保留（例如「 | 」），所以不 trim。
    titleSeparator: typeof r.titleSeparator === "string" && r.titleSeparator.length <= 10 && r.titleSeparator.trim() ? r.titleSeparator : d.titleSeparator,
    titleBadge: str(r.titleBadge, d.titleBadge, 8, true),
    addressIcon: str(r.addressIcon, d.addressIcon, 8, true),
    showAddress: typeof r.showAddress === "boolean" ? r.showAddress : d.showAddress,
    showQuote: typeof r.showQuote === "boolean" ? r.showQuote : d.showQuote,
    hqName: str(r.hqName, d.hqName, 30),
    fallbackDescription: str(r.fallbackDescription, d.fallbackDescription, 100, true),
    reviewerInviteText: str(r.reviewerInviteText, d.reviewerInviteText, 300),
    typeLead: typeof r.typeLead === "boolean" ? r.typeLead : d.typeLead,
    typeLeadFormat: (() => {
      const t = str(r.typeLeadFormat, d.typeLeadFormat, 40);
      return t.includes("{類型}") || t.includes("{圖示}") ? t : d.typeLeadFormat;
    })(),
    shortMaxMin: typeof r.shortMaxMin === "number" && Number.isFinite(r.shortMaxMin) ? Math.min(180, Math.max(1, Math.round(r.shortMaxMin))) : d.shortMaxMin,
    shareTypes: Object.fromEntries(
      SHARE_TYPE_KEYS.map((k) => {
        const v = ((r.shareTypes && typeof r.shareTypes === "object" ? (r.shareTypes as Record<string, unknown>)[k] : null) ?? {}) as Record<string, unknown>;
        const emoji = typeof v.emoji === "string" ? v.emoji.trim().slice(0, 8) : "";
        // 圖示只能是 emoji（杜杜龍 2026-12-21）：不能有一般文字、數字、英文
        const okEmoji = emoji && /\p{Extended_Pictographic}/u.test(emoji) && !/[\p{L}\p{N}]/u.test(emoji.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ""));
        return [k, { label: str(v.label, d.shareTypes[k].label, 8), emoji: okEmoji ? emoji : d.shareTypes[k].emoji }];
      }),
    ) as ShareSettings["shareTypes"],
    centerShareLine: (() => {
      const t = str(r.centerShareLine, d.centerShareLine, 100);
      return t.includes("{中心}") ? t : `{中心}${t}`;
    })(),
    recipePrefix: typeof r.recipePrefix === "string" && RECIPE_PREFIX_RE.test(r.recipePrefix.trim().toLowerCase()) ? r.recipePrefix.trim().toLowerCase() : d.recipePrefix,
    recipeAliases: Array.isArray(r.recipeAliases) ? [...new Set((r.recipeAliases as unknown[]).filter((x): x is string => typeof x === "string" && RECIPE_PREFIX_RE.test(x)))].slice(0, 20) : d.recipeAliases,
    recipeUploaderText: str(r.recipeUploaderText, d.recipeUploaderText, 80),
    recipeText: (() => {
      const t = str(r.recipeText, d.recipeText, 100);
      return t.includes("{網址}") ? t : `${t} {網址}`;
    })(),
  };
}

/** 食譜短網址前綴：2～20 字，小寫英文與連字號（不可含數字、不可以連字號開頭或結尾）。 */
export const RECIPE_PREFIX_RE = /^[a-z](?:[a-z-]{0,18}[a-z])$/;

/** 學習紀錄的兩個比例：開始 1～50%、完成 50～100%；完成必須大於開始（否則自動調成開始＋1），避免設錯後永遠無法完成。 */
function learnPct(r: Record<string, unknown>, d: AppSettings): { learnStartPct: number; learnDonePct: number } {
  const n = (v: unknown, def: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);
  const start = n(r.learnStartPct, d.learnStartPct, 1, 50);
  const done = Math.max(n(r.learnDonePct, d.learnDonePct, 50, 100), start + 1);
  return { learnStartPct: start, learnDonePct: done };
}

/** 「我」頁快捷按鈕代碼清單：小寫英文、去重、最多 4 個；空的用預設。 */
/** 已移除的「我」頁格子（杜杜龍 2026-12-20：我的團隊永久刪除；報名紀錄、留言搬到聊天的 AI 助理）：存過的設定讀出來時自動拿掉。 */
const GONE_TILES = new Set(["team", "orders", "comments"]);
const quickKeys = (v: unknown, def: string[]): string[] => {
  const a = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && /^[a-z]{2,20}$/.test(x) && !GONE_TILES.has(x)))].slice(0, 4) : [];
  return a.length ? a : def;
};
const pick = <T extends string | number>(v: unknown, allowed: readonly T[], def: T): T => (allowed.includes(v as T) ? (v as T) : def);
const hex = (v: unknown, def: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : def);
/** 即時縮圖設定：每個欄位都限制在合法範圍內，壞資料一律退回預設。 */
export function normalizeThumb(raw: unknown): ThumbSettings {
  const d = DEFAULT_APP_SETTINGS.thumb;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown, def: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
  const widths = Array.isArray(r.widths) ? [...new Set((r.widths as unknown[]).filter((x): x is number => THUMB_WIDTH_CHOICES.includes(x as number)))].sort((a, b) => a - b) : d.widths;
  return {
    enabled: r.enabled === true,
    widths: widths.length ? widths : d.widths,
    height: n(r.height, d.height, 0, 3),
    fit: pick(r.fit, ["scale-down", "contain", "cover", "crop", "pad", "squeeze"] as const, d.fit),
    gravity: pick(r.gravity, ["auto", "center", "face", "left", "right", "top", "bottom"] as const, d.gravity),
    format: pick(r.format, ["auto", "avif", "webp", "jpeg", "png"] as const, d.format),
    quality: Math.round(n(r.quality, d.quality, 1, 100)),
    qualityLevel: pick(r.qualityLevel, ["", "high", "medium-high", "medium-low", "low"] as const, d.qualityLevel),
    anim: r.anim === undefined ? d.anim : r.anim === true,
    metadata: pick(r.metadata, ["none", "keep", "copyright"] as const, d.metadata),
    rotate: pick(r.rotate, [0, 90, 180, 270] as const, d.rotate),
    flip: pick(r.flip, ["", "h", "v", "hv"] as const, d.flip),
    blur: n(r.blur, d.blur, 0, 250),
    sharpen: n(r.sharpen, d.sharpen, 0, 10),
    brightness: n(r.brightness, d.brightness, 0, 4),
    contrast: n(r.contrast, d.contrast, 0, 4),
    gamma: n(r.gamma, d.gamma, 0.1, 4),
    saturation: n(r.saturation, d.saturation, 0, 4),
    background: r.background === "" || r.background === undefined ? "" : hex(r.background, ""),
    trim: Math.round(n(r.trim, d.trim, 0, 500)),
    borderWidth: Math.round(n(r.borderWidth, d.borderWidth, 0, 50)),
    borderColor: hex(r.borderColor, d.borderColor),
    quota: (() => {
      const q = (r.quota && typeof r.quota === "object" ? r.quota : {}) as Record<string, unknown>;
      return { monthly: Math.round(n(q.monthly, d.quota.monthly, 100, 1_000_000)), edmPct: Math.round(n(q.edmPct, d.quota.edmPct, 0, 100)), albumPct: Math.round(n(q.albumPct, d.quota.albumPct, 0, 100)) };
    })(),
  };
}

/** 清單解鎖條件：每項＝一個學習成就編號＋解鎖幾份（1～20）；同一個成就只留一筆，最多 100 筆。 */
function normalizeListUnlocks(raw: unknown): { achievementId: string; extra: number }[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: { achievementId: string; extra: number }[] = [];
  for (const x of raw.slice(0, 100)) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const id = typeof o.achievementId === "string" ? o.achievementId.trim().slice(0, 60) : "";
    const extra = typeof o.extra === "number" && Number.isFinite(o.extra) ? Math.min(20, Math.max(1, Math.round(o.extra))) : 0;
    if (!id || !extra || seen.has(id)) continue;
    seen.add(id);
    out.push({ achievementId: id, extra });
  }
  return out;
}

/** 整理 APP 數值設定：數字夾在合理範圍（四捨五入成整數）、選項不合法退回預設、缺的欄位用預設補。 */
/** 每種通知的 Email 寄送方式：沒設定或不認得的值用預設（NOTICE_TYPES 的 mail）。 */
function normalizeEmailModes(raw: unknown): AppSettings["emailModes"] {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(DEFAULT_EMAIL_MODES).map(([k, def]) => [k, isEmailMode(r[k]) ? r[k] : def])) as AppSettings["emailModes"];
}

/** 非寰宇可用內容：字串清單去空白、去重複、最多 50 個；專區只收認得的。 */
function normalizeGate(raw: unknown): ContentGate {
  const d = DEFAULT_CONTENT_GATE;
  if (!raw || typeof raw !== "object") return structuredClone(d);
  const r = raw as Record<string, unknown>;
  const list = (v: unknown, def: string[], ok?: (x: string) => boolean) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.normalize("NFKC").trim().slice(0, 60)).filter((x) => x && (!ok || ok(x))))].slice(0, 50) : [...def]);
  return { on: typeof r.on === "boolean" ? r.on : d.on, hosts: list(r.hosts, d.hosts), zones: list(r.zones, d.zones, (x) => ZONES.some((z) => z.id === x)), series: list(r.series, d.series), centerArt: false }; // 中心課表／EDM／封面照片大圖：杜杜龍 2026-12-20 撤銷限制，訪客也能自由放大瀏覽（舊設定值一律不採用）
}

export function normalizeApp(raw: unknown): AppSettings {
  const d = DEFAULT_APP_SETTINGS;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rr = (r.rec && typeof r.rec === "object" ? r.rec : {}) as Record<string, unknown>;
  const num = (v: unknown, def: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  return {
    homeLeftSec: num(r.homeLeftSec, d.homeLeftSec, 0, 60),
    homeRightSec: num(r.homeRightSec, d.homeRightSec, 0, 60),
    homePauseSec: num(r.homePauseSec, d.homePauseSec, 0, 120),
    tickerSec: num(r.tickerSec, d.tickerSec, 2, 60),
    tickerPauseSec: num(r.tickerPauseSec, d.tickerPauseSec, 0, 120),
    rec: {
      scope: rr.scope === "all" || rr.scope === "myCenter" ? rr.scope : d.rec.scope,
      includeHq: bool(rr.includeHq, d.rec.includeHq),
      onlyEligible: bool(rr.onlyEligible, d.rec.onlyEligible),
      hideEnded: bool(rr.hideEnded, d.rec.hideEnded),
      collapseSeries: bool(rr.collapseSeries, d.rec.collapseSeries),
      order: rr.order === "soonest" || rr.order === "newest" || rr.order === "list" ? rr.order : d.rec.order,
      max: num(rr.max, d.rec.max, 0, 50),
    },
    freshDays: num(r.freshDays, d.freshDays, 1, 90),
    blurStrength: num(r.blurStrength, d.blurStrength, 4, 40),
    ...learnPct(r, d),
    watchReportSec: num(r.watchReportSec, d.watchReportSec, 5, 120),
    listBaseQuota: num(r.listBaseQuota, d.listBaseQuota, 0, 50),
    listUnlocks: normalizeListUnlocks(r.listUnlocks),
    fileMaxMb: 95, // 教材檔案單檔上限固定最高 95MB、不可調（杜杜龍 2026-11-25；舊設定存的值一律忽略）
    imageMaxSide: num(r.imageMaxSide, d.imageMaxSide, 400, 4096),
    imageQuality: num(r.imageQuality, d.imageQuality, 30, 100),
    centerMaxSide: num(r.centerMaxSide, d.centerMaxSide, 800, 4096),
    centerQuality: num(r.centerQuality, d.centerQuality, 30, 100),
    edmMaxSide: num(r.edmMaxSide, d.edmMaxSide, 800, 4096),
    edmQuality: num(r.edmQuality, d.edmQuality, 30, 100),
    coverSec: num(r.coverSec, d.coverSec, 1, 10),
    videoMaxHeight: pick(r.videoMaxHeight, [480, 720, 1080] as const, 720),
    videoKbps: num(r.videoKbps, d.videoKbps, 500, 8000),
    videoFps: num(r.videoFps, d.videoFps, 15, 60),
    videoMaxMb: num(r.videoMaxMb, d.videoMaxMb, 2, 60),
    videoMaxSec: num(r.videoMaxSec, d.videoMaxSec, 5, 60),
    storeFormat: pick(r.storeFormat, ["jpeg", "webp", "avif"] as const, d.storeFormat),
    albumFormat: pick(r.albumFormat, ["jpeg", "webp", "avif"] as const, d.albumFormat),
    albumQuality: num(r.albumQuality, d.albumQuality, 30, 100),
    albumScope: pick(r.albumScope, ["off", "all"] as const, d.albumScope),
    // Line儲存櫃專屬（杜杜龍 2026-12-11）：獎銜代碼只收英數與底線，是否存在由畫面的獎銜選單保證。
    lockerMinRank: typeof r.lockerMinRank === "string" && /^[A-Za-z0-9_]{1,60}$/.test(r.lockerMinRank) ? r.lockerMinRank : d.lockerMinRank,
    meQuickAll: quickKeys(r.meQuickAll, d.meQuickAll),
    // 依身份（杜杜龍 2026-12-15）：事業經營者沒設定過時先沿用舊的「獎銜以上」那一組。
    meQuickAmway: quickKeys(r.meQuickAmway, quickKeys(r.meQuickRank, d.meQuickAmway)),
    meQuickNewcomer: quickKeys(r.meQuickNewcomer, quickKeys(r.meQuickAll, d.meQuickNewcomer)),
    meQuickNon: quickKeys(r.meQuickNon, quickKeys(r.meQuickAll, d.meQuickNon)),
    lockerImgFormat: pick(r.lockerImgFormat, ["jpeg", "webp", "avif"] as const, d.lockerImgFormat),
    lockerImgQuality: num(r.lockerImgQuality, d.lockerImgQuality, 30, 100),
    lockerImgMaxSide: num(r.lockerImgMaxSide, d.lockerImgMaxSide, 800, 4096),
    lockerVideoMaxHeight: pick(r.lockerVideoMaxHeight, [480, 720, 1080] as const, 720),
    lockerVideoKbps: num(r.lockerVideoKbps, d.lockerVideoKbps, 500, 8000),
    lockerVideoFps: num(r.lockerVideoFps, d.lockerVideoFps, 15, 60),
    lockerFileMaxMb: num(r.lockerFileMaxMb, d.lockerFileMaxMb, 1, 1000),
    lineUndoDays: num(r.lineUndoDays, d.lineUndoDays, 1, 365),
    contentGate: normalizeGate(r.contentGate),
    lockerQuotaGb: num(r.lockerQuotaGb, d.lockerQuotaGb, 0, 1000),
    lockerTiers: Array.isArray(r.lockerTiers) ? (r.lockerTiers as unknown[]).map((x) => (x && typeof x === "object" ? (x as { rank?: unknown; gb?: unknown }) : {})).filter((x): x is { rank: string; gb: number } => typeof x.rank === "string" && /^[A-Za-z0-9_]{1,60}$/.test(x.rank) && typeof x.gb === "number" && Number.isFinite(x.gb) && x.gb >= 0 && x.gb <= 1048576).map((x) => ({ rank: x.rank, gb: Math.round(x.gb * 1024) / 1024 })).slice(0, 20) : d.lockerTiers,
    lockerLevelTitles: r.lockerLevelTitles && typeof r.lockerLevelTitles === "object" ? Object.fromEntries((["public", "link", "team", "platinum", "private"] as const).map((k) => [k, (r.lockerLevelTitles as Record<string, unknown>)[k]]).filter((x): x is [string, string] => typeof x[1] === "string" && !!x[1].trim()).map(([k, v]) => [k, v.trim().slice(0, 12)])) : d.lockerLevelTitles,
    lockerLevelBonus: Array.isArray(r.lockerLevelBonus) ? Array.from({ length: LOCKER_LEVEL_MAX }, (_, i) => { const x = (r.lockerLevelBonus as unknown[])[i]; return typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1048576 ? Math.round(x * 1024) / 1024 : 0; }) : d.lockerLevelBonus,
    transcribeTiers: Array.isArray(r.transcribeTiers) ? (r.transcribeTiers as unknown[]).map((x) => (x && typeof x === "object" ? (x as { rank?: unknown; min?: unknown }) : {})).filter((x): x is { rank: string; min: number } => typeof x.rank === "string" && /^[A-Za-z0-9_]{1,60}$/.test(x.rank) && typeof x.min === "number" && Number.isFinite(x.min) && x.min >= 0 && x.min <= 1440).map((x) => ({ rank: x.rank, min: Math.round(x.min) })).slice(0, 60) : d.transcribeTiers,
    transcribeYearMin: num(r.transcribeYearMin, d.transcribeYearMin, 0, 60),
    lockerMenuOrder: normalizeLockerMenuOrder(r.lockerMenuOrder),
    ytAudio: normalizeYtAudio(r.ytAudio),
    transcribePolish: typeof r.transcribePolish === "boolean" ? r.transcribePolish : d.transcribePolish,
    thumb: normalizeThumb(r.thumb),
    payRemindDays: num(r.payRemindDays, d.payRemindDays, 0, 30),
    payRemindMax: num(r.payRemindMax, d.payRemindMax, 0, 60),
    emailModes: normalizeEmailModes(r.emailModes),
    quietFrom: num(r.quietFrom, d.quietFrom, 0, 23),
    quietTo: num(r.quietTo, d.quietTo, 0, 23),
    digestHour: num(r.digestHour, d.digestHour, 5, 20),
    taskDigest: bool(r.taskDigest, d.taskDigest),
  };
}

/**
 * 上傳壓縮設定的正本是兩個 App 共用的 Cloudflare KV（杜杜龍 2026-11-26，packages/server-shared/src/upload-settings.ts）：
 * 讀設定時用 KV 的值蓋過 ui_settings 裡的同名欄位；存設定時同步寫進 KV（寰宇繳作業系統讀同一份）。
 * Worker 每次請求與排程開始時呼叫 setSharedKv(env.SHARED)；沒有綁定（測試、本機）就只用 ui_settings。
 */
let sharedKv: SharedKv | undefined;
export const setSharedKv = (kv: SharedKv | undefined) => void (sharedKv = kv);

/**
 * 畫面設定的記憶體快取（杜杜龍 2026-12-04 健康檢查：每張封面縮圖、每次 /ui-config 都要查一次資料庫＋共用儲存區）。
 * 同一個伺服器執行個體 10 秒內共用；儲存設定時立刻清掉（其他執行個體最多 10 秒後跟上）。
 * 只存「已經讀完的結果」，不存讀取中的 Promise（杜杜龍 2026-12-08 健康檢查）：Workers 的 Promise 只能在建立它的那個請求裡完成，
 * 把讀取中的 Promise 留給下一個請求等，原請求一結束（例如瀏覽器切頁取消）它就永遠不會完成，所有搭便車的請求一起 500
 * （正式站 12/7 兩次：ui-config、albums、my-lists 同一秒一起失敗）。同時多個請求各自讀一次沒關係，資料庫很快。
 */
let configMemo: { at: number; v: UiConfig; db: D1Database } | null = null;
export async function loadConfig(db: D1Database): Promise<UiConfig> {
  // 回傳複本：呼叫端改了內容（例如管理頁先讀再改）不會弄髒快取。
  if (configMemo && configMemo.db === db && Date.now() - configMemo.at < 10_000) return structuredClone(configMemo.v);
  const v = await loadConfigFresh(db);
  configMemo = { at: Date.now(), v, db };
  return structuredClone(v);
}
async function loadConfigFresh(db: D1Database): Promise<UiConfig> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>();
  let cfg: UiConfig;
  try {
    cfg = normalizeConfig(row ? JSON.parse(row.value) : {});
  } catch {
    cfg = normalizeConfig({});
  }
  const shared = await readSharedUpload(sharedKv);
  if (shared) cfg = { ...cfg, app: { ...cfg.app, ...shared } };
  else if (sharedKv) {
    // 第一次：共用儲存區還是空的，就把行動大學目前的設定放進去當起點（之後兩邊都改同一份）。
    const seed: Record<string, unknown> = {};
    for (const k of SHARED_UPLOAD_KEYS) seed[k] = cfg.app[k];
    await writeSharedUpload(sharedKv, seed).catch(() => undefined);
  }
  return cfg;
}

export async function saveConfig(db: D1Database, cfg: UiConfig): Promise<void> {
  configMemo = null;
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(KEY, JSON.stringify(cfg))
    .run();
  const shared: Record<string, unknown> = {};
  for (const k of SHARED_UPLOAD_KEYS) shared[k] = cfg.app[k];
  await writeSharedUpload(sharedKv, shared).catch((e) => console.error("shared settings", e instanceof Error ? e.message : "error"));
}
