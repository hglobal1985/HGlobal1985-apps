// 設定頁功能總表的測試（杜杜龍 2026-12-08 設定頁整合）：功能頁漏登記、權限放寬、搜尋或常用壞掉會在這裡被抓到。
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { SETTINGS_GROUPS, SETTINGS_SECTIONS, tabEntries, canSeeItem, findSettingsRoute, recentItems, searchSettings, touchRecent, visibleGroups, type SettingsCtx } from "../src/features/settings/menu.ts";
import { PERM_PAGES, permPageOf } from "../../launch/src/contract/perm.ts";
import { canUsePage, canUseSuperPage } from "../src/features/perm/access.ts";

const root = new URL("..", import.meta.url).pathname;
const layout = readFileSync(`${root}app/_layout.tsx`, "utf8");
const everything = SETTINGS_GROUPS.flatMap((g) => g.items);
/** 有自己頁面的功能；點了直接開別的網站的（url）另外測。 */
const items = everything.filter((i) => !i.url);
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

test("功能總表：頁面在別的網站的（用量保全）自成一組、只有超級管理員看得到、搜尋「保全」找得到", () => {
  const out = everything.filter((i) => i.url);
  assert.deepEqual(out.map((i) => i.url), ["https://id.hglobal1985.com/admin#usage"]);
  for (const i of out) {
    assert.equal(i.path, i.url, "常用與清單用網址當代號");
    assert.equal(findSettingsRoute(i.route)!.group.items.length, 1, "同組分頁只能換到自己的頁面，所以要自成一組");
    assert.ok(!layout.includes(`name="${i.route}"`) && !permPageOf(i.route));
  }
  const sup = visibleGroups(who({ role: "admin", titles: ["超級管理員"] }));
  for (const q of ["保全", "用量保全", "恢復"]) assert.equal(searchSettings(sup, q)[0]?.item.title, "用量保全", q);
  assert.equal(searchSettings(visibleGroups(who({ titles: ["總部秘書"] })), "保全").length, 0);
});

test("功能總表：管理功能頁（admin/…）都要登記，只有明細與挑選頁例外", () => {
  const skip = new Set(["admin/orders/[id]", "admin/synonyms", "admin/mux-picker", "admin/source-lab-reel"]); // source-lab-reel＝「影片來源測試」裡的短影音試播子頁
  const routes = [...layout.matchAll(/name="(admin\/[^"]+)"/g)].map((m) => m[1]!);
  for (const r of routes) if (!skip.has(r)) assert.ok(findSettingsRoute(r), `${r} 沒有加進功能總表（features/settings/menu.ts）`);
});

test("誰看得到照舊：一般會員看不到、審核員只有報名與帳務、超級管理員全部", () => {
  assert.equal(visibleGroups(who({})).length, 0);
  const rv = visibleGroups(who({ reviewer: true }));
  assert.deepEqual(rv.map((g) => g.key), ["pay"]);
  assert.deepEqual(rv[0]!.items.map((i) => i.title), ["報名審核"]); // 2026-12-14 全站取消繳費：對帳、報名與營收報表已移除
  const sup = visibleGroups(who({ role: "admin", titles: ["超級管理員"], reviewer: true, canViewStats: true, courseRights: { manageEditors: true } }, { isHelper: true, staff: true }));
  assert.equal(sup.length, 18); // 2026-12-24 加：用量保全（自成一組，點了開會員中心）
  // 2026-12-17 設定頁重新分類：六大類、17 組（回報與檢舉合併、AI 與搜尋合併、備份併入全站設定、新增分享與通知）； 2026-12-16 全盤重新分類：新增「逐字稿與字幕」「LINE 官方帳號」兩組； 2026-12-16 後台整併：新增「規則總覽」一組； 2026-12-16 「AI 與搜尋」拆成「AI 中心」與「搜尋」；2026-12-15 新增「問題回報」一組；2026-12-11 新增「Line儲存櫃」一組
  assert.equal(sup.flatMap((g) => g.items).length, 85, "（2026-12-24 新增：額度與花費、用量保全，共 85 個；2026-12-23 新增：重複影片、主動提醒，共 83 個；同日新增：影片來源測試〔短期〕，共 81 個；同日新增：LINE 引導頁，共 80 個；2026-12-22 移除：問題回報，共 79 個；；2026-12-22 新增：短影音推薦、短影音成效、介面樣式，共 80 個；同日新增：全站統計總覽，共 77 個；同日新增：短影音播放頻率，共 76 個；2026-12-21 新增：首頁短影音設定，共 75 個；同日新增：同頻空間演算法，共 74 個；同日新增：檔案標籤圖示與網址，共 73 個；同日新增：AI 挑封面，共 72 個；同日新增：標籤申請，共 71 個；2026-12-20 新增：分類圖片，共 70 個；同日新增：會員帳號合併，共 69 個；同日新增：沒人在用的圖，共 68 個；2026-12-19 新增：檔案下載格式，共 67 個；同日新增：檔案總管管理，共 66 個；2026-12-18 新增：會後會優先的中心，共 65 個；同日新增：聊天秘書，共 64 個；同日新增：逐字稿改錯字審核，共 63 個；2026-12-17 新增：逐字稿詞庫，共 62 個；同日新增：逐字稿音檔容量，共 61 個；2026-12-16 新增：逐字稿批次設定，共 60 個；2026-12-17 新增：逐字稿批次，共 59 個；同日新增：YouTube 取得聲音，共 58 個；2026-12-16 新增：AI 逐字稿額度，共 57 個；同日新增：誰看得到的名稱，共 56 個；同日新增：停車場清單，共 55 個；同日新增：儲存櫃權限例外，共 54 個；同日新增：非寰宇可瀏覽內容，共 53 個；同日新增：LINE 收回設定，共 52 個；同日新增：年資容量獎勵，共 51 個；同日新增：儲存櫃資格與容量，共 50 個；同日新增：人名簿，共 49 個；同日中央 2026-12-16.4：移除寰宇判斷名單，共 48 個；同日新增：寰宇判斷名單，共 49 個；2026-12-15 新增：至尊模式功能總覽，共 48 個；2026-12-15 新增：LINE 綁定狀況，共 47 個；2026-12-15 新增：問題回報，共 46 個；同日新增人名關聯規則，共 45 個；2026-12-15「我」頁按鈕順序改到「我」頁工具列的「編輯」，共 44 個；同日永久移除我的書櫃：拿掉書櫃管理，共 45 個；2026-12-14 取消繳費：移除對帳、報名與營收報表，新增報名人數統計，審核群組改成審核人員，共 46 個；2026-12-13 新增：LINE 自動回覆、預覽版與功能開關，共 47 個；2026-12-12 新增：團隊學習看板，共 45 個；同日新增：Line儲存櫃規則，共 44 個；2026-12-11 再新增：Line儲存櫃的會員空間統計、Line儲存櫃設定，共 43 個）原本設定頁的 34 個管理功能一個都不能少（2026-12-08 新增：課表上傳進度、同步網頁檔案；2026-12-10 新增：功能權限設定、附件圖示、影片封面規則；2026-12-11 新增：夫妻管理、小圓圖規則、系列卡，共 42 個）");
  // 課表上傳進度：超級管理員與總部秘書看得到，會長看不到（杜杜龍 2026-12-08）
  const titlesOf = (m: Record<string, unknown>) => visibleGroups(who(m)).flatMap((g) => g.items).map((i) => i.title);
  assert.ok(titlesOf({ titles: ["總部秘書"] }).includes("課表上傳進度"));
  assert.ok(!titlesOf({ titles: ["總部秘書"] }).includes("同步網頁檔案"), "同步網頁檔案只有超級管理員");
  assert.ok(!titlesOf({ titles: ["會長"] }).includes("課表上傳進度"));
  // 會長：只有小編管理（2026-12-14 審核群組改成「審核人員」，只有超級管理員設定）
  const pres = (isWeb: boolean) => visibleGroups(who({ titles: ["會長"], courseRights: { manageEditors: true } }, { isWeb })).flatMap((g) => g.items).map((i) => i.title);
  assert.deepEqual(pres(true), ["小編管理"]);
  assert.deepEqual(pres(false), ["小編管理"]);
  // 統計權限只開統計分析、使用統計（儲存空間仍限超級管理員）
  assert.deepEqual(visibleGroups(who({ canViewStats: true })).flatMap((g) => g.items).map((i) => i.title), ["全站統計總覽", "統計分析", "使用統計"]); // 2026-12-22 加：全站統計總覽
});

test("找功能：名稱有中的排前面，也比對其他說法；只找得到自己看得到的", () => {
  const all = visibleGroups(who({ role: "admin", titles: ["超級管理員"], reviewer: true, canViewStats: true }, { staff: true, isHelper: true }));
  assert.deepEqual(searchSettings(all, "縮圖").slice(0, 1).map((h) => h.item.short), ["即時縮圖"]);
  assert.equal(searchSettings(all, " 審核人員 ")[0]!.item.title, "審核人員");
  assert.ok(searchSettings(all, "youtube").some((h) => h.item.title === "同步影片清單"), "不分大小寫");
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

// ---------- 功能權限模組（杜杜龍 2026-12-10）----------
test("功能權限：功能總表的每一頁都登記在權限總表（反過來也是），名稱一致", () => {
  for (const i of items) {
    const page = permPageOf(i.route);
    assert.ok(page, `${i.route} 沒有登記在權限總表（apps/launch/src/contract/perm.ts 的 PERM_PAGES）——新增設定功能頁兩邊都要加`);
    assert.equal(page!.title, i.title, `${i.route} 在兩份總表的名稱不一樣`);
  }
  for (const p of PERM_PAGES) {
    assert.ok(findSettingsRoute(p.route), `權限總表的 ${p.route} 不在功能總表裡`);
    for (const c of p.children ?? []) assert.ok(layout.includes(`name="${c}"`), `權限總表 ${p.route} 的子頁 ${c} 不存在`);
  }
});

test("功能權限：分配的權限疊在內建規則上——開放型可以開放、限制型只能限制、關閉一律不能用", () => {
  const m = (perm: Record<string, string> | null, extra: Record<string, unknown> = {}) => ({ sub: "x", name: "x", role: "student", titles: [], reviewer: false, ...extra, ...(perm ? { perm: { pages: perm, hidden: [] } } : {}) }) as never;
  // 沒有設定＝照內建
  assert.equal(canUseSuperPage(m(null), "admin/keywords"), false);
  assert.equal(canUseSuperPage(m(null, { titles: ["超級管理員"] }), "admin/keywords"), true);
  // 開放型：被開放（只能看／可以用）就能進；關閉就不能
  assert.equal(canUseSuperPage(m({ "admin/keywords": "view" }), "admin/keywords"), true);
  assert.equal(canUseSuperPage(m({ "admin/keywords": "edit" }), "admin/keywords"), true);
  assert.equal(canUsePage(m({ "admin/stats": "none" }, { canViewStats: true }), "admin/stats", true), false);
  // 限制型：就算規則寫了只能看，本來沒有的身分還是進不去；本來有的被關閉就進不去
  assert.equal(canUsePage(m({ "admin/orders/index": "view" }), "admin/orders/index", false), false);
  assert.equal(canUsePage(m({ "admin/orders/index": "view" }, { reviewer: true }), "admin/orders/index", true), true);
  assert.equal(canUsePage(m({ "admin/orders/index": "none" }, { reviewer: true }), "admin/orders/index", true), false);
  // 子頁（報名詳情）跟著母頁
  assert.equal(canUsePage(m({ "admin/orders/index": "none" }, { reviewer: true }), "admin/orders/[id]", true), false);
  // 設定頁清單：課務被開放關鍵字管理 → 只多這一項；審核員被關掉報名審核 → 什麼都沒有
  const ctx = (member: unknown): SettingsCtx => ({ member: member as never, isWeb: true, isHelper: false, staff: false });
  assert.deepEqual(visibleGroups(ctx(m({ "admin/keywords": "edit" }))).flatMap((g) => g.items).map((i) => i.title), ["關鍵字管理"]);
  assert.deepEqual(visibleGroups(ctx(m({ "admin/orders/index": "none" }, { reviewer: true }))).flatMap((g) => g.items).map((i) => i.title), []);
  // 統計兩頁各自判斷：只開放統計分析，使用統計的入口不會跟著出現
  assert.deepEqual(visibleGroups(ctx(m({ "admin/stats": "view" }))).flatMap((g) => g.items).map((i) => i.title), ["統計分析"]);
  assert.equal(canSeeItem(items.find((i) => i.route === "admin/perms")!, ctx(m({ "admin/perms": "edit" }))), false, "鎖住的頁面永遠照內建（只有超級管理員）");
});

test("後台整併（2026-12-16）：家族在同組分頁只佔一格，只看得到一頁時用那一頁自己的名字", () => {
  const sup = visibleGroups(who({ role: "admin", titles: ["超級管理員"], courseRights: { manageEditors: true } }, { staff: true }));
  const people = sup.find((g) => g.key === "people")!;
  assert.deepEqual(tabEntries(people.items).map((e) => e.short), ["負責人", "職務權限", "非寰宇內容"]);
  assert.deepEqual(tabEntries(people.items)[1]!.items.map((i) => i.short), ["職務指派", "小編管理", "功能權限"]);
  const locker = sup.find((g) => g.key === "locker")!;
  assert.equal(tabEntries(locker.items)[0]!.title, "儲存櫃會員");
  // 2026-12-16 全盤重新分類：Line儲存櫃只剩儲存櫃本身的設定；逐字稿、LINE 官方帳號各自一組
  assert.deepEqual(tabEntries(locker.items).map((e) => e.short), ["儲存櫃會員", "資格與容量", "壓縮設定", "檔案下載", "檔案格式"]); // 2026-12-19 加：檔案總管管理、檔案下載格式
  assert.deepEqual(tabEntries(sup.find((g) => g.key === "transcribe")!.items).map((e) => e.short), ["逐字稿批次", "詞庫", "改錯字審核", "逐字稿額度", "聲音檔"]); // 2026-12-17：批次＋批次設定、YouTube 聲音＋音檔容量各合成一格
  // 2026-12-17 六大類：每一組都屬於某一類，順序照大類排
  assert.ok(SETTINGS_GROUPS.every((g) => SETTINGS_SECTIONS.some((x) => x.key === g.section)));
  assert.deepEqual([...new Set(SETTINGS_GROUPS.map((g) => g.section))], SETTINGS_SECTIONS.map((x) => x.key));
  for (const g of SETTINGS_GROUPS) assert.ok(tabEntries(g.items).length <= 5, `${g.title} 的分頁太多`);
  assert.deepEqual(sup.find((g) => g.key === "line")!.items.map((i) => i.short), ["自動回覆", "收回設定", "LINE選單", "引導頁"]);
  assert.deepEqual(sup.find((g) => g.key === "sharers")!.items.map((i) => i.short), ["人名簿", "分享者綁定", "帳號合併", "夫妻管理", "人名關聯"]);
  assert.equal(sup.find((g) => g.key === "rules")!.items.length, 5);
  // 會長只看得到小編管理：不顯示家族名稱
  const pres = visibleGroups(who({ titles: ["會長"], courseRights: { manageEditors: true } }));
  assert.deepEqual(tabEntries(pres.flatMap((g) => g.items)).map((e) => e.title), ["小編管理"]);
});
