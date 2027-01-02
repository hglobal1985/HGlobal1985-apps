/** 網站健康、上線的版本（前後端共用的格式和純計算）。花費在 cost.ts、備份在 backup.ts。 */
import { addDays, twDay } from "./time.ts";

/** 燈號：綠、黃、紅；灰＝現在不知道。 */
export type Light = "ok" | "warn" | "bad" | "unknown";
export const worst = (list: readonly Light[]): Light => (["bad", "warn", "unknown", "ok"] as const).find((s) => list.includes(s)) ?? "ok";
/** 健康看板最上面那一排：每一件事一盞燈、一句話。 */
export type Check = { key: string; label: string; state: Light; text: string; /** 點了去哪一頁；沒有＝同一頁往下看。 */ link?: string };

/**
 * 會員真的感受到的速度：每量到一次，只把落在哪一格的次數加一，不存是誰。
 * 格子照倍數分（每格多 19%），最快 50 毫秒、最慢約 51 秒；要「一半的人幾秒」時從格子算回來。
 */
export const SPEED_KINDS = {
  first: "第一次來，看到短影音", again: "再打開，看到短影音", open: "打開其他頁，看到畫面", page: "按下去，換到新的一頁",
  play: "按下去，影片開始動", yt: "按下去，YouTube 影片開始動", back: "縮小以後回來，看到畫面",
} as const;
export type SpeedKind = keyof typeof SPEED_KINDS;
/** 打開網站的那三種。 */
export const OPENING: readonly SpeedKind[] = ["first", "again", "open"];
/** 目標幾秒以內（docs/new/09-速度.md 那一張表）、超過幾秒算慢。 */
export const SPEED_GOAL: Record<SpeedKind, readonly [good: number, slow: number]> = { first: [1, 2.5], again: [0.5, 1.5], open: [1.5, 3], page: [0.2, 0.6], play: [1.5, 3], yt: [2, 4], back: [0.5, 1.5] };
/** 不看快慢、只數發生幾次的。 */
export const MISHAPS = { offline: "用到一半沒有網路", saved: "畫面卡住，自動救回來" } as const;
export type MishapKind = keyof typeof MISHAPS;
export const isSpeed = (k: unknown): k is SpeedKind | MishapKind => typeof k === "string" && (Object.hasOwn(SPEED_KINDS, k) || Object.hasOwn(MISHAPS, k));
export type MishapLine = { kind: MishapKind; n: number; days: { day: string; n: number }[] };
/** 每天發生幾次 → 最近 n 天的一條。 */
export function mishapLine(kind: MishapKind, list: readonly { day: string; n: number }[], today: string, n = 14): MishapLine {
  const days = Array.from({ length: n }, (_, i) => addDays(today, i - n + 1)).map((day) => ({ day, n: list.filter((x) => x.day === day).reduce((a, x) => a + x.n, 0) }));
  return { kind, n: days.reduce((a, d) => a + d.n, 0), days };
}
export const speedBox = (ms: number): number => Math.min(40, Math.max(0, Math.round(4 * Math.log2(Math.max(ms, 50) / 50))));
export const boxMs = (b: number): number => Math.round(50 * 2 ** (b / 4));
/** 格子 → 有 p 這麼多比例的人比幾秒快（p=0.5＝一半的人）；沒有資料回 null。 */
export function speedAt(boxes: readonly { b: number; n: number }[], p: number): number | null {
  const all = boxes.reduce((a, x) => a + x.n, 0);
  if (!all) return null;
  let left = all * p;
  for (const x of [...boxes].sort((a, b) => a.b - b.b)) if ((left -= x.n) <= 0) return Math.round(boxMs(x.b) / 100) / 10;
  return null;
}
export type SpeedDay = { day: string; half: number | null; most: number | null; n: number };
export type SpeedLine = { kind: SpeedKind; /** 一半的人比這個快（秒）。 */ half: number | null; /** 九成的人比這個快。 */ most: number | null; n: number; state: Light; days: SpeedDay[] };
export const speedState = (kind: SpeedKind, sec: number | null): Light => (sec === null ? "unknown" : sec <= SPEED_GOAL[kind][0] ? "ok" : sec <= SPEED_GOAL[kind][1] ? "warn" : "bad");
/** 最近 n 天的格子 → 一條速度線。今天的人還太少（不到 20 次）就用最近三天的當「現在」。 */
export function speedLine(kind: SpeedKind, boxes: readonly { day: string; b: number; n: number }[], today: string, n = 14): SpeedLine {
  const of = (from: string) => boxes.filter((x) => x.day >= from);
  const count = (list: readonly { n: number }[]) => list.reduce((a, x) => a + x.n, 0);
  const now = count(of(today)) >= 20 ? of(today) : of(addDays(today, -2));
  const half = speedAt(now, 0.5);
  const days = Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1);
    const mine = boxes.filter((x) => x.day === day);
    return { day, half: speedAt(mine, 0.5), most: speedAt(mine, 0.9), n: count(mine) };
  });
  return { kind, half, most: speedAt(now, 0.9), n: count(now), state: speedState(kind, half), days };
}

/** 同一種錯誤合成一筆（最近七天）。 */
export type SiteError = {
  sig: string;
  /** 在哪裡出錯（畫面 /find、排程…）。 */
  src: string;
  message: string;
  /** 七天幾次、今天幾次。 */
  n: number;
  today: number;
  firstAt: string;
  lastAt: string;
  /** 哪一種手機、瀏覽器。 */
  device: string;
  /** 發生在誰身上（知道的話）。 */
  who: string;
  /** 給寫程式的人看的。 */
  detail: string;
  /** 標示處理過了；之後又發生就會再出現。 */
  done: boolean;
};
/** 瀏覽器自己說的那一長串 → 「iPhone・LINE」。 */
export function deviceText(ua: string): string {
  if (!ua) return "";
  const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "安卓手機" : "安卓平板") : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows 電腦" : "其他裝置";
  const app = /\bLine\//i.test(ua) ? "LINE" : /FBAN|FBAV/.test(ua) ? "Facebook" : /Instagram/.test(ua) ? "Instagram" : /EdgA?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "三星瀏覽器" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
  return app ? `${kind}・${app}` : kind;
}

/** 排程多久一次（kernel/cron.ts 的 Every）→ 中文。 */
export function everyText(every: string): string {
  const plain: Record<string, string> = { "1m": "每分鐘", "5m": "每 5 分鐘", "10m": "每 10 分鐘", "30m": "每 30 分鐘", "1h": "每小時" };
  if (plain[every]) return plain[every]!;
  const [kind, spec = ""] = every.split("@");
  const [day, clock] = spec.includes("-") ? (spec.split("-") as [string, string]) : ["", spec];
  const time = clock.split(":").map((x) => x.padStart(2, "0")).join(":");
  return kind === "daily" ? `每天 ${time}` : kind === "weekly" ? `每週${"日一二三四五六"[Number(day)]} ${time}` : `每月 ${Number(day)} 日 ${time}`;
}
/** 自動做的事（排程）。 */
export type CronState = { name: string; label: string; every: string; lastOk: string | null; ms: number; /** 上次做了什麼，或為什麼沒做成。 */ note: string; state: Light };
/** 排隊的工作：同一種合成一列。 */
export type JobState = { kind: string; label: string; wait: number; run: number; fail: number; note: string; since: string | null };
/** 一款 App 現在好不好。 */
export type AppState = { app: string; name: string; state: Light; text: string; ver: string; ms: number; /** 什麼時候問的。 */ at: string | null; /** 有自己一頁的，點了去那裡。 */ path?: string };

export type HealthPage = { at: string; checks: Check[]; speed: SpeedLine[]; mishaps: MishapLine[]; errors: SiteError[]; crons: CronState[]; jobs: JobState[]; apps: AppState[] };

/** 上線過的版本，新的在前面。 */
export type Release = {
  id: string;
  sha: string;
  /** 這一版改了什麼。 */
  note: string;
  at: string;
  /** 現在用的是這一版。 */
  live: boolean;
  /** 壞掉、已經換掉的原因；沒有＝空白。 */
  bad: string;
};
/** 預覽版（還沒上線，只有打開過 /preview 的手機看得到）。 */
export type PreviewInfo = { branch: string; note: string; changes: string[] };
export type VersionsPage = { list: Release[]; /** 能不能在這裡直接換回去（雲端的權杖設定好了沒有）。 */ can: boolean; preview: (PreviewInfo & { at: string }) | null };

/** 今天往前算 n 天的日期。 */
export const daysAgo = (n: number, now: number = Date.now()): string => addDays(twDay(now), -n);
