/** 舞台按了要用到 App 的東西時：換頁、登入、分享；要開面板的交給 open。 */
import { go, layers } from "@kit/layers";
import { titleOf } from "../../../stage/view/text.ts";
import { shareReel } from "@/features/social/share.ts";
import { goOn } from "@/shell/go-on.ts";
import { toTab } from "@/shell/to-tab.ts";
import { TABS } from "@shared/routes.ts";
import type { StageAction } from "@shared/stage.ts";
import type { Panel } from "./panels.tsx";

/** sec＝現在看到第幾秒（分享卡的圖用那一格）。 */
export function act(a: StageAction, sec: () => number, open: (p: Panel) => void): void {
  if (a.type === "open") {
    const tab = TABS.find((t) => t.path === a.href);
    if (tab) return toTab(tab.key, "/");
    if (a.href.includes("at=")) goOn.mark();
    return go(a.href);
  }
  if (a.type === "login") return go("/gate?back=/");
  if (a.type === "tab") return;
  if (a.type === "share") return void shareReel(a.reel, titleOf(a.reel), sec());
  // 和按返回一樣：寫到一半會先問。
  if (a.type === "shut") return layers.top()?.close();
  open({ type: a.type, reel: a.reel });
}
