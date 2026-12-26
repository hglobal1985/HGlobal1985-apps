/**
 * 內建瀏覽器專用的首頁（LINE、Facebook…）：伺服器只送這支小程式，不載入 App，也不載入網址後面的內容。
 * 規則正本：docs/rules/member-central.md「花園大門引導頁」。
 */
import { inAppNow } from "../../../../packages/server-shared/src/in-app-ua.ts";
// 規矩例外：跳出內建瀏覽器的做法和繳作業共用同一份。
import { openInSystemBrowser } from "../../../../packages/ui/src/lib/open-system-browser.ts";
import { mountGuide } from "./guide.ts";
import { ENTER } from "./words.ts";

const root = document.getElementById("root")!;
try {
  mountGuide(root);
} catch (e) {
  // 花園畫不出來（非常舊的瀏覽器）：至少留一顆按鈕，不可以整頁空白。
  console.error(e);
  const info = inAppNow();
  root.innerHTML = `<button type="button" style="margin:auto;width:80%;max-width:420px;height:80px;border:0;border-radius:22px;background:#0C603C;color:#fff;font-size:28px;font-weight:800">${ENTER}</button>`;
  root.querySelector("button")!.addEventListener("click", () => info && openInSystemBrowser(info));
}
