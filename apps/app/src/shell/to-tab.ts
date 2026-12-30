/** 按分頁列的某一顆。上面疊了別的頁就先收掉；已經在那一頁再按一次＝捲回最上面。 */
import { router } from "expo-router";
import { attempt, onward, reopen, type Spot, spotNow, toBase } from "@kit/layers";
import { createStore, tabKv } from "@kit/store";
import { TABS, type TabKey } from "@shared/routes.ts";
import { tabNow } from "./slots.ts";
import { renewBy } from "./watch";

/** 再按一次目前的分頁：加一。那一頁用 useAgain() 收到，自己決定捲到最上面還是重新推薦。 */
export const again = createStore<{ tab: TabKey; n: number }>({ tab: "home", n: 0 });

/** 找課最後停在哪一頁（杜杜龍 2026-12-30：切到別頁再回來，要回到同一頁、同一個位置）。記在這個瀏覽器分頁，網站換新版整頁重新載入也還在。 */
const LEFT = "hg_find_left";
function leftFind(): Spot | null {
  try {
    const s = JSON.parse(tabKv.get(LEFT) ?? "null") as Spot | null;
    return typeof s?.href === "string" && s.href.startsWith("/") ? s : null;
  } catch {
    return null;
  }
}

export function toTab(key: TabKey, here: string): void {
  const { path } = TABS.find((t) => t.key === key)!;
  attempt(() => {
    if (here === path) return again.set((a) => ({ tab: key, n: a.n + 1 }));
    const was = tabNow.get();
    if (was === "find" && key !== "find") tabKv.set(LEFT, JSON.stringify(spotNow()));
    // 網站有新版：趁換分頁換成新的。短影音只有佈景換新時才換，平常要一按就有畫面（存好的那一頁不可以在這時候丟掉）。
    if (renewBy(path, key === "reels")) return;
    // 先收掉疊在分頁上面的頁，再切分頁：這樣按「上一頁」會回到剛剛看的那個分頁，不會直接離開網站。
    toBase((backed) => {
      if (backed && was === key) return;
      onward();
      const left = key === "find" && was !== "find" ? leftFind() : null;
      if (!left || left.href === path) return router.navigate(path as never);
      // 找課自己的一頁（某一區的全部、打開的一格）直接換過去；裡面的課程、中心疊在找課上面，按返回才會先回到找課。
      if (left.href.startsWith(`${path}?`)) return reopen(left, (href) => router.navigate(href as never));
      router.navigate(path as never);
      reopen(left, (href) => router.push(href as never), path);
    });
  });
}
