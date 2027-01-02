/** 課程頁、播放、學習進度：前後端共用的格式（伺服器 domains/play，畫面 features/play）。 */
import type { CourseCard, LessonRow, Pic, Who } from "../content.ts";
import type { DownloadGate } from "../gate-download.ts";
import type { WatchKind } from "../member.ts";
import type { AlbumFolder } from "../walk/album.ts";
import type { ArtReel } from "../walk/center.ts";
import type { Solve } from "./mask.ts";

/** 我看到哪裡：看過幾成（0～100）、上次停在第幾秒（影片原始的秒數）、看完了沒。 */
export type Seen = { pct: number; pos: number | null; done: boolean };
export type PageLesson = LessonRow & {
  likes: number;
  /** 我按過讚沒有；訪客一律 false（他按過的記在自己的手機）。 */
  liked: boolean;
  comments: number;
  /** 沒登入、沒看過＝null。 */
  my: Seen | null;
  /** 整段都有逐字稿：可以看重點、做小測驗、問 AI。 */
  said: boolean;
  /** 這支影片只放在「附件」，列表和縮圖不列（杜杜龍 2027-01-01）。 */
  asFile?: true;
  /** 放在附件的影片、聲音，打得開的人才有：原始影片打開外部連結（open）或下載原始檔（save）；url＝外部連結，gate＝他不可以的原因。 */
  own?: { kind: "open" | "save"; url?: string; gate?: DownloadGate };
};
/** 教材分成幾塊。沒有區塊的排最前面（id、title 是空的）；seconds＝整塊多長（同一支影片重疊的部分只算一次）；from＝這一塊的內容來自另一門課。 */
export type PageBlock = { id: string; no: number | null; title: string; seconds: number; from: { title: string; path: string } | null; lessons: string[] };
/** 上台的人。href＝認識他；spouse＝也在這門課上台的另一半（兩個人合成一行）。 */
export type PagePerson = Who & { avatar: string | null; center: string; href: string; spouse: string | null };

/** 課程頁（GET /courses/:id）。鎖住時（card.gate.open＝false）教材照樣列出來，每一筆自己的 gate 說能不能看。 */
export type CoursePage = {
  card: CourseCard;
  /** 前面沒有頁可以退時，返回鈕去哪裡：系列頁。系列只有這一門課就去找課（那種系列頁會自動跳進來，回去等於沒動）。 */
  up: string;
  about: string;
  blocks: PageBlock[];
  lessons: PageLesson[];
  /** 整堂課的完整版影片：教材編號，排最後面。 */
  full: string[];
  people: PagePerson[];
  follow: { on: boolean; n: number };
  views: number;
  /** 教材列要不要寫活動日期。 */
  dates: boolean;
  /** 整門課的留言（不屬於任何一筆教材的）。 */
  comments: number;
  /** 打開時先準備好哪一筆：上次看到一半的 > 還沒看的第一筆 > 第一筆。 */
  now: string | null;
  done: number;
  /** 我能不能改這門課、發布教材、看名單（要報名的課是報名名單，不用報名的是訂閱名單）、看逐字稿。 */
  can: { edit: boolean; materials: boolean; roster: boolean; words: boolean };
  /** 還不能看（不是報名、登入那幾種）：可以怎麼辦。 */
  solve: Solve | null;
  /** 活動資訊：分類、品牌、最近更新、誰可以看、誰可以預覽（和看課一樣的不寫）、誰可以下載（沒有附件是空白）。kinds＝開給哪幾種身分。 */
  info: { cats: string[]; brands: { name: string; path: string }[]; updated: string; who: string; look: string; download: string; kinds: WatchKind[] };
  /** 主辦的中心；path 是 null＝不是會員中心裡的單位（安麗公司…）。 */
  hosts: { name: string; path: string | null }[];
  /** 還沒辦完的實體活動在哪裡：點地址複製。線上的、沒登入的、辦過的是 null。 */
  place: { address: string } | null;
  /** 各區塊的活動照片。 */
  photos: Pick<AlbumFolder, "path" | "title" | "count" | "pics">[];
  /** 封面輪播一張停幾秒（後台「中心照片與相簿」）。 */
  photoSec: number;
  /** 海報有兩張以上：最上面的封面一起輪播。 */
  reel?: ArtReel;
  /** 分享出去以後搬到別門課的教材：分享編號 → 現在的網址（App 裡點連結不經過伺服器轉址，由畫面換過去）。 */
  moved: Record<string, string>;
};

export type PlaySource =
  | { type: "yt"; id: string }
  /** 串流。zero＝這個網址的第 0 秒是影片原始的第幾秒（只開放起訖那一段的，時間會從頭算）。 */
  | { type: "hls"; url: string; zero: number; /** 只聽聲音，不放畫面（聽課模式）。 */ sound?: boolean }
  /** 整個檔案：影片或聲音。 */
  | { type: "file"; url: string; sound: boolean };
/** 播一筆教材要的全部（GET /lessons/:id/play）。秒數都是影片原始的秒數。 */
export type PlayInfo = {
  lesson: string;
  play: string;
  course: string;
  title: string;
  /** 課程名稱。 */
  sub: string;
  /** 這一筆的網址（課程網址?3）。 */
  path: string;
  source: PlaySource;
  /** 同一支影片「只有聲音」的檔（YouTube 存過的才有）：縮小畫面、只聽聲音時改播它。 */
  sound: string | null;
  /** 同一份聲音壓小的（Opus，放在 MP4 裡）：播得了的手機優先用；舊的手機播不了，用上面那一份。 */
  opus?: string | null;
  start: number;
  /** null＝播到影片結尾。 */
  end: number | null;
  /** 從第幾秒接著播；null＝從頭。 */
  from: number | null;
  /** 看過哪幾格（cells.ts）。 */
  cells: string;
  ratio: number | null;
  pic: Pic | null;
  who: Who | null;
  /** 分享者的照片（縮成小圓球時輪流出現）；沒有照片是空的。 */
  faces: string[];
  captions: boolean;
  /** 播完自動接哪一筆。 */
  next: { id: string; title: string } | null;
  /** 上一筆（手機鎖定畫面的「上一首」）。 */
  last: { id: string; title: string } | null;
  /** 回報學習時數要一起帶的（什麼時候拿到播放的，伺服器簽過）；訪客是空的。 */
  key: string;
  /** 幾秒回報一次。 */
  every: number;
};

/**
 * 回報看了哪幾格（POST /watch）：一次可以好幾筆（離線看的回來再補送）。
 * long＝這一段多長；sec＝上次回報到現在真的播了幾秒；on＝在哪一門課的頁面看的。
 */
export type WatchSend = { lesson: string; key: string; cells: string; pos: number; long: number; sec: number; on?: string };
/** fresh＝剛剛看完這一筆；course＝連整門課都看完了。 */
export type WatchBack = { lesson: string; play: string; cells: string; pct: number; done: boolean; fresh: boolean; course: boolean; /** 在哪一門課（完整版和分段會一起回來）。 */ on: string };

/** 在這門課裡講到這句話（GET /courses/:id/said?q=）：哪一筆、影片原始的第幾秒。 */
export type SaidLine = { lesson: string; sec: number; text: string };

/** 一句字幕：第幾秒到第幾秒（影片原始秒數）、什麼字。 */
export type Cue = { s: number; e: number; t: string };

/** 續播的起點：離開頭不到 5 秒、離結尾不到 10 秒，或看完以後停在後面一成，就從頭。 */
export function resumeAt(start: number, end: number | null, seen: Seen | null): number | null {
  const pos = seen?.pos;
  if (pos === null || pos === undefined || pos < start + 5) return null;
  if (end !== null && (pos > end - 10 || (seen!.done && pos > end - (end - start) / 10))) return null;
  return pos;
}
/** 多長：「90 分鐘」「3 小時 5 分」；不到一分鐘寫秒。 */
export function longText(seconds: number): string {
  if (seconds <= 0) return "";
  if (seconds < 60) return `${Math.round(seconds)} 秒`;
  const m = Math.round(seconds / 60);
  return m < 180 ? `${m} 分鐘` : `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ""}`;
}
