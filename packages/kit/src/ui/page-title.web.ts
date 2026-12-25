/** 瀏覽器分頁上的標題（Screen 會自己設；自己畫整頁的才要叫）。被蓋住的頁不會搶：換回來時自動再設一次。 */
import { useEffect } from "react";
import { tabTitle } from "../../../shared/src/tab-title.ts";

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = tabTitle(title);
  }, [title]);
}
