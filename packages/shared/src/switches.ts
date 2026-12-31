/** 後台「開關和數字」：功能開關，和還沒有自己一頁的全站數字。前後端共用（畫面、檢查、修改紀錄寫的那一句）。 */
import { downloadLabel, downloadRule } from "./gate-download.ts";
import { FLAG_KEYS, type FlagKey, type FlagMode, type FlagSet } from "./flags.ts";
import type { ScreenRules } from "./settings/admin.ts";
import type { DownloadRules } from "./settings/studio.ts";
import type { LearnRules } from "./settings/watch.ts";

export type SwitchDoc = { flags: FlagSet; learn: LearnRules; downloads: DownloadRules; screen: ScreenRules };
export type SwitchVer = Record<keyof SwitchDoc, number>;
export const FLAG_MODES: { key: FlagMode; label: string }[] = [
  { key: "off", label: "關著" },
  { key: "me", label: "只有我" },
  { key: "all", label: "全部的人" },
];
/** 每一個功能開關叫什麼、做什麼；mine＝本來就只有超級管理員看得到的，只分開和關。 */
export const FLAG_SAY: Record<FlagKey, { label: string; desc: string; mine?: boolean }> = {
  noPrice: { label: "手機 App 裡不寫金額", desc: "上架 App Store 要用的：蘋果規定線上課程收費要用蘋果自己的付款，所以 App 裡先不出現任何金額。只影響手機 App，網站照舊寫「原價」。" },
  say: { label: "短影音比例：說一句話就能改", desc: "「四種身分看得到什麼」裡面那一條。關掉整條會消失，自己動手調整不受影響。", mine: true },
};
/** 一個數字：名稱、白話說明、範圍；per＝畫面上的 1 等於存的多少（下載流量用 GB 調、用 MB 存）。 */
export type NumRow = { label: string; hint: string; unit: string; min: number; max: number; step?: number; per?: number; /** 0 要寫成什麼。 */ zero?: string };
type Part = Exclude<keyof SwitchDoc, "flags">;
/** 檔案預設給誰下載：這一格是選單，不是數字。 */
export const DOWNLOAD_WHO = "檔案預設給誰下載";
/** 有登記在這裡的才會出現在畫面上。 */
export const NUM_ROWS: { [P in Part]: { title: string; rows: Partial<Record<keyof SwitchDoc[P], NumRow>> } } = {
  screen: {
    title: "畫面大小",
    rows: { desk: { label: "電腦網頁版的字", hint: "100% 是手機的大小。按鈕和間距會跟著長大一點。只影響用滑鼠的電腦；手機、平板不變。會員在「顯示設定」自己調的，會照這個大小再加減。改完重新整理就看得到。", unit: "%", min: 100, max: 160, step: 5 } },
  },
  learn: {
    title: "學習進度",
    rows: {
      startPct: { label: "看到幾成，算開始學", hint: "超過就會出現在他的「學習中」。", unit: "%", min: 1, max: 50 },
      donePct: { label: "看到幾成，算看完", hint: "超過、或播到結尾，就自動打勾。一定要比上面那個大。", unit: "%", min: 50, max: 100 },
      everySec: { label: "隔幾秒記一次進度", hint: "越短，換一支手機接著看的位置越準；太短會多用一點雲端的量。", unit: " 秒", min: 30, max: 300, step: 10 },
    },
  },
  downloads: {
    title: "下載檔案",
    rows: {
      dailyCount: { label: "每人一天可以下載幾次", hint: "超級管理員和總部秘書不受限制。", unit: " 次", min: 0, max: 1000, step: 5, zero: "不限次數" },
      dailyMb: { label: "每人一天可以下載多少", hint: "加起來超過就請他明天再下載。", unit: " GB", min: 0, max: 900, per: 1024, zero: "不限大小" },
      ticketSec: { label: "下載連結幾秒內有效", hint: "按「下載」時才給的一次性連結，過了就要重按一次，傳給別人也打不開。", unit: " 秒", min: 30, max: 3600, step: 30 },
    },
  },
};
export const sayNum = (r: NumRow, stored: number): string => {
  const n = Math.round((stored / (r.per ?? 1)) * 10) / 10;
  return !n && r.zero ? r.zero : `${n}${r.unit}`;
};
/** 還不能發布的原因；可以就是空字串。 */
export const badSwitches = (d: SwitchDoc): string => (d.learn.startPct >= d.learn.donePct ? "「算開始學」要比「算看完」小" : "");
const modeLabel = (d: SwitchDoc, k: FlagKey): string => (FLAG_SAY[k].mine ? (d.flags[k] === "off" ? "關著" : "開著") : FLAG_MODES.find((m) => m.key === d.flags[k])!.label);
/** 這次改了什麼，一句話。ranks＝獎銜階梯，用來寫「白金以上」。 */
export function saySwitches(was: SwitchDoc, now: SwitchDoc, ranks: readonly { code: string; name: string }[] = []): string {
  const flags = FLAG_KEYS.filter((k) => modeLabel(was, k) !== modeLabel(now, k)).map((k) => `${FLAG_SAY[k].label}：${modeLabel(now, k)}`);
  const nums = (Object.keys(NUM_ROWS) as Part[]).flatMap((p) =>
    (Object.entries(NUM_ROWS[p].rows) as [string, NumRow][]).flatMap(([k, r]) => {
      const [a, b] = [was[p], now[p]].map((x) => sayNum(r, (x as Record<string, number>)[k]!));
      return a === b ? [] : [`${r.label}：${a} → ${b}`];
    }),
  );
  const who = (d: SwitchDoc) => downloadLabel(downloadRule("", d.downloads.who, ranks.map((r) => ({ ...r, level: 0 }))));
  const files = was.downloads.who === now.downloads.who ? [] : [`${DOWNLOAD_WHO}：${who(was)} → ${who(now)}`];
  return [...flags, ...files, ...nums].join("、");
}
