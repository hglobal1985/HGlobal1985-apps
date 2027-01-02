/** 節日佈景（杜杜龍 2026-12-27）：App 以外的那幾樣也要一起換、過完節自己換回來；少一張圖就不可以上線。 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type Festival, PLAIN, SKIN_FILES, SKIN_LIST, skinFile } from "../src/shared.ts";
import { COLORS, type OtherSkin } from "../../../packages/skins/colors.ts";
import { STAGE_SKINS } from "../../../packages/skins/stage.ts";
import { dress } from "../src/domains/line/dress.ts";
import { menuVersion } from "../src/domains/line/menu.ts";
import { digestMail } from "../src/domains/notices/mail.ts";
import { weeklyMail, type Report } from "../src/domains/notices/weekly-mail.ts";
import { offlinePage } from "../src/shell/down.ts";
import { storedAt } from "../src/shell/stored.ts";
import { SHELL } from "./cards.ts";
import { pic, start } from "./line-world.ts";
import { world } from "./world.ts";

/** 今天就在過節（前後各一天）。 */
const day = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const NOW: Festival[] = [{ id: "xmas", title: "耶誕節", skin: "xmas", on: true, when: { how: "once", from: day(-1), to: day(2) } }];
const PUBLIC = join(import.meta.dirname, "../../app/public");

test("每一款節日佈景：桌面圖示、預覽圖、LINE 選單、信的橫圖都有，尺寸和原本的一樣", () => {
  /** PNG 的寬和高寫在檔案開頭。 */
  const size = (file: string): string => {
    const b = readFileSync(join(PUBLIC, file));
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  };
  for (const { id } of SKIN_LIST.filter((x) => x.id !== "classic")) {
    assert.ok(STAGE_SKINS[id], "短影音和先畫的外框也要有這一款");
    assert.ok(STAGE_SKINS[id]!.css.startsWith(`html[data-skin=${id}]{--g:`), "整套顏色變數要接上：短影音最上面的標題卡（第㉙樣）、主選單、按鈕才會一起換");
    assert.ok(offlinePage().includes(`[data-skin="${id}"]`), "升級中、沒有網路的頁也要有這一款");
    // 圖檔還沒做的先用平常的（npm run skins 會列在欠的裡面）。
    if (!COLORS[id as OtherSkin].files) continue;
    for (const name of [...SKIN_FILES, PLAIN[id].top!]) {
      const path = `/skins/${id}/${name}`;
      assert.ok(existsSync(PUBLIC + path), `少了 ${path}：照 packages/skins/xmas/art.mjs 做一張`);
      assert.ok(storedAt(path), `${path} 在正式站沒有地方放`);
      if (name.endsWith(".png")) assert.equal(size(path), size(name), path);
    }
    // LINE 的選單底圖最多 1 MB。
    for (const name of ["line-menu.png", "line-menu-bound.png"]) assert.ok(readFileSync(join(PUBLIC, `skins/${id}/${name}`)).length < 1_000_000);
  }
});
test("過節時：桌面圖示、預覽圖、給其他 App 問的都換；過完節照原本的", async () => {
  const files = { "/manifest.webmanifest": { name: "寰宇大學", icons: ["icon-192.png", "icon-512.png", "icon-maskable-512.png"].map((x) => ({ src: `/${x}?v=2`, sizes: "x", type: "image/png" })) } };
  const see = async (fest?: Festival[]) => {
    const g = (await world({ files, ...(fest ? { fest } : {}) })).as("guest");
    const m = (await (await g.raw("/manifest.webmanifest")).json()) as { icons: { src: string; sizes: string }[] };
    const now = (await g.get("/skins/now")).body as { now: { skin: string } | null };
    return { icons: m.icons.map((x) => x.src), sizes: m.icons.map((x) => x.sizes), now: now.now?.skin ?? null };
  };
  const plain = await see();
  assert.deepEqual([plain.icons[0], plain.now], ["/icon-192.png?v=2", null]);
  const xmas = await see(NOW);
  assert.deepEqual([xmas.icons, xmas.now], [["icon-192.png", "icon-512.png", "icon-maskable-512.png"].map((x) => skinFile("xmas", x as "icon-192.png")), "xmas"]);
  assert.deepEqual(xmas.sizes, plain.sizes);
  // 關掉的那一檔不算。
  assert.equal((await see([{ ...NOW[0]!, on: false }])).now, null);
});
test("LINE 下方選單：過節自己換成那一款，過完自己換回來；讀不到設定就先不動", async () => {
  const w = await start({ fest: NOW });
  for (const [name, n] of [["line-menu.png", 1], ["line-menu-bound.png", 2]] as const) {
    await w.env.MEDIA.put(`static-web/${name}`, pic(n));
    await w.env.MEDIA.put(`static-web/skins/xmas/${name}`, pic(`耶誕${n}`));
  }
  let n = 0;
  const sent: number[] = [];
  w.o.on((c) => {
    if (!c.url.pathname.includes("richmenu")) return null;
    if (c.url.pathname.endsWith("/content")) sent.push(1);
    return Response.json(c.method === "POST" && c.url.pathname.endsWith("/richmenu") ? { richMenuId: `menu-${++n}` } : {});
  });
  const version = () => w.one("SELECT version AS v, error AS e FROM line_menu");
  await w.cron("line.menu");
  assert.deepEqual(version(), { v: menuVersion("xmas"), e: "" });
  await w.cron("line.menu");
  assert.equal(sent.length, 2, "同一檔只做一次");
  assert.equal((await w.as("super").put("/admin/settings/festivals", { change: { list: [{ ...NOW[0]!, on: false }] } })).status, 200);
  w.env.MEMORY!.versionsAt = 0;
  await w.cron("line.menu");
  assert.deepEqual([version().v, sent.length], [menuVersion("classic"), 4]);
});
test("LINE 卡片只換顏色，字和按鈕不變；平常的原封不動", () => {
  const card = [{ type: "flex", altText: "已上傳", contents: { body: { color: PLAIN.classic.main, text: "已上傳成功" }, line: PLAIN.classic.line } }, { type: "text", text: PLAIN.classic.main }] as never[];
  assert.equal(dress(card, "classic"), card);
  const [a, b] = dress(card, "xmas") as any[];
  assert.deepEqual([a.contents.body, a.contents.line, b.text], [{ color: PLAIN.xmas.main, text: "已上傳成功" }, PLAIN.xmas.line, PLAIN.classic.main]);
});
test("每週學習報告信換成那一款，內容一字不差；通知信不換", () => {
  const r: Report = {
    week: "2026-12-14", name: "林示範", mine: { days: 3, lessons: 5, minutes: 60, done: 1, reels: 9, badges: 0 }, last: null, beats: 40, badgeNames: [], resume: null, picks: [], hot: [], quote: "今天也要往前一步",
    site: { members: 10, lessons: 20, newLessons: 1, hours: 3, views: 4, newCourses: [], newCourseN: 0 },
  } as never;
  const [plain, xmas] = [weeklyMail(r, "t"), weeklyMail(r, "t", "xmas")];
  const words = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, "");
  assert.equal(words(xmas.html), words(plain.html));
  assert.equal(xmas.subject, plain.subject);
  assert.ok(xmas.html.includes(`/skins/xmas/${PLAIN.xmas.top}`) && xmas.html.includes(PLAIN.xmas.main) && !plain.html.includes("/skins/"));
  assert.ok(!digestMail(null, []).html.includes("/skins/"));
});
test("停機頁：知道是哪一檔就寫在網頁上，讀不到也照樣打得開", async () => {
  const w = await world({ fest: NOW, env: { CLOSED: "1" } });
  const res = await w.as("guest").raw("/find", { headers: { accept: "text/html" } });
  const html = await res.text();
  assert.equal(res.status, 503);
  assert.match(html, /<html[^>]* data-fest="[^"]*xmas/);
});
test("佈景記號：網頁、開機資料、切回來問的那一支、離線程式順便問的，都說同一個；後台一改馬上不一樣；讀不到就說不知道", async () => {
  const w = await world({ files: { "/shell.json": { ...SHELL, look: "files1", skins: { xmas: { css: "", guide: "" } } } } });
  const g = w.as("guest");
  const seen = async () => {
    const page = await g.raw("/find", { headers: { accept: "text/html" } });
    const have = await g.raw("/", { headers: { "service-worker-navigation-preload": "have" } });
    assert.equal(have.status, 204);
    const all = [page.headers.get("x-hg-look"), /<html[^>]* data-look="([^"]*)"/.exec(await page.text())?.[1], (await g.get("/boot")).body.look, (await g.get("/version")).body.look, have.headers.get("x-hg-look")];
    assert.equal(new Set(all).size, 1, JSON.stringify(all));
    return all[0];
  };
  assert.equal(await seen(), "files1/classic/");
  assert.equal((await w.as("super").put("/admin/settings/festivals", { change: { list: NOW } })).status, 200);
  w.env.MEMORY!.versionsAt = 0; // 正式站每五秒看一次設定有沒有改
  assert.match((await seen())!, /^files1\/xmas\/xmas/);
  // 設定讀不到：不可以說成「平常的樣子」，手機會把過節的畫面換掉。
  const real = w.env.DB.prepare;
  const bad = await world({ files: { "/shell.json": { ...SHELL, look: "files1" } } });
  Object.assign(bad.env.DB, { prepare: (q: string) => { if (/settings/.test(q)) throw new Error("資料庫忙"); return real.call(bad.env.DB, q); } });
  assert.equal((await bad.as("guest").get("/version")).body.look, "");
});
test("試用佈景：只有他自己的畫面換，給其他 App 問的、信、LINE 都不變；一般會員開始不了；結束就回正式的檔期", async () => {
  const w = await world({ fest: [], files: { "/shell.json": { ...SHELL, look: "files1", skins: { cny: { css: "", guide: "" } } } } });
  const go = (who: string, path: string) => w.as(who as never).raw(path);
  const on = await go("super", "/preview/skin/cny?to=/admin/festivals");
  const cookie = on.headers.get("set-cookie") ?? "";
  assert.deepEqual([on.status, on.headers.get("location")], [302, "/admin/festivals"]);
  assert.match(cookie, /hg_skin=cny;.*Max-Age=86400/);
  for (const who of ["guest", "partner"]) assert.ok(!(await go(who, "/preview/skin/cny")).headers.get("set-cookie")?.includes("hg_skin"), who);
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "/a\nb"]) assert.equal((await go("super", `/preview/skin/cny?to=${encodeURIComponent(bad)}`)).headers.get("location"), "/home", bad);
  assert.ok(!(await go("super", "/preview/skin/nothing")).headers.get("set-cookie")?.includes("hg_skin="));
  const wearing = { headers: { accept: "text/html", cookie: "hg_skin=cny" } };
  const page = await w.as("guest").raw("/find", wearing);
  assert.match(page.headers.get("x-hg-look") ?? "", /^files1\/cny\/try-cny/);
  assert.match(await page.text(), /<html[^>]* data-fest="[^"]*try-cny/);
  const boot = (await (await w.as("guest").raw("/api/v3/boot", { headers: { cookie: "hg_skin=cny" } })).json()) as { festivals: { skin: string }[]; look: string };
  assert.deepEqual(boot.festivals.map((r) => r.skin), ["cny"]);
  const now = (await (await w.as("guest").raw("/api/v3/skins/now", { headers: { cookie: "hg_skin=cny" } })).json()) as { now: unknown };
  assert.equal(now.now, null, "別的 App 問的是正式的檔期");
  const off = await go("guest", "/preview/skin/off?to=/me");
  assert.match(off.headers.get("set-cookie") ?? "", /hg_skin=;.*Max-Age=0/);
  assert.equal(off.headers.get("location"), "/me");
  assert.match((await w.as("guest").raw("/find", { headers: { accept: "text/html" } })).headers.get("x-hg-look") ?? "", /classic/);
});
