/** 前後端共用的資料格式：畫面設定（課程排序、緞帶、分享、App 設定）（杜杜龍 2026-11-27 從 contract.ts 依功能拆出；contract.ts 會全部轉出，舊的 import 不用改）。 */
import { DEFAULT_MAIL_MODES, DEFAULT_PUSH_MODES, type EmailMode, type NoticeType, type RingMode } from "./notices.ts";
import { DEFAULT_TRANSCRIBE_TIERS, DEFAULT_YT_AUDIO, type YtAudioSettings } from "./transcribe.ts";

// ---------- 畫面設定（課程排序與緞帶）----------
/** 緞帶可選的顏色：只能用《寰宇生態系固定配色規範》的色（色碼在 App 端的 ribbon 色表）。 */
/** 年資等級容量獎勵最多設到幾級（杜杜龍 2026-12-16）。 */
export const LOCKER_LEVEL_MAX = 60;

export const RIBBON_PALETTE = ["green", "greenDark", "olive", "orange", "warn", "yellow", "salmon", "danger", "ok", "muted"] as const;
/** 儲存櫃檔案選單的所有按鈕（預設順序）。新增按鈕要加在這裡，並在 App 的 item-menu.tsx 寫它的內容。 */
export const LOCKER_MENU_KEYS = ["open", "page", "transcript", "share", "list", "download", "level", "rename", "move", "delete", "edm", "schedule"] as const;
/** 整理順序：只留認得的、不重複，漏掉的補在最後（之後新增按鈕時舊設定不會少一顆）。 */
export function normalizeLockerMenuOrder(v: unknown): string[] {
  const known = LOCKER_MENU_KEYS as readonly string[];
  const out = Array.isArray(v) ? v.filter((x, i, a): x is string => typeof x === "string" && known.includes(x) && a.indexOf(x) === i) : [];
  return [...out, ...known.filter((k) => !out.includes(k))];
}

export type RibbonColor = (typeof RIBBON_PALETTE)[number];

/**
 * 課程卡片的緞帶狀態。left＝左上角、right＝右上角（日期倒數）。
 * 左上角只保留「已聽完」（杜杜龍 2026-12-15：免費公開、學習中、報名審核中、可以報名、獎銜不符、費用尚未公布全部刪除）。
 */
export const RIBBON_KEYS = ["completed", "countdown", "in_progress", "ended"] as const;
export type RibbonKey = (typeof RIBBON_KEYS)[number];
export const RIBBON_INFO: Record<RibbonKey, { title: string; side: "left" | "right"; hint: string }> = {
  completed: { title: "已聽完", side: "left", hint: "已報名開通、全部章節都完成" },
  countdown: { title: "倒數天數", side: "right", hint: "活動還沒開始；文字裡的 {n} 會換成天數" },
  in_progress: { title: "活動進行中", side: "right", hint: "今天正在活動日期範圍內" },
  ended: { title: "活動已結束", side: "right", hint: "活動日期已過" },
};

/** 「全部課程」的排序分組（由上到下就是優先順序）。每組內：未開課依日期由近到遠，已開課依日期由新到舊。 */
export const SORT_GROUPS = ["pending", "eligible_upcoming", "eligible_tba", "eligible_started", "public_free", "enrolled", "ineligible_upcoming", "ineligible_started"] as const;
export type SortGroup = (typeof SORT_GROUPS)[number];
export const SORT_GROUP_INFO: Record<SortGroup, { title: string; hint: string }> = {
  pending: { title: "報名審核中的課程", hint: "已送出報名、等待審核" },
  eligible_upcoming: { title: "符合資格、尚未報名・尚未開課", hint: "活動日期還沒到" },
  eligible_tba: { title: "符合資格、尚未報名・費用尚未公布", hint: "活動日期還沒到、費用還沒公布" },
  eligible_started: { title: "符合資格、尚未報名・已開課", hint: "已經開始或沒有日期" },
  public_free: { title: "公開免費的課程", hint: "完全公開、不用報名" },
  enrolled: { title: "已報名的課程", hint: "已開通（學習中、已聽完）" },
  ineligible_upcoming: { title: "不符合資格・尚未開課", hint: "獎銜不符、活動日期還沒到" },
  ineligible_started: { title: "不符合資格・已開課", hint: "獎銜不符、已開始或沒有日期" },
};

/** 中心頁的分類標籤（「附件」有內容才自動出現，排在「重播」後面；2026-12-10「檔案」改名「附件」）。 */
export const CENTER_TAB_KEYS = ["schedule", "album", "list", "files", "photos"] as const;
export type CenterTabKey = (typeof CENTER_TAB_KEYS)[number];
export const CENTER_TAB_DEFAULT_LABEL: Record<CenterTabKey, string> = { schedule: "課表", album: "EDM", list: "重播", files: "附件", photos: "相簿" };
export type CenterTabSetting = { key: CenterTabKey; label: string; hidden: boolean };
export const DEFAULT_CENTER_TABS: CenterTabSetting[] = CENTER_TAB_KEYS.map((key) => ({ key, label: CENTER_TAB_DEFAULT_LABEL[key], hidden: false }));
/** 整理成完整的五個（課表／EDM／重播／附件／相簿；缺的補在後面、名稱空白用預設、最多 8 個字）；全部隱藏時至少留第一個。
 * 「檔案」全站改名「附件」（杜杜龍 2026-12-10）：以前存下來的預設名稱「檔案」自動換成「附件」。 */
export function normalizeCenterTabs(v: unknown): CenterTabSetting[] {
  const list = Array.isArray(v) ? (v as Partial<CenterTabSetting>[]) : [];
  const seen = new Set<string>();
  const out: CenterTabSetting[] = [];
  for (const x of list) {
    const key = x?.key as CenterTabKey;
    if (!(CENTER_TAB_KEYS as readonly string[]).includes(key) || seen.has(key)) continue;
    seen.add(key);
    const label = String(x.label ?? "").trim().slice(0, 8);
    out.push({ key, label: (key === "files" && label === "檔案" ? "" : label) || CENTER_TAB_DEFAULT_LABEL[key], hidden: x.hidden === true });
  }
  // 缺的補上：「附件」（杜杜龍 2026-12-09 加進設定，當時叫「檔案」）預設接在「重播」後面，其他缺的補在最後。
  for (const key of CENTER_TAB_KEYS) {
    if (seen.has(key)) continue;
    const item = { key, label: CENTER_TAB_DEFAULT_LABEL[key], hidden: false };
    const at = key === "files" ? out.findIndex((x) => x.key === "list") : -1;
    if (at >= 0) out.splice(at + 1, 0, item);
    else out.push(item);
  }
  if (out.every((x) => x.hidden)) out[0] = { ...out[0]!, hidden: false };
  return out;
}

/** 寰宇總部中心頁不顯示的分類標籤（杜杜龍 2026-12-09「總部：隱藏課表，重播，檔案」）：總部只留 EDM、相簿；其他中心照全部共用的設定。 */
export const HQ_HIDDEN_CENTER_TABS: readonly CenterTabKey[] = ["schedule", "list", "files"];
/** 某個中心實際要顯示的分類標籤：共用設定裡沒隱藏的，寰宇總部再拿掉 `HQ_HIDDEN_CENTER_TABS`。超派、至尊中心頁都用這一個。 */
export type CenterViewTabKey = CenterTabKey | "traffic";
export type CenterViewTab = { key: CenterViewTabKey; label: string; hidden: boolean };
/** 寰宇總部專屬的分類標籤「交通方式」（杜杜龍 2026-12-11）：固定排第一個，內容＝地址＋停車資訊；不在共用設定裡，其他中心沒有。 */
export const HQ_TRAFFIC_TAB: CenterViewTab = { key: "traffic", label: "交通方式", hidden: false };
export const centerTabsFor = (tabs: CenterTabSetting[], isHq: boolean): CenterViewTab[] => [
  ...(isHq ? [HQ_TRAFFIC_TAB] : []),
  ...tabs.filter((x) => !x.hidden && !(isHq && HQ_HIDDEN_CENTER_TABS.includes(x.key))),
];

export type UiConfig = {
  sortGroups: SortGroup[];
  /** 「全部課程 > 系列」小卡的手動排序：由上到下的小卡代碼（系列＝s:系列名稱、單一課程＝c:課程編號）；沒列到的排在後面。 */
  seriesOrder: string[];
  /** 「相簿」專區大類別的由上到下順序（超級管理員在相簿側邊欄調整；代碼 edm／cover／series／course／block；沒列到的接在後面）。子項目一律按張數多到少，不能移動。 */
  albumOrder: string[];
  /** 「課程 › 全部」最下面整列功能色帶的由上到下順序（杜杜龍 2026-12-21，排序模式用 ▲▼ 調整）：album 檔案與相簿、recipe 食譜、files 課程檔案下載、homework 繳作業；沒列到的接在後面。 */
  bandOrder: string[];
  /** 中心卡（中心頁）的分類標籤（杜杜龍 2026-12-09，超級管理員在中心頁「編輯 › 設定 › 分類標籤」調整，全部中心卡共用）：由左到右的順序、顯示名稱、是否隱藏。 */
  centerTabs: CenterTabSetting[];
  ribbons: Record<RibbonKey, { label: string; color: RibbonColor; enabled: boolean }>;
  /** 除了超級管理員、總部秘書之外，哪些職務可以看「統計分析」（職務代碼：president、sound、course、reviewer）。 */
  statsRoles: string[];
  /** APP 數值設定（超級管理員在「設定 > APP 數值設定」調整）：首頁推薦規則、輪播秒數、其他全站數值。 */
  app: AppSettings;
  /** 分享預設值（超級管理員在「設定 > 分享預設值」調整）：分享選單的文字、LINE 預覽卡片的標題與備註格式。 */
  share: ShareSettings;
};

/**
 * 分享預設值（杜杜龍 2026-11-16）：
 * - 分享選單送出的文字：統一格式（shareLine／nameSeparator／emptyLine，杜杜龍 2026-12-12），最後接 linkLead 與網址。
 * - LINE 等分享預覽卡片：標題＝「名稱＋titleSeparator＋siteName」；備註＝「addressIcon 地址」換行再接一句隨機學習金句（可各自關閉）。
 *   單堂課程的預覽卡片與它主辦的中心一致（標題、備註都用該中心的）；總部主辦的課程用 hqName，沒有地址。
 */
/** 報名與營收報表（設定 > 報名與營收報表）。 */
export type ReportBy = "center" | "course" | "month";
export type ReportRow = { key: string; label: string; registrations: number; opened: number; pending: number; rejected: number; free: number; amountTwd: number };
export type RegistrationReport = { from: string; to: string; by: ReportBy; rows: ReportRow[]; total: ReportRow };

/** 課程審核窗口可以指定的身份：主辦中心的會長、音控、小編。 */
export const REVIEW_ROLES = ["president", "sound", "editor"] as const;
export type ReviewRole = (typeof REVIEW_ROLES)[number];
export const REVIEW_ROLE_LABEL: Record<ReviewRole, string> = { president: "會長", sound: "音控", editor: "小編" };
/** 課程「費用與審核」頁的審核窗口（管理者才拿得到）。 */
export type ReviewDesk = {
  groupId: string | null;
  groupName: string | null;
  groupMembers: { name: string; center: string; duty: string }[];
  roles: ReviewRole[];
  members: { sub: string; name: string; addedAt: string }[];
  /** 課程的繳費備註（學員在報名紀錄的繳費方式下方看到；杜杜龍 2026-12-06）。 */
  payNote: string;
};

export type ShareSettings = {
  /**
   * 分享文字統一格式（杜杜龍 2026-12-12，取代以前依課程／章節／教材／清單分開的範本）：
   * 第一行＝shareLine（{名稱}＝「系列 - 卡片 - 區塊 - 教材」，沒有的段落略過、重複的只寫一次），空一行，linkLead，網址。
   */
  shareLine: string;
  /** 名稱各段之間的分隔符號（前後空白會保留）。 */
  nameSeparator: string;
  /** 完全沒有名稱時（例如首頁的邀請）第一行的文字。 */
  emptyLine: string;
  linkLead: string;
  siteName: string;
  titleSeparator: string;
  /** 標題最後面的小圖示（預設 🎓；可清空＝不加）。 */
  titleBadge: string;
  /** （已不用於預覽卡片，保留欄位相容舊設定）地址前的圖示。 */
  addressIcon: string;
  showAddress: boolean;
  showQuote: boolean;
  hqName: string;
  /** 沒有地址也沒有金句時，備註顯示的文字（空白＝用 siteName）。 */
  fallbackDescription: string;
  /** 邀請特定會員擔任課程審核人員（24 小時有效的邀請網址）：可用 {課程名稱}；後面接 linkLead 與邀請網址。 */
  reviewerInviteText: string;
  /** 分享文字最前面的「類型＋長度＋圖示」（杜杜龍 2026-12-21，例：「短片4分鐘 🎞️ 標題」）：關掉＝不加。 */
  typeLead: boolean;
  /** 類型開頭的格式：{類型}＝類型名稱、{長度}＝4分鐘／1小時5分／12頁（沒有就空白）、{圖示}＝emoji。 */
  typeLeadFormat: string;
  /** 幾分鐘以下算「短片」（含；超過就是「影片」）。 */
  shortMaxMin: number;
  /** 各類型的名稱與圖示（只能用 emoji）。 */
  shareTypes: Record<ShareTypeKey, { label: string; emoji: string }>;
  /** 中心頁「邀請」分享與 LINE 上架中心 EDM／課表後回覆的第一行（杜杜龍 2026-12-20，兩邊同一份）：{中心} 會換成中心名稱。 */
  centerShareLine: string;
  /** 從短影音分享出去的第一行（杜杜龍 2026-12-22）：{秒數}＝這一段幾秒、{名稱}＝影片名稱（可以不寫）；後面空一行接 linkLead 與網址。 */
  reelShareLine: string;
  /** 食譜短網址的路徑前綴（杜杜龍 2026-11-26）：網址＝/前綴/流水號（例：/icook/001）。只能小寫英文與連字號、不可含數字（含數字的開頭是會員編號的清單網址）。 */
  recipePrefix: string;
  /** 以前用過的前綴（改前綴時由伺服器自動記下），舊網址照樣打得開。 */
  recipeAliases: string[];
  /** 分享食譜時，放在文字最後的說明＋網址：{網址} 會換成食譜的短網址。 */
  recipeText: string;
  /** 分享食譜時，網址下面再空一行放的上傳者說明：{姓名}（本名）、{中心}（沒有中心時中心省略；舊的 {暱稱} 也當成姓名）。 */
  recipeUploaderText: string;
};
export const DEFAULT_SHARE_SETTINGS: ShareSettings = {
  shareLine: "{名稱}",
  nameSeparator: " - ",
  emptyLine: "寰宇行動大學",
  linkLead: "按此開啟 👉",
  siteName: "寰宇行動大學",
  titleSeparator: " | ",
  titleBadge: "🎓",
  addressIcon: "📍",
  showAddress: true,
  showQuote: true,
  hqName: "寰宇總部",
  fallbackDescription: "",
  recipePrefix: "icook",
  recipeAliases: [],
  recipeText: "更多食譜按這裡 👉 {網址}",
  recipeUploaderText: "食譜上傳：{姓名} {中心}",
  centerShareLine: "{中心}活動EDM與課表",
  reelShareLine: "我發現這個短影音超讚，只有{秒數}秒，特別分享給你 😄",
  typeLead: true,
  typeLeadFormat: "{類型}{長度} {圖示}",
  shortMaxMin: 15,
  shareTypes: { video: { label: "影片", emoji: "🎬" }, short: { label: "短片", emoji: "🎞️" }, audio: { label: "音檔", emoji: "🎧" }, slides: { label: "簡報", emoji: "📊" }, link: { label: "連結", emoji: "🔗" }, article: { label: "文章", emoji: "📝" }, file: { label: "檔案", emoji: "📄" }, photo: { label: "照片", emoji: "📷" } },
  reviewerInviteText: "邀請你擔任「{課程名稱}」的報名審核人員。請在 24 小時內點開下方網址並登入寰宇行動大學，按「接受」後就能審核這門課的報名。",
};

/** 食譜的短網址路徑：/前綴/流水號（至少 3 位數，不夠再加位數）。 */
export const recipeShortPath = (prefix: string, n: number) => `/${prefix}/${String(n).padStart(3, "0")}`;

/** 組出「邀請審核人員」的分享文字。 */
export function reviewerInviteMessage(s: ShareSettings, url: string, courseTitle: string): string {
  return `${s.reviewerInviteText.replaceAll("{課程名稱}", courseTitle)}\n\n${s.linkLead}\n${url}`;
}

/** 分享文字的名稱段落：依序「系列、卡片、區塊、教材」，空白的略過、重複的只留第一個。 */
export type ShareParts = (string | null | undefined)[];
/** 系列名稱不列入分享文字的情況：沒有系列、或是「未分類」。 */
export const shareSeries = (series: string | null | undefined): string => (series && series !== "未分類" ? series : "");
/** 組出第一行：名稱段落用分隔符號接起來套進 shareLine；沒有任何名稱就用 emptyLine。 */
export function shareTitleLine(s: ShareSettings, parts: ShareParts = []): string {
  const names: string[] = [];
  for (const p of parts) {
    const t = (p ?? "").trim();
    if (t && !names.includes(t)) names.push(t);
  }
  return names.length ? s.shareLine.replaceAll("{名稱}", names.join(s.nameSeparator)) : s.emptyLine;
}
/**
 * 組出分享選單的文字（杜杜龍 2026-12-12 統一成一種）：第一行（系列 - 卡片 - 區塊 - 教材（寰宇行動大學））、空一行、引導文字、網址。
 */
export function shareMessage(s: ShareSettings, url: string, parts: ShareParts = [], media?: ShareMedia | null): string {
  return `${shareTypeLead(s, media)}${shareTitleLine(s, parts)}\n\n${s.linkLead}\n${url}`;
}

/**
 * 分享文字的「類型開頭」（杜杜龍 2026-12-21）：「短片4分鐘 🎞️ 」放在標題最前面（格式、名稱、圖示、短片分界在「設定 › 分享預設值」）。
 * 類型：影片（超過 shortMaxMin 分鐘）、短片（shortMaxMin 分鐘以下）、音檔、簡報（含 PowerPoint、Keynote、Google 簡報、Canva）、連結、文章（純文字 txt）、檔案（其他）、照片。
 * 長度：影音寫分鐘（不寫秒；滿 1 小時寫「X小時Y分」）；簡報讀得到頁數寫「X頁」；其他不寫。
 */
export const SHARE_TYPE_KEYS = ["video", "short", "audio", "slides", "link", "article", "file", "photo"] as const;
export type ShareTypeKey = (typeof SHARE_TYPE_KEYS)[number];
export const SHARE_TYPE_RULES: Record<ShareTypeKey, string> = {
  video: "影片長度超過「短片分界」（預設 15 分鐘）；寫長度",
  short: "影片長度在「短片分界」以下（含）；寫長度",
  audio: "聲音檔（mp3、m4a…）；寫長度",
  slides: "PowerPoint、Keynote、Google 雲端簡報、Canva 連結；讀得到頁數就寫「X頁」",
  link: "其他網址（網頁、FB、IG、iShare…）",
  article: "純文字（txt）",
  file: "其他檔案（PDF、Word、Excel、壓縮檔…）",
  photo: "照片、圖片（另外補的類別）",
};
/** 要加類型開頭的東西：kind＝類型（影片／短片由 seconds 判斷，傳 "video" 即可）、seconds＝影音長度、pages＝簡報頁數。 */
export type ShareMedia = { kind: "video" | "audio" | "slides" | "link" | "article" | "file" | "photo"; seconds?: number | null; pages?: number | null };
/** 影音長度：不到 1 小時「X分鐘」、滿 1 小時「X小時Y分」（整點「X小時」）；不寫秒，不滿 1 分鐘算 1 分鐘。 */
export function shareDurationText(seconds: number): string {
  const min = Math.max(1, Math.floor(seconds / 60));
  if (min < 60) return `${min}分鐘`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}小時${m}分` : `${h}小時`;
}
export function shareTypeLead(s: ShareSettings, media?: ShareMedia | null): string {
  if (!s.typeLead || !media) return "";
  const secs = media.seconds && media.seconds > 0 ? media.seconds : 0;
  const key: ShareTypeKey = media.kind === "video" ? (secs && Math.floor(secs / 60) <= s.shortMaxMin ? "short" : "video") : media.kind;
  const t = s.shareTypes[key];
  const len = media.kind === "video" || media.kind === "audio" ? (secs ? shareDurationText(secs) : "") : media.kind === "slides" && media.pages && media.pages > 0 ? `${media.pages}頁` : "";
  const out = s.typeLeadFormat.replaceAll("{類型}", t.label).replaceAll("{長度}", len).replaceAll("{圖示}", t.emoji).replace(/\s+/g, " ").trim();
  return out ? `${out} ` : "";
}
/** 教材 → 分享類型與長度（影片／音檔照分段或分鐘數；其他教材照連結類型）。 */
export function lessonShareMedia(l: { kind?: string; minutes?: number; start?: number | null; end?: number | null; linkType?: string; fileMedia?: "video" | "audio"; section?: boolean }): ShareMedia | null {
  if (l.section) return null;
  const seconds = l.start != null && l.end != null && l.end > l.start ? l.end - l.start : (l.minutes ?? 0) * 60;
  const t = l.linkType;
  if (!t || t === "youtube" || t === "vimeo" || t === "ganjing") return { kind: l.kind === "audio" ? "audio" : "video", seconds };
  if (l.fileMedia) return { kind: l.fileMedia, seconds };
  if (t === "ppt" || t === "canva" || t === "google_slides") return { kind: "slides" };
  if (t === "text") return { kind: "article" };
  if (t === "image") return { kind: "photo" };
  if (t === "pdf" || t === "word" || t === "excel" || t === "zip" || t === "file") return { kind: "file" };
  return { kind: "link" };
}
/** 雲頻道（儲存櫃）的檔案 → 分享類型與長度。 */
export function lockerShareMedia(it: { kind: string; name: string; url?: string; durationSec?: number; ftype?: string; pages?: number }): ShareMedia {
  const pages = it.pages && it.pages > 0 ? it.pages : null;
  if (it.kind === "link") {
    const k = shareKindOfName(it.url ?? "", true);
    return k === "link" && it.ftype === "video" ? { kind: "video", seconds: it.durationSec } : { kind: k, pages };
  }
  if (it.kind === "image") return { kind: "photo" };
  if (it.kind === "video") return { kind: "video", seconds: it.durationSec };
  const k = it.ftype === "audio" ? "audio" : it.ftype === "slide" ? "slides" : shareKindOfName(it.name);
  return { kind: k, seconds: k === "audio" || k === "video" ? it.durationSec : null, pages: k === "slides" ? pages : null };
}
/** 檔名或網址 → 分享類型（簡報、文章、照片、影片、音檔、其他檔案；網址另外看是不是 Google 簡報／Canva）。 */
export function shareKindOfName(name: string, isLink = false): ShareMedia["kind"] {
  const n = name.toLowerCase();
  if (isLink) return /docs\.google\.com\/presentation|canva\.com|canva\.link/.test(n) ? "slides" : /\.(ppt|pptx|key|odp)(\?|#|$)/.test(n) ? "slides" : "link";
  const ext = /\.([a-z0-9]{1,8})$/.exec(n)?.[1] ?? "";
  if (["ppt", "pptx", "pps", "ppsx", "key", "odp"].includes(ext)) return "slides";
  if (ext === "txt") return "article";
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "bmp"].includes(ext)) return "photo";
  if (["mp4", "mov", "m4v", "webm", "avi", "mkv", "3gp"].includes(ext)) return "video";
  if (["mp3", "m4a", "aac", "wav", "ogg", "flac", "amr", "opus"].includes(ext)) return "audio";
  return "file";
}

/** 短影音的分享文字（杜杜龍 2026-12-22 統一格式）：第一行、空一行、引導文字、網址；全站從短影音分享一律用這一個。 */
export function reelShareMessage(s: ShareSettings, url: string, o: { seconds: number; name: string }): string {
  return `${s.reelShareLine.replaceAll("{秒數}", String(Math.max(1, Math.round(o.seconds)))).replaceAll("{名稱}", o.name.trim())}\n\n${s.linkLead}\n${url}`;
}
/** 中心頁的分享文字（App「邀請」的分享鈕、LINE 上架後的回覆共用這一個，不可另寫；杜杜龍 2026-12-20）：第一行、空一行、引導文字、網址。 */
export function centerShareMessage(s: ShareSettings, url: string, centerName: string): string {
  return `${s.centerShareLine.replaceAll("{中心}", centerName)}\n\n${s.linkLead}\n${url}`;
}

/**
 * 教材（影片、音檔、章節）的分享標題（杜杜龍 2026-12-19 統一格式）：「課程名稱 – 教材名稱 – 上台者獎銜」，例：
 * 「銅章會議2026年12月 – 如何分享與結單空氣清淨機＆淨水器 – 盧映臻創辦人白金」。
 * 分享選單的第一行、LINE 預覽卡的標題都用這一個（og.ts 的 lessonCard、lib/share.ts 的 shareLesson），不可另寫。
 * 不加系列、區塊、站名；空白的段落略過、重複的只留一個；多位上台者用「、」接。
 */
export const LESSON_SHARE_SEP = " – ";
export type ShareSharer = { name?: string | null; shown?: string | null; rankName?: string | null };
export function shareSharersText(list: ShareSharer[]): string {
  const out: string[] = [];
  for (const x of list) {
    const n = ((x.shown ?? "").trim() || (x.name ?? "").trim());
    if (!n) continue;
    const t = `${n}${(x.rankName ?? "").trim()}`;
    if (!out.includes(t)) out.push(t);
  }
  return out.join("、");
}
export function lessonShareLine(courseTitle: string, lessonTitle: string, sharers: ShareSharer[] = []): string {
  const names: string[] = [];
  for (const p of [courseTitle, lessonTitle, shareSharersText(sharers)]) {
    const t = (p ?? "").trim();
    if (t && !names.includes(t)) names.push(t);
  }
  return names.join(LESSON_SHARE_SEP);
}
/** 教材分享選單的整段文字：第一行（lessonShareLine）、空一行、引導文字、網址。 */
export const lessonShareMessage = (s: ShareSettings, url: string, line: string, media?: ShareMedia | null): string => `${shareTypeLead(s, media)}${line || s.emptyLine}\n\n${s.linkLead}\n${url}`;

/**
 * Cloudflare 即時縮圖的全部選項（杜杜龍 2026-11-20）：對應 Cloudflare Images 的參數。
 * 預設全部關閉或中性值；只有被改成非預設值的選項才會送給 Cloudflare。
 */
export type ThumbSettings = {
  enabled: boolean;
  /** 允許的縮圖寬度（像素）；前端依畫面大小挑最接近的一種，每張圖每種寬度算一次「不重複縮圖」。 */
  widths: number[];
  /** 高度＝寬度的幾倍（0＝依原圖比例）；例：0.5625＝16:9。 */
  height: number;
  fit: "scale-down" | "contain" | "cover" | "crop" | "pad" | "squeeze";
  gravity: "auto" | "center" | "face" | "left" | "right" | "top" | "bottom";
  /** auto＝依瀏覽器（avif／webp 優先，不支援就 jpeg）。 */
  format: "auto" | "avif" | "webp" | "jpeg" | "png";
  quality: number;
  /** 用文字等級取代數字畫質（空字串＝用數字）。 */
  qualityLevel: "" | "high" | "medium-high" | "medium-low" | "low";
  anim: boolean;
  metadata: "none" | "keep" | "copyright";
  rotate: 0 | 90 | 180 | 270;
  flip: "" | "h" | "v" | "hv";
  blur: number;
  sharpen: number;
  brightness: number;
  contrast: number;
  gamma: number;
  saturation: number;
  /** 補邊或透明背景的底色（空字串＝不指定）。 */
  background: string;
  /** 四邊各裁掉的像素（0＝不裁）。 */
  trim: number;
  borderWidth: number;
  borderColor: string;
  /**
   * AVIF 照片也做縮圖（杜杜龍 2026-12-15：全站照片都是 AVIF，Cloudflare 的縮圖功能只有企業方案才吃 AVIF）：
   * 開著＝伺服器自己先把 AVIF 解開再交給縮圖；關掉＝AVIF 照片一律顯示原圖（已經做好存起來的縮圖照常使用）。沒有這個欄位＝開著。
   */
  avif?: boolean;
  /** 每月縮圖額度與優先順序（杜杜龍 2026-11-24）：封面 > 中心 EDM > 其他相簿；EDM、相簿各自最多用到額度的幾％（預留給更高優先的）。 */
  quota: { monthly: number; edmPct: number; albumPct: number };
};
export const THUMB_WIDTH_CHOICES = [240, 320, 480, 640, 800, 960, 1280, 1600];
/** 平板、電腦用的大尺寸（杜杜龍 2026-11-20）：固定可用，不必在設定頁勾選。 */
export const THUMB_WIDE_WIDTHS = [1280, 1600];
/** 圓形大頭照專用的小縮圖（杜杜龍 2026-12-08）：固定可用、不必在設定頁勾選；一律 160×160 正方形、以人臉為中心裁切。只有人物封面照（PersonAvatar）會用，其他卡片不受影響。 */
export const THUMB_AVATAR_WIDTH = 160;

export type AppSettings = {
  /** 課程「新」標籤：建立幾天內算新。 */
  freshDays: number;
  /** 圖片「完整顯示」合成封面時的背景模糊強度（數字越大越模糊）。 */
  blurStrength: number;
  /** 學習紀錄：播放超過這個比例（%）就算「開始學習」（課程列入「學習中」）。 */
  learnStartPct: number;
  /** 學習紀錄：播放超過這個比例（%）（或播到結尾）自動標記這一堂完成。 */
  learnDonePct: number;
  /** 學習紀錄：播放進度每次回報的最短間隔（秒）。 */
  watchReportSec: number;
  /** 「我的最愛」（杜杜龍 2026-11-21）：每位會員一開始能建立幾份清單，以及完成指定學習成就後各多解鎖幾份（設定頁「清單解鎖設定」）。 */
  listBaseQuota: number;
  listUnlocks: { achievementId: string; extra: number }[];
  /** 上傳檔案設定（杜杜龍 2026-11-18，在「儲存空間管理」調整）：單檔大小上限（MB）、圖片壓縮長邊（像素）與畫質（%）。 */
  fileMaxMb: number;
  imageMaxSide: number;
  imageQuality: number;
  /** 中心封面照片（中心首頁圖）的壓縮：長邊與畫質，比一般圖片更高（杜杜龍 2026-11-18）。 */
  centerMaxSide: number;
  centerQuality: number;
  /** EDM 海報原圖：長邊像素與畫質（小字與 QR code 要看得清楚，預設較高）。 */
  edmMaxSide: number;
  edmQuality: number;
  /** 封面輪播與短片（杜杜龍 2026-11-21，在「儲存空間管理」同一區調整）：照片停留秒數、短片壓縮規範（在上傳者的瀏覽器內壓縮）。 */
  coverSec: number;
  videoMaxHeight: number;
  videoKbps: number;
  videoFps: number;
  videoMaxMb: number;
  videoMaxSec: number;
  /** 所有上傳圖片存進雲端時統一轉成的格式（杜杜龍 2026-11-20；預設 JPEG，相容性最好）。 */
  storeFormat: "jpeg" | "webp" | "avif";
  /** 相簿照片的獨立存檔格式與畫質（杜杜龍 2026-11-25）。albumScope：off＝不啟用、all＝全部相簿。 */
  albumFormat: "jpeg" | "webp" | "avif";
  albumQuality: number;
  albumScope: "off" | "all";
  /**
   * Line儲存櫃專屬設定（杜杜龍 2026-12-11，在「設定 › Line儲存櫃」調整，只對 Line儲存櫃生效）：
   * lockerMinRank＝幾級以上的會員可以擁有儲存櫃（預設 3%，杜杜龍 2026-12-16 下修）；照片的存檔格式、畫質、長邊上限（伺服器收到就壓）；
   * 影片規格（LINE 傳來的影片先原檔存，有編輯權的人用瀏覽器打開儲存櫃時再依這個規格壓）；
   * lockerFileMaxMb＝單一檔案上限；lockerQuotaGb＝舊的統一上限（2026-12-16 起不再使用：沒有對應一級＝不開放）。
   */
  lockerMinRank: string;
  /**
   * 「我」頁 4 個快捷按鈕的預設順序（杜杜龍 2026-12-15 改成依身份，取代 2026-12-12 的獎銜門檻）：在「我」頁右上角「編輯」設定。
   * meQuickAll＝訪客；meQuickAmway＝安麗事業經營者；meQuickNewcomer＝安麗會員消費者；meQuickNon＝非安麗會員。
   * 會員自己自訂過的照他自己的。格子代碼見 me-grid.tsx 的 ME_TILE_NAMES。
   */
  meQuickAll: string[];
  meQuickAmway: string[];
  meQuickNewcomer: string[];
  meQuickNon: string[];
  lockerImgFormat: "jpeg" | "webp" | "avif";
  lockerImgQuality: number;
  lockerImgMaxSide: number;
  lockerVideoMaxHeight: number;
  lockerVideoKbps: number;
  lockerVideoFps: number;
  lockerFileMaxMb: number;
  /** LINE「收回」的期限（天，杜杜龍 2026-12-16：預設 30 天，在「設定 › LINE 收回設定」改）：存進儲存櫃的檔案、上架的課表／EDM，期限內按 LINE 訊息下面的「收回」就能收回。 */
  lineUndoDays: number;
  /**
   * 非寰宇（訪客＋不是寰宇夥伴的會員）可以使用的內容（杜杜龍 2026-12-16）：on＝規則有沒有開；
   * 主辦單位 hosts、專區 zones、系列 series 任一符合＝可播放／下載／看大圖（仍照課程自己的獎銜與報名規則）；
   * 其餘內容看得到標題、清單、課程頁，但不能播放、下載、放大看圖。centerArt：中心頁的課表、EDM、封面照片大圖已於 2026-12-20 開放所有人（含訪客）自由瀏覽，一律 false。
   */
  contentGate: ContentGate;
  lockerQuotaGb: number;
  /** 依獎銜分級的容量（杜杜龍 2026-12-12）：會員獎銜達到的最高一級為準；gb＝0 表示不限。沒有達到任何一級＝不開放使用（杜杜龍 2026-12-16）。 */
  lockerTiers: { rank: string; gb: number }[];
  /**
   * 年資等級的雲端容量獎勵（杜杜龍 2026-12-16）：第 n 格＝「首次達到等級 n+1」再加多少 GB（不是區間）；會員的獎勵＝等級 1 到目前等級每一格加起來。
   * 等級＝加入安麗的整數年資（和頭像右下角的等級泡泡同一個算法）。只加在「依獎銜」的容量上（不限容量、特殊指定、不開放都不加）。預設每升一級 +2GB。
   */
  lockerLevelBonus: number[];
  /** AI 逐字稿每天可轉的分鐘數（杜杜龍 2026-12-16）：依獎銜分級（取達到的最高一級；沒達到任何一級＝不能用），在「設定 › AI 逐字稿額度」調整。 */
  transcribeTiers: { rank: string; min: number }[];
  /** 年資等級每一級再加幾分鐘（預設 1：每多一年 +1 分鐘）。 */
  transcribeYearMin: number;
  /** 逐字稿轉好後再請 Claude 把錯字、標點整理順（杜杜龍 2026-12-16；只在 Claude 模式有作用，關掉＝顯示原始聽寫）。 */
  transcribePolish: boolean;
  /** YouTube 影片自動取得聲音（設定 › Line儲存櫃 ›「YouTube 取得聲音」，杜杜龍 2026-12-17；說明見 DEFAULT_YT_AUDIO）。 */
  ytAudio: YtAudioSettings;
  /** Line儲存櫃五種「誰看得到」的自訂名稱（杜杜龍 2026-12-16；空白＝預設名稱），在「設定 › Line儲存櫃 › 誰看得到的名稱」調整。 */
  lockerLevelTitles: Partial<Record<"public" | "link" | "team" | "platinum" | "private", string>>;
  /** 儲存櫃檔案選單的按鈕順序（杜杜龍 2026-12-17；超級管理員在選單右上角齒輪調整）：第 1 個＝最上面的大按鈕、第 2～6 個＝圓形圖示、其餘＝下方小按鈕。 */
  lockerMenuOrder: string[];
  /** Cloudflare 即時縮圖（杜杜龍 2026-11-20 小範圍試用）：封面縮圖的所有選項，在「設定 › Cloudflare即時縮圖」調整。 */
  thumb: ThumbSettings;
  /**
   * 未繳費提醒（杜杜龍 2026-12-06 第 6 題：全站統一，不做個別設定；不自動取消報名）：
   * payRemindDays＝每幾天提醒一次（0＝不提醒），payRemindMax＝每筆報名最多提醒幾次（0＝不限，到開課日為止）。
   */
  payRemindDays: number;
  payRemindMax: number;
  /**
   * 通知寄送設定（杜杜龍 2026-12-06；2026-12-23 全面優化，在「設定 > 通知寄送設定」調整）：
   * pushModes＝每種通知手機怎麼響（馬上響／白天才響／不響）；mailModes＝每種通知的 Email 寄送方式（立即寄／每天一封／不寄）；
   * quietFrom～quietTo＝「白天才響」的通知不響的時段；nightFrom～quietTo＝連「馬上響」的通知也不響的深夜；結束後同一人的多則合併成一則補送。
   *   quietFrom 和 quietTo 一樣＝完全不限制時段。聊天訊息不受限制。
   * digestHour＝「每天一封」與待辦提醒的時間（台灣時間 digestHour 點 30 分）；taskDigest＝有待辦放超過一天時提醒（同一件三天內只提醒一次）。
   * mailModes 是新名字：舊的 emailModes（幾乎每種都寄）一律不採用，杜杜龍 2026-12-23 改成「只有重要的才寄」。
   */
  pushModes: Record<NoticeType, RingMode>;
  mailModes: Record<NoticeType, EmailMode>;
  quietFrom: number;
  quietTo: number;
  nightFrom: number;
  digestHour: number;
  taskDigest: boolean;
  /** 每月學習報告信（杜杜龍 2026-12-23）：每月 day 號 hour 點起，分批寄給每位會員。 */
  monthlyReport: { on: boolean; day: number; hour: number };
};
export type ContentGate = { on: boolean; hosts: string[]; zones: string[]; series: string[]; centerArt: boolean };
export const DEFAULT_CONTENT_GATE: ContentGate = { on: true, hosts: ["安麗公司"], zones: ["amway_brand", "amway_material"], series: ["寰宇文化", "美力之星"], centerArt: false };
/** 非寰宇看到的原因（杜杜龍 2026-12-16 指定文字）。 */
export const GATE_GUEST_TEXT = "請先註冊登入";
export const GATE_MEMBER_TEXT = "本內容只限寰宇夥伴瀏覽";
export const DEFAULT_APP_SETTINGS: AppSettings = {
  freshDays: 7,
  blurStrength: 18,
  learnStartPct: 1,
  learnDonePct: 95,
  watchReportSec: 10,
  listBaseQuota: 2,
  listUnlocks: [],
  fileMaxMb: 95,
  imageMaxSide: 1024,
  imageQuality: 88,
  centerMaxSide: 2048,
  centerQuality: 95,
  edmMaxSide: 2048,
  edmQuality: 90,
  coverSec: 2,
  videoMaxHeight: 720,
  videoKbps: 2500,
  videoFps: 30,
  videoMaxMb: 25,
  videoMaxSec: 60,
  storeFormat: "jpeg",
  albumFormat: "avif",
  albumQuality: 60,
  albumScope: "all",
  lockerMinRank: "Percent_3", // 杜杜龍 2026-12-16 下修：3% 以上就可以用（3%～未滿15% 1GB）
  meQuickAll: ["learning", "lists", "locker", "card"],
  meQuickAmway: ["locker", "lists", "learning", "invite"],
  meQuickNewcomer: ["learning", "lists", "locker", "card"],
  meQuickNon: ["learning", "lists", "locker", "card"],
  lockerImgFormat: "avif",
  lockerImgQuality: 60,
  lockerImgMaxSide: 4096,
  lockerVideoMaxHeight: 720,
  lockerVideoKbps: 2500,
  lockerVideoFps: 30,
  lockerFileMaxMb: 200,
  lineUndoDays: 30,
  contentGate: DEFAULT_CONTENT_GATE,
  lockerQuotaGb: 2,
  lockerTiers: [{ rank: "Percent_3", gb: 1 }, { rank: "Percent_15", gb: 2 }, { rank: "Platinum", gb: 10 }, { rank: "Diamond", gb: 20 }, { rank: "Crown_Ambassador", gb: 0 }],
  lockerLevelBonus: Array.from({ length: LOCKER_LEVEL_MAX }, () => 2),
  transcribeTiers: DEFAULT_TRANSCRIBE_TIERS,
  transcribeYearMin: 1,
  transcribePolish: true,
  ytAudio: DEFAULT_YT_AUDIO,
  lockerLevelTitles: {},
  lockerMenuOrder: [...LOCKER_MENU_KEYS],
  thumb: { enabled: false, widths: [320, 480, 640], height: 0, fit: "scale-down", gravity: "auto", format: "auto", quality: 70, qualityLevel: "", anim: true, metadata: "none", rotate: 0, flip: "", blur: 0, sharpen: 0, brightness: 1, contrast: 1, gamma: 1, saturation: 1, background: "", trim: 0, borderWidth: 0, borderColor: "#ffffff", quota: { monthly: 5000, edmPct: 90, albumPct: 70 } },
  payRemindDays: 1,
  payRemindMax: 7,
  pushModes: DEFAULT_PUSH_MODES,
  mailModes: DEFAULT_MAIL_MODES,
  quietFrom: 22,
  quietTo: 8,
  nightFrom: 22,
  digestHour: 8,
  taskDigest: true,
  monthlyReport: { on: true, day: 1, hour: 10 },
};
export const STATS_ROLE_OPTIONS: { key: string; title: string }[] = [
  { key: "president", title: "會長" },
  { key: "sound", title: "音控" },
  { key: "course", title: "課務" },
  { key: "reviewer", title: "審核員" },
];
export const DEFAULT_UI_CONFIG: UiConfig = {
  sortGroups: [...SORT_GROUPS],
  seriesOrder: [],
  albumOrder: [],
  bandOrder: [],
  centerTabs: DEFAULT_CENTER_TABS,
  ribbons: {
        completed: { label: "已聽完", color: "olive", enabled: true },
            countdown: { label: "倒數 {n} 天", color: "salmon", enabled: true },
    in_progress: { label: "進行中", color: "greenDark", enabled: true },
    ended: { label: "已結束", color: "muted", enabled: true },
  },
  statsRoles: [],
  app: DEFAULT_APP_SETTINGS,
  share: DEFAULT_SHARE_SETTINGS,
};

/** 功能開關的三種狀態（杜杜龍 2026-12-13）：off 關閉、super 只開給超級管理員（杜杜龍自己先試）、all 全部人。 */
export type FeatureFlagMode = "off" | "super" | "all";
export const FEATURE_FLAG_MODES: { value: FeatureFlagMode; label: string }[] = [
  { value: "off", label: "關閉" },
  { value: "super", label: "只有我" },
  { value: "all", label: "全部人" },
];
export type FeatureFlagDef = { key: string; label: string; desc: string };
/**
 * 試用中的功能（功能開關，杜杜龍 2026-12-13；規則見 docs/rules/performance-ops.md「預覽版與功能開關」）。
 * 新功能先登記在這裡（key 用英文小寫與底線、上線後不可改），程式裡用前端 `useFeature("key")`／後端 `featureOn(ctx, "key")` 判斷；預設關閉。
 * 確定全面開放、不會再反悔後，把判斷拿掉、從這裡刪除（資料表裡的那一列可以留著）。
 */
export const FEATURE_FLAGS: FeatureFlagDef[] = [
  // 說一句話就能改（杜杜龍 2026-12-22 試用，docs/rules/reels-recommend.md）：關掉＝短影音推薦下面的那一條整條消失，手動調整完全不受影響。
  { key: "reels_rec_say", label: "短影音推薦：說一句話就能改", desc: "短影音推薦頁下方的「說一句話就能改」。不好用就關閉，整條會消失，手動調整照常使用。" },
];
export type FeatureFlagRow = FeatureFlagDef & { mode: FeatureFlagMode; updatedAt: string | null };

/** 只留真的 emoji（杜杜龍 2026-12-21：圖示只能是 emoji，不能有一般文字、數字、英文；國旗可以）。不合格回空字串。分享類型、檔案標籤共用。 */
export function cleanEmoji(v: unknown): string {
  const e = typeof v === "string" ? v.trim().slice(0, 8) : "";
  return e && /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u.test(e) && !/[\p{L}\p{N}]/u.test(e.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")) ? e : "";
}
