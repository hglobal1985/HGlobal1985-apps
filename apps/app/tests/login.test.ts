import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceIcon, deviceNote } from "@/features/account/login/devices.ts";

const NOW = Date.parse("2026-12-26T04:00:00Z");
const apps = [{ id: "learn", name: "寰宇行動大學" }, { id: "homework", name: "寰宇繳作業" }];
test("登入中的裝置：用過哪幾款、用什麼登入、多久以前", () => {
  assert.equal(deviceNote({ apps, how: "line", lastAt: "2026-12-23T04:00:00Z", current: false }, NOW), "寰宇行動大學、寰宇繳作業・用 LINE 登入・3 天前用過");
  assert.equal(deviceNote({ apps: apps.slice(0, 1), how: "apple", lastAt: "2026-12-26T03:59:00Z", current: true }, NOW), "寰宇行動大學・用 Apple 登入");
  // 從舊版接過來的、從主畫面圖示帶過來的：不寫看不懂的字
  assert.equal(deviceNote({ apps: apps.slice(0, 1), how: "upgrade", lastAt: "2026-12-25T04:00:00Z", current: false }, NOW), "寰宇行動大學・昨天用過");
  assert.equal(deviceNote({ apps: [], how: null, lastAt: "2026-12-26T03:59:50Z", current: false }, NOW), "剛剛用過");
});
test("登入中的裝置：圖示看得出是手機、平板還是電腦", () => {
  assert.equal(deviceIcon({ name: "iPhone・Safari", platform: "ios" }), "phone-portrait-outline");
  assert.equal(deviceIcon({ name: "iPad・Safari", platform: "ios" }), "tablet-portrait-outline");
  assert.equal(deviceIcon({ name: "Android 手機・Chrome", platform: "web" }), "phone-portrait-outline");
  assert.equal(deviceIcon({ name: "Windows・Chrome", platform: "web" }), "desktop-outline");
});
