import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { matcher } from "@/shell/match.ts";
import { isAlone, litTab } from "@/shell/where.ts";

const APP = fileURLToPath(new URL("../app", import.meta.url).href);
const files = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx$/.test(f)).map((f) => `./${f}`);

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
});
test("哪幾頁自己佔滿畫面", () => {
  assert.deepEqual(["/gate", "/admin/all", "/studio/3", "/chat/12", "/line/bind"].map(isAlone), [true, true, true, true, true]);
  assert.deepEqual(["/", "/chat", "/me/settings", "/013", "/administrator"].map(isAlone), [false, false, false, false, false]);
});
test("分頁列亮的是「從哪個分頁進來的」", () => {
  assert.equal(litTab("/me/orders", "home"), "me");
  assert.equal(litTab("/013", "home"), "home");
  assert.equal(litTab("/013", "reels"), "reels");
  assert.equal(litTab("/find", "me"), "find");
});
