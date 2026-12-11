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
