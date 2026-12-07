import assert from "node:assert/strict";
import { test } from "node:test";
import type { D1Database } from "../src/d1.ts";
import { loadConfig, saveConfig } from "../src/ui-config.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-08 健康檢查：畫面設定快取只能存「讀完的結果」，不能把讀取中的 Promise 留給別的請求等
// （Workers 的 Promise 只能在建立它的請求裡完成；原請求一結束，搭便車的請求會一起 500，正式站 12/7 發生兩次）。
function counted(): { db: D1Database; reads: () => number } {
  const real = createTestDb();
  let n = 0;
  const db = {
    ...real,
    prepare: (sql: string) => {
      if (/FROM ui_settings/i.test(sql)) n++;
      return real.prepare(sql);
    },
    batch: real.batch,
  } as D1Database;
  return { db, reads: () => n };
}

test("畫面設定：10 秒內讀過就不再查資料庫，儲存後立刻重讀", async () => {
  const { db, reads } = counted();
  await loadConfig(db);
  await loadConfig(db);
  assert.equal(reads(), 1, "第二次用快取");
  await saveConfig(db, await loadConfig(db));
  const before = reads();
  await loadConfig(db);
  assert.equal(reads(), before + 1, "儲存會清掉快取，下一次重新讀");
});

test("畫面設定：兩個請求同時讀，各自查各自的（不共用讀取中的 Promise）", async () => {
  const { db, reads } = counted();
  await saveConfig(db, await loadConfig(db)); // 清掉快取
  const start = reads();
  await Promise.all([loadConfig(db), loadConfig(db)]);
  assert.equal(reads() - start, 2, "同時進來的兩次都各自讀資料庫");
  // 回傳的是複本：改動不會弄髒快取
  const a = await loadConfig(db);
  a.app.emailModes = { x: "now" } as never;
  assert.notDeepEqual((await loadConfig(db)).app.emailModes, a.app.emailModes);
});
