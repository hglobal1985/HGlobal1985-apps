/** 電腦鍵盤：空白鍵播放暫停、左右鍵快轉 10 秒、F 全螢幕。和短影音同一套按法（stage/run/keys.ts）。 */
import { useEffect } from "react";
import { wide } from "./look.ts";
import { player } from "./store.ts";
import { goWide, leaveWide } from "./wide.web.ts";

/** 正在打字、按鈕上按空白、開著面板時都不管。 */
const busy = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement;
  return e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented || t.isContentEditable || !!t.closest("input,textarea,select,[role=dialog],[role=slider]") || (e.key === " " && !!t.closest("button,a,[role=button]"));
};
/** on＝影片正大大地放在畫面上（不是縮在角落）。 */
export function useKeys(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      if (busy(e)) return;
      if (e.key === " ") player.toggle();
      else if (e.key === "ArrowLeft") player.skip(-10);
      else if (e.key === "ArrowRight") player.skip(10);
      else if (e.key === "f" || e.key === "F") wide.get() === "no" ? goWide("mine") : leaveWide();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [on]);
}
