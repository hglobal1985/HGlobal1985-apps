/** 主選單有兩個樣子：手機在下面、電腦和平板橫式在左邊。每一款佈景兩個都要換（杜杜龍 2026-12-27）。 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { STAGE_SKINS } from "../../skins/stage.ts";
import { DESK_TEXT, fitOf, navFit, TABLET } from "../src/theme/fit.ts";
import { SKIN_LIST } from "../../shared/src/festival.ts";

test("每一款佈景：左邊那一整條選單也有自己的底色和字的顏色，伺服器先畫的也是", () => {
  for (const { id } of SKIN_LIST.filter((x) => x.id !== "classic")) {
    const own = readFileSync([id, "auto"].map((x) => join(import.meta.dirname, `../../skins/${x}/app/nav.tsx`)).find(existsSync)!, "utf8");
    // 三月到十一月的主選單是共用的工廠做的（packages/skins/scenic），看工廠那一份。
    const nav = /scenic\/app\/make/.test(own) ? readFileSync(join(import.meta.dirname, "../../skins/scenic/app/make.tsx"), "utf8") : own;
    assert.match(nav, /side:[^\n]*backgroundColor/, `${id}：左邊選單沒有換底色（docs/rules/skins.md）`);
    assert.match(nav, /\bink:/, `${id}：左邊選單沒有換字的顏色`);
    // 掛在按鈕上的小東西要跟著平板、電腦放大：App 收到倍數 k，先畫的那一份用 --np（杜杜龍 2026-12-27）。
    if (/\bpin:/.test(nav)) {
      assert.match(nav, /pin: \(k\b[^\n]*\* k/, `${id}：主選單上的小裝飾沒有跟著放大（docs/rules/skins.md）`);
      assert.match(STAGE_SKINS[id]!.css, new RegExp(`\\[data-skin=${id}\\] \\.nv i\\{[^}]*width:calc\\([^)]*var\\(--np`), `${id}：伺服器先畫的小裝飾沒有跟著放大`);
    }
    const css = STAGE_SKINS[id]!.css.split("\n").find((x) => x.startsWith(`.s[data-skin=${id}] .nv{`)) ?? "";
    assert.match(css, /--ink:.*background:/, `${id}：伺服器先畫的左邊選單沒有換`);
  }
});
test("主選單放大幾倍：手機照舊；平板兩側的小東西、電腦整排都要比較大", () => {
  const phone = { text: 1, ui: 1, space: 1 };
  assert.deepEqual(navFit(phone, false, false), { bar: 1, text: 1, pin: 1 });
  const desk = navFit(fitOf({ tablet: false, desk: DESK_TEXT / 100, simple: false, size: 1, follow: false, system: 1 }), false, true);
  assert.ok(desk.bar >= 1.25 && desk.text >= 1.25 && desk.pin >= 1.5);
  const pad = navFit(TABLET, true, false);
  assert.deepEqual([pad.bar, pad.text], [TABLET.ui, TABLET.text]);
  assert.ok(pad.pin >= 1.6);
  assert.deepEqual(navFit(TABLET, true, true), pad, "接了滑鼠的平板不再放大一次");
});
