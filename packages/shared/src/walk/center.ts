/** 中心頁、每月課表、活動海報、停車資訊的格式。 */
import type { LessonRow, Pic } from "../content.ts";
import type { CenterFileScope, PhotoScope } from "../gate.ts";
import type { DownloadGate } from "../gate-download.ts";
import { norm } from "../text.ts";
import type { AlbumShot } from "./album.ts";

/** 會員中心的中心名字後面常帶一組數字代碼（「示範中心 288」），畫面上不顯示它。 */
export const centerTitle = (name: string): string => name.replace(/\s*\d+\s*$/, "").trim() || name;

/** 「新竹中心」→「新竹」；太短的（「中心」）照原樣。 */
export const centerShort = (name: string): string => {
  const full = centerTitle(name);
  const cut = full.replace(/(教育)?中心$/, "").trim();
  return cut.length >= 2 ? cut : full;
};
/** 名片那一行：「寰宇新竹」。系統和中心連著寫；中心的名字裡已經有系統的，不重複。 */
export function placeText(x: { system: string | null; center: { name: string } | null }): string {
  const center = x.center ? centerShort(x.center.name) : "";
  return `${x.system && !center.startsWith(x.system) ? x.system : ""}${center}`;
}

/** 一個停車場；min＝走到中心幾分鐘。只有名字、沒有網址的是提醒（「大樓沒有停車位」）。 */
export type Parking = { name: string; url: string; min: number | null };
export const PARKING_MAX = 10;
const text = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
/** 地圖、停車場的網址只收 https。 */
export const mapUrl = (v: unknown): string => (typeof v === "string" && /^https:\/\/\S+$/i.test(v.trim()) ? v.trim().slice(0, 300) : "");
/** 地圖網址裡寫的地名（…/maps/place/某某停車場/…）；沒有是空的。 */
export function placeInUrl(url: string): string {
  const raw = /\/maps\/place\/([^/@?]+)/.exec(url)?.[1] ?? "";
  try {
    return text(decodeURIComponent(raw.replaceAll("+", " ")), 60);
  } catch {
    return "";
  }
}
/** 地圖網頁的標題 → 地名：拿掉「- Google 地圖」；只剩「Google Maps」的不算。 */
export function placeInTitle(title: string): string {
  const name = title.replace(/\s*[-–—·・|]\s*Google\s*(地圖|Maps?).*$/i, "").trim();
  return /^google\s*(地圖|maps?)?$/i.test(name) ? "" : text(name.split(" · ")[0], 60);
}
export function cleanParking(v: unknown): Parking[] {
  return (Array.isArray(v) ? v : [])
    .map((x: Partial<Parking> | null) => {
      const min = Math.round(Number(x?.min));
      return { name: text(x?.name, 60), url: mapUrl(x?.url), min: min >= 1 && min <= 60 ? min : null };
    })
    .filter((x) => x.name || x.url)
    .slice(0, PARKING_MAX);
}
/** 停車場清單改了：名字、網址照清單，每個中心自己填的步行分鐘照名字（再照網址）對回去。 */
export const parkingFrom = (spots: readonly Parking[], had: readonly Parking[]): Parking[] =>
  spots.map((s) => ({ name: s.name, url: s.url, min: (had.find((h) => h.name === s.name) ?? had.find((h) => !!s.url && h.url === s.url))?.min ?? null }));
/** 比對「是不是同一個地址」：不看括號裡的補充說明、空白、臺和台、全形半形。 */
export const addressKey = (s: string): string => norm(s.replace(/[（(][^）)]*[）)]/g, "")).replaceAll("臺", "台");

export const CENTER_TABS = ["schedule", "edm", "replay", "files", "album"] as const;
export type CenterTabKey = (typeof CENTER_TABS)[number];
export type CenterTab = { key: CenterTabKey; label: string; hidden: boolean };
export const CENTER_TAB_LABEL: Record<CenterTabKey, string> = { schedule: "課表", edm: "EDM", replay: "重播", files: "附件", album: "相簿" };
/** 中心頁的分頁：全部中心共用同一份順序和名字；少的補在後面，全部藏起來時至少留第一個。 */
export function cleanCenterTabs(v: unknown): { list: CenterTab[] } {
  const src = (v as { list?: unknown } | null)?.list;
  const had = new Map<CenterTabKey, CenterTab>();
  for (const x of (Array.isArray(src) ? src : []) as Partial<CenterTab>[]) if (x?.key && CENTER_TABS.includes(x.key) && !had.has(x.key)) had.set(x.key, { key: x.key, label: text(x.label, 8) || CENTER_TAB_LABEL[x.key], hidden: x.hidden === true });
  for (const key of CENTER_TABS) if (!had.has(key)) had.set(key, { key, label: CENTER_TAB_LABEL[key], hidden: false });
  const list = [...had.values()];
  if (list.every((x) => x.hidden)) list[0]!.hidden = false;
  return { list };
}

/** 一張照片或海報。 */
export type Photo = {
  id: string;
  pic: Pic;
  /** 哪一天的（dayBy 說怎麼來的）；課程的海報是課程的日期，可能沒有。 */
  on: string | null;
  /** 圖上的字，搜尋用。 */
  text: string;
  /** 什麼時候上傳的。 */
  at: string;
  /** 短片：播放網址、幾秒（pic 是它的封面）。 */
  video?: string;
  seconds?: number;
  /** 自己取的名稱。 */
  title?: string;
  /** 放在中心的哪一本相簿；沒有＝還沒放進去。 */
  album?: string;
  /** 誰看得到；沒有＝所有人。 */
  scope?: Exclude<PhotoScope, "all">;
  /** 日期哪來的：自己填的、照片的拍攝時間、圖上寫的活動日期、上傳那天（前面的優先）。 */
  dayBy?: PhotoDayBy;
  /** 管理員自己拖過順序；沒有＝照日期，最新的在前。 */
  hand?: true;
  /** 不放進中心最上面的封面（杜杜龍 2027-01-01）；相簿裡照樣看得到。 */
  off?: true;
  /** 指定必播：中心最上面的封面每一輪都先播到。 */
  must?: true;
};
export type PhotoDayBy = "set" | "exif" | "read" | "upload";
/** 中心相簿裡的一本（杜杜龍 2026-12-31）；照片編號在 Photo.album。scope＝之後放進來的照片給誰看；use＝活動海報那一邊的（沒有＝相簿）。 */
export type CenterAlbum = { id: string; title: string; scope: PhotoScope; use?: "edm"; /** 自己挑的封面是哪一張；沒有＝最前面那一張。 */ cover?: string; /** 整本都不放進中心最上面的封面；之後放進來的也一樣。 */ off?: true };
/** 中心最上面的封面放什麼：相簿的照片和海報、只放照片、只放海報。 */
export const REEL_FROM = { both: "相簿和 EDM 混著放", photo: "只放相簿的照片", edm: "只放 EDM" } as const;
/** 換下一張的動畫：random＝每一張自己隨機挑一種。 */
export const REEL_MOVE = { random: "每次隨機", fade: "只用淡入", none: "直接換" } as const;
/** 封面怎麼放：後台有一份全站的，每個中心可以改自己的（沒改的那幾項跟著全站）。 */
export type ReelShow = {
  /** 幾秒換一張。 */
  sec: number;
  from: keyof typeof REEL_FROM;
  /** 這個中心主辦的課的活動照片、海報也放。 */
  course: boolean;
  /** 左下角寫活動名稱和日期。 */
  text: boolean;
  /** 橫的照片也整張放進去，不裁邊（旁邊用模糊的同一張墊著）。 */
  whole: boolean;
  /** 直式的海報、照片並排的時候填滿整格、不留空白，可以裁掉一點邊（杜杜龍 2027-01-01）；關掉就整張放進去。 */
  fill: boolean;
  move: keyof typeof REEL_MOVE;
};
export const REEL_SEC: readonly [number, number] = [1, 15];
/** 只留看得懂的那幾項；沒給、給錯的不留。 */
export function cleanReel(v: unknown): Partial<ReelShow> {
  const x = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof ReelShow, unknown>>;
  const sec = Number(x.sec);
  const yes = (k: "course" | "text" | "whole" | "fill") => (typeof x[k] === "boolean" ? { [k]: x[k] } : {});
  return {
    ...(x.sec !== undefined && x.sec !== null && Number.isFinite(sec) ? { sec: Math.min(REEL_SEC[1], Math.max(REEL_SEC[0], Math.round(sec))) } : {}),
    ...(typeof x.from === "string" && x.from in REEL_FROM ? { from: x.from as ReelShow["from"] } : {}),
    ...(typeof x.move === "string" && x.move in REEL_MOVE ? { move: x.move as ReelShow["move"] } : {}),
    ...yes("course"), ...yes("text"), ...yes("whole"), ...yes("fill"),
  };
}
/** 封面上的一張：tag＝左下角寫的活動名稱（相簿的名稱；沒放進相簿的用照片自己的名稱）。 */
export type ReelShot = AlbumShot & { tag: string; /** 是海報（不是照片）。 */ poster?: true; /** 指定必播。 */ must?: true };
/** 課程、系列的封面：好幾張海報一起輪播，規則和中心封面同一份（features/centers/reel.tsx）。 */
export type ArtReel = { shots: ReelShot[]; show: ReelShow };
export const CENTER_ALBUM_NAME = 30;
export const CENTER_ALBUMS_MAX = 100;
/** 後台「中心資料」的一列。 */
export type CenterFacts = { id: string; path: string; name: string; unitName: string; address: string; parking: number; photos: number; pic: Pic | null; slug: string };
/** 課程一個區塊的活動照片和短片；clip＝短片最長幾秒、最大多少 MB。 */
export type BlockPhotos = { items: Photo[]; edit: boolean; clip: { sec: number; mb: number } };
/** 活動海報；course＝它是這一門課的海報（日期照課程的，只能在課程裡換）。 */
export type Poster = Photo & {
  course: { id: string; title: string; path: string } | null;
  /** 這張海報的活動已經有重播可以看：按了去哪裡。 */
  replay?: { path: string; title: string } | null;
};
/** 中心自己的附件（不屬於任何課程）。 */
export type CenterFile = {
  id: string;
  name: string;
  kind: "file" | "link";
  /** 哪一種（pdf、ppt、web…）。 */
  type: string;
  size: number;
  at: string;
  scope: CenterFileScope;
  /** 打不開的照樣列出來，寫原因。 */
  open: boolean;
  why: string;
  /** 他不能下載：原因（可以下載的沒有這一欄；打開來看不受影響）。 */
  save?: DownloadGate;
  /** 連結：打得開的人才給。 */
  url?: string;
  /** 我可以改名稱、改誰可以打開、刪除。 */
  mine?: boolean;
};
export type MonthPic = { ym: string; pic: Pic };

export type CenterCard = { id: string; name: string; path: string; covers: Pic[]; /** 課表、海報、教材各有幾份。 */ n: { schedules: number; posters: number; lessons: number }; hq: boolean };
export type CenterPage = CenterCard & {
  /** 會員中心登記的名字；name 是畫面上顯示的。 */
  unitName: string;
  tabs: { key: CenterTabKey | "way"; label: string }[];
  /** 最上面輪播的：這個中心每一本相簿的照片和海報、主辦的課的活動照片和海報，設了不放的拿掉；短片不算（杜杜龍 2027-01-01）。 */
  reel: ReelShot[];
  /** 封面怎麼放（全站的加上這個中心自己改的）。 */
  show: ReelShow;
  /** 可以改的人：全站的是什麼、這個中心自己改了哪幾項。 */
  reelSet?: { all: ReelShow; own: Partial<ReelShow>; /** 最多可以指定幾張必播。 */ most: number };
  /** 可以傳照片、海報（中心的小編沒勾「改別人的」時，只有這個，沒有 edit）。 */
  add?: boolean;
  /** 只能傳的人：他自己傳的那幾張（可以刪）。 */
  mine?: string[];
  /** 可以傳照片的人：短片最長幾秒、最大多少 MB。 */
  clip?: { sec: number; mb: number };
  /** 新的月份在前。 */
  schedules: MonthPic[];
  posters: Poster[];
  /** 相簿分頁的照片（他看得到的）。 */
  photos: Photo[];
  /** 開了哪幾本相簿：管的人全部都有，其他人只有裡面有照片看得到的。 */
  albums?: CenterAlbum[];
  /** 中心自己的附件（附件分頁），新的在前。 */
  files: CenterFile[];
  /** 可以在「重播」按＋放影片進來的人才有；create＝可以開新的一張清單。 */
  replay?: { create: boolean };
  /** 地址、停車：登入的人才有。 */
  place: { address: string; mapUrl: string; parking: Parking[]; listId: string | null } | null;
  follow: { on: boolean; n: number };
  views: number;
  /** 可以換課表、海報、封面、地址。 */
  edit: boolean;
};
/** 中心主辦的教材（重播、附件）：新的在前。 */
export type CenterLessons = { items: LessonRow[]; next: string | null };

/** 後台「課表」：每個中心每個月有沒有上傳。 */
export type ScheduleBoard = { month: string; from: string; centers: { id: string; name: string; path: string; gone: boolean; months: Record<string, { pic: Pic; at: string; by: string }> }[] };
export type ParkingList = { id: string; name: string; spots: Parking[]; /** 哪些中心在用。 */ used: string[] };
/** 2026-12 → 「2026 年 12 月」。 */
export const monthText = (ym: string): string => `${ym.slice(0, 4)} 年 ${Number(ym.slice(5, 7))} 月`;
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
