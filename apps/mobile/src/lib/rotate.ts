import { useSyncExternalStore } from "react";

/**
 * 多個職稱自動輪播（杜杜龍 2026-12-10）：前台顯示職稱的地方（課程列表、清單、縮圖、人物清單…），
 * 一個人有多個職稱時一律 1 秒換一個。全站共用同一個計時器，所有畫面同步切換；沒有人在看就停掉計時器。
 */
export const TITLE_ROTATE_MS = 1000;

/** 人名比對用的鍵（和後端 `nameKey` 同一套：去掉所有空白、轉小寫）：統計人數、人物頁篩選都用它，同一個人不會因空白或大小寫被算成兩位。 */
export const personKey = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, "").toLowerCase();

/** 把「A、B，C」這種多職稱文字拆成一個一個（去掉重複與空白）。 */
export const splitTitles = (s: string | null | undefined): string[] => [...new Set((s ?? "").split(/[、,，]+/).map((x) => x.trim()).filter(Boolean))];

let tick = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const subs = new Set<() => void>();
function subscribe(cb: () => void) {
  subs.add(cb);
  if (!timer)
    timer = setInterval(() => {
      tick++;
      subs.forEach((f) => f());
    }, TITLE_ROTATE_MS);
  return () => {
    subs.delete(cb);
    if (!subs.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
const noop = () => () => undefined;

/** 回傳目前要顯示的那一個；只有一個（或沒有）就不啟動計時器。 */
export function useRotating(list: string[]): string {
  const many = list.length > 1;
  const t = useSyncExternalStore(many ? subscribe : noop, () => (many ? tick : 0), () => 0);
  return list.length ? list[t % list.length]! : "";
}

/** 每秒加一的共用節拍（杜杜龍 2026-12-17：資訊卡職稱「一列放不下就隨機輪播」用）；active＝false 不啟動計時器、固定回 0。 */
export function useRotateTick(active: boolean): number {
  return useSyncExternalStore(active ? subscribe : noop, () => (active ? tick : 0), () => 0);
}

/**
 * 一列放得下幾個完整職稱就放幾個，其餘用輪播（杜杜龍 2026-12-17）：全部放得下＝照原順序全列、不輪播；
 * 放不下＝每一拍隨機排一次，依序把「整個放得下」的職稱放進這一列（至少放一個）。fits(文字)＝這段文字一列放不放得下。
 */
export function pickTitleLine(list: string[], t: number, fits: (text: string) => boolean): string {
  const all = list.join("、");
  if (list.length <= 1 || fits(all)) return all;
  // 依節拍決定的亂數（同一拍重畫結果不變，不會閃）。
  const rnd = (i: number) => {
    let h = (t + 1) * 2654435761 + i * 40503;
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
  const order = list.map((x, i) => ({ x, r: rnd(i) })).sort((a, b) => a.r - b.r).map((o) => o.x);
  let line = order[0]!;
  for (const x of order.slice(1)) if (fits(`${line}、${x}`)) line = `${line}、${x}`;
  return line;
}
