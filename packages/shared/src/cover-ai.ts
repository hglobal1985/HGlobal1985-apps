/** AI 挑影片封面：設定、評分的項目、前後端共用的格式。伺服器在 domains/media/pick*.ts。 */

/** 每一項 0～10 分，照比重加起來變成 0～100 分。 */
export const COVER_MARKS = {
  face: { label: "臉清楚", hint: "看得到臉、面向鏡頭、眼睛張開" },
  expression: { label: "表情自然", hint: "沒有閉眼、不是講到一半的怪表情" },
  clear: { label: "畫面清晰", hint: "不模糊、不太暗、不是轉場" },
  text: { label: "字卡加分", hint: "畫面是標題或投影片的大字" },
  noBlock: { label: "沒被擋住", hint: "前面沒有後腦勺、手或東西" },
  person: { label: "人的位置", hint: "人在畫面裡、大小剛好、沒被切掉" },
  overall: { label: "整體好看", hint: "AI 覺得適不適合當封面" },
} as const;
export type CoverMark = keyof typeof COVER_MARKS;
export type CoverMarks = Partial<Record<CoverMark, number>>;
export const COVER_MARK_KEYS = Object.keys(COVER_MARKS) as CoverMark[];

export type CoverAiRules = {
  /** 總開關：關掉＝自動挑、按鈕、重挑都停；挑好的不變。 */
  on: boolean;
  /** 新的課程影片、雲端檔案的影片要不要自動挑。 */
  lessons: boolean;
  files: boolean;
  /** 一支影片抽幾格、頭尾各跳過幾 %、幾格交給 AI 看。 */
  samples: number;
  edge: number;
  look: number;
  /** 先找出人在哪裡（免費）。 */
  person: boolean;
  weights: Record<CoverMark, number>;
  /** 一輪最多幾支、一天最多幾支、一輪最多幾分鐘。 */
  perRun: number;
  daily: number;
  minutes: number;
  /** 另外交代 AI 的話。 */
  extra: string;
};
export const COVER_AI: CoverAiRules = {
  on: true, lessons: true, files: true, samples: 10, edge: 5, look: 5, person: true,
  weights: { face: 25, expression: 15, clear: 20, text: 15, noBlock: 10, person: 5, overall: 10 },
  perRun: 3, daily: 150, minutes: 3, extra: "",
};
/** 挑好的留幾張讓人選、每支最多試幾次、YouTube 連續失敗幾支就休息幾小時。 */
export const COVER_KEEP = 5;
export const COVER_TRIES = 2;
export const YT_REST = { after: 2, hours: 6 } as const;
export const COVER_AI_OFF = "AI 挑封面關著，請先打開";

/** 一格候選。sec＝影片第幾秒。 */
export type CoverCand = { key: string; sec: number; score: number; why?: string };
export type CandView = { sec: number; score: number; why: string; pic: string };
export type PickState = "none" | "wait" | "done" | "fail";
/** 一支影片挑的結果。 */
export type CoverPick = {
  target: string;
  title: string;
  sub: string;
  path: string | null;
  /** 編輯這一堂的網址；雲端檔案沒有。 */
  edit: string | null;
  state: PickState;
  note: string;
  at: string;
  /** 選中第幾張；0＝AI 覺得最好的那一張。 */
  chosen: number;
  manual: boolean;
  /** 在編輯課程時自己放了封面（或自己選了某一秒）：網站上用的是這一張，AI 挑的先放著。 */
  own: { pic: string | null } | null;
  items: CandView[];
};
/** 後台「AI 挑封面 › 總覽」分成哪幾種看。 */
export const COVER_SHOWS = [
  { key: "all", label: "全部" },
  { key: "ai", label: "AI 自動選的" },
  { key: "mine", label: "手動指定的" },
  { key: "none", label: "還沒挑" },
  { key: "fail", label: "抓不到畫面" },
  { key: "files", label: "雲端檔案" },
] as const;
export type CoverShow = (typeof COVER_SHOWS)[number]["key"];
/** n＝每一種各有幾支（照現在找的字算）。 */
export type CoverList = { items: CoverPick[]; next: string | null; n: Record<CoverShow, number> };
export type CoverAiBoard = {
  lessons: { all: number; done: number; wait: number; fail: number; /** 新加的，下一輪會自動挑。 */ next: number; /** 要有人按才會挑的（以前的、試過沒成功的）。 */ rest: number };
  files: { done: number; wait: number; fail: number };
  today: number;
  /** YouTube 休息到什麼時候。 */
  restUntil: string | null;
  /** 現在由誰看圖；一支大約多少美元（免費的是 0）。 */
  by: string;
  usd: number;
};
/** Mux 影片庫的一支。why＝為什麼不能選；used＝已經放在哪幾堂。 */
export type MuxItem = { ref: string | null; title: string; seconds: number; at: string | null; pic: string | null; why?: string; used: { title: string; path: string }[] };
/** ready＝鑰匙設定好了沒。 */
export type MuxPage = { ready: boolean; items: MuxItem[]; next: string | null };

/** 後台「影片封面」：每支影片的封面抓好了沒。 */
export type CoverRulesBoard = {
  /** own＝自己傳的封面、ok＝抓好了、wait＝排隊中。 */
  sum: { all: number; own: number; ok: number; wait: number };
  /** 試了好幾次都抓不到的。has＝還有舊的一張在用。 */
  items: { id: string; title: string; sub: string; course: string; type: string; has: boolean }[];
  /** 這個月新做了幾張縮圖。 */
  thumbs: { used: number; monthly: number };
};
/** rest＝還沒挑過的；lessons、files＝全部重挑（人選過的不動）。 */
export type CoverAll = "rest" | "lessons" | "files";
