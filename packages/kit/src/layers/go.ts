/**
 * 換到別的頁面。畫面上的按鈕用 `<Press href>` 就好；要在程式裡換頁才用這裡的 `go()`。
 * 為什麼不直接用 router.push：那一頁的程式可能還沒下載，先等一下下（最多 0.12 秒）再換，才不會閃一下空白。
 */
import { router } from "expo-router";
import { onSite } from "../data/path.ts";
import { warm } from "../data/query.ts";
import { isWeb } from "../theme/device";
import { attempt } from "./leave.ts";
import { openApp } from "./outside";

type Pages = {
  /** 下載那一頁的程式；已經有了就回 null。 */
  load: (path: string) => Promise<unknown> | null;
  /** 那一頁一打開就要的資料（packages/shared/src/first）。 */
  first: (path: string, search: string) => readonly string[];
  /** 舊網址換成新的（通知裡存的、別人貼的）；不用換回 null（packages/shared/src/routes.ts）。 */
  moved: (path: string, search: string) => string | null;
  /** 網站有新版時，趁換頁整頁重新打開；回 true＝交給它了。 */
  renew: (href: string) => boolean;
};
/** 由 App 外框接上（apps/app/src/shell/routes.ts）。 */
const pages: Pages = { load: () => null, first: () => [], moved: () => null, renew: () => false };
export const wirePages = (p: Partial<Pages>): void => void Object.assign(pages, p);

const split = (href: string): [path: string, search: string] => {
  const [path = "/", search = ""] = href.split("#")[0]!.split("?");
  return [path, search ? `?${search}` : ""];
};
/** 隱私權政策、客服與說明由另一支小程式回答（apps/legal），App 裡沒有這兩頁，所以也當成外面的網頁打開。 */
export const isOutside = (href: string): boolean => /^(https?:|mailto:|tel:|\/(privacy|support)(\/|$))/.test(href);
/** 手指一碰到就先下載那一頁的程式。 */
export function warmPage(href: string): Promise<unknown> | null {
  return isOutside(href) ? null : pages.load(split(href)[0]);
}
/** 那一頁一打開就要的資料也先抓。 */
export function warmData(href: string): Promise<unknown> {
  return Promise.all(isOutside(href) ? [] : pages.first(...split(href)).map(warm));
}

/** push 往裡走（預設）；replace 換掉目前這一頁；back 退回疊在下面的那一頁，下面沒有它就直接換成它。 */
export type GoHow = "push" | "replace" | "back";
const last = { href: "", at: 0 };
export function go(where: string, how: GoHow = "push"): void {
  const to = onSite(where);
  if (isOutside(to)) return openOutside(to);
  const href = pages.moved(...split(to)) ?? to;
  // 連點兩下只算一次，不然同一頁會疊兩層。
  if (href === last.href && Date.now() - last.at < 600) return;
  Object.assign(last, { href, at: Date.now() });
  attempt(() => {
    if (how === "push" && pages.renew(href)) return;
    const act = () => (how === "push" ? router.push(href as never) : how === "back" ? router.dismissTo(href as never) : router.replace(href as never));
    const loading = warmPage(href);
    warmData(href);
    if (!loading) return act();
    let gone = false;
    const once = () => {
      if (gone) return;
      gone = true;
      act();
    };
    setTimeout(once, 120);
    loading.then(once, once);
  });
}
/** 別的網站、電話、信箱：網頁開新分頁，手機 App 交給手機。 */
export function openOutside(url: string): void {
  if (isWeb && /^(https?:|\/)/.test(url)) globalThis.open(url, "_blank", "noopener");
  else openApp(url);
}
