/** 每一頁都在跑的量速度小程式（shell/always.tsx 載入），畫面上沒有東西。 */
import { usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { pageShown, watchSpeed } from "@/shell/speed";

export default function SpeedWatch() {
  const path = usePathname();
  const last = useRef(path);
  useEffect(watchSpeed, []);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    pageShown();
  }, [path]);
  return null;
}
