/**
 * 封面和播放器，誰看得到：影片真的動了，封面才退開、播放器才露出來；換片、重來就先蓋回去。
 * 為什麼連播放器自己都要遮：iPhone 剛換過去的 YouTube 外框會跑到最上面半秒，黑黑一塊（view/css.ts 的疊放順序）。
 */
import { $, cls } from "../dom.ts";
import type { Player } from "./types.ts";

type Pages = { at(): number; page(i: number): HTMLElement | null | undefined };
type Players = { now(): Player | null; each(f: (p: Player) => void): void };

export function curtain(pages: Pages, players: () => Players) {
  const poster = (i: number, off: boolean) => cls($(".ps", pages.page(i) ?? undefined), "off", off);
  return {
    /** 畫面上這一支動了。 */
    open(p: Player) {
      poster(pages.at(), true);
      cls(p.box, "on", true);
    },
    /** 這個播放器還沒有新的畫面。 */
    shut(p: Player) {
      cls(p.box, "on", false);
      if (p === players().now()) poster(pages.at(), false);
    },
    /** 滑好了：前後幾頁的封面都放回去，下次回來才不會先看到停住的畫面。 */
    rested() {
      const now = players().now();
      for (let i = pages.at() - 1; i <= pages.at() + 2; i++) if (i !== pages.at()) poster(i, false);
      players().each((p) => p !== now && cls(p.box, "on", false));
    },
  };
}
