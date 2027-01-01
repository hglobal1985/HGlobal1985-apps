/**
 * 風景款的登入頁（佈景第⑱樣）：會員中心自己的網頁（第三方帳號登入、第一次填資料、請再試一次）。後面是大門那一張風景，上面飄著小東西。
 * 那邊不准在標籤裡直接寫樣式，全部寫在 css。三家登入按鈕的顏色和標誌照各家規定，不動。
 */
import type { SkinColors } from "../palette.ts";
import type { Door } from "../door.ts";
import { MOVES } from "./moves.ts";
import { artFar, luck, type Scenic } from "./spec.ts";

const N = 12;
export function scenicDoor(x: Scenic, c: SkinColors): Door {
  const { way, size, use } = x.air;
  const kinds = use ?? x.bits.map((_, i) => i);
  const spots = Array.from({ length: N }, (_, i) => {
    const s = Math.round(size[0] + luck(i) * (size[1] - size[0]));
    const secs = (way === "glow" ? 7 : 14) + luck(i, 78.233) * 8;
    return `.vf>:nth-child(${i + 1}){left:${((i * 0.618) % 1) * 100}%;top:${way === "glow" ? Math.round(luck(i, 51.7) * 90) : 0}${way === "glow" ? "%" : ""};width:${s}px;height:${s}px;animation-duration:${secs.toFixed(1)}s;animation-delay:${(-luck(i, 39.425) * secs).toFixed(1)}s}`;
  }).join("");
  return {
    html: `<div class="vb" aria-hidden="true"></div><div class="vf" aria-hidden="true">${Array.from({ length: N }, (_, i) => `<b data-x="v${way}${i % 2}">${x.bits[kinds[i % kinds.length]!]!.replace(/ style="[^"]*"/g, "")}</b>`).join("")}</div>`,
    css: `:root{color-scheme:light;--bg:${c.light.background};--card:${c.light.surface};--soft:${c.light.surfaceMuted};--line:${c.light.border};--text:${c.light.text};--dim:${c.light.textMuted};--main:${c.plain.main};--link:${c.light.accentText};--red:${c.light.danger}}
html{background:${x.ground}}body{background:none;min-height:100vh}
.vb{position:fixed;inset:0;z-index:0;background:${x.ground} url("${artFar(x, "gate")}") 50% 0/cover no-repeat}
@media(min-aspect-ratio:1/1){.vb{background-image:url("${artFar(x, "gate-wide")}")}}
main{position:relative;z-index:1;box-sizing:border-box;margin-top:max(7vh,24px);margin-bottom:40px;padding:26px 20px;border-radius:26px;background:${c.light.surface}F2;box-shadow:0 12px 44px #0005}
@media(max-width:560px){main{margin-left:12px;margin-right:12px;width:auto}}
.vf{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.vf>b{position:absolute;display:block}.vf svg{display:block;width:100%;height:100%;overflow:visible}
${MOVES}${spots}`,
  };
}
