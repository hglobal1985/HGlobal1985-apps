/** 主選單有兩個樣子：手機在下面、電腦和平板橫式在左邊。每一款佈景兩個都要換（杜杜龍 2026-12-27）。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { STAGE_SKINS } from "../../../apps/app/stage/view/skins.ts";
import { SKIN_LIST } from "../../shared/src/festival.ts";

test("每一款佈景：左邊那一整條選單也有自己的底色和字的顏色，伺服器先畫的也是", () => {
  for (const { id } of SKIN_LIST.filter((x) => x.id !== "classic")) {
    const nav = readFileSync(join(import.meta.dirname, `../src/skin/${id}/nav.tsx`), "utf8");
    assert.match(nav, /side:[^\n]*backgroundColor/, `${id}：左邊選單沒有換底色（docs/rules/skins.md）`);
    assert.match(nav, /\bink:/, `${id}：左邊選單沒有換字的顏色`);
    const css = STAGE_SKINS[id]!.css.split("\n").find((x) => x.startsWith(`.s[data-skin=${id}] .nv{`)) ?? "";
    assert.match(css, /--ink:.*background:/, `${id}：伺服器先畫的左邊選單沒有換`);
  }
});
