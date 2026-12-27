/** 短影音上面那一排分類：後台的順序、開關，和每一類的詞。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanTabs, tabsOn, watchSettings } from "../src/settings/watch.ts";
import { REEL_TABS, REEL_TAB_NAMES, REEL_TOPIC_TABS } from "../src/stage.ts";

const clean = watchSettings.reels.clean;
test("沒設定過：十個都在、照原本的順序；名稱都是中文", () => {
  assert.deepEqual(tabsOn(clean(undefined)), [...REEL_TABS]);
  assert.equal(REEL_TABS.length, 10);
  for (const k of REEL_TABS) assert.match(REEL_TAB_NAMES[k], /^(AI)?[\u4e00-\u9fff]{2,4}$/);
});
test("存過舊設定（還沒有這一排、只寫了三類的詞）：原本的詞留著，新的補上預設", () => {
  const r = clean({ clipSec: 40, topics: { food: ["蛋白"], beauty: [], tech: ["淨水"] } });
  assert.deepEqual([r.clipSec, r.topics.food, r.topics.beauty, r.topics.tech], [40, ["蛋白"], [], ["淨水"]]);
  for (const k of REEL_TOPIC_TABS.slice(3)) assert.ok(r.topics[k].length > 4, k);
  assert.deepEqual(tabsOn(r), [...REEL_TABS]);
});
test("排過順序、關掉的照他的；推薦關不掉；亂寫的、重複的不算，漏掉的補在最後", () => {
  const rows = cleanTabs([{ key: "demo", on: true }, { key: "for", on: false }, { key: "food", on: false }, { key: "food", on: true }, { key: "center", on: true }, null, "x"]);
  assert.equal(rows.length, REEL_TABS.length);
  assert.deepEqual(tabsOn({ tabs: rows }).slice(0, 4), ["demo", "for", "biz", "subs"]);
  assert.ok(!tabsOn({ tabs: rows }).includes("food"));
  assert.deepEqual(cleanTabs(rows), rows, "再整理一次不會變");
});
