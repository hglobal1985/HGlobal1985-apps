/** 已經在這個分頁、又按了一次分頁列：useAgain("home", () => box.current?.scrollTo({ y: 0, animated: true }))。 */
import { useEffect, useRef } from "react";
import type { TabKey } from "@shared/routes.ts";
import { aways } from "./slots.ts";
import { again } from "./to-tab.ts";

export function useAgain(tab: TabKey, act: () => void): void {
  const latest = useRef(act);
  useEffect(() => {
    latest.current = act;
  }, [act]);
  useEffect(() => {
    let was = again.get();
    return again.subscribe(() => {
      const now = again.get();
      if (now.tab === tab && now.n !== was.n) latest.current();
      was = now;
    });
  }, [tab]);
}
/** 這一頁已經不是一開始的樣子（換了分類、有搜尋字、滑到第 2 支）＝true：分頁列那一顆右上角會多一個返回小箭頭，按了由 useAgain 回到一開始。 */
export function useAway(tab: TabKey, on: boolean): void {
  useEffect(() => {
    aways.set((a) => (!!a[tab] === on ? a : { ...a, [tab]: on }));
  }, [tab, on]);
}
