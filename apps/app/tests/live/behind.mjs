/**
 * 從短影音打開時，首頁先在背後畫好藏著（shell/later.web.ts、pages.web.tsx）：藏著的時候什麼都不可以做；
 * 這段時間換了人、改了設定、轉了方向，按過去都要是現在的樣子。用真的瀏覽器走一次（要先開著本機網站）。
 *   node apps/app/tests/live/behind.mjs 8802            全部
 *   node apps/app/tests/live/behind.mjs 8802 轉橫        只跑名字裡有這些字的
 */
import { base, check, done, ready, text, until, wait } from "./lib.mjs";

/** 藏在背後的首頁那一層；還沒畫好是 null。 */
const HOME = `([...document.querySelectorAll("#root [inert]")].find((e) => /寰宇行動大學/.test(e.textContent) && /早安|午安|下午好|晚安|夜深了/.test(e.textContent)) ?? null)`;
/** 打開短影音，等首頁在背後畫好。 */
async function behind(p) {
  await p.goto(`${base}/`);
  return until(() => p.evaluate(`!!${HOME}`), 20_000);
}
const tap = (p, name) => p.locator("#root [role=tab]").filter({ hasText: name }).last().click();
const HELLO = /早安|午安|下午好|晚安|夜深了/;
/** 回到這個分頁（測試的瀏覽器每一個分頁都當作看得到，所以自己送一次）。 */
const back = async (p) => {
  await p.bringToFront();
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await wait(700);
};
const home = (p) => until(async () => HELLO.test(await text(p)), 6000);
/** 畫面有沒有撐出去、分頁列在哪一邊。 */
const shape = (p) => p.evaluate(() => {
  const bar = [...document.querySelectorAll("#root [role=tablist]")].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
  const over = [...document.querySelectorAll('#root [data-scroll="main"]')].filter((e) => e.clientHeight && e.scrollWidth > e.clientWidth + 1).length;
  return { over, side: !!bar && bar.height > bar.width, wide: Math.round([...document.querySelectorAll('#root [data-scroll="main"]')].find((e) => e.clientHeight)?.clientWidth ?? 0) };
});

const jobs = [
  () => check("首頁藏在背後時：看不到、點不到、不出聲、不搶焦點、不改標題，也不記成看過", async (ok, open) => {
    const { p } = await open({ as: "partner" });
    const sent = [];
    p.on("request", (r) => r.url().startsWith(base) && r.method() !== "GET" && sent.push({ path: new URL(r.url()).pathname, body: r.postData() ?? "" }));
    ok(await behind(p), "首頁沒有先畫好");
    const title = await p.title();
    await wait(4500);
    const at = await p.evaluate(`(() => { const e = ${HOME}; return { show: getComputedStyle(e).display, focus: e.contains(document.activeElement), media: e.querySelectorAll("video,audio,iframe").length, title: document.title, path: location.pathname }; })()`);
    ok(at.show === "none" && !at.focus && !at.media && at.path === "/", `藏著的首頁做了事：${JSON.stringify(at)}`);
    ok(at.title === title, `標題被改成「${at.title}」`);
    const track = sent.filter((x) => x.path.endsWith("/track"));
    ok(track.length && track.every((x) => JSON.parse(x.body).list.every(([page]) => page === "reels")), `還沒按就記成看過首頁：${track.map((x) => x.body)}`);
    await tap(p, "首頁");
    ok(await home(p), "按過去沒有首頁");
    ok(await until(async () => (await p.title()) !== title), "按過去以後標題沒有換");
  }),
  () => check("首頁藏在背後時換了人（別的分頁登出）：按過去是現在這個人的", async (ok, open) => {
    const { ctx, p } = await open({ as: "partner" });
    ok(await behind(p), "首頁沒有先畫好");
    const name = await p.evaluate(() => fetch("/api/v3/boot").then((r) => r.json()).then((b) => b.viewer.name));
    ok((await p.evaluate(`${HOME}.textContent`)).includes(name), "背後的首頁不是他的");
    const q = await ctx.newPage();
    await q.goto(`${base}/me/settings`);
    await ready(q);
    await q.getByRole("button", { name: "登出這台裝置" }).click();
    ok(await until(async () => /登入以後更好用/.test(await text(q))), "別的分頁沒有登出");
    await back(p);
    await tap(p, "首頁");
    ok(await home(p), "按過去沒有首頁");
    ok(!(await text(p)).includes(name) && /登入後，這裡有你的小樹/.test(await text(p)), "還看得到上一個人");
  }),
  () => check("首頁藏在背後時打開簡單畫面：按過去就是簡單的樣子，關掉也一樣", async (ok, open) => {
    const { p } = await open({ as: "partner" });
    ok(await behind(p), "首頁沒有先畫好");
    const size = () => p.evaluate(() => Math.max(...[...document.querySelectorAll("#root *")].filter((e) => e.childElementCount === 0 && /早安|午安|下午好|晚安|夜深了/.test(e.textContent) && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize)), 0));
    const flip = async () => {
      await tap(p, "我的");
      await until(async () => /學習紀錄/.test(await text(p)));
      await p.evaluate(() => [...document.querySelectorAll("#root [role=button], #root a")].find((e) => e.getClientRects().length && /設定/.test(e.getAttribute("aria-label") ?? e.innerText))?.click());
      await until(async () => /簡單畫面/.test(await text(p)));
      await p.getByRole("switch", { name: /簡單畫面/ }).click();
      await wait(600);
      await p.goBack();
      await wait(400);
      await tap(p, "首頁");
      await home(p);
      await wait(500);
      return size();
    };
    const big = await flip();
    const small = await flip();
    ok(big > small && small > 0, `字的大小沒有跟著變：簡單 ${big}、平常 ${small}`);
  }),
  () => check("首頁藏在背後時轉橫、變成平板和電腦的寬度：按過去版面是對的，不會撐出去", async (ok, open) => {
    const { p } = await open({ as: "partner" });
    ok(await behind(p), "首頁沒有先畫好");
    const got = [];
    for (const [width, height] of [[844, 390], [820, 1180], [1180, 820], [390, 844]]) {
      await tap(p, "短影音");
      await wait(300);
      await p.setViewportSize({ width, height });
      await wait(500);
      await tap(p, "首頁");
      ok(await home(p), `${width}×${height} 沒有首頁`);
      await wait(400);
      const now = await shape(p);
      await p.reload();
      await home(p);
      await wait(900);
      const fresh = await shape(p);
      got.push([width, now, fresh]);
      ok(!now.over && JSON.stringify(now) === JSON.stringify(fresh), `${width}×${height} 和重新打開的不一樣：${JSON.stringify([now, fresh])}`);
      await p.goto(`${base}/`);
      ok(await until(() => p.evaluate(`!!${HOME}`), 20_000), "首頁沒有先畫好");
    }
  }),
];
for (const j of jobs) await j();
await done();
