/** 引導頁開始跑：每一款佈景的進入點（boot.ts、boot-xmas.ts）都叫這一支。 */
import { inAppNow } from "../../../../packages/server-shared/src/in-app-ua.ts";
// 規矩例外：跳出內建瀏覽器的做法和繳作業共用同一份。
import { openInSystemBrowser } from "../../../../packages/ui/src/lib/open-system-browser.ts";
import { light } from "../../../../packages/kit/src/theme/tokens.ts";
import { type GuideSkin, mountGuide } from "./guide.ts";
import { ENTER } from "./words.ts";

export function start(skin?: GuideSkin): void {
  const root = document.getElementById("root")!;
  try {
    mountGuide(root, skin ? { skin } : {});
  } catch (e) {
    // 花園畫不出來（非常舊的瀏覽器）：至少留一顆按鈕，不可以整頁空白。
    console.error(e);
    const info = inAppNow();
    root.innerHTML = `<button type="button" style="margin:auto;width:80%;max-width:420px;height:80px;border:0;border-radius:22px;background:${light.accent};color:#fff;font-size:28px;font-weight:800">${ENTER}</button>`;
    root.querySelector("button")!.addEventListener("click", () => info && openInSystemBrowser(info));
  }
}
