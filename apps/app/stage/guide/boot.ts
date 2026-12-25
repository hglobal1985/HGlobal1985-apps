/** 內建瀏覽器專用的首頁（LINE、Facebook…）：先放一顆一定按得到的按鈕，花園再慢慢長出來。 */
import { inAppNow } from "../../../../packages/server-shared/src/in-app-ua.ts";

const root = document.getElementById("root")!;
root.innerHTML = '<button type="button" style="margin:auto;width:80%;max-width:420px;height:80px;border:0;border-radius:22px;background:#0C603C;color:#fff;font-size:28px;font-weight:800">走進校園</button>';
root.querySelector("button")!.onclick = () => {
  const info = inAppNow();
  const u = new URL(location.href);
  if (info?.app === "LINE") u.searchParams.set("openExternalBrowser", "1");
  location.href = u.href;
};
