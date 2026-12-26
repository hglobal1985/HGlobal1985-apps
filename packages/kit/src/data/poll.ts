/** 定時做一件事（例如更新未讀數）：至少隔 15 秒；離開這一頁、切到別的 App、螢幕關掉就停，回來時補做一次。 */
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

const MIN = 15_000;

/** on＝現在要不要；every＝毫秒，少於 15 秒一律當 15 秒。 */
export function usePoll(fn: () => void, on = true, every = 30_000): void {
  const looking = useIsFocused();
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  }, [fn]);
  useEffect(() => {
    if (!on || !looking) return;
    const gap = Math.max(MIN, every);
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      last = Date.now();
      latest.current();
      plan();
    };
    const plan = () => {
      clearTimeout(timer);
      if (AppState.currentState === "active") timer = setTimeout(run, Math.max(0, last + gap - Date.now()));
    };
    plan();
    const sub = AppState.addEventListener("change", (s) => (s === "active" ? plan() : clearTimeout(timer)));
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [on, looking, every]);
}
