/**
 * 短影音：資料格式，以及「短影音舞台」和 App 之間的約定（docs/new/05-前台.md）。
 * 舞台是不用 React 的小程式：伺服器先送的頁面裡就有它，App 在背後載好以後接手同一個舞台。
 */

export type ReelSource =
  /** YouTube 影片（整支，從 start 播到 end）。 */
  | { type: "yt"; id: string }
  /** 串流（Mux、乾淨世界）：whole＝時間從整支影片算；否則已經剪好、從 0 開始。 */
  | { type: "hls"; url: string; whole?: boolean }
  /** 自己主機的短片（開場短影音）。 */
  | { type: "mp4"; url: string };

/** 一支短影音。 */
export type Reel = {
  /** 這一則的編號（清單裡不重複）。 */
  id: string;
  kind: "lesson" | "clip";
  /** 讚、留言、分享、加到清單、觀看都記在它上面：play＝播放編號、clip＝開場短影音編號、file＝課程檔案下載的影片（NAS 上的微信影片，kind 一樣寫 clip）。 */
  target: { kind: "play" | "clip" | "file"; id: string };
  lessonId: string | null;
  courseId: string | null;
  title: string;
  courseTitle: string;
  /** 上台的人（顯示用一行）。 */
  who: string;
  desc: string;
  date: string;
  /** 左下角的圓形頭像與訂閱鈕：系列＞課程；clip＝它的大項目。 */
  owner: { kind: "series" | "course" | "brand" | "tag"; id: string; name: string; image: string | null; subs: number; subscribed: boolean };
  /** 看完整版。 */
  href: string;
  source: ReelSource;
  /** 播放的那一段（秒）。 */
  start: number;
  end: number;
  /** 分享網址的「秒數-密碼」（別人打開會看到同一段）。 */
  at: string;
  /** YouTube 備用的那一段：影片開頭半分鐘內。從中間開始要等 2 秒多，從開頭只要 0.9 秒，來不及的時候換播這一段。 */
  quick?: { start: number; end: number; at: string; captions: string | null };
  /** 寬 ÷ 高；null＝還不知道。 */
  ratio: number | null;
  poster: string | null;
  /** 放在 NAS 上的影片：只給超級管理員分辨用。 */
  nas?: true;
  /** 極小的預覽圖（data:），封面還沒來時先用它當背景。 */
  tiny?: string;
  captions?: string | null;
  likes: number;
  liked: boolean;
  comments: number;
  views: number;
  likers: { name: string; avatar: string | null; me?: boolean }[];
};
/** 分享這一段的網址：/reel/<課程網址>/<分享編號>?at=秒-密碼（沒有編號的寫教材編號）；開場短影音是 /reel/<它的編號>。 */
export function reelPath(r: Pick<Reel, "kind" | "target" | "href" | "at">): string {
  if (r.kind === "clip") return `/reel/${encodeURIComponent(r.target.id)}`;
  const [path, q = ""] = r.href.split("?");
  return /^\d+$/.test(q) ? `/reel${path}/${q}?at=${r.at}` : `/reel${path}?${q}&at=${r.at}`;
}
/** 穿插在中間的一頁。 */
export type ReelInsert =
  | { kind: "grid"; id: string; title: string; cards: { key: string; title: string; sub: string; image: string | null; image2?: string | null; href: string; zoom?: boolean }[] }
  | { kind: "promo"; id: string };
export type ReelEntry = Reel | (ReelInsert & { insert: true });
/**
 * 訪客看過哪些短影音，伺服器不記：舞台把最近看過的寫在 Cookie，下次打開（連第一個請求都帶得到）就先給沒看過的。
 * 一支只佔三個字；剛好和別支撞到也沒關係，只是那一支晚一點出現。
 */
export const SEEN_COOKIE = "hg_seen";
export const SEEN_MAX = 120;
const SEEN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function seenMark(reel: string): string {
  let h = 2166136261;
  for (const ch of reel.split("~")[0]!) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return [0, 6, 12].map((n) => SEEN_LETTERS[(h >>> n) & 63]).join("");
}
export const readSeen = (cookie: string | null | undefined): string[] => (cookie ?? "").match(/.{3}/g) ?? [];

/** 記在這支手機的短影音設定（沿用舊網站的名字，會員原本的選擇照樣有效）："1"＝開、"0"＝關。App 的設定頁寫、舞台讀。 */
export const REEL_KEYS = {
  /** 離開短影音以後繼續播聲音；沒寫＝關（杜杜龍 2026-12-22：預設離開就暫停）。 */
  back: "hg_reels_bg_audio",
  /** 有字幕就顯示；沒寫＝開。2026-12-28 換了名字：以前的短影音沒有字幕，按過沒反應的人不可以變成一直關著。 */
  cc: "hg_reels_cc",
} as const;
/** 依內容分的八類（杜杜龍 2026-12-27）：哪些影片算，看後台「短影音設定」寫的詞。日用品和烹飪分開。 */
export const REEL_TOPIC_TABS = ["food", "beauty", "tech", "biz", "give", "home", "cook", "demo"] as const;
export type ReelTopicTab = (typeof REEL_TOPIC_TABS)[number];
/** 上面那一排原本的順序（杜杜龍 2026-12-27 排的）；後台可以改順序、關掉用不到的（「AI推薦」一定在，打開短影音先看它）。 */
export const REEL_TABS = ["demo", "biz", "subs", "for", "give", "food", "beauty", "tech", "home", "cook"] as const;
export type ReelTab = (typeof REEL_TABS)[number];
export const REEL_TAB_NAMES: Record<ReelTab, string> = { subs: "訂閱", for: "AI推薦", food: "營養", beauty: "美容", tech: "高科技", biz: "事業", give: "公益", home: "日用品", cook: "烹飪", demo: "產品" };
export type ReelFeed = {
  items: ReelEntry[];
  cursor: string | null;
  tab: ReelTab;
  /** 上面那一排有哪幾類、照什麼順序（後台「短影音設定」）；沒寫＝全部、照原本的順序。 */
  tabs?: ReelTab[];
  /** 一支播幾輪就自己換下一支（後台「短影音設定」）；0＝一直重播、要自己滑；沒寫＝1（杜杜龍 2026-12-22 第 26 項）。 */
  loops?: number;
  /** 微信影片等幾秒還沒有動靜，就安靜換下一支（後台「NAS 影片庫」）。 */
  wait?: number;
  /** 這一批的影片網址可以用到什麼時候（毫秒）；沒寫＝七天。離線程式用它決定存好的還能不能給。 */
  until?: number;
  /** 打開分享的那一支失敗時，給人看的一句話（連結不正確、已經下架）。 */
  lost?: string;
};

/** 舞台送給 App 的動作（要用到 App 的面板或換頁時）。 */
export type StageAction =
  | { type: "comments" | "share" | "save" | "likers" | "desc"; reel: Reel }
  | { type: "open"; href: string; reel?: Reel }
  | { type: "login" }
  | { type: "tab"; tab: ReelTab }
  /** 留言開著時點了上面的影片：把面板收起來。 */
  | { type: "shut" };

/**
 * 行為紀錄（推薦和「短影音成效」都讀它）：
 * show＝停在畫面上 1 秒以上（sec＝停了幾秒）、start＝真的開始播（ms＝等了幾毫秒）、view＝播滿 3 秒算一次觀看、
 * full＝看完一整段、again＝又看一輪、leave＝離開（sec＝總共播了幾秒）、open＝按了看完整版、
 * like／unlike＝按讚、收回、fail＝影片壞掉，或等超過 3 秒沒動就滑走了。first＝剛打開的第一支。
 */
export const STAGE_EVENTS = ["show", "start", "view", "leave", "full", "again", "open", "like", "unlike", "fail"] as const;
export type StageEvent = { reel: string; target: { kind: string; id: string }; kind: (typeof STAGE_EVENTS)[number]; sec: number; ms?: number; first?: boolean; at: number };

/** 自己：按讚後「誰說讚」馬上看得到自己。 */
export type ReelMe = { id: string; name: string; avatar: string | null };

/** sec＝播到整支影片的第幾秒（影片原始的秒數）。 */
export type StageState = { tab: ReelTab; index: number; muted: boolean; playing: boolean; reel: Reel | null; sec: number };

/** App 拿到的舞台（`window.__stage`）。 */
export interface ReelStage {
  readonly version: string;
  /** 舞台的最外層（放在 App 的外面，是 #root 的兄弟）。 */
  readonly el: HTMLElement;
  state(): StageState;
  /**
   * 顯示並播放／藏起來並停住（影片留在原地，回來馬上接著播）。
   * 他在設定打開「離開以後繼續播聲音」的：hide() 之後聲音還在播（el 不會藏起來）；quiet＝連聲音都停，別的地方要出聲了。
   */
  show(): void;
  hide(quiet?: boolean): void;
  /**
   * App 的分頁列畫好了：舞台讓出位置（離畫面上、右、下、左各幾點），自己畫的那一條收起來；null＝佔滿整個畫面。
   * 位置由 App 量好告訴它，換佈景、多一條提示、平板的側邊欄都不用改舞台。
   */
  fit(box: { top: number; right: number; bottom: number; left: number } | null): void;
  /** App 說它好了：之後的動作都交給它；還沒好之前按的，這時一次補給它。 */
  attach(on: { action: (a: StageAction) => void; events: (e: StageEvent[]) => void }): () => void;
  /** 換一批（換分頁、換帳號、重新整理）。keep＝正在播的那一支留著。 */
  load(feed: ReelFeed, opts?: { keep?: boolean }): void;
  append(feed: ReelFeed): void;
  /** 改這一支顯示的數字（按讚、留言之後）。 */
  patch(target: { kind: string; id: string }, change: Partial<Pick<Reel, "likes" | "liked" | "comments" | "likers">> & { subscribed?: boolean; subs?: number }): void;
  go(id: string): void;
  pause(): void;
  resume(): void;
  mute(on: boolean): void;
  /** 登入狀態變了。變成會員時，正在看的留著、後面悄悄換成自己的推薦。 */
  identity(who: "unknown" | "guest" | "member", me?: ReelMe | null): void;
  /** 留言面板開了多少（0～1）：影片縮成上方的小卡，不能換支；0＝恢復。ms＝用這麼久滑過去，不寫＝馬上到（跟著手指）。 */
  talk(k: number, ms?: number): void;
  /** 開著別的面板（清單、誰說讚）：播完先不要換下一支。 */
  hold(on: boolean): void;
  /** 留言面板可以用的地方：top 以下、left 以右（直的拿在小卡下面，橫的拿、電腦是右邊那一欄）。 */
  room(): { top: number; left: number };
  /** 按了「看完整版」：記一筆，回要去的網址（從同一秒接著看）。 */
  full(): string;
  /** 聊天分頁的紅點數字。 */
  badge(n: number): void;
  /** 回到第一支、重新推薦（在短影音頁再按一次「短影音」）。 */
  refresh(): void;
}
declare global {
  interface Window {
    __stage?: ReelStage;
  }
}
