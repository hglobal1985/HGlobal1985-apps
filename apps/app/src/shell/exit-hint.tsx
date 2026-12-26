/** 從主畫面打開的 App：停在最後一頁又按手機的返回鍵，先說「再按一次就離開」。 */
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { layers } from "@kit/layers";
import { watchExit } from "@kit/layers/exit";
import { flashText } from "@kit/ui";

const look = () => watchExit(() => flashText("再按一次就離開"));
export default function ExitHint() {
  const path = usePathname();
  // 換頁程式要過一下下才把新的一筆寫進瀏覽紀錄。
  useEffect(() => {
    const t = setTimeout(look, 120);
    return () => clearTimeout(t);
  }, [path]);
  useEffect(() => layers.subscribe(() => void setTimeout(look, 60)), []);
  return null;
}
