/**
 * 逐字稿：把講的話變成文字。課程的影片、聲音檔和雲端檔案用同一份，同一段聲音全站只轉一次。
 * 來源（src）和影片的編號一樣：yt:編號、mux:編號、r2:檔案位置；乾淨世界（gj:）有自己的字幕，不另外做。
 */

/** 一句話：第幾秒到第幾秒（影片原始的秒數）、說了什麼（帶標點）、屬於第幾分鐘那一段（改錯字要帶回來）。 */
export type SpeechLine = [from: number, to: number, text: string, part: number];

/** none（還沒做）、sound（YouTube 影片還沒拿到聲音）只拿來顯示，資料表裡不會有這兩個字。 */
export const SPEECH_STATE = { none: "還沒做", queued: "排隊中", sound: "等聲音", work: "正在轉", wait: "等明天的額度", done: "完成", failed: "沒做成", stopped: "先停下來" } as const;
export type SpeechState = keyof typeof SPEECH_STATE;
/** 還會自己往下做的那幾種（排隊、等聲音、正在轉、等額度）。 */
export const speechBusy = (s: SpeechState | undefined): boolean => s === "queued" || s === "sound" || s === "work" || s === "wait";
/** 沒做成的原因是 Mux 的金鑰：畫面看到這一句，就把「去哪裡改」一步一步寫出來。 */
export const MUX_KEY_NOTE = "Mux 的金鑰沒有寫入權限，不能請它準備聲音檔";

export type Speech = {
  /** 空白＝這一筆不能做逐字稿（沒有聲音、乾淨世界）。 */
  src: string;
  /** 這一筆從影片的第幾秒開始（切成一段的教材）：畫面上的時間要扣掉它，才和播放器一樣。 */
  start: number;
  state: SpeechState;
  /** 轉好幾分鐘、一共幾分鐘（還沒量過長度是 0）。 */
  ready: number;
  total: number;
  /** 現在在做哪一步、為什麼停下來。 */
  note: string;
  lines: SpeechLine[];
  /** AI 寫的重點，200 字以內；還沒寫是空白。 */
  summary: string;
  /** 主人關掉了：只有他自己看得到（雲端檔案）。 */
  hidden: boolean;
  can: {
    /** 改了馬上生效。 */
    edit: boolean;
    /** 幫忙改：送出去等審核。 */
    suggest: boolean;
    /** 可以開始轉、重做、關掉。 */
    run: boolean;
    /** 想按卻不能按的原因。 */
    why: string;
  };
  /** 自己的檔案：今天還可以轉幾分鐘。null＝不限或用不到。 */
  minutes: { left: number; limit: number } | null;
};

/** 改一小段：before＝畫面上原本的字（對不上＝剛被別人改過）、after＝改好的；空白＝整段拿掉。 */
export type SpeechFix = { part: number; from: number; to: number; before: string; after: string };
/** saved＝改好了（回最新的內容，可以復原）；sent＝送出去等審核。 */
export type SpeechFixed = { how: "saved" | "sent"; lines: SpeechLine[]; undo: { id: string; label: string } | null };
export const SPEECH_FIX_MAX = 3000;
/** 一位會員最多幾筆還沒審核的建議。 */
export const SPEECH_WAIT_MAX = 30;
export const SUMMARY_MAX = 200;

/** 一小段一小段給人讀：講話停頓久一點、或夠長又剛好講完一句，就換一段；每一分鐘一定換（改錯字是一分鐘一分鐘存的）。 */
export function speechParagraphs(lines: readonly SpeechLine[]): SpeechLine[][] {
  const out: SpeechLine[][] = [];
  let now: SpeechLine[] = [];
  let n = 0;
  for (const x of lines) {
    const last = now[now.length - 1];
    const gap = last ? x[0] - last[1] : 0;
    if (last && (last[3] !== x[3] || (n >= 40 && gap >= 1.2) || (n >= 90 && /[。！？!?…]$/.test(last[2])) || n >= 180)) {
      out.push(now);
      [now, n] = [[], 0];
    }
    now.push(x);
    n += x[2].length;
  }
  if (now.length) out.push(now);
  return out;
}
/** 接成一段文字；英文和數字之間要空一格。 */
export const speechText = (lines: readonly SpeechLine[]): string => lines.reduce((s, x) => s + (/[A-Za-z0-9,.!?]$/.test(s) && /^[A-Za-z0-9]/.test(x[2]) ? " " : "") + x[2], "");
/** 字幕上的一句：句尾的逗號、句號不顯示。 */
export const cueText = (t: string): string => t.replace(/[，,、；;：:。]+$/, "").trim();
/** 標點、空白拿掉（英文單字之間留一格），全部小寫：找一句話時，兩邊都先這樣整理再比。 */
export function speechPlain(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, (m, at: number, all: string) => (/[a-z0-9]/.test(all[at - 1] ?? "") && /[a-z0-9]/.test(all[at + m.length] ?? "") ? " " : ""));
}
/** 這一份裡哪幾句講過；要找的話可能跨兩句，跨句的算在開始的那一句。 */
export function speechFind(lines: readonly SpeechLine[], q: string): number[] {
  const want = speechPlain(q);
  if (!want) return [];
  let all = "";
  const starts = lines.map((x) => {
    const at = all.length;
    all += speechPlain(x[2]);
    return at;
  });
  const out: number[] = [];
  let i = 0;
  for (let at = all.indexOf(want); at >= 0; at = all.indexOf(want, at + 1)) {
    while (i + 1 < starts.length && starts[i + 1]! <= at) i++;
    if (out[out.length - 1] !== i) out.push(i);
  }
  return out;
}
/** 把找到的字圈起來：前面、找到的、後面。中間隔著標點也算；沒有整段在這一句裡（跨句）就圈得到的部分，圈不到回 null。 */
export function speechMark(text: string, q: string): [before: string, hit: string, after: string] | null {
  const chars = [...speechPlain(q).replace(/ /g, "")].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!chars.length) return null;
  const m = new RegExp(chars.join("[^\\p{L}\\p{N}]*"), "iu").exec(text);
  return m ? [text.slice(0, m.index), m[0], text.slice(m.index + m[0].length)] : null;
}
/** 現在這一秒講到第幾句；兩句中間的空檔算上一句（最多多留兩秒），還沒開始、已經講完很久是 -1。 */
export function speechNow(lines: readonly SpeechLine[], sec: number): number {
  let [lo, hi] = [0, lines.length - 1];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]![0] <= sec) lo = mid + 1;
    else hi = mid - 1;
  }
  const x = lines[hi];
  return x && sec <= x[1] + 2 ? hi : -1;
}
/** 下載用的文字檔：一段一行，前面是時間。 */
export const speechFile = (lines: readonly SpeechLine[], stamp: (sec: number) => string): string => speechParagraphs(lines).map((p) => `${stamp(p[0]![0])}　${speechText(p)}`).join("\n\n");

// ---------- 後台「逐字稿」 ----------
/** 正在處理的一支。 */
export type SpeechRow = {
  src: string;
  title: string;
  /** 放在哪一門課；雲端檔案是主人的名字。 */
  where: string;
  path: string;
  state: SpeechState;
  ready: number;
  total: number;
  note: string;
  /** 幾分鐘的影片（還沒轉的用影片長度估）。 */
  minutes: number;
  first: boolean;
  updatedAt: string | null;
};
export type SpeechBoard = {
  counts: Record<SpeechState, number>;
  /** 還沒做完的一共幾分鐘、照現在的速度大約幾天。 */
  leftMinutes: number;
  days: number;
  running: SpeechRow[];
  on: boolean;
  /** 今天轉了幾分鐘、免費額度今天還可以轉幾分鐘、什麼時候重新開始算。 */
  today: { minutes: number; left: number; resetsAt: string };
  /** 會花錢的那一份：這個月用了幾美元、上限；why＝現在不能付費的原因。 */
  paid: { usd: number; cap: number; open: SpeechGrant | null; why: string };
  /** 請 Claude 校稿：還有幾分鐘沒校、這個月用了幾美元、為什麼現在沒有在校。 */
  polish: { left: number; usd: number; cap: number; why: string };
  /** 停下來的原因：用量保全、額度用完、總開關關著。空白＝正常。 */
  held: string;
  /** 另外一條：先把 YouTube 的聲音拿好，和 AI 額度、總開關都沒有關係。 */
  pull: YtPull;
};
export type SpeechGrant = { id: string; files: number; minutes: number; usd: number; usedUsd: number; until: string };
/** 「付費馬上轉」第一步：這幾支最多要多少錢。 */
export type SpeechQuote = { id: string; files: number; minutes: number; usd: number; /** 已經做好、不用再付的。 */ skip: number; /** 還沒拿到聲音、這次不算的 YouTube 影片。 */ mute: number };
/** 一組（系列、中心）或一門課：幾支影片、做好幾支。 */
export type SpeechGroup = { id: string; title: string; sub: string; path: string; n: number; done: number; busy: number; failed: number; minutes: number };
/** 後台看一支的內容：原本的字和校過、改過的字。 */
export type SpeechDetail = { row: SpeechRow; lines: SpeechLine[]; raw: boolean; polish: { done: number; total: number; usd: number }; changes: { sec: number; before: string; after: string; by: "ai" | "person" }[] };

/** 改錯字的審核。 */
export type SpeechFixRow = {
  id: string;
  title: string;
  path: string;
  kind: "admin" | "owner" | "member";
  state: "wait" | "yes" | "no" | "auto";
  /** AI 有沒有看過裡面有哪些專有名詞：wait 還沒、done 看過、fail 這次沒看成功。 */
  ai: "wait" | "done" | "fail";
  before: string;
  after: string;
  who: string;
  sec: number;
  terms: SpeechTerm[];
  added: SpeechTerm[];
  at: string;
};
/** 改了哪幾個字：前面一樣的、原本的、改成的、後面一樣的。給審核的人一眼看出差別。 */
export function speechDiff(before: string, after: string): [head: string, was: string, now: string, tail: string] {
  const [a, b] = [[...before], [...after]];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return [a.slice(0, i).join(""), a.slice(i, a.length - j).join(""), b.slice(i, b.length - j).join(""), a.slice(a.length - j).join("")];
}
export type SpeechTerm = { wrong: string; right: string; kind: WordKind };

// ---------- 專有名詞 ----------
export const WORD_KIND = { person: "人名", brand: "公司品牌", product: "產品", health: "健康名詞", course: "課程活動", team: "團隊組織", other: "其他" } as const;
export type WordKind = keyof typeof WORD_KIND;
export const wordKind = (v: unknown): WordKind => (typeof v === "string" && v in WORD_KIND ? (v as WordKind) : "other");
/** 正確寫法＋常聽錯成什麼。hint＝聽寫之前先告訴 AI 有這個詞。 */
export type SpeechWord = { id: string; term: string; kind: WordKind; wrongs: string[]; hint: boolean; note: string; at: string };
export const SPEECH_WORD = { term: 40, wrongs: 30, note: 200, mine: 500, all: 3000, hintChars: 180 } as const;
export type SpeechWordSaved = { word: SpeechWord; undo: { id: string; label: string } | null };

// ---------- YouTube 的聲音 ----------
/** 取得 YouTube 聲音的服務：只有這一款（杜杜龍 2027-01-01，要付費；以前的三款都拿掉了，不可以加回來）。 */
export const YT_WAYS = { rapid: "RapidAPI" } as const;
export type YtWay = keyof typeof YT_WAYS;
/** 以前用過的：只用來顯示舊的紀錄。 */
const YT_OLD: Record<string, string> = { catcher: "繁星捕手（已停用）", mp36: "YouTube MP3（已停用）", gapi: "第三款（已停用）", vda: "Video Download API（已停用）" };
export const ytWayName = (way: string): string => (YT_WAYS as Record<string, string>)[way] ?? YT_OLD[way] ?? way;
/** 這款服務從哪裡來、怎麼算錢。後台「YouTube 聲音」照這份顯示，換一款就一起改。 */
export const YT_SOURCE = {
  name: "YouTube Info & Download API", url: "https://rapidapi.com/valsuttlej53/api/youtube-info-download-api", pay: "https://rapidapi.com/valsuttlej53/api/youtube-info-download-api/pricing", host: "youtube-info-download-api.p.rapidapi.com",
  price: "免費方案每天 500 點，用完就停，隔天再繼續。M4A 一支 3 點，一天大約 166 支；MP3 一支 4 點，大約 125 支。超過三小時的影片至少三倍。",
  extra: "每個月的傳輸量 10 GB 以內免費，超過的每 1 MB 收 0.001 美元。聲音檔是直接從對方的主機下載，照理不算在裡面；請偶爾到 RapidAPI 看一下用量。",
} as const;
export type YtWayState = {
  way: YtWay;
  /** 今天、這個月用了幾點；今天最多幾點。 */
  today: number;
  dayCap: number;
  month: number;
  /** 正在休息：到什麼時候、為什麼。 */
  restUntil: string;
  why: string;
  /** 缺什麼（金鑰、帳號名稱）。空白＝可以用。 */
  missing: string;
};
export type YtTry = { id: string; video: string; title: string; way: string; ok: boolean; note: string; seconds: number; bytes: number; at: string };
/** 「先把聲音拿好」做到哪裡：課程用到的 YouTube 影片，一支一支先存成聲音檔。 */
export type YtPull = {
  /** 已經有聲音的、一共要拿的（課程用到的 YouTube 影片，回收桶不算）。 */
  have: number;
  all: number;
  /** 正在拿哪一支、做到哪一步。 */
  now: { title: string; stage: string } | null;
  /** 今天還能拿幾支；null＝「先拿好」關著，不用說。 */
  left: number | null;
  /** 照現在的點數，一天大約拿幾支、還要幾天；0＝算不出來。 */
  perDay: number;
  days: number;
  /** 現在為什麼沒有在拿；空白＝正常。 */
  held: string;
  /** 剛剛沒拿到、時間到會自己再試的；試滿了、要人看的。 */
  later: number;
  bad: number;
  /** 太短、先暫停的幾支（有人按「優先轉」才拿）；短於幾分鐘算太短。 */
  paused: number;
  min: number;
};
export type YtBad = { video: string; title: string; path: string; note: string; tries: number; at: string };
export type YtBoard = {
  pull: YtPull;
  bad: YtBad[];
  ways: YtWayState[];
  tries: YtTry[];
  /** 存著的聲音檔：幾支、多大（永遠不刪）；allBytes＝照平均大小估，全部拿完一共多大。 */
  kept: { n: number; bytes: number; allBytes: number; /** 壓小的（Opus）：幾支、多大。 */ small: number; smallBytes: number };
};
/** 看得到逐字稿、幫忙改稿的人（後台「逐字稿設定」）。 */
export type SpeechReader = { id: string; name: string; avatar: string | null; sub: string };
