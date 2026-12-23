import { inAppOf } from "../../../../../packages/server-shared/src/in-app-ua.ts";
import { openInSystemBrowser } from "../../../../../packages/ui/src/lib/open-system-browser.ts";
import { mountGuide } from "./guide.ts";

/** 單獨一頁的引導頁（LINE 等 App 裡打開網址時，伺服器只送這支小程式；部署時由 apps/launch/scripts/embed-static.mjs 打包）。 */
const root = document.getElementById("root")!;
try {
  mountGuide(root);
} catch (e) {
  // 花園畫不出來（非常舊的瀏覽器）：至少留一顆按鈕，不可以整頁空白。
  console.error(e);
  const info = inAppOf(navigator.userAgent);
  root.innerHTML = '<button type="button" style="margin:auto;width:80%;max-width:420px;height:80px;border:0;border-radius:22px;background:#0C603C;color:#fff;font-size:28px;font-weight:800">走進校園</button>';
  root.querySelector("button")!.addEventListener("click", () => info && openInSystemBrowser(info));
}
