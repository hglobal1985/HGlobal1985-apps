/** 按分頁列的某一顆。上面疊了別的頁就先收掉；已經在那一頁再按一次＝捲回最上面。 */
import { router } from "expo-router";
import { attempt, onward, toBase } from "@kit/layers";
import { createStore } from "@kit/store";
import { TABS, type TabKey } from "@shared/routes.ts";
import { tabNow } from "./slots.ts";
import { renewBy } from "./watch";

/** 再按一次目前的分頁：加一。那一頁用 useAgain() 收到，自己決定捲到最上面還是重新推薦。 */
export const again = createStore<{ tab: TabKey; n: number }>({ tab: "home", n: 0 });

export function toTab(key: TabKey, here: string): void {
  const { path } = TABS.find((t) => t.key === key)!;
  attempt(() => {
    if (here === path) return again.set((a) => ({ tab: key, n: a.n + 1 }));
    // 網站有新版：趁換分頁換成新的。短影音只有佈景換新時才換，平常要一按就有畫面（存好的那一頁不可以在這時候丟掉）。
    if (renewBy(path, key === "reels")) return;
    const was = tabNow.get();
    // 先收掉疊在分頁上面的頁，再切分頁：這樣按「上一頁」會回到剛剛看的那個分頁，不會直接離開網站。
    toBase((backed) => {
      if (backed && was === key) return;
      onward();
      router.navigate(path as never);
    });
  });
}
