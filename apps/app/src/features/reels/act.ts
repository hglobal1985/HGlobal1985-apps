/** 舞台按了要用到 App 的東西時：換頁、登入、留言、分享、加到清單。 */
import { go } from "@kit/layers";
import { flashText } from "@kit/ui";
import { toTab } from "@/shell/to-tab.ts";
import { TABS } from "@shared/routes.ts";
import type { StageAction } from "@shared/stage.ts";

export function act(a: StageAction): void {
  if (a.type === "open") {
    const tab = TABS.find((t) => t.path === a.href);
    return tab ? toTab(tab.key, "/") : go(a.href);
  }
  if (a.type === "login") return go("/gate");
  if (a.type === "tab") return;
  // 留言、分享、清單、誰說讚、完整說明的面板：讚留言分享那一段做（features/social）。
  flashText("這個功能正在接上來");
}
