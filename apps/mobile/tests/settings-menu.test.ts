// 設定頁功能總表的測試（杜杜龍 2026-12-08 設定頁整合）：功能頁漏登記、權限放寬、搜尋或常用壞掉會在這裡被抓到。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { SETTINGS_GROUPS, findSettingsRoute, recentItems, searchSettings, touchRecent, visibleGroups, type SettingsCtx } from "../src/features/settings/menu.ts";

const root = new URL("..", import.meta.url).pathname;
const layout = readFileSync(`${root}app/_layout.tsx`, "utf8");
const items = SETTINGS_GROUPS.flatMap((g) => g.items);
const who = (m: Record<string, unknown>, extra: Partial<SettingsCtx> = {}): SettingsCtx => ({ member: { sub: "x", name: "x", role: "student", titles: [], reviewer: false, ...m } as never, isWeb: true, isHelper: false, staff: false, ...extra });

test("功能總表：每個功能都有頁面檔與標題列設定，路徑不重複，短名夠短（分頁放得下）", () => {
  assert.equal(new Set(items.map((i) => i.path)).size, items.length, "路徑不可重複");
  for (const i of items) {
    assert.ok(existsSync(`${root}app/${i.route}.tsx`), `找不到頁面檔 app/${i.route}.tsx`);
    assert.ok(layout.includes(`name="${i.route}"`), `app/_layout.tsx 沒有 ${i.route} 的標題`);
    const w = [...i.short].reduce((n, ch) => n + (/[⺀-鿿]/.test(ch) ? 1 : 0.55), 0);
    assert.ok(w <= 6.5, `短名太長：${i.short}`);
    assert.equal(findSettingsRoute(i.route)?.item.path, i.path);
  }
});

test("功能總表：管理功能頁（admin/…）都要登記，只有明細與挑選頁例外", () => {
  const skip = new Set(["admin/orders/[id]", "admin/synonyms", "admin/mux-picker"]);
  const routes = [...layout.matchAll(/name="(admin\/[^"]+)"/g)].map((m) => m[1]!);
  for (const r of routes) if (!skip.has(r)) assert.ok(findSettingsRoute(r), `${r} 沒有加進功能總表（features/settings/menu.ts）`);
});

test("誰看得到照舊：一般會員看不到、審核員只有報名與帳務、超級管理員全部", () => {
  assert.equal(visibleGroups(who({})).length, 0);
  const rv = visibleGroups(who({ reviewer: true }));
  assert.deepEqual(rv.map((g) => g.key), ["pay"]);
  assert.deepEqual(rv[0]!.items.map((i) => i.title), ["報名審核", "對帳", "報名與營收報表"]);
  const sup = visibleGroups(who({ role: "admin", titles: ["超級管理員"], reviewer: true, canViewStats: true, courseRights: { manageEditors: true } }, { isHelper: true, staff: true }));
  assert.equal(sup.length, 13);
  assert.equal(sup.flatMap((g) => g.items).length, 36, "原本設定頁的 34 個管理功能一個都不能少（2026-12-08 新增：課表上傳進度、同步網頁檔案，共 36 個）");
  // 課表上傳進度：超級管理員與總部秘書看得到，會長看不到（杜杜龍 2026-12-08）
  const titlesOf = (m: Record<string, unknown>) => visibleGroups(who(m)).flatMap((g) => g.items).map((i) => i.title);
  assert.ok(titlesOf({ titles: ["總部秘書"] }).includes("課表上傳進度"));
  assert.ok(!titlesOf({ titles: ["總部秘書"] }).includes("同步網頁檔案"), "同步網頁檔案只有超級管理員");
  assert.ok(!titlesOf({ titles: ["會長"] }).includes("課表上傳進度"));
  // 會長：小編管理＋審核群組（網頁）；App 版沒有審核群組
  const pres = (isWeb: boolean) => visibleGroups(who({ titles: ["會長"], courseRights: { manageEditors: true } }, { isWeb })).flatMap((g) => g.items).map((i) => i.title);
  assert.deepEqual(pres(true), ["小編管理", "審核群組"]);
  assert.deepEqual(pres(false), ["小編管理"]);
  // 統計權限只開統計分析、使用統計（儲存空間仍限超級管理員）
  assert.deepEqual(visibleGroups(who({ canViewStats: true })).flatMap((g) => g.items).map((i) => i.title), ["統計分析", "使用統計"]);
});

test("找功能：名稱有中的排前面，也比對其他說法；只找得到自己看得到的", () => {
  const all = visibleGroups(who({ role: "admin", titles: ["超級管理員"], reviewer: true, canViewStats: true }, { staff: true, isHelper: true }));
  assert.deepEqual(searchSettings(all, "縮圖").slice(0, 2).map((h) => h.item.short).sort(), ["即時縮圖", "縮圖符號"].sort());
  assert.equal(searchSettings(all, " 對帳 ")[0]!.item.title, "對帳");
  assert.ok(searchSettings(all, "youtube").some((h) => h.item.title === "同步 YouTube 清單"), "不分大小寫");
  assert.ok(searchSettings(all, "徽章").some((h) => h.item.title === "徽章任務設定"));
  assert.equal(searchSettings(all, "").length, 0);
  assert.equal(searchSettings(visibleGroups(who({ reviewer: true })), "縮圖").length, 0);
});

test("常用：最近用的排最前面、同一個不重複、只列看得到的、最多 4 個", () => {
  const all = visibleGroups(who({ role: "admin", titles: ["超級管理員"], reviewer: true, canViewStats: true }));
  for (const p of ["/admin/orders", "/admin/keywords", "/admin/stats", "/admin/sharers", "/admin/thumbnails", "/admin/keywords"]) touchRecent(p);
  assert.deepEqual(recentItems(all).map((i) => i.path), ["/admin/keywords", "/admin/thumbnails", "/admin/sharers", "/admin/stats"]);
  assert.deepEqual(recentItems(visibleGroups(who({ reviewer: true }))).map((i) => i.path), ["/admin/orders"]);
});
