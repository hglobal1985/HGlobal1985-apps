/** 手機最上面那一條和主選單同一個顏色（杜杜龍 2026-12-27：以後每一款都要一致）。新加的一款不用另外做，這裡會自己檢查到。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dark, light } from "../../kit/src/theme/tokens.ts";
import { SKIN_LIST } from "../../shared/src/festival.ts";
import { COLORS } from "../colors.ts";
import { DOWN_CSS } from "../down.ts";
import { STAGE_SKINS } from "../stage.ts";
import { stripCss, stripMeta, stripOf } from "../strip.ts";

test("每一款、淺色深色：就是主選單的顏色；先畫的網頁、升級中那一頁都有接上", () => {
  assert.deepEqual(stripOf("classic"), { light: light.navBar, dark: dark.navBar });
  for (const { id } of SKIN_LIST) {
    const s = stripOf(id);
    if (id === "classic") continue;
    assert.deepEqual(s, { light: COLORS[id].light.navBar, dark: COLORS[id].dark.navBar }, id);
    assert.ok(STAGE_SKINS[id]!.css.endsWith(stripCss(id)), `${id} 先畫的網頁沒有接上`);
    for (const c of [s.light, s.dark]) assert.ok(DOWN_CSS.split("\n").find((x) => x.includes(`[data-skin="${id}"]{--strip`))?.includes(`--strip:${c}`), `${id} 升級中那一頁沒有接上`);
  }
});
test("沒有開頭小程式的網頁：深色的寫在前面，瀏覽器拿第一個合的", () => {
  const m = stripMeta("classic");
  assert.ok(m.indexOf("prefers-color-scheme:dark") < m.lastIndexOf("<meta") && m.endsWith(`content="${light.navBar}">`));
});
