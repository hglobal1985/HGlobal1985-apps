import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * 全站「同一時間只播一個讀取動畫」（杜杜龍 2026-12-09：不應該兩種動畫同時出現）。
 * - 整頁／整區的灌溉小樹苗（LoadingSapling，非 compact）：同時有好幾個在畫面上時，只顯示「最後出現的那一個」
 *   （例如課程頁外層在讀取、裡面的「人物」分頁也在讀取 → 只留一個）；它消失後，下一個自動接手，不會整片空白。
 * - 區塊用的小瓢蟲（LoadingLadybug 預設大小）：有小樹苗在播就不顯示；同時有好幾個小瓢蟲也只顯示最後一個。
 * - 按鈕、播放鈕裡的小瓢蟲（有指定 size）是「按下去正在處理」的回饋，不受這個限制。
 * 每個動畫元件都透過 useLoadingSolo 判斷要不要畫，不用在各頁面自己判斷。
 */
type Kind = "sapling" | "ladybug";
let seq = 0;
const live: { id: number; kind: Kind }[] = [];
const subs = new Set<() => void>();
let snapshot = "";
function emit() {
  const s = live.filter((x) => x.kind === "sapling");
  const l = live.filter((x) => x.kind === "ladybug");
  snapshot = `${s.length ? s[s.length - 1]!.id : 0}:${s.length ? 0 : l.length ? l[l.length - 1]!.id : 0}`;
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => { subs.delete(f); };
}
const get = () => snapshot;

/** 回傳 true＝這個動畫要畫出來；false＝畫面上已有別的讀取動畫，這個先不顯示。enabled=false 時一律顯示、不參與排隊。 */
export function useLoadingSolo(kind: Kind, enabled = true): boolean {
  const [id] = useState(() => ++seq);
  useEffect(() => {
    if (!enabled) return;
    live.push({ id, kind });
    emit();
    return () => {
      const i = live.findIndex((x) => x.id === id);
      if (i >= 0) live.splice(i, 1);
      emit();
    };
  }, [id, kind, enabled]);
  const snap = useSyncExternalStore(subscribe, get, get);
  if (!enabled) return true;
  const [sap, lady] = snap.split(":").map(Number);
  return kind === "sapling" ? sap === id : lady === id;
}
