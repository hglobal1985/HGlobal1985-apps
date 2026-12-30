/** 按了「這樣解決」的按鈕：帶他過去（做完會回到這一頁），或在這一頁就解決。跳出來的說明（blocked-sheet）和整頁打不開（error-view）共用。 */
import { refreshAll } from "../data/query.ts";
import { go } from "../layers/go.ts";
import { herePath } from "../session/old";
import { setViewAs } from "../session/session.ts";
import type { Stuck } from "./blocked.ts";
import { flashText } from "./flash.ts";

export function takeWay({ act }: Stuck): void {
  if (act.do === "self") return setViewAs(null);
  if (act.do === "reload") return void refreshAll().then(() => flashText("已經是最新的了"));
  if (act.href) go(act.back ? `${act.href}?back=${encodeURIComponent(herePath())}` : act.href);
}
