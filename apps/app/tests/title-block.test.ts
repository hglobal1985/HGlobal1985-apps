/**
 * 名稱那一塊、訂閱鈴鐺全站只有一份（杜杜龍 2026-12-29：改一個小地方不可以要一頁一頁找）。
 * 唯一的設定在 packages/shared/src/title-block.ts，元件在 packages/kit/src/content/title-block.tsx。
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { bellWord, headFacts, hostLine } from "../../../packages/shared/src/title-block.ts";
import { thinDot } from "../../../packages/shared/src/text.ts";
import { titleBlock } from "../stage/view/real/title.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url).href);
const files = ["apps/app/src", "apps/app/app", "apps/app/pages", "packages/kit/src"].flatMap((d) =>
  readdirSync(root + d, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => ({ name: `${d}/${f}`, text: readFileSync(`${root}${d}/${f}`, "utf8") })),
);
const having = (re: RegExp) => files.filter((f) => re.test(f.text)).map((f) => f.name).sort();
const app = (f: string) => `apps/app/src/features/${f}`;

test("會員看的內容頁，名稱那一塊都用共用的 TitleBlock（PageHead 裡面也是它）", () => {
  const pages = ["play/course/head.tsx", "find/series-page.tsx", "find/brand-page.tsx", "find/inside.tsx", "centers/center-page.tsx", "orders/join-page.tsx", "depot/tag-page.tsx", "lists/list-view.tsx", "recipes/recipe-page.tsx", "locker/file-page.tsx"];
  for (const p of pages) assert.match(files.find((f) => f.name === app(p))!.text, /<(TitleBlock|PageHead)\b/, `${p} 自己另排了名稱那一塊`);
  // 頁面自己寫最大的那一級標題＝另排了一套。工作室是編輯用的、後台不算。
  const own = having(/aria-level=\{1\}/).filter((f) => f.startsWith("apps/app/src/features/") && !/features\/(admin|dev|studio)\//.test(f));
  assert.deepEqual(own, []);
});
test("訂閱鈕只有一顆：樣子在 kit、按下去做的事在 find/follow.tsx，頁面只用 FollowButton", () => {
  assert.deepEqual(having(/<FollowBell\b/), [app("find/follow.tsx")]);
  assert.deepEqual(having(/["'`]\/follow["'`]/), [app("find/follow.tsx")]);
  assert.deepEqual(having(/["'`>]已訂閱["'`<]/), [], "「已訂閱」只寫在 packages/shared/src/title-block.ts");
});
test("打開第一眼先畫的那一塊：順序和 App 一樣（數字 → 系列＋日期 → 右邊的鈴鐺 → 名稱 → 主辦＋地點），字從同一份設定來", () => {
  const facts = headFacts({ lessons: 10, minutes: 480, views: 1504, fans: 1 });
  assert.deepEqual(facts, ["10 堂", "約 8 小時", "1,504 次觀看", "1 人訂閱"]);
  assert.deepEqual(headFacts({ materials: 0, posters: 2, views: 3, viewWord: "點閱", fans: 0 }), ["2 張海報", "3 次點閱"]);
  for (const on of [false, true]) {
    const h = titleBlock({ icons: {} } as never, { from: { name: "示範系列", href: "/series/x" }, when: "2026年10月12日", title: "示範課", host: "示範中心・示範地點", facts, follow: on });
    const at = ["次觀看", "示範系列", "2026年10月12日", `<b>${bellWord(on)}</b>`, "示範課", "示範中心･示範地點"].map((x) => h.indexOf(x));
    assert.ok(at.every((n, i) => n >= 0 && (!i || n > at[i - 1]!)), h);
  }
});
test("第一排的數字每一項都寫完整：固定一列，放不下就縮小，不可以「…」（杜杜龍 2026-12-30）", () => {
  const css = readFileSync(`${root}apps/app/stage/view/real/css.ts`, "utf8");
  assert.match(css, /\.ft\{[^}]*white-space:nowrap/);
  assert.doesNotMatch(css, /\.ft\{[^}]*flex-wrap:wrap/);
  assert.doesNotMatch(/\.ft[ {][^\n]*/.exec(css)![0], /ellipsis/);
  const kit = files.find((f) => f.name === "packages/kit/src/content/title-block.tsx")!.text;
  const facts = kit.slice(kit.indexOf("function Facts("), kit.indexOf("function FollowBell("));
  assert.doesNotMatch(facts, /flexWrap/);
  assert.match(facts, /flexShrink: 0/);
});
test("畫面上的連接點一律半形；資料裡照舊", () => {
  assert.equal(thinDot("林示範・鑽石・護理師"), "林示範･鑽石･護理師");
  assert.equal(thinDot("沒有點"), "沒有點");
  assert.match(files.find((f) => f.name === "packages/kit/src/ui/text.tsx")!.text, /thinDot/);
});
test("主辦＋地點：好幾個中心合成一句，沒有的不留點", () => {
  assert.equal(hostLine(["新竹中心"], "線上"), "新竹中心・線上");
  assert.equal(hostLine(["新竹中心", "台中中心", "高雄中心", "新竹中心"], "示範地點"), "新竹中心等 3 個中心・示範地點");
  assert.equal(hostLine(["新竹中心", "寰宇總部"]), "新竹中心等 2 個單位");
  assert.equal(hostLine([], ""), "");
});
