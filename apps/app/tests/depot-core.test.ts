/** 檔案庫的純計算。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { commonTags, deskWhy, diffTags, findTags, goOf, hintsOf, ownOnly, sameTag } from "@/features/depot/core.ts";
import type { DepotFile, DepotTag } from "@shared/depot.ts";

const tag = (no: number, kind: "brand" | "cat", name: string, n = 1): DepotTag => ({ no, kind, ref: name, name, emoji: "", path: `/tag/${no}`, pic: null, bg: "", n });
const TAGS = [tag(1, "brand", "紐崔萊", 3), tag(2, "brand", "XS 能量飲", 9), tag(3, "cat", "成功之夜", 5), tag(4, "cat", "公益")];
const lesson = { id: "l1", title: "第一堂", course: "課程", path: "/course/c1?at=l1" };
const f = (x: Partial<DepotFile>): DepotFile => ({ id: "a1", from: "course", name: "講義.pdf", kind: "pdf", size: 1, seconds: 0, pic: null, at: "", tags: [], folder: "", views: 0, downloads: 0, ...x });

test("點下去：文件在 App 裡開、影片去那一堂、自己放的去檔案頁、打不開的不給網址", () => {
  assert.equal(goOf(f({ lesson })), null);
  assert.equal(goOf(f({ lesson, kind: "video" })), lesson.path);
  assert.equal(goOf(f({ from: "own", id: "x9" })), "/f/x9");
  assert.equal(goOf(f({ from: "own", lock: { why: "login", text: "登入就可以打開這個檔案" } })), null);
});
test("課程的檔案不能在這裡刪、改名；裡面有一個是自己放的就可以按，其他的跳過", () => {
  assert.match(deskWhy("delete", [f({})])!, /那一堂/);
  assert.equal(deskWhy("delete", [f({}), f({ from: "own", id: "b" })]), undefined);
  assert.deepEqual(ownOnly([f({}), f({ from: "own", id: "b" })]).skip, 1);
});
test("找標籤：沒打字先列建議的、再列檔案多的；有打字的開頭符合排前面", () => {
  assert.deepEqual(findTags(TAGS, "", [4]).map((t) => t.no), [4, 2, 3, 1]);
  assert.deepEqual(findTags(TAGS, "能量").map((t) => t.no), [2]);
  assert.equal(sameTag(TAGS, "cat", " 公益 "), true);
  assert.equal(sameTag(TAGS, "brand", "公益"), false);
});
test("檔名裡寫到品牌會先推薦", () => {
  assert.deepEqual(hintsOf(["紐崔萊蛋白質.pptx", "xs能量飲.jpg", "活動.png"], TAGS).sort(), [1, 2]);
  assert.deepEqual(hintsOf(["成功之夜.png"], TAGS), []);
});
test("好幾個一起改標籤：只送多了哪些、少了哪些", () => {
  const was = commonTags([f({ tags: [1, 2] }), f({ tags: [2, 3] })]);
  assert.deepEqual(was, [2]);
  assert.deepEqual(diffTags(was, [3]), { add: [3], drop: [2] });
});
