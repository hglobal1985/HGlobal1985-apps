/**
 * 一個主色算出整套顏色（杜杜龍 2026-12-27：全站的按鈕、膠囊、字、標題、框線都跟著佈景的主色換）。
 * 以後的每一款只填主色，所以這裡把很難配的顏色全部試一遍：太亮的黃、天藍、粉紅，太暗的深紫，和警告色很像的橘、和危險色一樣的紅。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN_FOLLOW, adminDark, adminLight, type Colors, dark, light } from "../../kit/src/theme/tokens.ts";
import { SKIN_LIST } from "../../shared/src/festival.ts";
import { COLORS, colorsOf, type SkinColors } from "../colors.ts";
import { doorOf } from "../door.ts";
import { contrast, dye, reddish } from "../palette.ts";
import { varsCss } from "../vars.ts";

const same = (hex: string): SkinColors => dye({ main: { light: hex, dark: hex } });
const HARD = { 黃: "#F5C842", 檸檬黃: "#FFEE00", 天藍: "#4FB3E8", 粉紅: "#F29BB2", 深紫: "#3B1A6E", 橘: "#E8751A", 正紅: "#D01818", 紫紅: "#B0207A", 草綠: "#7BC043", 灰: "#888888", 黑: "#000000", 白: "#FFFFFF" };
const EVERY: Record<string, SkinColors> = { ...COLORS, ...Object.fromEntries(Object.entries(HARD).map(([k, v]) => [k, same(v)])) };

/** 哪個字放在哪些底上面、至少要多清楚。 */
const PAPERS = ["background", "surface", "surfaceMuted", "accentSoft"] as const;
function look(name: string, c: Colors, desk: Partial<Colors>): void {
  const see = (what: string, ink: string, back: string, min = 4.5) => assert.ok(contrast(ink, back) >= min, `${name}：${what} ${ink} 放在 ${back} 上面只有 ${contrast(ink, back).toFixed(2)}，至少要 ${min}`);
  for (const p of PAPERS) for (const k of ["text", "textMuted", "accentText", "heading", "danger"] as const) see(`${k} 在 ${p}`, c[k], c[p]);
  for (const p of ["background", "surface", "surfaceMuted"] as const) for (const k of ["success", "warning"] as const) see(`${k} 在 ${p}`, c[k], c[p]);
  // 管理中心的底和字是自己的，只有主色那一組換成這一款的（packages/kit 的 adminLook）：合起來也要看得清楚。
  const admin: Colors = { ...(name.includes("深色") ? dark : light), ...desk, ...Object.fromEntries(ADMIN_FOLLOW.map((k) => [k, c[k]])) };
  for (const p of ["background", "surface", "surfaceMuted"] as const) {
    see(`管理中心的連結在 ${p}`, admin.accentText, admin[p]);
    see(`管理中心的標題在 ${p}`, admin.heading, admin[p]);
    see(`管理中心的按鈕在 ${p}`, admin.accent, admin[p], 3);
  }
  see("管理中心淡底上的字", admin.text, admin.accentSoft);
  see("主要按鈕的白字", c.textOnAccent, c.accent);
  see("危險按鈕的白字", c.textOnAccent, c.dangerFill);
  see("主選單的白字", c.navText, c.navBar);
  see("選到的分頁", c.navPillText, c.navPill);
  see("文字封面", c.coverInk, c.cover);
  see("復原列", c.onInk, c.ink);
  see("一顆按鈕看得出來", c.accent, c.surface, 3);
  see("一顆按鈕在整頁的底上", c.accent, c.background, 3);
}
test("任何一個主色都算得出一整組看得清楚的顏色：一般的字至少 4.5、按鈕和圖示至少 3，淺色、深色、管理中心都是", () => {
  for (const [name, x] of Object.entries(EVERY)) {
    look(`${name}（淺色）`, x.light, adminLight);
    look(`${name}（深色）`, x.dark, adminDark);
    for (const c of [x.plain.main, x.plain.ink, x.sky[0], x.sky[1]]) assert.ok(contrast(c, "#FFFFFF") >= 4.5, `${name}：白字壓在 ${c} 上面看不清楚`);
    for (const c of [x.light, x.dark]) assert.deepEqual(Object.keys(c).sort(), Object.keys(light).sort(), `${name}：少了顏色`);
    assert.ok(!/NaN|undefined/.test(JSON.stringify(x)));
  }
});
test("主色真的有換：按鈕、連結、標題、文字封面、淡底都不是經典校園的綠", () => {
  for (const [name, x] of Object.entries(EVERY)) for (const [mine, was] of [[x.light, light], [x.dark, dark]] as const)
    for (const k of ["accent", "accentText", "accentSoft", "heading", "cover", "coverInk", "navBar", "border", "background", "text", "textMuted", "ink"] as const) assert.notEqual(mine[k], was[k], `${name}：${k} 還是經典校園的`);
});
test("看到顏色就知道意思的不換：成功是綠的、警告是橘的、危險是紅的、進度是金黃的", () => {
  const near = (a: string, b: string) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) < 56);
  for (const [name, x] of Object.entries(EVERY)) for (const [mine, was] of [[x.light, light], [x.dark, dark]] as const) {
    for (const k of ["success", "warning", "danger"] as const) assert.ok(near(mine[k], was[k]), `${name}：${k} ${mine[k]} 和原本的 ${was[k]} 差太多`);
    for (const k of ["dangerFill", "gold", "navPill", "textOnAccent"] as const) assert.equal(mine[k], was[k], `${name}：${k}`);
  }
});
test("主色是紅的：危險的按鈕改成紅框加驚嘆號；不是紅的照原本的紅底", () => {
  for (const hex of ["#A31D28", "#D01818", "#F29BB2", "#E8751A"]) assert.ok(reddish(hex), hex);
  for (const hex of ["#0C603C", "#F5C842", "#4FB3E8", "#3B1A6E", "#B0207A", "#888888"]) assert.ok(!reddish(hex), hex);
  assert.equal(COLORS.xmas.alarm, "line");
  assert.match(doorOf("xmas")!.css, /\.btn\.red:before\{content:"!"/);
});
test("自己寫的顏色蓋得過去，字會照真的底色算", () => {
  const x = dye({ main: { light: "#4FB3E8", dark: "#4FB3E8" }, light: { background: "#CFE6F5", accent: "#0F4C75" }, plain: { main: "#0F4C75", ink: "#0B2B40", line: "#CFE6F5", back: "#FFFFFF" } });
  assert.equal(x.light.accent, "#0F4C75");
  assert.equal(x.plain.ink, "#0B2B40");
  look("自己寫底色", x.light, adminLight);
});
test("先畫的網頁：每一款都有一整組變數，淺色深色都有，值和 App 裡一樣", () => {
  for (const { id } of SKIN_LIST) {
    const [css, c] = [varsCss(id), colorsOf(id)];
    const day = css.slice(0, css.indexOf("}")), night = css.slice(css.indexOf("}"));
    for (const [k, name] of Object.entries({ "--g": "navBar", "--bt": "accent", "--ac": "accentText", "--as": "accentSoft", "--hx": "heading", "--bg": "background", "--ln": "border", "--ca": "cover" } as const)) {
      assert.ok(day.includes(`${k}:${c.light[name]};`) || day.includes(`${k}:${c.light[name]}`), `${id} 淺色 ${k}`);
      assert.ok(night.includes(`${k}:${c.dark[name]}`), `${id} 深色 ${k}`);
    }
  }
});
