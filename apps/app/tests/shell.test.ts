import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { matcher, namesIn } from "@/shell/match.ts";
import { isAlone, litTab } from "@/shell/where.ts";
import { PAGES } from "@shared/pages/index.ts";

const APP = fileURLToPath(new URL("../app", import.meta.url).href);
const list = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx$/.test(f)).map((f) => `./${f}`);
const files = list(APP);
const admin = list(fileURLToPath(new URL("../pages/admin", import.meta.url).href));

test("網址找得到對的檔：寫死的字優先，再來 [名字]，最後才是短網址那一頁", () => {
  const find = matcher(["./(tabs)/index.tsx", "./(tabs)/home.tsx", "./me/settings.tsx", "./admin/index.tsx", "./admin/[room].tsx", "./admin/all.tsx", "./[...path].tsx", "./_layout.tsx"]);
  assert.equal(find("/"), "./(tabs)/index.tsx");
  assert.equal(find("/home?x=1"), "./(tabs)/home.tsx");
  assert.equal(find("/me/settings/"), "./me/settings.tsx");
  assert.equal(find("/admin"), "./admin/index.tsx");
  assert.equal(find("/admin/all"), "./admin/all.tsx");
  assert.equal(find("/admin/content"), "./admin/[room].tsx");
  assert.equal(find("/013/5"), "./[...path].tsx");
});
test("真的路由檔：五個分頁、大門、設定、管理中心都找得到，沒有一頁掉到短網址去", () => {
  const find = matcher(files);
  for (const p of ["/", "/home", "/find", "/chat", "/me", "/gate", "/me/settings", "/admin", "/admin/all"]) assert.doesNotMatch(find(p) ?? "[...path]", /\[\.\.\.path\]/, p);
  assert.equal(files.filter((f) => f.startsWith("./admin/")).length, 3, "後台的頁要放在 apps/app/pages/admin/（放 app/ 會讓會員第一次打開變慢）");
});
/** 選單登記好、畫面還在做的頁：做一頁刪一行，上線前要全部刪完（tools/check-list.mjs --done 會看）。 */
const SOON = [
  "/admin/schedules", "/admin/parking", "/admin/review-rules", "/admin/reg-stats", "/admin/albums", "/admin/list-backdrops", "/admin/list-limits", "/admin/center-tabs", "/admin/files",
  "/admin/claims", "/admin/merge", "/admin/names", "/admin/book", "/admin/couples", "/admin/roles", "/admin/helpers", "/admin/fields", "/admin/name-rules", "/admin/units", "/admin/ranks", "/admin/apps", "/admin/changes",
];
test("後台選單上的每一頁，在 pages/admin/ 都有檔", () => {
  const find = matcher(admin);
  const missing = PAGES.filter((p) => p.path.startsWith("/admin/") && /\[/.test(find(p.path.replace(/^\/admin/, "")) ?? "[")).map((p) => p.path);
  assert.deepEqual(missing.filter((x) => !SOON.includes(x)), []);
  assert.deepEqual(SOON.filter((x) => !missing.includes(x)), [], "這幾頁做好了，把 SOON 裡的那一行刪掉");
});
test("網址裡的名字拿得出來", () => {
  assert.deepEqual(namesIn("./backups/[day].tsx", "/backups/2026-12-25"), { day: "2026-12-25" });
  assert.deepEqual(namesIn("./[room].tsx", "/people?x=1"), { room: "people" });
  assert.deepEqual(namesIn("./index.tsx", "/"), {});
  assert.deepEqual(namesIn("./[...path].tsx", "/a/b"), {});
});
test("哪幾頁自己佔滿畫面", () => {
  assert.deepEqual(["/gate", "/admin/all", "/studio/3", "/line/bind"].map(isAlone), [true, true, true, true]);
  assert.deepEqual(["/", "/chat", "/chat/12", "/me/settings", "/013", "/administrator"].map(isAlone), [false, false, false, false, false, false]);
});
test("分頁列亮的是「從哪個分頁進來的」", () => {
  assert.equal(litTab("/me/orders", "home"), "me");
  assert.equal(litTab("/013", "home"), "home");
  assert.equal(litTab("/013", "reels"), "reels");
  assert.equal(litTab("/find", "me"), "find");
});
