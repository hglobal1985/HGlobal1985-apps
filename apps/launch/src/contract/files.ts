/**
 * 檔案總管（杜杜龍 2026-12-19 核准第一階段；規則見 docs/rules/file-manager.md）：前後端共用的資料格式與常數。
 * - 全站素材的唯一存放處：同一份內容（內容指紋 SHA-256）全站只存一份；之後課程教材、附件都改成「引用」這裡的檔案。
 * - 項目存在 locker_items（owner_sub＝FM_OWNER），所以檔案頁、留言、按讚、逐字稿、AI 摘要和 Line雲端頻道是同一套。
 * - 依「品牌」分類（可複選；品牌清單＝品牌 Logo 庫），檔案不屬於特定中心或個人，「誰看得到」逐檔設定。
 */
import type { LockerItem, LockerLevel, LockerRule } from "./locker.ts";

/** 檔案總管在 locker_items 裡的擁有者代號（不是會員；lockers 表沒有這一列）。 */
export const FM_OWNER = "fm-library";
export const FM_NAME = "課程檔案下載"; // 杜杜龍 2026-12-21 改回（原「夥伴頻道共享」）
/** 檔案下載頁上方三顆鈕（杜杜龍 2026-12-21）。 */
export type FileSrc = "course" | "channel";
export const FILE_SRC_TABS: { value: FileSrc | "all"; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "course", label: "課程檔案" },
  { value: "channel", label: "個人頻道" },
];
/** 大檔切成每段這麼大上傳（Cloudflare 一次請求最多 100MB）。 */
export const FM_CHUNK_MB = 40;
/** 單一檔案上限（MB）。 */
export const FM_FILE_MAX_MB = 4096;
/** 回收桶保留天數。 */
export const FM_TRASH_DAYS = 30;
/** 舊版最多留幾版。 */
export const FM_KEEP_VERSIONS = 3;
/** 一次批次操作最多幾個（畫面超過會分批送）。 */
export const FM_BATCH_MAX = 200;
/** 清單一頁幾個。 */
export const FM_PAGE = 60;
/** 「未分類」的品牌代號（file_brands.brand_id＝''）。網址上用 none。 */
export const FM_NO_BRAND = "none";
export const FM_NO_BRAND_NAME = "未分類";
export const FM_NOTE_MAX = 500;

/**
 * 分類標籤：全部／影片／音檔／簡報／文件／圖片／其他。
 * 「其他」（杜杜龍 2026-12-19「不屬於文件類，要分類到「其他」」）：不在下面文件清單裡的檔案（壓縮檔、程式檔…）和一般網頁連結；連結：影音平台算影片，社群媒體與 Canva 先看內容再分（linkGuess＋core/link-type.ts）。
 */
export const FILE_TYPES = ["video", "audio", "slide", "doc", "image", "other"] as const;
export type FileType = (typeof FILE_TYPES)[number];
export const FILE_TYPE_LABEL: Record<FileType, string> = { video: "影片", audio: "音檔", slide: "簡報", doc: "文件", image: "圖片", other: "其他" };
const extOf = (name: string) => (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "").toLowerCase();
export const VIDEO_EXT = ["mp4", "mov", "m4v", "webm", "avi", "mkv", "3gp"];
export const AUDIO_EXT = ["mp3", "m4a", "aac", "wav", "flac", "ogg", "oga", "opus", "wma", "amr", "aiff", "aif", "caf", "weba", "mid", "midi"];
export const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "gif", "svg", "bmp", "tif", "tiff"];
export const SLIDE_EXT = ["ppt", "pptx", "pps", "ppsx", "key", "odp"];
/**
 * 檔案下載不收音檔（杜杜龍 2026-12-19：「音檔不要歸入這個 檔案下載 專區。移除音檔的分類標籤。教材頁的音檔作法跟MUX和youtube連結影片一樣，只有透過 課程頁或教材清單頁，才能看到的」）。
 * 畫面上的分類標籤用這份（沒有「音檔」）；上傳、盤點遇到音檔一律不收。
 */
export const FILE_TABS = FILE_TYPES.filter((t) => t !== "audio");
export const FM_NO_AUDIO_MSG = "音檔不放在檔案下載；請到課程編輯把它加成教材（和影片一樣，只在課程頁、教材清單看得到）";
export const isAudioFile = (name: string, mime = ""): boolean => fileTypeOf(name, mime) === "audio";
/** 算「文件」的副檔名（只有這些才算文件；其餘不是影片、音檔、簡報、圖片的都算「其他」）。 */
export const DOC_EXT = ["pdf", "docx", "doc", "xlsx", "xls", "csv", "txt", "md", "rtf", "pages", "numbers", "odt", "ods"];
const DOC_MIME = ["application/pdf", "text/plain", "text/csv", "text/markdown", "application/msword", "application/vnd.ms-excel", "application/rtf", "text/rtf", "wordprocessingml", "spreadsheetml", "opendocument.text", "opendocument.spreadsheet"];
/**
 * 設定 › 規則總覽 › 檔案下載格式（杜杜龍 2026-12-19「列出影片、簡報、文件、圖片所支援的副檔名格式，寫入設定頁讓我可查詢」）。
 * 說明頁只讀這份；上面的副檔名清單改了，說明頁自動跟著變。
 *
 * view＝可以直接線上看；cover＝會顯示第一頁當封面、要下載才能完整看（杜杜龍 2026-12-19「做得到的先做」）；download＝只有類型圖示、要下載才能看。 */
export const FILE_FORMAT_GUIDE: { type: Exclude<FileType, "audio">; exts: string[]; more?: string; view: string[]; cover: string[]; download: string[] }[] = [
  { type: "video", exts: VIDEO_EXT, more: "其他影片類型（video/…）也算影片；.mkv、.3gp 是瀏覽器讀得了才會擷取畫面", view: ["mp4", "mov", "m4v", "webm"], cover: ["mkv", "3gp"], download: ["avi"] },
  { type: "slide", exts: SLIDE_EXT, view: ["pptx"], cover: ["ppsx", "odp", "key"], download: ["ppt", "pps"] },
  { type: "doc", exts: DOC_EXT, view: ["pdf", "docx", "xlsx", "txt", "csv", "md"], cover: ["pages", "numbers", "odt", "ods"], download: ["doc", "xls", "rtf"] },
  { type: "image", exts: IMAGE_EXT, more: "其他圖片類型（image/…）也算圖片", view: ["jpg", "jpeg", "png", "webp", "avif", "gif", "svg", "bmp", "heic", "heif"], cover: ["tif", "tiff"], download: [] },
  { type: "other", exts: [], more: "不屬於影片、簡報、文件、圖片的檔案（例如壓縮檔、程式檔）和一般網頁連結，都算其他（連結的分類規則見「連結怎麼分類」）", view: ["zip"], cover: [], download: ["其他所有格式"] },
];
/**
 * 算「影片」的網址（杜杜龍 2026-12-19「如果是其他的社群媒體網址，也要算入影片。例如：FB、IG、脆、X、抖音...等等你幫我補齊」）：
 * 影音平台與社群媒體的連結一律歸「影片」；其餘一般網頁連結歸「其他」。網域（含子網域，例如 m.facebook.com）比對。
 */
export const VIDEO_SITE_HOSTS = [
  // 影音平台
  "youtube.com", "youtu.be", "youtube-nocookie.com", "ganjingworld.com", "ganjing.com", "vimeo.com", "dailymotion.com", "dai.ly", "twitch.tv", "rumble.com", "odysee.com", "bilibili.com", "b23.tv", "nicovideo.jp", "nico.ms",
  "youku.com", "iqiyi.com", "ixigua.com", "v.qq.com", "loom.com", "streamable.com", "wistia.com", "mux.com", "cloudflarestream.com", "videos.cloudflarestream.com",
  // 社群媒體
  "facebook.com", "fb.com", "fb.watch", "fb.me", "instagram.com", "instagr.am", "threads.net", "threads.com", "x.com", "twitter.com", "t.co",
  "tiktok.com", "douyin.com", "iesdouyin.com", "kuaishou.com", "xiaohongshu.com", "xhslink.com", "weibo.com", "weibo.cn", "snapchat.com", "linkedin.com", "lnkd.in",
  "voom.line.me", "linevoom.line.me", "pinterest.com", "pin.it", "reddit.com", "redd.it", "bsky.app", "dcard.tw", "lemon8-app.com",
];
/** 這個網址是不是影音平台或社群媒體（算「影片」）。 */
export function isVideoSiteUrl(url: string | null | undefined): boolean {
  let host = "";
  try {
    host = new URL(String(url ?? "").trim()).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return VIDEO_SITE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
/**
 * 連結先看網址怎麼分（杜杜龍 2026-12-19「萬一這些平台的某連結不是影片內容呢？例如照片或文章」→「是」：先看內容，確定是影片才歸影片）：
 * - video：純影音平台（YouTube、TikTok、抖音…），或社群網址本身就是影片（FB 的 /reel/ /videos/ /watch、IG 的 /reel/ /tv/…）。
 * - check：社群媒體的其他網址（可能是照片、文章）→ 背景讀網頁公開資訊，標明是影片才歸影片，其餘歸「其他」（core/link-type.ts）。
 * - canva：Canva 設計 → 背景用雲端瀏覽器打開看是影片、簡報、文件還是圖片（core/link-type.ts）。
 * - other：一般網頁（含 Canva 網站 canva.site）。
 */
export type LinkGuess = "video" | "check" | "canva" | "other";
export const SOCIAL_HOSTS = ["facebook.com", "fb.com", "fb.me", "instagram.com", "instagr.am", "threads.net", "threads.com", "x.com", "twitter.com", "t.co", "xiaohongshu.com", "xhslink.com", "weibo.com", "weibo.cn", "snapchat.com", "linkedin.com", "lnkd.in", "voom.line.me", "linevoom.line.me", "pinterest.com", "pin.it", "reddit.com", "redd.it", "bsky.app", "dcard.tw", "lemon8-app.com"];
const hostIn = (host: string, list: readonly string[]) => list.some((h) => host === h || host.endsWith(`.${h}`));
/** 社群網址本身就看得出是影片的路徑。 */
const SOCIAL_VIDEO_PATH = /^\/(?:reels?|videos?|watch|tv|share\/[vr]|spotlight|i\/broadcasts)(?:\/|$)|\/(?:videos?|reels?)\//i;
export function linkGuess(url: string | null | undefined): LinkGuess {
  let u: URL;
  try {
    u = new URL(String(url ?? "").trim());
  } catch {
    return "other";
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (hostIn(host, ["canva.site"])) return "other";
  if (hostIn(host, ["canva.com", "canva.link"])) return "canva";
  if (hostIn(host, ["fb.watch", "v.redd.it", "video.weibo.com"])) return "video";
  if (hostIn(host, SOCIAL_HOSTS)) return SOCIAL_VIDEO_PATH.test(u.pathname) ? "video" : "check";
  return hostIn(host, VIDEO_SITE_HOSTS) ? "video" : "other";
}
/** 連結可以手動改成的分類（管理員在檔案「設定 › 類型」改；改過的系統不再自動判斷）。音檔不收。 */
export const LINK_TYPES: FileType[] = ["video", "slide", "doc", "image", "other"];
/** 檔名／類型 → 分類標籤。 */
export function fileTypeOf(name: string, mime = ""): FileType {
  const e = extOf(name);
  const m = mime.toLowerCase();
  if (m.startsWith("video/") || VIDEO_EXT.includes(e)) return "video";
  if (m.startsWith("audio/") || AUDIO_EXT.includes(e)) return "audio";
  if (SLIDE_EXT.includes(e) || m.includes("presentation") || m.includes("keynote")) return "slide";
  if (m.startsWith("image/") || IMAGE_EXT.includes(e)) return "image";
  if (DOC_EXT.includes(e) || DOC_MIME.some((x) => m.includes(x))) return "doc";
  return "other";
}
/**
 * 檔案下載與 Line雲端頻道共用同一套分類（杜杜龍 2026-12-19「兩邊的規則統一共用一套，不要設定二套，唯一不同是檔案下載沒有音訊」）：
 * 檔案照副檔名（fileTypeOf）；連結照 linkStart 先分，社群與 Canva 再由背景看內容（core/link-type.ts）；手動改過或背景判斷過的記在 locker_items.ftype。
 * 兩邊的分類標籤、清單、檔案頁一律用這個函式，不可以另寫一套。
 */
export function itemTypeOf(it: { kind: string; name: string; mime: string; url?: string | null; ftype?: string | null }): FileType {
  if (it.ftype && (FILE_TYPES as readonly string[]).includes(it.ftype)) return it.ftype as FileType;
  if (it.kind === "link") return linkStart(it.url).ftype;
  return fileTypeOf(it.name, it.mime);
}
/** 連結剛存進來時的分類與要不要背景再看（chk 0＝要看內容）。 */
export function linkStart(url: string | null | undefined): { ftype: FileType; chk: 0 | 1 } {
  const g = linkGuess(url);
  return { ftype: g === "video" ? "video" : "other", chk: g === "check" || g === "canva" ? 0 : 1 };
}
/** 雲頻道的分類標籤（和檔案下載同一份，只多「音檔」）。 */
export const LOCKER_TYPE_TABS: FileType[] = [...FILE_TYPES];
/** Apple 的 Keynote／Pages／Numbers：不能線上看內容，只顯示第一頁封面，請使用者下載後用對應的 App 開啟（杜杜龍 2026-12-19）。 */
export const IWORK_APPS: Record<string, string> = { key: "Keynote", pages: "Pages", numbers: "Numbers" };
export const iworkAppOf = (name: string): string | null => IWORK_APPS[extOf(name)] ?? null;
/** 縮圖右上角的檔案類型小標（副檔名大寫，最多 4 個字）；影片不用（右上角已經是長度）。 */
export const fileBadgeOf = (name: string): string => extOf(name).toUpperCase().slice(0, 4);

/**
 * 誰看得到的分類（清單篩選與數量用；存在 file_meta.aud，跟著 locker_items.level／level_rule 同步）：
 * public＝所有人（含訪客；level public 或 link）；members＝全部會員（level custom、條件只有「所有會員」）；
 * platinum＝寰宇白金以上；admin＝只有檔案總管的管理員（level private）；custom＝自訂條件（獎銜／中心／指定會員）。
 */
export const FILE_AUDS = ["public", "members", "platinum", "admin", "custom"] as const;
export type FileAud = (typeof FILE_AUDS)[number];
export const FILE_AUD_DEFAULT: FileAud = "members";
export const FILE_AUD_LABEL: Record<FileAud, { title: string; sub: string; icon: string }> = {
  public: { title: "公開", sub: "所有人（含沒登入的訪客）", icon: "earth" },
  members: { title: "全部會員", sub: "登入的會員都看得到", icon: "people" },
  platinum: { title: "寰宇白金以上", sub: "寰宇系統白金級以上的夥伴", icon: "ribbon" },
  custom: { title: "自訂", sub: "自己指定獎銜、中心、會員", icon: "key" },
  admin: { title: "只有管理員", sub: "只有檔案下載的管理員看得到（備用素材）", icon: "lock-closed" },
};
/** 畫面上選項的順序（由多到少，最後是只有管理員）。 */
export const FILE_AUD_ORDER: FileAud[] = ["public", "members", "platinum", "custom", "admin"];
/** 雲頻道的權限＋條件 → 檔案總管的分類。 */
export function fileAudOf(level: string | null | undefined, rule: LockerRule | null | undefined): FileAud {
  if (level === "public" || level === "link") return "public";
  if (level === "platinum" || level === "team") return "platinum";
  if (level === "custom") return rule?.members ? "members" : "custom";
  return "admin";
}
/** 檔案總管的分類 → 要存的權限＋條件（custom 的條件由呼叫端另外給）。 */
export function fileLevelOf(aud: FileAud, rule?: LockerRule | null): { level: LockerLevel; rule: LockerRule | null } {
  if (aud === "public") return { level: "public", rule: null };
  if (aud === "members") return { level: "custom", rule: { members: true } };
  if (aud === "platinum") return { level: "platinum", rule: null };
  if (aud === "custom") return { level: "custom", rule: { ...(rule ?? {}), members: undefined } };
  return { level: "private", rule: null };
}
export const isFileAud = (v: unknown): v is FileAud => (FILE_AUDS as readonly string[]).includes(v as string);

export type FileBrand = { id: string; name: string; logoUrl: string | null; bgColor: string | null; bgColorDark: string | null; /** 這個人看得到幾個（自訂條件的檔案只算給管理員）。 */ count: number; /** 我有沒有訂閱這個品牌。 */ subscribed?: boolean; /** cat＝分類標籤（杜杜龍 2026-12-20）；沒有＝品牌。 */ kind?: "cat"; /** 永久編號：/tag/編號（杜杜龍 2026-12-21）。 */ no?: number; /** 自訂短網址：/tag/短網址。 */ slug?: string; /** 代表圖示（emoji）。 */ emoji?: string };
/** 後台「檔案標籤圖示與網址」：品牌、分類分開列（沒被任何檔案用到的也列）。 */
export type FileTagLinks = { brands: FileBrand[]; cats: FileBrand[] };
/** 標籤短網址的規則：英文小寫開頭，2～30 個英文小寫、數字、減號（不可以全是數字，才不會和永久編號混淆）。 */
export const TAG_SLUG_RE = /^[a-z][a-z0-9-]{1,29}$/;
/** 標籤網址：有短網址用短網址，沒有用永久編號。 */
export const tagPath = (b: { no?: number; slug?: string }, perm = false): string | null => (!perm && b.slug ? `/tag/${b.slug}` : b.no ? `/tag/${b.no}` : null);
/** 清單裡的一個檔案＝雲頻道的檔案＋檔案總管的附加資料。 */
export type FileItem = LockerItem & {
  /** 來源（杜杜龍 2026-12-21）：course＝課程教材、附件（檔案庫）；channel＝會員個人頻道貼了標籤的檔案。 */
  src: FileSrc;
  /** 縮圖下方綠條的名稱：課程＝第一個用到它的課程名稱，個人頻道＝頻道主人名字。 */
  srcName: string;
  aud: FileAud;
  ftype: FileType;
  brandIds: string[];
  ver: number;
  pages: number;
  /** 被幾個地方引用（課程教材、附件）。 */
  uses: number;
  /** 所在的資料夾（沒有＝空字串）。 */
  folderId: string;
  /** 到期日（台灣日期 YYYY-MM-DD；只給管理員；沒有設＝不帶）。 */
  expireOn?: string;
  /** 已經過期（只有管理員會看到過期的檔案）。 */
  expired?: boolean;
  /** 搜尋時：檔名、備註、來源都沒有這個詞，是「內容」（逐字稿、摘要、文件內文、圖片裡的字）符合。 */
  inText?: boolean;
};
export type FileSort = "new" | "old" | "name" | "big" | "hot";
export const FILE_SORT_LABEL: Record<FileSort, string> = { new: "新到舊", old: "舊到新", name: "名稱", big: "大到小", hot: "最多人看" };
export type FileHome = {
  /** 這個人看得到的檔案總數（自訂條件的只算給管理員）。 */
  total: number;
  can: { manage: boolean };
  brands: FileBrand[];
  /** 未分類有幾個（只給管理員）。 */
  unfiled: number;
  recent: FileItem[];
  /** 最上層的資料夾（這個人看得到的）。 */
  folders: FileFolder[];
  /** 整體統計（只給管理員）：檔案數、實際佔用的空間、不重複儲存省下的空間、回收桶幾個。 */
  stats?: { files: number; bytes: number; saved: number; trash: number };
  maxMb: number;
};
/** 資料夾（杜杜龍 2026-12-19 第三批）：可以多層；count＝這個人在裡面（只算這一層）看得到幾個檔案，subs＝有幾個子資料夾。 */
export type FileFolder = { id: string; name: string; parentId: string; aud: FileAud; rule?: LockerRule | null; count: number; subs: number };
/** 資料夾頁多帶的資料：自己、上面每一層（由外到內，不含自己）、子資料夾。 */
export type FileFolderView = { self: FileFolder; path: { id: string; name: string }[]; children: FileFolder[] };
export const FM_FOLDER_DEPTH = 5;
export const FM_FOLDER_NAME_MAX = 40;
export const FM_FOLDER_MAX = 2000;
export type FileList = { items: FileItem[]; /** 下一頁的游標（沒有下一頁＝null）。 */ next: string | null; can: { manage: boolean }; brand?: FileBrand | null; folder?: FileFolderView | null };
/** 哪裡在用的一列。 */
export type FileUse = { kind: string; refId: string; courseId: string; lessonId?: string; title: string; where: string; href: string | null };
export type FileVersion = { id: string; ver: number; name: string; bytes: number; byName: string; uploadedAt: string; replacedAt: string; url: string | null };
/** 檔案頁多帶的資料（LockerItemPage.library）。 */
export type FileDetail = {
  /** 用到這個檔案的教材的上台者（杜杜龍 2026-12-21：集中放在資訊分頁）；face＝人物照。 */
  sharers?: { name: string; title: string; face: string | null }[];
  aud: FileAud;
  ftype: FileType;
  /** 連結的類型怎麼來的（管理員才有）：auto 系統判斷、pending 系統還在判斷、manual 手動改的。 */
  typeBy?: "auto" | "pending" | "manual";
  brands: { id: string; name: string; subscribed: boolean; subs: number }[];
  ver: number;
  pages: number;
  note: string;
  source: string;
  /** 所在的資料夾（完整路徑名稱）；不在資料夾裡就沒有。 */
  folder?: { id: string; path: string };
  uses: FileUse[];
  versions: FileVersion[];
  can: { manage: boolean };
  /** Keynote／Pages／Numbers：要用哪個 App 開（不能線上看）。 */
  iwork?: string | null;
  /** 以下只給管理員：到期日（''＝不會到期）、是不是已經過期、觀看與下載統計、最近的操作紀錄。 */
  expireOn?: string;
  expired?: boolean;
  stats?: FileStats;
  log?: FileLogRow[];
};
/** 觀看與下載統計（第五批）：總數與近 30 天。觀看＝檔案頁被打開的次數。 */
export type FileStats = { views: number; downloads: number; views30: number; downloads30: number };
/** 操作紀錄（第五批）。 */
export const FILE_LOG_ACTIONS = ["upload", "link", "ftype", "rename", "aud", "brands", "note", "source", "expire", "version", "revert", "trash", "restore", "purge", "move", "folder_new", "folder_edit", "folder_del"] as const;
export type FileLogAction = (typeof FILE_LOG_ACTIONS)[number];
export const FILE_LOG_LABEL: Record<FileLogAction, string> = { upload: "上傳", link: "新增連結", ftype: "改類型", rename: "改名", aud: "改誰看得到", brands: "改品牌", note: "改備註", source: "改來源", expire: "改到期日", version: "換新版", revert: "回復舊版", trash: "丟進回收桶", restore: "從回收桶還原", purge: "永久刪除", move: "搬到資料夾", folder_new: "新增資料夾", folder_edit: "修改資料夾", folder_del: "刪除資料夾" };
export type FileLogRow = { id: number; itemId: string; name: string; action: FileLogAction; detail: string; byName: string; at: string };
/** 快到期／已到期的檔案（管理頁）。daysLeft＝還有幾天（負的＝過期幾天）。 */
export type FileExpiring = { id: string; name: string; expireOn: string; expired: boolean; daysLeft: number };
/** 第七批：文件內文最多存幾個字；搜尋要幾個字以上才找內容。 */
export const FM_TEXT_MAX = 60_000; // 每一頁文字＋插圖讀出的字都放進來（杜杜龍 2026-12-19），由 2 萬字放寬
/** 文件每一頁的文字（預覽頁「逐字稿」分頁；core/doc-text.ts）：status queued＝排隊讀頁、failed＝讀不出來、done＝好了；pending＝還在排隊讀字的插圖數。 */
export type DocText = { status: "queued" | "failed" | "done"; total: number; pending: number; pages: { n: number; text: string; ocr: string[] }[] };
export const FM_SEARCH_TEXT_MIN = 2;
/**
 * 照文字（檔名、內文）建議品牌（第七批）：品牌名稱拆成一個一個詞（「紐崔萊 Nutrilite」→ 紐崔萊、Nutrilite），文字裡出現其中一個就建議。
 * 中文詞兩個字以上、英文數字三個字以上才算（太短容易誤中）；不分大小寫；最多建議 3 個。不用 AI：不花額度、同樣的檔名永遠同樣的結果。
 */
export function suggestBrands(brands: readonly { id: string; name: string }[], text: string): string[] {
  const hay = text.toLowerCase();
  const out: string[] = [];
  for (const b of brands) {
    const words = b.name.toLowerCase().split(/[\s/／、，,()（）｜|·・\-–—_]+/).filter((w) => (/^[\x00-\x7f]+$/.test(w) ? w.length >= 3 : [...w].length >= 2));
    if (words.some((w) => hay.includes(w))) out.push(b.id);
    if (out.length >= 3) break;
  }
  return out;
}
/**
 * 把文件裡一小段一小段的字接起來（第七批）。PDF 常常「一個字一段」、簡報同一句話也會因為字型不同被切成好幾段：
 * 中文之間**直接相連**（不然「益 生 菌」會搜不到「益生菌」），只有前後都是英文或數字時才補一個空白（不然英文單字會黏在一起）。
 */
export function glueText(parts: readonly string[]): string {
  let out = "";
  for (const p of parts) {
    if (!p) continue;
    if (/[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(p)) out += " ";
    out += p;
  }
  return out;
}
/** 到期前幾天通知設定到期日的人（第六批）。 */
export const FM_EXPIRE_NOTICE_DAYS = 7;
/** 用量統計（管理頁，第六批）：各分類、各品牌的檔案數、大小、觀看；近 30 天最多人看的檔案。一個檔案掛好幾個品牌時每個品牌都算。 */
export type FileUsageRow = { key: string; name: string; files: number; bytes: number; views: number };
export type FileUsage = { types: FileUsageRow[]; brands: FileUsageRow[]; top: { id: string; name: string; views30: number; downloads30: number }[] };
/** 疑似重複（管理頁，第六批）：內容不一樣（所以沒有自動合併）、但看起來像同一份的檔案。why＝name 檔名一樣、length 影片或聲音長度與類型一樣。 */
export type FileSimilarGroup = { why: "name" | "length"; label: string; items: { id: string; name: string; bytes: number; createdAt: string; byName: string }[] };
export type FileTrashRow = { id: string; name: string; bytes: number; byName: string; deletedAt: string; purgeAt: string; thumbUrl: string | null; brands: string[]; /** 雲頻道項目的種類（image／video／file／link…），畫面挑圖示用。 */ kind?: string };
/** 開始上傳的回覆：四種其中一種。 */
export type FileUploadStart =
  | { state: "dup"; id: string; name: string; /** 這次幫它多加了哪些品牌。 */ added: string[] }
  | { state: "restored"; id: string; name: string }
  | { state: "same"; id: string }
  | { state: "instant"; id: string }
  | { state: "upload"; uploadId: string; chunkBytes: number; /** 已經傳完的段（從 1 開始）。 */ done: number[] };
/** 舊檔盤點（課程附件、教材聲音檔登記進檔案總管）的進度。 */
/** 還沒有封面的檔案（設定 › 檔案下載管理「補做封面」用；url＝可以分段讀取的檔案網址）。 */
export type FileNoCover = { id: string; name: string; mime: string; bytes: number; url: string };
/** 背景封面（雲端瀏覽器畫第一頁）：做好幾份、排隊幾份、失敗兩次不再試幾份（以檔案內容計，同一份內容只算一次）。 */
export type FileCoverStatus = { done: number; queued: number; failed: number; /** 連結類型還在等系統判斷的。 */ links?: number };
export type FileScan = { total: number; done: number; added: number; dups: number; savedBytes: number; left: number; failed: number };

/** 課程編輯的附件對應檔案下載的哪個檔案、分到哪些品牌（品牌名稱）；還沒收進檔案下載 itemId＝null。 */
export type FileOfExtra = { itemId: string | null; brands: string[]; /** 品牌編號（附件卡片直接在原地改品牌用，杜杜龍 2026-12-20） */ brandIds: string[] };

/**
 * 後台「沒人在用的圖與檔案」的檔案分頁（杜杜龍 2026-12-21「設定一個後台列出沒有被引用連結的孤兒檔案」）。
 * - blobs：底層檔案庫裡沒有任何地方在用的實體檔案（課程、檔案總管、雲頻道、舊版、回收桶都沒有指著它）。
 * - legacy：以前存了兩份的課程檔案，課程已經改用檔案庫那一份，原本那一份還留著（內容在檔案庫仍有一份，刪了不影響任何畫面）。
 * - library：檔案總管裡沒有任何課程在用的檔案（只列出來，檔案本身屬於檔案總管，要刪請到檔案總管）。
 */
export type UnusedFileBlob = { hash: string; mime: string; bytes: number; at: string; name: string };
export type UnusedFileLegacy = { key: string; name: string; bytes: number; at: string };
export type UnusedLibraryFile = { id: string; name: string; bytes: number; at: string };
export type UnusedFiles = {
  blobs: UnusedFileBlob[];
  blobTotal: number;
  blobBytes: number;
  legacy: UnusedFileLegacy[];
  legacyTotal: number;
  legacyBytes: number;
  library: UnusedLibraryFile[];
  libraryTotal: number;
};
