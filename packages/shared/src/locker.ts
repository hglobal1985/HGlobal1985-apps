/**
 * 雲端檔案（以前叫 Line 儲存櫃）、LINE頻道：前後端共用的格式、文字、小計算。
 * 「這個人看不看得到這個檔案」只有伺服器的 domains/locker/see.ts 會判斷；前台拿到的清單已經濾過，不可以自己再判斷一次。
 */
import type { DownloadGate } from "./gate-download.ts";
import { yearsSince } from "./ai.ts";
import type { ChatPeer } from "./chat.ts";
import type { LineMine } from "./line.ts";
import type { FileKind } from "./links.ts";
import type { PlaySource } from "./watch/course.ts";
import type { PersonRow } from "./admin.ts";
import type { LockerSettings } from "./settings/talk.ts";

// ───────────── 誰看得到 ─────────────
/** 排在越前面，看得到的人越多。 */
export const LOCKER_LEVELS = ["public", "link", "team", "platinum", "private", "custom"] as const;
export type LockerLevel = (typeof LOCKER_LEVELS)[number];
export type LevelText = { title: string; sub: string; /** 標籤、按鈕上的短名字。 */ short: string; icon: string; /** LINE 裡用的。 */ emoji: string };
const LEVEL_TEXT: Record<LockerLevel, LevelText> = {
  public: { title: "公開", sub: "行動大學所有人（含訪客）", short: "公開", icon: "earth", emoji: "🌏" },
  link: { title: "有連結的人", sub: "拿到分享連結的人都能看（含訪客）", short: "有連結", icon: "link", emoji: "🔗" },
  team: { title: "我的團隊上線下線", sub: "我的上線＋下線所有人", short: "團隊", icon: "people", emoji: "👥" },
  platinum: { title: "寰宇白金以上", sub: "寰宇系統白金級以上的夥伴", short: "白金以上", icon: "ribbon", emoji: "🎖️" },
  private: { title: "私密", sub: "只有自己", short: "私密", icon: "lock-closed", emoji: "🔒" },
  custom: { title: "自訂", sub: "自己指定獎銜、中心、會員", short: "自訂", icon: "key", emoji: "🔑" },
};
/** 等級的名稱和說明。 */
export const levelText = (level: LockerLevel): LevelText => LEVEL_TEXT[level];
/** 「自訂」裡只勾了所有會員：檔案下載的預設。畫面上寫清楚，不寫「自訂」。 */
const ALL_TEXT: LevelText = { title: "所有會員", sub: "登入的會員都看得到", short: "所有會員", icon: "people-circle", emoji: "🙋" };
export const justMembers = (rule: LockerRule | undefined): boolean => !!rule?.members && Object.keys(rule).length === 1;
/** 檔案、資料夾現在的「誰看得到」。 */
export const levelWord = (x: { level: LockerLevel; all?: true }): LevelText => (x.all ? ALL_TEXT : LEVEL_TEXT[x.level]);
export const isLevel = (v: unknown): v is LockerLevel => (LOCKER_LEVELS as readonly unknown[]).includes(v);
/** 改「誰看得到」的面板：第一排、第二排。「白金以上」只有檔案本來就是這個時才列出來（創辦人專用）。 */
export const LEVEL_PICKS = ["public", "link", "team", "private"] as const satisfies readonly LockerLevel[];

/** 「自訂」：符合任何一項就看得到，都要登入；什麼都沒選＝只有自己。 */
export type LockerRule = {
  /** 所有會員。 */ members?: true;
  /** 這個獎銜以上（獎銜代碼）。 */ rank?: string;
  /** 這幾個中心（單位編號）。 */ units?: string[];
  /** 指定的會員（會員編號）。 */ people?: string[];
  /** 和主人同一個中心。 */ sameCenter?: true;
  /** 和主人同一個會後會小組。 */ sameGroup?: true;
};
export const RULE_UNITS = 30;
export const RULE_PEOPLE = 50;
const texts = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x && x.length <= 80))].slice(0, max) : []);
/** 整理送來的、存起來的條件：不認得的丟掉。 */
export function cleanRule(v: unknown): LockerRule {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const units = texts(s.units, RULE_UNITS);
  const people = texts(s.people, RULE_PEOPLE);
  return {
    ...(s.members === true ? { members: true as const } : {}),
    ...(typeof s.rank === "string" && /^[\w-]{1,40}$/.test(s.rank) ? { rank: s.rank } : {}),
    ...(units.length ? { units } : {}),
    ...(people.length ? { people } : {}),
    ...(s.sameCenter === true ? { sameCenter: true as const } : {}),
    ...(s.sameGroup === true ? { sameGroup: true as const } : {}),
  };
}
export const emptyRule = (r: LockerRule): boolean => !Object.keys(r).length;
/** 條件寫成一句話；names＝查好的獎銜名稱、中心名稱。 */
export function ruleText(r: LockerRule, names: { rank?: string; units?: string[] } = {}): string {
  const units = names.units ?? [];
  const out = [
    r.members ? "所有會員" : "",
    r.sameCenter ? "相同中心" : "",
    r.sameGroup ? "相同會後會小組" : "",
    r.rank ? `${names.rank ?? "指定獎銜"}以上` : "",
    r.units?.length ? (units.length && r.units.length <= 2 ? units.join("、") : `${units[0] ?? "指定中心"}等 ${r.units.length} 個中心`) : "",
    r.people?.length ? `指定 ${r.people.length} 位會員` : "",
  ].filter(Boolean);
  return out.join("、") || "還沒有指定任何人（只有自己）";
}
/** 新檔案預設誰看得到：line＝LINE 傳來的（沒設＝公開）、upload＝在 App 新增的（沒設＝每次都問）。 */
export const DEFAULT_FOR = ["line", "upload"] as const;
export type DefaultFor = (typeof DEFAULT_FOR)[number];
export type LevelChoice = { level: LockerLevel; rule?: LockerRule };
/** 條件的詳細內容（只給可以管理的人）：面板打開時一位一位、一個中心一個中心列出來。 */
export type RuleView = { level: LockerLevel; rule: LockerRule; text: string; rank: string | null; units: { id: string; name: string }[]; people: LockerWho[] };

/** 主人、上傳的人、指定的會員：畫面上的頭像、名字、獎銜、中心。 */
export type LockerWho = ChatPeer;

// ───────────── 檔案、資料夾 ─────────────
export const FOLDER_NAME = 30;
export const FILE_NAME = 120;
export const FOLDER_DEPTH = 6;
/** 「聊天檔案」：聊天傳過的檔案放這裡，編號用這個開頭；固定私密、不能刪。 */
export const CHAT_FOLDER = "chat-";
export const isChatFolder = (id: string): boolean => id.startsWith(CHAT_FOLDER);
export const VIDEO_KINDS: readonly string[] = ["youtube", "ganjing", "vimeo", "video"];
/** 檔案分五類：照片、影片、音檔、連結、其他檔案。 */
export type FileTab = "photo" | "video" | "audio" | "link" | "doc";
export function fileTab(f: Pick<LockerFile, "kind" | "embed" | "link">): FileTab {
  if (f.kind === "image") return "photo";
  if (f.embed || VIDEO_KINDS.includes(f.kind)) return "video";
  if (f.kind === "audio") return "audio";
  return f.link === undefined ? "doc" : "link";
}
/** 放超過這麼多天、從來沒有人打開過的，列進「整理空間」。 */
export const QUIET_DAYS = 90;
/** 整理空間：每一類佔多少、哪幾個內容一模一樣、哪些一直沒有人打開。 */
export type LockerTidy = {
  tabs: { key: FileTab; n: number; bytes: number }[];
  /** 一模一樣的一組一組，大的在前面；同一組裡最早存的排第一個。 */
  twins: LockerFile[][];
  /** 每一組只留一個可以省多少。 */
  twinBytes: number;
  quiet: { n: number; bytes: number; items: LockerFile[] };
  bin: { n: number; bytes: number };
};

/** 檔案「⋯」選單有哪些、照什麼順序（後台可以改順序）。 */
export const LOCKER_MENU = ["open", "page", "transcript", "share", "list", "download", "level", "rename", "move", "delete", "edm", "schedule"] as const;
/** 每一項的名字（檔案的「⋯」選單和後台的順序頁都用這一份）。 */
export const LOCKER_MENU_TEXT: Record<(typeof LOCKER_MENU)[number], string> = {
  open: "開啟", page: "檔案頁", transcript: "AI 逐字稿", share: "分享", list: "收藏", download: "下載", level: "誰看得到", rename: "重新命名", move: "搬到資料夾", delete: "刪除", edm: "上架成海報", schedule: "上架成課表",
};
/** 只留認得的、不重複；漏掉的補在最後面：之後多了新的一項，以前存過的設定不會少一個。 */
export function cleanMenu(v: unknown): string[] {
  const all: readonly string[] = LOCKER_MENU;
  const own = Array.isArray(v) ? v.filter((x, i, a): x is string => all.includes(x) && a.indexOf(x) === i) : [];
  return [...own, ...all.filter((x) => !own.includes(x))];
}

export type LockerFile = {
  id: string;
  kind: FileKind;
  name: string;
  /** 放在哪個資料夾；空字串＝最外層。 */
  folder: string;
  owner: string;
  /** 分享網址最後那一段（2026-k7m）。 */
  code: string;
  /** 是連結：原本的網址（別人的 YouTube 影片不給網址，只給 ref）。 */
  link?: string | null;
  /** YouTube、乾淨世界的影片編號。 */
  ref?: string;
  /** Facebook、Instagram 的影片：可以在站內用官方的播放器看（和影片排在一起）。 */
  embed?: true;
  thumb: string | null;
  bytes: number;
  width: number;
  height: number;
  seconds: number;
  level: LockerLevel;
  /** 自訂＝所有會員。 */
  all?: true;
  /** 以前從 LINE 存進來、主人一直沒選「要給誰看」的。 */
  pending?: true;
  source: "line" | "upload" | "chat";
  at: string;
  /** 縮圖上寫的日期：活動日期 > 拍攝日期 > 上傳日期。 */
  day: string;
  /** 微信視頻號正在下載成影片。 */
  grab?: "doing" | "fail";
};
export type LockerFolder = { id: string; parent: string; name: string; /** 網址上的名字。 */ slug: string; level: LockerLevel; all?: true; /** 有幾個檔案（含底下每一層）。 */ n: number };

export type LockerQuota = {
  /** rank 照獎銜；given 個別指定；founder 創辦人；none 還沒有對應的獎銜；unknown 會員中心暫時沒回答（不是「不能用」）。 */
  from: "rank" | "given" | "founder" | "none" | "unknown";
  /** 上限幾 GB；0＝不限；none、unknown 是 null。 */
  gb: number | null;
  /** 照獎銜時：基本容量、年資幾級、年資加了幾 GB。 */
  base?: number;
  level?: number;
  bonus?: number;
  /** 照哪一級獎銜算的。 */
  rank?: string;
};
export type LockerInfo = {
  /** 主人；網址＝/<who.code>/LINE。 */
  who: LockerWho;
  /** 可以上傳、整理、改「誰看得到」（主人、超級管理員）。 */
  edit: boolean;
  mine: boolean;
  bytes: number;
  quota?: LockerQuota;
  /** 創辦人：新增的檔案一律是這個，不問。 */
  fixed?: LockerLevel;
  /** 新檔案預設誰看得到（可以整理的人才有）。 */
  defaults?: Partial<Record<DefaultFor, LevelChoice>>;
  /** 「⋯」選單的順序。 */
  menu: string[];
};
/** 一位會員的雲端檔案：看得到的一次全部給，換資料夾在畫面裡切，不用再問伺服器。 */
export type LockerView = {
  locker: LockerInfo;
  folders: LockerFolder[];
  files: LockerFile[];
  /** 檔案太多，這次只給最新的；打開資料夾時要再問一次（?folder=）。 */
  more?: true;
  /** 會員中心暫時沒回答，不確定是不是他的團隊：可能少列了幾個，過一會再問一次。 */
  unsure?: true;
};

/** 我的雲端檔案現在的狀態。 */
export type LockerMine = {
  /** ok 可以用；no 獎銜還沒到；unknown 會員中心暫時沒回答（不可以說不能用，15 秒後再問）。 */
  can: "ok" | "no" | "unknown";
  /** 要到哪一級才能用（名稱）。 */
  minRank: string;
  line: LineMine;
  /** 會員編號確認過了沒、使用規則看過了沒。 */
  codeOk: boolean;
  termsOk: boolean;
  /** 上次搜尋的範圍。 */
  scope: LockerScope;
  view: LockerView | null;
};
export const LOCKER_TERMS = 3;

/** 放在杜杜龍 NAS 上的影片，NAS 停電、斷網時寫這一句：不是錯誤，恢復了自己會好（杜杜龍 2027-01-02：前台不可以出現錯誤訊息）。 */
export const RESTING = "這支影片正在休息，晚一點再來看";
/** 一個檔案的頁面。 */
export type LockerFilePage = {
  file: LockerFile;
  /** 主人的名片。 */
  who: LockerWho;
  /** 放在哪個資料夾（名稱）；最外層、或他看不到那個資料夾是空字串。 */
  folder: string;
  edit: boolean;
  mine: boolean;
  /** 看得到逐字稿：主人、超級管理員、他指定幫忙改稿的人。 */
  words: boolean;
  /** 播放、看圖、看文件用的網址；連結是 null（用 file.link 或 file.ref）。 */
  url: string | null;
  /** 下載用的網址：文件看得到就能下載；照片、影片、聲音只有本人。 */
  download: string | null;
  mime: string;
  /** 影片、聲音：全站的播放器要用的；不是影音是 null。 */
  play: PlaySource | null;
  /** 影片放在 NAS 上；rest＝NAS 現在沒有回應，播放和下載先灰色。 */
  nas?: "on" | "rest";
  /** 放在 NAS 上：只給超級管理員分辨用。 */
  fromNas?: true;
  /** 課程檔案下載的檔案他不能下載：原因。 */
  save?: DownloadGate;
  /** 有沒有字幕（有逐字稿就有，看得到影片的人都看得到）。 */
  captions: boolean;
  /** Facebook、Instagram 官方的嵌入播放器。 */
  embed?: string;
  grabNote?: string;
  views: number;
  likes: number;
  liked: boolean;
  comments: number;
  /** 圖片上讀出來的字。 */
  text?: string;
  /** 視頻號原本的說明。 */
  caption?: string;
  tags: string[];
  /** 可以按「重新下載」（視頻號沒有下載成影片）。 */
  regrab?: true;
  /** 指紋：同一份內容的逐字稿、文件文字用它對（4 編）。 */
  hash: string | null;
};
/** 「資訊」分頁：打開才讀檔頭，讀不到的不寫。 */
export type LockerFacts = {
  via?: "line" | "upload" | "chat";
  width?: number;
  height?: number;
  fps?: number;
  video?: string;
  audio?: string;
  channels?: number;
  sampleRate?: number;
  kbps?: number;
  bytesBefore?: number;
  pages?: number;
  pageCm?: [number, number];
  savedAt?: string;
  sheets?: number;
  chars?: number;
  lines?: number;
  files?: number;
  unzipped?: number;
  takenOn?: string;
  happenedOn?: string;
  origin?: FileOrigin;
  /** 標籤（視頻號的 # 標籤、主人自己加的）。 */
  tags?: string[];
};
/** 微信視頻號下載來的影片：原本的說明、作者、當時的互動數。 */
export type FileOrigin = { url: string; /** NAS 的影片：它上次送來的樣子，和現在比才知道是哪一邊改的。mine＝資料檔是行動大學寫回去的。 */ nas?: { title: string; caption: string; tags: string[]; mine?: true }; caption?: string; author?: string; at?: string; counts?: [string, string][]; extra?: [string, string][] };

/** 還沒存好的檔案（LINE 傳來的大檔）打開網址時看到的。 */
export type LockerWait = { state: "saving" | "done" | "same" | "fail" | "missing"; /** 存好了、或之前就存過：是哪一個檔案。 */ file?: string; note?: string };

/** 搜尋：mine＝這一櫃、all＝全站看得到的。 */
export type LockerScope = "mine" | "all";
export type LockerHit = LockerFile & { by: string; where: string; /** 文字裡有這個字的那一小段。 */ snippet?: string };
export type LockerSearch = { scope: LockerScope; files: LockerHit[]; folders: LockerFolder[]; more: boolean };

// ───────────── 容量 ─────────────
export type LockerTier = { rank: string; gb: number };
/** 精確到 MB。 */
const mb = (gb: number): number => Math.round(gb * 1024) / 1024;
/** 照獎銜和年資算容量：取達到的最高一級，再加上第 1～N 年每一年送的；0＝不限，就不用再加。 */
export function quotaByRank(tiers: readonly LockerTier[], bonus: readonly number[], levelWord: (rank: string) => number | undefined, me: { level: number; since: string | null; today: string }): LockerQuota {
  const got = tiers.flatMap((t) => {
    const at = levelWord(t.rank);
    return at !== undefined && me.level >= at ? [{ ...t, at }] : [];
  });
  const hit = got.sort((a, b) => b.at - a.at)[0];
  const level = yearsSince(me.since, me.today);
  if (!hit) return { from: "none", gb: null, level };
  const more = hit.gb > 0 ? mb(bonus.slice(0, level).reduce((n, x) => n + (x || 0), 0)) : 0;
  return { from: "rank", gb: hit.gb > 0 ? mb(hit.gb + more) : 0, base: hit.gb, level, bonus: more, rank: hit.rank };
}
/** 設定面板、「自訂」條件、「上架到中心」要用的清單，一次給完。 */
export type LockerOptions = {
  /** 各獎銜的容量（0＝不限）。 */
  tiers: { name: string; gb: number }[];
  /** 年資獎勵：第幾年到第幾年，每年各多送幾 GB，到那一年一共多幾 GB。 */
  bonus: LockerBonus[];
  ranks: { code: string; name: string }[];
  units: { id: string; name: string }[];
  /** 我可以把課表、EDM 上架到哪幾個中心。 */
  desks: { id: string; name: string }[];
};
export type LockerBonus = { from: number; to: number; gb: number; sum: number };
/** 連續幾年送的一樣就併成一列；後面都沒有送的不列。 */
export function bonusRows(bonus: readonly number[]): LockerBonus[] {
  const out: LockerBonus[] = [];
  let sum = 0;
  bonus.forEach((gb, i) => {
    sum = mb(sum + (gb || 0));
    const last = out.at(-1);
    if (last && last.gb === gb) Object.assign(last, { to: i + 1, sum });
    else out.push({ from: i + 1, to: i + 1, gb, sum });
  });
  while (out.length && !out.at(-1)!.gb) out.pop();
  return out;
}
/** 1.5 GB、300 MB、2 TB；0＝不限。 */
export function gbText(gb: number): string {
  if (gb <= 0) return "不限";
  const n = (x: number) => (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toString();
  return gb >= 1024 ? `${n(gb / 1024)} TB` : gb >= 1 ? `${n(gb)} GB` : `${Math.round(gb * 1024)} MB`;
}
/** 檔案大小：820 KB、12.3 MB。 */
export function bytesText(b: number): string {
  if (b < 1024) return `${b} B`;
  const k = b / 1024;
  if (k < 1024) return `${Math.round(k)} KB`;
  const m = k / 1024;
  return m < 1024 ? `${m >= 100 ? Math.round(m) : Math.round(m * 10) / 10} MB` : gbText(m / 1024);
}

// ───────────── 後台 ─────────────
/** 雲端檔案的設定頁。ranks＝可以選的獎銜；used＝全站現在用了多少。 */
export type LockerAdmin = { set: LockerSettings; ver: number; ranks: { code: string; name: string; level: number }[]; used: { people: number; files: number; bytes: number } };
export type LockerStat = { person: PersonRow; n: number; photos: number; videos: number; links: number; files: number; bytes: number; quota: LockerQuota; /** 個別指定容量時寫的原因。 */ note: string; line: boolean; last: string | null };
export type LockerStats = { rows: LockerStat[]; bytes: number; /** LINE 傳來還沒存好的、存不成的。 */ inbox: { wait: number; fail: number } };
/** 例外名單：創辦人（固定白金以上）、個別指定容量的。只能看，容量在「統計」改。 */
export type LockerExceptions = { founders: PersonRow[]; given: { person: PersonRow; gb: number; note: string }[] };

// ───────────── LINE頻道（動態牆）─────────────
/** 推薦的規則（後台「演算法」）。 */
export type ChannelTune = {
  /** 按讚、收藏、停下來看、滑過去，各算幾分。 */
  wLike: number; wSave: number; wDwell: number; wSkip: number;
  /** 停幾秒才算「有在看」、停幾秒算滿分、不到幾秒算滑過去。 */
  dwellSec: number; fullSec: number; skipSec: number;
  /** 喜好過幾天剩一半。 */
  halfLifeDays: number;
  /** 喜好、新不新、熱不熱門，各佔多少。 */
  wPersonal: number; wFresh: number; freshHalfDays: number; wPop: number;
  /** 幾 % 隨機換成其他的，免得一直看同一種。 */
  explorePct: number;
  /** 幾小時內看過的排到最後面。 */
  seenHours: number;
  /** 同一個人、同一種類最多連續幾個。 */
  maxSameOwner: number; maxSameKind: number;
  /** 比較少的種類（照片、簡報…）加分。 */
  wKindMix: number;
  pageSize: number;
};
export const CHANNEL_TUNE: ChannelTune = { wLike: 3, wSave: 4, wDwell: 2, wSkip: 0.5, dwellSec: 5, fullSec: 30, skipSec: 1.5, halfLifeDays: 30, wPersonal: 1, wFresh: 3, freshHalfDays: 7, wPop: 0.5, explorePct: 10, seenHours: 24, maxSameOwner: 2, maxSameKind: 2, wKindMix: 1, pageSize: 12 };
/** 動態牆的一張卡片。 */
/** 頻道的標籤：檔案分成這幾種（伺服器的 groupOf 分的）。 */
export const CHANNEL_KINDS = { video: "影片", image: "照片", file: "文件", audio: "聲音", link: "連結" } as const;
export type ChannelKind = keyof typeof CHANNEL_KINDS;
export type ChannelCard = {
  id: string;
  name: string;
  kind: FileKind;
  /** 卡片的圖（照片本身、縮圖、YouTube 封面）。 */
  image: string | null;
  /** 可以直接播放的網址（影片檔、乾淨世界）；YouTube 用 ref。 */
  play?: string;
  ref?: string;
  link?: string;
  /** 打不開的原因：照樣列出來，不給圖和網址。 */
  lock?: string;
  width: number;
  height: number;
  seconds: number;
  who: LockerWho;
  views: number;
  likes: number;
  liked: boolean;
  comments: number;
  code: string;
  at: string;
};
export type ChannelPage = { items: ChannelCard[]; next: string | null };
/** 看的紀錄（給推薦用）：show 出現在畫面上、dwell 停了幾秒、open 打開。 */
export type ChannelEvent = { id: string; kind: "show" | "dwell" | "open"; sec?: number };
/** 一位會員的頻道：訂閱了沒、有幾位訂閱、最新的幾位。 */
export type ChannelFollow = { on: boolean; n: number; faces: LockerWho[] };
