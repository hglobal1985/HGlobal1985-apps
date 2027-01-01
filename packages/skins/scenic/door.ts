/**
 * 風景款的登入頁（佈景第⑱樣）：會員中心自己的網頁（第三方帳號登入、第一次填資料、請再試一次）。後面是大門那一張風景，上面飄著小東西；登入的白卡片靠下面，風景才看得到，內容長的時候往上長。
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
    html: `<div class="va" aria-hidden="true"><div class="vb"></div></div><div class="vf" aria-hidden="true">${Array.from({ length: N }, (_, i) => `<b data-x="v${way}${i % 2}">${x.bits[kinds[i % kinds.length]!]!.replace(/ style="[^"]*"/g, "")}</b>`).join("")}</div>`,
    css: `:root{color-scheme:light;--bg:${c.light.background};--card:${c.light.surface};--soft:${c.light.surfaceMuted};--line:${c.light.border};--text:${c.light.text};--dim:${c.light.textMuted};--main:${c.plain.main};--link:${c.light.accentText};--red:${c.light.danger}}
html,.va{background:${x.ground}}body{background:none;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column}
.va{position:fixed;inset:0;z-index:0}.vb{position:absolute;inset:0 0 max(0px,min(300px,100vh - 300px));background:url("${artFar(x, "gate")}") 50% 100%/cover no-repeat}
.vb:after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:70px;background:linear-gradient(${x.ground}00,${x.ground})}
@media(min-aspect-ratio:1/1){.vb{bottom:max(0px,min(190px,100vh - 560px));background-image:url("${artFar(x, "gate-wide")}")}}
main{position:relative;z-index:1;box-sizing:border-box;width:calc(100% - 24px);min-height:0;margin:max(7vh,24px) auto 0;padding:26px 20px;border-radius:26px;background:${c.light.surface}F2;box-shadow:0 12px 44px #0005}
main:not(.wide){margin-top:auto}body:after{content:"";flex:none;height:max(28px,env(safe-area-inset-bottom))}
.vf{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.vf>b{position:absolute;display:block}.vf svg{display:block;width:100%;height:100%;overflow:visible}
${MOVES}${spots}`,
  };
}
