/** 自動套色（杜杜龍 2026-12-27）：只有名片和顏色的新佈景，每一個地方都要有樣子，不可以破版或退回看不清楚的顏色。 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SKIN_LIST } from "../../shared/src/festival.ts";
import { autoDoor } from "../auto/door.ts";
import { autoDown } from "../auto/down.ts";
import { autoGuide } from "../auto/guide.ts";
import { autoStage } from "../auto/stage.ts";
import { bootEntry } from "../boot.mjs";
import { COLORS, type SkinColors } from "../colors.ts";
import { debts } from "../debt.mjs";
import { debtOf, SLOTS } from "../slots.ts";
import { DONE as XMAS } from "../xmas/done.ts";

const SEA: SkinColors = {
  light: { background: "#F1F8FA", border: "#CFE3E8", navBar: "#0E5A6B" },
  dark: { background: "#0B1518", border: "#2A4148", navBar: "#0A4350" },
  sky: ["#07303A", "#0E5A6B", "#2E8FA3"],
  hills: ["#1F7285", "#0E4A58"],
  spark: "#FFD27A",
  plain: { main: "#0E5A6B", ink: "#12343C", line: "#CFE3E8", back: "#F1F8FA" },
};
/** 兩個顏色的對比（白字壓在上面看不看得清楚）。 */
const light = (hex: string): number => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const onWhite = (hex: string): number => 1.05 / (light(hex) + 0.05);

test("只有顏色的一款：短影音外框、選單、標題卡、推薦加入頁、登入頁、升級頁、引導頁都有自己的顏色", () => {
  const { css, files } = autoStage("sea", SEA);
  assert.deepEqual(files, {});
  for (const part of [".nv{", ".s[data-skin=sea] .nv{", ".sh{", ".hd{", ".pg.gd{", ".nt{", ".pm{", ".go2 button{", ".sg.lt .tb{"]) assert.ok(css.includes(part), `少了 ${part}`);
  assert.match(css, /\.s\[data-skin=sea\] \.nv\{--ink:[^}]*background:/);
  const door = autoDoor(SEA);
  assert.ok(door.css.includes(SEA.sky[0]) && !/ style=/.test(door.html), "登入頁不准在標籤裡直接寫樣式");
  assert.ok(autoDown("[data-skin=sea]", SEA).split("}").filter(Boolean).every((x) => x.startsWith("[data-skin=sea] ")));
  const guide = autoGuide("sea", "海洋", SEA);
  assert.equal(guide.garden.key, "sea");
  assert.ok(guide.css!.includes(SEA.plain.main));
  for (const x of [css, door.css, door.html, guide.css!, JSON.stringify(guide.garden)]) assert.ok(!/undefined|NaN/.test(x));
  assert.match(bootEntry("sea").contents, /autoGuide\("sea"/);
  assert.match(bootEntry("xmas").contents, /xmas\/guide\.ts/);
});
test("每一款的顏色：白字壓在主選單、按鈕、天空上都看得清楚", () => {
  for (const [id, x] of Object.entries({ ...COLORS, sea: SEA })) {
    for (const [name, c] of Object.entries({ 淺色選單: x.light.navBar, 深色選單: x.dark.navBar, 按鈕: x.plain.main, 天空上面: x.sky[0], 天空中間: x.sky[1] })) assert.ok(onWhite(c) >= 4.5, `${id} 的${name} ${c} 太淺，白字會看不清楚`);
  }
});
test("欠的自動記帳：沒做的、版面改過還沒跟上的都會列出來", async () => {
  assert.equal(debtOf({}).length, Object.keys(SLOTS).length);
  assert.deepEqual(debtOf(XMAS), []);
  const raised = { ...SLOTS, nav: { ...SLOTS.nav, rev: 2 } };
  assert.deepEqual(debtOf(XMAS, raised).map((x) => [x.id, x.why]), [["nav", "版面改過，要重新精修"]]);
  assert.deepEqual((await debts()).map((x) => x.id), SKIN_LIST.filter((x) => x.id !== "classic").map((x) => x.id));
  assert.deepEqual(Object.values(SLOTS).map((x) => x.n), Array.from({ length: 30 }, (_, i) => i + 1));
});
test("說做好的真的有檔案", async () => {
  const at: Record<string, string> = { guide: "guide.ts", promo: "stage.ts", grid: "stage.ts", title: "stage.ts", door: "door.ts", down: "down.ts", nav: "app/nav.tsx", icon: "art.mjs", share: "art.mjs", menu: "art.mjs" };
  for (const { id, list } of await debts()) for (const [slot, file] of Object.entries(at)) if (!list.some((x) => x.id === slot)) assert.ok(existsSync(join(import.meta.dirname, "..", id, file)), `${id} 寫著「${SLOTS[slot as keyof typeof SLOTS].name}」做好了，可是沒有 ${file}`);
});
