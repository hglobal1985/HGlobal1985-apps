/**
 * 「要你處理的事」的按鈕真的按一遍：聊天的 AI助理(報名與審核)、管理中心的「今天」；還有會員的「批次修改」。上線前會自己跑（apps/learn/scripts/press.mjs）。
 * 2026-12-27 真的發生過：在聊天室按「通過」，畫面自己先出錯、申請沒有送出去，還說成「網站正在升級中」。
 *   node apps/app/tests/live/buttons.mjs 8802
 */
import { base, check, done, ready, text, until, wait } from "./lib.mjs";

/** 整個畫面的字（下面跳出來的「已通過・復原」不在 #root 裡）。 */
const all = (p) => p.locator("body").innerText();
const BAD = /網站正在升級中|程式出了一點問題/;
/** 按了以後：有送到這一支、伺服器收下、畫面沒有說失敗。 */
async function pressed(ok, p, name, path, go) {
  const at = path.split("?")[0];
  const got = p.waitForResponse((r) => r.request().method() !== "GET" && new URL(r.url()).pathname === `/api/v3${at}`, { timeout: 6000 }).catch(() => null);
  await go();
  const r = await got;
  if (!r) return ok(false, `「${name}」按了沒有送出去（畫面說：${BAD.exec(await all(p))?.[0] ?? "什麼都沒說"}）`);
  ok(r.ok(), `「${name}」伺服器沒有收下：${r.status()} ${(await r.text().catch(() => "")).slice(0, 120)}`);
  await wait(300);
  ok(!BAD.test(await all(p)), `「${name}」送出去了，畫面卻說失敗`);
}
const todos = (p) => p.evaluate(() => fetch("/api/v3/todos").then((r) => r.json()));
/** 畫面上那一件的那一顆鈕（標題和按鈕在同一張卡裡）。 */
const buttonOf = async (p, title, label) => {
  const h = await p.evaluateHandle(([t, l]) => {
    const heads = [...document.querySelectorAll("#root *")].filter((e) => !e.childElementCount && e.textContent.trim() === t && e.getClientRects().length);
    for (let e = heads[0]; e && e.id !== "root"; e = e.parentElement) {
      const b = [...e.querySelectorAll('button,[role="button"]')].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === l);
      if (b) return b;
    }
    return null;
  }, [title, label]);
  return h.asElement();
};
/** 按一件；要先寫一句話的就寫好再送。 */
async function one(ok, p, t, b) {
  const el = await buttonOf(p, t.title, b.label);
  if (!el) return ok(false, `「${t.title}」找不到「${b.label}」`);
  await pressed(ok, p, `${t.title}・${b.label}`, b.path, async () => {
    await el.scrollIntoViewIfNeeded();
    await wait(450); // 捲動後那一下不算點
    await el.click();
    if (!b.ask) return;
    await p.locator("textarea:visible").last().fill("示範原因");
    await p.getByRole("button", { name: b.label, exact: true }).last().click();
  });
}
const orders = async (p) => (await todos(p)).groups.find((g) => g.kind === "order")?.items ?? [];
const of = (t, tone) => t.buttons.find((b) => b.tone === tone);

await check("AI助理(報名與審核)：報名的「通過」「退回」都送得出去，那一件會消失", async (ok, open) => {
  const { p } = await open({ as: "super", sw: false });
  // 以前的手機通知、信、手機桌面圖示帶的是舊網址：要到得了現在的那一頁。
  await p.goto(`${base}/chat?tab=notices`);
  ok(new URL(p.url()).pathname === "/chat/task", `舊的通知網址沒有帶到 AI助理：${p.url()}`);
  const [a, b] = await orders(p);
  ok(a && b, "示範資料裡沒有等人審核的報名，這一項沒有測到");
  if (!a || !b) return;
  await until(async () => (await text(p)).includes(a.title));
  await one(ok, p, a, of(a, "main"));
  const undo = await until(async () => /復原/.test(await all(p)), 3000);
  ok(await until(async () => !(await orders(p)).some((x) => x.id === a.id)), "通過以後，那一件還在");
  ok(undo, "通過以後沒有「復原」可以按");
  await one(ok, p, b, of(b, "no"));
  ok(await until(async () => !(await orders(p)).some((x) => x.id === b.id)), "退回以後，那一件還在");
});
await check("管理中心的「今天」：最上面那一件和「一起處理」都送得出去", async (ok, open) => {
  const { p } = await open({ as: "super", sw: false });
  await p.goto(`${base}/admin`);
  await ready(p);
  ok(await until(async () => /一起處理/.test(await text(p))), "沒有「一起處理」可以按");
  const sent = p.waitForResponse((r) => r.request().method() === "POST" && /\/api\/v3\/(demo\/todo|orders\/review|admin\/depot\/asks|id\/)/.test(r.url()), { timeout: 8000 }).catch(() => null);
  await p.getByText("一起處理").last().click();
  await wait(900);
  await p.getByRole("button", { name: /\d+ 件/ }).last().click();
  const r = await sent;
  ok(r?.ok(), r ? `伺服器沒有收下：${r.status()}` : "按了沒有送出去");
  await wait(300);
  ok(!BAD.test(await all(p)), "畫面說失敗");
});
await check("AI助理(報名與審核)：每一種要處理的事，主要那一顆都送得出去", async (ok, open) => {
  const { p } = await open({ as: "super", sw: false });
  await p.goto(`${base}/chat/task`);
  await ready(p);
  const list = (await todos(p)).groups.flatMap((g) => g.items.filter((t) => t.buttons?.length).slice(0, 1));
  ok(list.length >= 5, `只有 ${list.length} 種可以按，示範資料少了`);
  await until(async () => (await text(p)).includes(list[0].title));
  for (const t of list) await one(ok, p, t, of(t, "main") ?? t.buttons[0]);
});
await check("會員的「批次修改」：全選、改中心、發布、整批復原都送得出去", async (ok, open) => {
  const { p } = await open({ as: "super", sw: false });
  await p.goto(`${base}/admin/people`);
  await ready(p);
  const press = (words) => p.getByRole("button", { name: words }).last().click({ timeout: 8000 });
  await press("多選，批次修改");
  await pressed(ok, p, "全選篩選出來的", "/id/people/bulk/pick", () => press(/^全選篩選/));
  await press(/^批次修改 \d+ 位/);
  await p.getByRole("switch").nth(2).click({ timeout: 8000 });
  await p.getByText("請選擇").first().click();
  await wait(500);
  await pressed(ok, p, "先看會改到哪幾位", "/id/people/bulk/plan", () => p.getByText("示範二中心").last().click());
  await pressed(ok, p, "發布", "/id/people/bulk/save", () => press(/^發布 \d+ 位/));
  await until(async () => /已改好 \d+ 位/.test(await all(p)), 3000);
  const back = p.waitForResponse((r) => r.url().includes("/api/v3/undo/id.batch:"), { timeout: 6000 }).catch(() => null);
  await p.getByText("復原", { exact: true }).last().click();
  ok((await back)?.ok(), "「復原」沒有送出去，或伺服器沒有收下");
});
await done();
