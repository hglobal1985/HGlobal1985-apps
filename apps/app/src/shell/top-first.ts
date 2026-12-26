/**
 * 從別的分頁第一次按過來：先畫看得到的那半頁，下面的等這一格出來再補，換頁才快。
 *   const all = useTopFirst(!wide);   {all ? <下面那幾塊 /> : null}
 * 直接打開這一頁的（伺服器先畫的那一層還蓋著）照樣整頁一起畫：那一層拿掉時下面不可以是空的。
 */
import { startTransition, useEffect, useState } from "react";
import { covered } from "./hand-over";

export function useTopFirst(on: boolean): boolean {
  const [all, setAll] = useState(() => !on || covered());
  useEffect(() => {
    if (all) return;
    const t = setTimeout(() => startTransition(() => setAll(true)), 50);
    return () => clearTimeout(t);
  }, [all]);
  return all;
}
