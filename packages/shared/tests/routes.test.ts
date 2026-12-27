import assert from "node:assert/strict";
import { test } from "node:test";
import { firstData } from "../src/first/index.ts";
import { asksAt, atMoved, atUrl, movedPath, mover, plain, tabOf } from "../src/routes.ts";
import { isReserved, MEMBER_CODE, SLUG, urlNames } from "../src/slug.ts";
import { titleOf } from "../src/titles.ts";

test("舊網址：通知裡存的、分享出去的都換得到新的", () => {
  const cases: [string, string, string | null][] = [
    ["/admin/assist-members", "", "/me/assist"],
    ["/courses", "", "/find"],
    ["/courses", "?center=%E7%A4%BA%E7%AF%84", null], // 要查是哪個中心
    ["/people", "", "/find?tab=people"],
    ["/people", "?sub=m1", null],
    ["/people", "?preview=1", "/find?tab=people&preview=1"],
    ["/learning", "?tab=badges", "/me/achievements"],
    ["/learning", "?tab=locker&openExternalBrowser=1", "/me/space?openExternalBrowser=1"],
    ["/learning", "?subs=1", "/me?subs=1"],
    ["/learning/", "", "/me"],
    ["/orders/ORD-2026-1", "", "/me/orders"],
    ["/admin/orders/ORD-2026-1", "", "/me/orders?tab=wait"],
    ["/my-list/L9", "?x=1", "/me/lists/L9?x=1"],
    // 鈴鐺那一頁移除以後：手機通知、信、會員中心、繳作業帶著舊網址來，都到得了 AI助理。
    ["/notices", "?id=3", "/chat/task?id=3"],
    ["/notifications", "", "/chat/task"],
    ["/chat", "?tab=notices", "/chat/task"],
    ["/chat/", "?tab=notices&openExternalBrowser=1", "/chat/task?openExternalBrowser=1"],
    ["/chat", "?tab=notices&helper=comment", "/chat/comment"],
    ["/chat", "?tab=notices&helper=task", "/chat/task"],
    ["/chat", "?helper=line&tab=notices", "/chat/line"],
    ["/chat", "?tab=notices&helper=//evil.example", "/chat/task"],
    ["/chat", "", null],
    ["/chat", "?as=sec", null],
    ["/chat/to", "?m=TW1234567", "/chat/TW1234567?go=1"],
    ["/chat/to", "?sub=abc-1", "/chat/abc-1"],
    ["/chat/to", "", "/chat"],
    ["/recipe/ab12cd", "", "/recipes/ab12cd"],
    ["/finder", "", "/album"],
    ["/finder/講師/王小明", "?k=1", "/album/講師/王小明?k=1"],
    ["/settings/captions", "", "/me/settings/captions"],
    ["/auth/line", "?code=1", "/?code=1"],
    ["/find", "", null],
    ["/me", "", null],
    ["/013/5", "", null],
    ["/me/orders", "", null],
  ];
  for (const [path, search, to] of cases) assert.equal(movedPath(path, search), to, `${path}${search}`);
});
test("換網址時，名字裡有特別的字也照原樣帶過去", () => {
  assert.equal(movedPath("/my-list/$1$&"), "/me/lists/$1$&");
  assert.equal(mover([["/a/:x/:y", "/b/:y/:x"]])("/a/1/2", "?q=3"), "/b/2/1?q=3");
});
test("哪些網址要問伺服器這是什麼", () => {
  for (const p of ["/013", "/013/5", "/u40/12", "/TW1234567", "/TW1234567/LINE/照片", "/icook/001", "/course/88", "/series/美樂家", "/brand/b1", "/center/u1", "/comments/c1", "/learn/c1/l1", "/locker/m1", "/album/LINE/王小明", "/hq", "/s/abc"]) assert.equal(asksAt(p), true, p);
  for (const p of ["/", "/home", "/find", "/chat", "/chat/c12", "/me", "/me/lists/1", "/admin", "/admin/people", "/rank", "/files", "/tag/opp", "/f/abc", "/album", "/album/講師", "/recipes/1", "/reel/122/5/3", "/studio/new", "/course/c1/comments", "/course/c1/join", "/courses", "/people", "/orders/1", "/gate"]) assert.equal(asksAt(p), false, p);
  assert.equal(asksAt("/courses", "?center=x"), true);
  assert.equal(asksAt("/people", "?name=x"), true);
});
test("同一頁不管中文字有沒有編碼過，問的網址都一樣", () => {
  assert.equal(atUrl("/series/%E7%A4%BA%E7%AF%84/"), atUrl("/series/示範"));
  assert.equal(plain("/013/5/"), "/013/5");
  assert.equal(plain("/"), "/");
  assert.equal(plain("/100%"), "/100%");
  assert.equal(atUrl("/013/5", "?3"), `/at?path=${encodeURIComponent("/013/5")}`);
  assert.equal(atUrl("/courses", "?center=a"), `/at?path=${encodeURIComponent("/courses")}&search=${encodeURIComponent("center=a")}`);
});
test("網址換過了：分享編號要跟著走，已經送去查的不用", () => {
  assert.equal(atMoved("/013/5", "/course/88", "?3"), "/013/5?3");
  assert.equal(atMoved("/901", "/courses", "?center=x"), "/901");
  assert.equal(atMoved("/013/5?7", "/learn/c1/l7", ""), "/013/5?7");
});
test("第一批資料：短網址先問是什麼", () => {
  assert.deepEqual(firstData("/013/5", "?3"), [atUrl("/013/5")]);
  assert.deepEqual(firstData("/me/nothing"), []);
});
test("分頁列亮哪一顆", () => {
  assert.deepEqual(["/", "/reel/1/2", "/home", "/rank", "/course/1", "/013/5", "/chat/1", "/me/pass", "/admin"].map(tabOf), ["reels", "reels", "home", "home", "find", null, "chat", "me", null]);
});
test("網址名稱：保留字、格式、補零", () => {
  assert.equal(isReserved("Me"), true);
  assert.equal(isReserved("013"), false);
  assert.deepEqual(["013", "u40", "15-Percent", "-a", "a", "a b"].map((x) => SLUG.test(x)), [true, true, true, false, false, false]);
  assert.deepEqual(["TW1234567", "tw12345", "TW1234567-1", "TW1234567-3", "013"].map((x) => MEMBER_CODE.test(x)), [true, true, true, false, false]);
  assert.deepEqual(urlNames("new-1"), ["new-1", "new-001"]);
  assert.deepEqual(urlNames("new-001"), ["new-001", "new-1"]);
  assert.deepEqual(urlNames("202612"), ["202612"]);
});
test("固定的頁面都有名字", () => {
  assert.equal(titleOf("/me/lists/88"), "我的收藏");
  assert.equal(titleOf("/album/講師/王小明"), "相簿");
  assert.equal(titleOf("/013"), null);
});
