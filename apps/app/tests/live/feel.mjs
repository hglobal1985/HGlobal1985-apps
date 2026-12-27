/**
 * 每一頁共用的手感：分頁、上一頁、面板、確認、提示、頁首、簡單畫面、壞掉和沒網路時的樣子（docs/new/list/0-帶頭.md 0-018…0-088）。
 *   node apps/app/tests/live/feel.mjs 8802            全部（要先開著本機網站）
 *   node apps/app/tests/live/feel.mjs 8802 面板 分頁    只跑名字裡有這些字的
 */
import { base, check, done, near, pathOf, ready, scrollTo, text, topOf, until, wait } from "./lib.mjs";

const kit = async (open, part, o) => {
  const { p, ctx } = await open(o);
  await p.goto(`${base}/dev/kit?part=${part}`, { waitUntil: "commit" });
  await ready(p, 200);
  await until(() => p.evaluate(() => document.querySelectorAll('[data-scroll="main"] [role="status"]').length < 3));
  return { p, ctx };
};
const btn = (p, name) => p.getByRole("button", { name, exact: true }).last();
const sheet = (p) => p.locator('[aria-modal="true"]').last();
const sheets = (p) => p.locator('[aria-modal="true"]').count();
const tab = (p, name) => p.locator(`a:visible, [role="link"]:visible, [role="tab"]:visible, button:visible`).filter({ hasText: name }).last();
const boxOf = (l) => l.boundingBox();
/** 一頁一頁打開：畫得出來、沒有哪一塊壞掉、還換得了分頁。 */
async function walk(ok, p, paths) {
  for (const path of paths) {
    await p.goto(base + path, { waitUntil: "commit" });
    ok(await ready(p), `${path} 沒有畫出來`);
    ok(!/這裡暫時打不開|暫時出了點問題/.test(await text(p)), `${path} 有一塊壞了`);
  }
  await p.goto(`${base}/me`, { waitUntil: "commit" });
  await ready(p);
  await tab(p, "找課").click();
  ok(await until(async () => pathOf(p) === "/find"), "換不了分頁");
}
/** 手指從 a 拖到 b。 */
async function drag(p, a, b, steps = 8, hold = 0) {
  const c = await p.context().newCDPSession(p);
  const at = (x, y) => [{ x, y }];
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(...a) });
  if (hold) await wait(hold);
  for (let i = 1; i <= steps; i++) {
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps) });
    await wait(16);
  }
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const LIST = [
  ["分頁：五個、每個記得自己的位置、再點一次回最上面", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 600), "找課沒有畫出來");
    for (const t of ["首頁", "找課", "短影音", "聊天", "我的"]) ok((await tab(p, t).count()) > 0, `底部沒有「${t}」`);
    await scrollTo(p, 500);
    const at = await topOf(p);
    await tab(p, "我的").click();
    ok(await until(async () => pathOf(p) === "/me"), "沒有換到我的");
    await tab(p, "找課").click();
    ok(await until(async () => pathOf(p) === "/find" && near(await topOf(p), at)), `回到找課應該在 ${at}，現在 ${await topOf(p)}`);
    ok(await ready(p), "找課沒有畫出來");
    await scrollTo(p, 60);
    await tab(p, "我的").click();
    ok(await until(async () => pathOf(p) === "/me"), "沒有換到我的");
    await scrollTo(p, 300);
    const y = await topOf(p);
    await tab(p, "首頁").click();
    ok(await until(async () => pathOf(p) === "/home"), "沒有換到首頁");
    await tab(p, "我的").click();
    ok(await until(async () => pathOf(p) === "/me" && near(await topOf(p), y)), `回到我的應該在 ${y}，現在 ${await topOf(p)}`);
    await tab(p, "我的").click();
    ok(await until(async () => (await topOf(p)) === 0), "再點一次沒有回到最上面");
  }],
  ["找課：第一個畫面每次進來、重新整理換一批封面；按返回停在同一個地方、同一批；大家常找只有一列", async (ok, open) => {
    const { p } = await open();
    const RAIL = '[role="navigation"][aria-label="找課的分區"]';
    const rail = (name) => p.locator(`${RAIL} button:visible`).filter({ hasText: name }).last();
    const zone = () => p.evaluate((sel) => document.querySelector(`${sel} [aria-current="true"]`)?.textContent ?? "", RAIL);
    // 第一個畫面右邊的每一張封面（只看露出來的）。
    const covers = () => p.evaluate((sel) => {
      const box = [...document.querySelectorAll(sel)].find((e) => e.offsetParent)?.getBoundingClientRect();
      return box ? [...document.querySelectorAll('a[aria-label][href*="in="], a[aria-label][href^="/"]')].filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.left >= box.right - 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1; }).map((e) => e.getAttribute("href")).join(" ") : "";
    }, RAIL);
    const home = () => until(async () => pathOf(p) === "/find" && !/in=/.test(p.url()) && (await zone()) === "" && (await covers()) !== "");
    /** 示範的課不多，剛好挑到一樣的機會不小：多試幾次，有一次不一樣就算有換。 */
    const changes = async (was, again) => {
      for (let i = 0; i < 6; i++) if ((await again(), await home()) && (await covers()) !== was) return true;
      return false;
    };
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await home(), "找課沒有畫出來");
    ok(await changes(await covers(), () => p.reload()), "重新整理沒有換一批封面");
    ok(await changes(await covers(), async () => {
      await tab(p, "聊天").click();
      await until(async () => pathOf(p) === "/chat");
      await tab(p, "找課").click();
    }), "換分頁回來沒有換一批封面");
    const same = await covers();
    await p.locator('a[href*="in=person"]:visible').first().click();
    ok(await until(async () => /in=person/.test(p.url())), "寰宇明星沒有在原地打開");
    await wait(600);
    await p.goBack();
    ok(await until(async () => !/in=/.test(p.url()) && (await covers()) === same), `打開一位再返回，封面換掉了：${same} → ${await covers()}`);
    await rail("安麗資源").click();
    ok(await until(async () => (await zone()) === "安麗資源"), "點左邊沒有跳到那一區");
    await wait(900);
    await p.locator('[aria-label="安麗資源，全部"]:visible').first().click();
    ok(await until(async () => /by=head&value=amway/.test(p.url())), "「全部」沒有打開整頁");
    await wait(600);
    await p.goBack();
    ok(await until(async () => pathOf(p) === "/find" && (await zone()) === "安麗資源"), "從整頁回來沒有停在同一區");
    const tags = await p.evaluate(() => { const l = [...document.querySelectorAll('[role="group"][aria-label="大家常找"] button')].map((e) => Math.round(e.getBoundingClientRect().top)); return [l.length, new Set(l).size]; });
    ok(tags[0] > 0 && tags[0] <= 20 && tags[1] === 1, `大家常找應該只有一列、最多二十個，現在 ${tags[0]} 個、${tags[1]} 列`);
    await tab(p, "首頁").click();
    for (let i = 0; i < 2; i++) {
      await until(async () => pathOf(p) === "/home");
      const more = p.locator('[data-scroll="main"] a[href="/find?head=people"]').first();
      if (!(await more.count())) break;
      await more.click();
      ok(await until(async () => (await zone()) === "寰宇明星"), `第 ${i + 1} 次按首頁的捷徑沒有跳到那一區`);
      await wait(500);
      await tab(p, "首頁").click();
    }
  }],
  ["舊 iPhone（沒有這幾年的新功能）：每一種頁都畫得出來，不會整片空白", async (ok, open) => {
    const { p } = await open({ old: true });
    await walk(ok, p, ["/find", "/home", "/chat", "/me", "/night/2026?1", "/course/c-night/comments", "/files"]);
  }],
  ["封鎖 Cookie 的手機（什麼都不能記）：每一種頁都畫得出來", async (ok, open) => {
    const { p } = await open({ as: "guest", shut: true });
    await walk(ok, p, ["/find", "/home", "/chat", "/me", "/night/2026?1", "/listen", "/files"]);
    await p.goto(`${base}/gate`, { waitUntil: "commit" });
    ok(await until(async () => /LINE/.test(await text(p))), "登入頁沒有畫出來");
  }],
  ["上一頁：從外面連結直接進到一門課，按返回到上一層", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/901/9`, { waitUntil: "commit" });
    ok(await ready(p), "課程沒有畫出來");
    await p.getByRole("button", { name: /返回|上一頁/ }).or(p.getByRole("link", { name: /返回|上一頁/ })).first().click();
    ok(await until(async () => pathOf(p) !== "/901/9"), "按返回沒有動");
    ok(await until(async () => (await text(p)).length > 30), "返回以後是空白的");
  }],
  ["自己網站的網址裡夾著別的網址：一律留在自己的網站", async (ok, open) => {
    const { p } = await open();
    const at = "//127.0.0.1:9/x";
    const stay = async (what) => ok(await until(async () => p.url() === `${base}/127.0.0.1:9/x` || p.url() === `${base}/`), `${what}：到了 ${p.url()}`);
    await p.goto(`${base}/gate?back=${encodeURIComponent(at)}`, { waitUntil: "commit" });
    await stay("登入頁");
    const send = { kind: "course", id: "c-night", body: base + at };
    await p.evaluate((x) => fetch("/api/v3/comments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(x) }), send);
    await p.goto(`${base}/night/2026`, { waitUntil: "commit" });
    ok(await ready(p), "課程沒有畫出來");
    const link = p.getByText(base + at, { exact: true }).first();
    if (!(await until(() => link.isVisible(), 1500))) await p.getByText(/^留言/).first().click();
    ok(await until(() => link.isVisible()), "看不到那則留言");
    await link.click();
    await stay("留言裡的網址");
  }],
  ["上一頁：從主畫面打開，最後一頁先提示再按一次", async (ok, open) => {
    // 電腦版的瀏覽器用 Esc 代替手機的返回鍵。這是安卓才有的，整套假裝舊 iPhone（OLD=1）時這一項照樣用安卓。
    const { p } = await open({ icon: true, old: false, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" });
    await p.goto(`${base}/home`, { waitUntil: "commit" });
    ok(await ready(p), "首頁沒有畫出來");
    await wait(3500);
    const said = () => p.evaluate(() => /再按一次就離開/.test(document.body.innerText));
    await p.keyboard.press("Escape");
    ok(await until(said, 2000), "沒有出現「再按一次」");
    await tab(p, "找課").click();
    await until(async () => pathOf(p) === "/find");
    await ready(p);
    await wait(3000);
    await p.locator('[data-scroll="main"] a[href="/recipes"]:visible').first().click();
    ok(await until(async () => pathOf(p) !== "/find"), "點不進去");
    await wait(600);
    await p.keyboard.press("Escape");
    await wait(400);
    ok(!(await said()), "前面還有頁可以退，不應該提示");
  }],
  ["面板：上一頁收最上面那一層，往下拉收起來，點外面收起來", async (ok, open) => {
    const { p } = await kit(open, "forms");
    const at = p.url();
    await btn(p, "選單面板").click();
    ok(await until(async () => (await sheets(p)) === 1), "面板沒有出來");
    await wait(400);
    await p.goBack();
    ok(await until(async () => (await sheets(p)) === 0), "按上一頁，面板沒有收");
    ok(p.url() === at, "收面板的時候連頁面也離開了");
    await btn(p, "選單面板").click();
    await until(async () => (await sheets(p)) === 1);
    await wait(500);
    const b = await boxOf(sheet(p).getByText("加到哪個清單"));
    await drag(p, [195, b.y + 4], [195, b.y + 330]);
    ok(await until(async () => (await sheets(p)) === 0), "往下拉沒有收");
    await btn(p, "選單面板").click();
    await until(async () => (await sheets(p)) === 1);
    await wait(500);
    await p.touchscreen.tap(195, 60);
    ok(await until(async () => (await sheets(p)) === 0), "點外面沒有收");
  }],
  ["編輯面板：有修改時，上一頁、往下拉、取消都會先問；取消在左、發布在右", async (ok, open) => {
    const { p } = await kit(open, "forms");
    await btn(p, "編輯面板（沒存會問）").click();
    await until(async () => (await sheets(p)) === 1);
    await wait(400);
    await sheet(p).locator("input").first().fill("改了名字");
    await p.keyboard.press("Enter");
    const [no, yes] = await Promise.all([boxOf(sheet(p).getByRole("button", { name: "取消" })), boxOf(sheet(p).getByRole("button", { name: /發布|儲存/ }).last())]);
    ok(no && yes && no.x < yes.x && near(no.y, yes.y, 6), "取消沒有在左邊同一列");
    await p.goBack();
    ok(await until(async () => /放棄/.test(await p.evaluate(() => document.body.innerText)) && /繼續編輯/.test(await p.evaluate(() => document.body.innerText))), "按上一頁沒有問");
    await btn(p, "繼續編輯").click();
    await wait(500);
    ok((await sheets(p)) === 1, "按了繼續編輯，面板不見了");
    ok((await sheet(p).locator("input").first().inputValue()) === "改了名字", "打好的字不見了");
    await sheet(p).getByRole("button", { name: "取消" }).click();
    ok(await until(async () => /放棄/.test(await p.evaluate(() => document.body.innerText))), "按取消沒有問");
    await p.getByRole("button", { name: /放棄/ }).last().click();
    ok(await until(async () => (await sheets(p)) === 0), "放棄以後沒有收");
  }],
  ["高度危險的動作：要打 ok 才能按", async (ok, open) => {
    const { p } = await kit(open, "basic");
    await btn(p, "打 ok 才刪").click();
    await until(async () => (await sheets(p)) === 1);
    await wait(300);
    const go = sheet(p).getByRole("button", { name: "刪除" });
    ok((await go.getAttribute("aria-disabled")) === "true" || (await go.isDisabled()), "還沒打 ok 就能按");
    await sheet(p).locator("input").fill("ok");
    ok(await until(async () => (await go.getAttribute("aria-disabled")) !== "true" && !(await go.isDisabled()), 2000), "打了 ok 還是不能按");
  }],
  ["一句話提示、五秒內復原", async (ok, open) => {
    const { p } = await kit(open, "basic");
    await btn(p, "一句話").click();
    ok(await until(() => p.getByText("已複製").first().isVisible(), 1500), "沒有出現提示");
    ok(await until(async () => !(await p.getByText("已複製").first().isVisible()), 5000), "提示沒有自己消失");
    await btn(p, "可以復原").click();
    ok(await until(() => btn(p, "復原").isVisible(), 1500), "沒有復原鈕");
    await btn(p, "復原").click();
    ok(await until(() => p.getByText("放回來了").first().isVisible(), 1500), "按復原沒有反應");
  }],
  ["下拉選單原地展開；選項很多的有搜尋；日期有星期幾", async (ok, open) => {
    const { p } = await kit(open, "forms");
    await p.getByRole("button", { name: /^城市/ }).scrollIntoViewIfNeeded();
    const at = await topOf(p);
    await p.getByRole("button", { name: /^城市/ }).click();
    await wait(300);
    const pick = p.getByRole("option", { name: "高雄" });
    ok(await until(() => pick.isVisible(), 2000), "下拉沒有展開");
    // 貼著那一格展開，不是從螢幕底下上來的面板。
    const box = await boxOf(p.getByRole("button", { name: /^城市/ }));
    const list = await boxOf(p.getByRole("option", { name: "台北" }));
    ok(list.y > box.y && list.y - box.y - box.height < 30, "下拉沒有貼著那一格");
    await pick.click();
    ok(await until(async () => (await p.getByRole("button", { name: "城市（原地展開），高雄" }).count()) === 1, 2000), "選了沒有換過去");
    ok(near(await topOf(p), at, 40), "展開時頁面跳走了");
    ok(/星期|（[日一二三四五六]）|週[日一二三四五六]/.test(await text(p)), "日期沒有寫星期幾");
  }],
  ["不能用的功能：看得到、灰色、寫原因", async (ok, open) => {
    const { p } = await kit(open, "basic");
    ok(/報名已經截止/.test(await text(p)), "沒有寫原因");
    ok((await btn(p, /不能按的按鈕/).getAttribute("aria-disabled")) === "true" || (await btn(p, /不能按的按鈕/).isDisabled()), "還是按得下去");
  }],
  ["頁首固定在最上面；往下捲以後有「回到最上面」", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    await ready(p, 900);
    for (const y of [200, 400, 700, 900]) await scrollTo(p, y);
    const up = p.getByRole("button", { name: /最上面/ });
    ok(await until(async () => (await up.count()) > 0 && (await up.first().isVisible()), 2500), "捲下去以後沒有「回到最上面」");
    await up.first().click();
    ok(await until(async () => (await topOf(p)) === 0), "按了沒有回到最上面");
  }],
  ["還在滑的時候碰一下是停住，不會點進去；停好了就點得到", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    await ready(p, 900);
    const spot = () => p.evaluate(() => { const a = [...document.querySelectorAll('[data-scroll="main"] a')].find((e) => { const b = e.getBoundingClientRect(); return b.top > 200 && b.bottom < 700 && b.height > 40; }); const b = a?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; });
    await drag(p, [195, 600], [195, 300]);
    const a = await spot();
    await p.touchscreen.tap(...a);
    await wait(500);
    ok(pathOf(p) === "/find", "還在滑就點進去了");
    await wait(700);
    await p.touchscreen.tap(...(await spot()));
    ok(await until(async () => pathOf(p) !== "/find", 3000), "停好了還是點不到");
  }],
  ["放大看圖：左右換、上一頁收起來", async (ok, open) => {
    const { p } = await kit(open, "cards");
    await btn(p, "放大看第 1 張").click();
    ok(await until(() => p.getByText("橫的圖").first().isVisible(), 3000), "放大圖沒有出來");
    await wait(400);
    await drag(p, [280, 420], [40, 420]);
    ok(await until(() => p.getByText("直的海報").first().isVisible(), 2500), "往左滑沒有換下一張");
    await p.goBack();
    ok(await until(async () => !(await p.getByText("直的海報").first().isVisible().catch(() => false)), 2500), "按上一頁沒有收");
  }],
  ["長清單只畫看得到的", async (ok, open) => {
    const { p } = await kit(open, "cards");
    await scrollTo(p, 99999);
    await until(() => p.evaluate(() => /第 \d+ 筆/.test(document.body.innerText)));
    const n = await p.evaluate(() => (document.body.innerText.match(/第 \d+ 筆/g) ?? []).length);
    ok(n > 0 && n < 80, `三百筆畫了 ${n} 筆`);
  }],
  ["載不到的圖換成 App 圖示，不會是破圖", async (ok, open) => {
    const { p } = await kit(open, "cards");
    await wait(1200);
    const broken = await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getClientRects().length && getComputedStyle(i).opacity !== "0" && getComputedStyle(i).visibility !== "hidden").map((i) => i.src.slice(-60)));
    ok(!broken.length, `破圖：${broken.join("、")}`);
  }],
  ["簡單畫面和最大的字：不會橫向跑出去、按鈕夠大", async (ok, open) => {
    const { p } = await open();
    await p.addInitScript(() => localStorage.setItem("hg:prefs:v1", JSON.stringify({ simple: true, size: 2.2, follow: false })));
    for (const path of ["/home", "/find", "/me", "/901/9"]) {
      await p.goto(base + path, { waitUntil: "commit" });
      ok(await ready(p), `${path} 沒有畫出來`);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(wide <= 1, `${path} 多出 ${wide} 點寬`);
    }
  }],
  ["不能兩指放大網頁；跟著手機的字體", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/me/settings`, { waitUntil: "commit" });
    await ready(p);
    ok(/user-scalable=no|maximum-scale=1/.test(await p.evaluate(() => document.querySelector('meta[name="viewport"]').content)), "網頁可以被兩指放大");
    ok(/跟著手機的字體/.test(await text(p)), "設定裡沒有「跟著手機的字體」");
  }],
  ["輸入框不給密碼管理員亂填", async (ok, open) => {
    const { p } = await kit(open, "forms");
    const bad = await p.evaluate(() => [...document.querySelectorAll("input, textarea")].filter((e) => !e.autocomplete || !/off|one-time|tel|new-password/.test(e.autocomplete)).map((e) => e.placeholder || e.name || e.type));
    ok(!bad.length, `這些沒有擋：${bad.join("、")}`);
  }],
  ["伺服器壞掉：顯示升級畫面和同一句話，會自己再試", async (ok, open) => {
    const { p, ctx } = await open({ sw: false });
    let down = false;
    await ctx.route("**/api/v3/**", (r) => (down ? r.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"busy","message":"網站正在升級中，請3分鐘後再試"}}' }) : r.fallback()));
    await p.goto(`${base}/me`, { waitUntil: "commit" });
    await ready(p);
    down = true;
    await p.getByText("報名紀錄", { exact: true }).last().click();
    ok(await until(async () => /網站正在升級中，?\s*請3分鐘後再試/.test(await text(p))), `沒有那一句話：${(await text(p)).slice(0, 120)}`);
    ok(!/登入/.test((await text(p)).replace(/重新登入.*/, "")), "把人當成沒登入");
    down = false;
    await p.getByRole("button", { name: /再試|重新/ }).first().click();
    ok(await until(async () => !/網站正在升級中/.test(await text(p))), "好了以後沒有自己回來");
  }],
  ["一塊壞掉，其他照常：可以按重新載入", async (ok, open) => {
    const { p, ctx } = await open({ sw: false });
    let cut = true;
    // 過節時某一款佈景的那一塊抓不到，會自己換回平常的樣子（不算壞掉）；要連平常那一份都抓不到才會說打不開。名字會變，所以看內容找。
    await ctx.route("**/_expo/static/js/web/*.js", async (r) => {
      if (!cut || /\/(entry|index)-/.test(r.request().url())) return r.fallback();
      const res = await r.fetch();
      return (await res.text()).includes(".TodayView=") ? r.abort() : r.fulfill({ response: res });
    });
    await p.goto(`${base}/home`, { waitUntil: "commit" });
    ok(await ready(p), "首頁整頁都沒了");
    await wait(2500);
    ok(await until(async () => /這裡暫時打不開/.test(await text(p)), 8000), "沒有說這一塊打不開");
    if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/broken.png` });
    cut = false;
    await p.getByRole("button", { name: "再試一次" }).first().click();
    ok(await until(async () => !/這裡暫時打不開/.test(await text(p)), 5000), "按了再試一次沒有好");
    const t = await text(p);
    ok(/首頁/.test(t) && /找課/.test(t), "底部分頁也不見了");
  }],
  ["深色：每個分頁的字都看得清楚", async (ok, open) => {
    const { p } = await open({ colorScheme: "dark" });
    for (const path of ["/home", "/find", "/chat", "/me"]) {
      await p.goto(base + path, { waitUntil: "commit" });
      await ready(p);
      await wait(500);
      const n = await p.evaluate(() => {
        const lum = (s) => { const [r, g, b, a = 1] = (s.match(/[\d.]+/g) ?? []).map(Number); const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return { l: 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b), a }; };
        const bgOf = (e) => { if (e.closest('[role="tablist"],nav,[role="navigation"]')) return null; for (; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") return null; const c = lum(s.backgroundColor); if (c.a > 0.9) return c.l; } return 1; };
        const bad = [];
        for (const e of document.querySelectorAll("#root *")) {
          if (e.childElementCount || !e.textContent.trim() || !e.getClientRects().length || e.closest("[inert],[aria-disabled=true]")) continue;
          const bg = bgOf(e); if (bg === null) continue;
          const l = lum(getComputedStyle(e).color).l; const r = (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05);
          if (r < 2.6) bad.push(`${e.textContent.trim().slice(0, 12)}(${r.toFixed(1)})`);
        }
        return [...new Set(bad)].slice(0, 6);
      });
      ok(!n.length, `${path} 看不清楚：${n.join("、")}`);
    }
  }],
  ["電腦寬度：左邊側欄固定、頭像在最上面", async (ok, open) => {
    const { p } = await open({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    await ready(p);
    const b = await boxOf(tab(p, "找課"));
    ok(b && b.x < 260, `找課分頁不在左邊（${JSON.stringify(b)}）`);
  }],
];
// 一次三支手機，太多支電腦會慢到量不準。
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => { while (next < LIST.length) await check(...LIST[next++]); }));
await done();
