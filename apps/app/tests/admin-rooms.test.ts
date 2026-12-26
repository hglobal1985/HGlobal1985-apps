import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { cellAt, pagesIn, roomAt, roomPath, roomsOf } from "@/features/admin/rooms.ts";
import { PAGES, ROOMS } from "@shared/pages/index.ts";

const boss = { roles: [{ role: "super_admin" as const, unit: null }] };
const sound = { roles: [{ role: "sound" as const, unit: null }] };

test("網址在哪一間：房間首頁、每一頁自己的網址、更裡面的網址", () => {
  assert.equal(roomAt("/admin"), "today");
  assert.equal(roomAt("/admin/"), "today");
  for (const r of ROOMS) assert.equal(roomAt(roomPath(r.key)), r.key);
  for (const p of PAGES) assert.equal(roomAt(p.path), p.room, p.path);
  const deep = PAGES.find((p) => p.path !== "/admin")!;
  assert.equal(roomAt(`${deep.path}/abc`), deep.room);
});
test("「全部」不會被算成「今天」", () => {
  assert.equal(roomAt("/admin/all"), null);
  assert.equal(cellAt("/admin/all"), "all");
  assert.equal(cellAt("/admin"), "today");
  assert.equal(cellAt("/admin/content"), "content");
});
test("看得到哪些房間跟著職務走；今天一定有", () => {
  assert.ok(roomsOf(boss).length > 1);
  assert.equal(roomsOf(null)[0]?.key, "today");
  assert.equal(pagesIn("people", sound).some((p) => p.code === "audience"), false);
});
test("後台頁登記：代碼不重複、網址都在 /admin 底下、每一頁都有人能用", () => {
  assert.equal(new Set(PAGES.map((p) => p.code)).size, PAGES.length);
  assert.equal(new Set(PAGES.map((p) => p.path)).size, PAGES.length);
  for (const p of PAGES) {
    assert.match(p.path, /^\/admin(\/|$)/, p.code);
    assert.ok(p.roles.length, p.code);
  }
});

const root = fileURLToPath(new URL("../../../", import.meta.url).href);
const names = readFileSync(`${root}packages/kit/src/ui/icons/names.ts`, "utf8");
test("程式裡寫到的 ph- 圖示都真的有這張圖（寫錯名字，畫面上會是空白）", () => {
  for (const dir of ["packages/shared/src", "packages/kit/src", "apps/app/src", "apps/learn/src"])
    for (const f of readdirSync(root + dir, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x) && !x.includes("ui/icons/")))
      for (const [, name] of readFileSync(`${root}${dir}/${f}`, "utf8").matchAll(/"(ph-[a-z0-9-]+)"/g)) assert.ok(names.includes(`"${name}"`), `${dir}/${f}：沒有 ${name}`);
});
test("每一頁登記的圖示都真的有這張圖", () => {
  for (const p of PAGES) if (p.icon) assert.ok(names.includes(`"${p.icon}"`), `${p.code}：沒有 ${p.icon}`);
});
