/** 已經在這個分頁、又按了一次分頁列：useAgain("home", () => box.current?.scrollTo({ y: 0, animated: true }))。 */
import { useEffect, useRef } from "react";
import type { TabKey } from "@shared/routes.ts";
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
