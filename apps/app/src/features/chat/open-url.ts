import { go } from "@kit/layers";
import { fullUrl } from "@kit/ui";

/** 按訊息裡的網址：自己網站的直接在 App 裡打開（按返回會停在原本那一則），別的網站另外開。 */
export function openUrl(url: string): void {
  const home = fullUrl("/");
  go(/^https:\/\/learn\.hglobal1985\.com\//.test(url) ? url.replace(/^https:\/\/[^/]+/, "") : url.startsWith(home) ? url.slice(home.length - 1) : url);
}
