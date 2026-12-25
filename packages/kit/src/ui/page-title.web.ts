/** 瀏覽器分頁上的標題（Screen 會自己設；自己畫整頁的才要叫）。被蓋住的頁不會搶：換回來時自動再設一次。 */
import { useEffect } from "react";

const SITE = "寰宇行動大學";
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = !title || title === SITE ? SITE : `${title}｜${SITE}`;
  }, [title]);
}
