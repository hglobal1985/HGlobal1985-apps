/** 停在原本的地方：每一筆瀏覽紀錄記得的事；手機裡存哪些內容；離線程式認不認得程式檔。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { SpotBook } from "../src/layers/stay-book.ts";
import { paintFirst, worthKeeping } from "../src/data/shelf-rules.ts";

test("同一筆：只換了「?」後面的還算同一頁；轉到別頁就重新記", () => {
  const b = new SpotBook();
  b.here(0, "/find").y = 500;
  assert.equal(b.here(0, "/find?tab=people").y, 500);
  assert.equal(b.find(0, "/find")?.href, "/find?tab=people");
  assert.equal(b.find(0, "/home"), null);
  assert.equal(b.here(0, "/home").y, 0);
});
test("往裡走：這一筆和它後面以前記的都不算，前面的留著", () => {
  const b = new SpotBook();
  b.here(0, "/find").y = 100;
  b.here(1, "/course/a").y = 200;
  b.here(2, "/person/x").y = 300;
  b.pushed(1);
  assert.equal(b.find(0, "/find")?.y, 100);
  assert.equal(b.find(1, "/course/a"), null);
  assert.equal(b.find(2, "/person/x"), null);
});
test("存起來再拿出來一樣；壞掉的內容不會讓網站打不開；太多筆只留最近的", () => {
  const b = new SpotBook();
  b.put(3, { href: "/course/a", y: 40, at: [0, 2, 1, 12], stay: { tab: "files" } });
  assert.deepEqual(SpotBook.from(JSON.parse(JSON.stringify(b.dump()))).find(3, "/course/a"), { href: "/course/a", y: 40, at: [0, 2, 1, 12], stay: { tab: "files" } });
  for (const bad of [null, "x", [1, 2], [["0", {}]], [[0, null]], [[0, { y: 3 }]]]) assert.equal(SpotBook.from(bad).dump().length, 0);
  const many = new SpotBook();
  for (let i = 0; i < 100; i++) many.here(i, `/p/${i}`);
  assert.equal(many.dump().length, 40);
  assert.equal(many.dump().at(-1)![0], 99);
});

test("手機裡只存「看的」：聊天、會員資料、報名、後台、打字搜尋都不存；播放網址只給沒網路時用", () => {
  for (const yes of ["/home", "/find", "/find?zone=a", "/courses/c1", "/lessons/l1/play", "/lessons/l1/captions", "/centers/u1", "/centers/u1/lessons?after=x", "/series/s1", "/lists/x1", "/badges", "/at?path=%2F013"]) assert.equal(worthKeeping(yes), true, yes);
  for (const no of ["/chat", "/notices", "/me", "/orders", "/courses/c1/join", "/courses/c1/roster", "/admin/today", "/find?q=abc", "/search?q=x", "/lists/x1/stats", "/ai/left", "/reels/feed"]) assert.equal(worthKeeping(no), false, no);
  assert.equal(paintFirst("/lessons/l1/play"), false);
  assert.equal(paintFirst("/courses/c1"), true);
});
