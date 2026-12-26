/**
 * 假的「蘋果上的 YouTube」：把在真的 iPad 上量到的毛病照樣做一份，才測得到自己救回來的那幾條路（真的 iPad 不會每次都出毛病）。
 *
 * - 聲音許可跟著播放器，只有「點一下」那一刻、裡面已經有影片的才拿得到；沒拿到就開聲音會停住，靜音再「停、播」才會動。
 * - 有的影片第一次載，資料永遠不來（不來）。
 * - 有的說「在播」、資料也有，秒數卻不動，只有重新載才好（卡死）。
 */
import { check, demo, device, IPHONE, open, wait } from "./phone.mjs";

/** 放在 YouTube 外框裡的假播放器。bad＝{ 影片編號: "不來" | "卡死" }，每一支只出一次毛病。 */
function fake(bad) {
  let heard = false;
  /** 要先跟它打招呼，它才會回報。 */
  const post = (event, info) => heard && parent.postMessage(JSON.stringify({ event, info, id: 1, channel: "widget" }), "*");
  let id = decodeURIComponent(location.pathname.split("/").pop());
  let at = Number(new URLSearchParams(location.search).get("start") ?? 0);
  let [state, muted, may, tap, loaded, sick, gen] = [-1, true, false, -1e9, false, false, 0];
  const info = (o = {}) => post("infoDelivery", { currentTime: at, playerState: state, duration: 4000, videoLoadedFraction: loaded ? Math.min(1, (at + 20) / 4000) : 0, videoData: { video_id: id }, ...o });
  const set = (s) => s !== state && ((state = s), post("onStateChange", s), info());
  const play = () => {
    if (!loaded) return;
    if (!muted && !may) return set(1), setTimeout(() => set(2), 20);
    const g = gen;
    setTimeout(() => g === gen && state !== 2 && set(1), 120);
    if (state !== 1) set(3);
  };
  const load = () => {
    const g = ++gen;
    loaded = false;
    state = -1;
    info();
    const what = sessionStorage.getItem(id) ? "" : bad[id];
    if (what) sessionStorage.setItem(id, "1");
    sick = what === "卡死";
    if (what !== "不來") setTimeout(() => g === gen && ((loaded = true), info(), play()), 300);
  };
  const cmd = {
    playVideo: play,
    pauseVideo: () => state !== -1 && set(2),
    mute: () => (muted = true),
    unMute() {
      muted = false;
      if (performance.now() - tap < 900 && loaded) may = true;
      if (state === 1 && !may) set(2);
    },
    seekTo: (s) => ((at = s), info()),
    loadVideoById(o) {
      [id, at] = [o.videoId, o.startSeconds ?? 0];
      load();
    },
  };
  addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.event === "點了") return void (tap = performance.now());
    if (m.event === "listening") return heard || ((heard = true), post("initialDelivery", { currentTime: at, playerState: state, duration: 4000, videoData: { video_id: id } }), info());
    cmd[m.func]?.(...m.args);
  });
  setInterval(() => {
    if (state === 1 && !sick) at += 0.1;
    info();
  }, 100);
  load();
}
/** 開一支假的 iPhone，一打開就只有 YouTube。 */
async function apple(bad) {
  const ctx = await device({ ua: IPHONE });
  await ctx.route(/youtube(-nocookie)?\.com\/embed\//, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: `<script>(${fake})(${JSON.stringify(bad)})</script>` }));
  await ctx.addInitScript(() => {
    if (window !== top) return;
    window.ManagedMediaSource = class {};
    let y = 0;
    addEventListener("touchstart", (e) => (y = e.touches[0].clientY), true);
    addEventListener("touchend", (e) => Math.abs(e.changedTouches[0].clientY - y) < 8 && document.querySelectorAll("iframe").forEach((f) => f.contentWindow.postMessage('{"event":"點了"}', "*")), true);
  });
  return open("/?only=y", { ctx });
}
/** 正在看的那一支，秒數真的在走。 */
const runs = async (p, ms) => {
  const sec = () => p.evaluate(() => window.__stage.state().sec);
  for (const t = Date.now(); Date.now() - t < ms; await wait(100)) {
    const a = await sec();
    await wait(250);
    if ((await sec()) - a > 0.15) return Date.now() - t;
  }
  return 0;
};
/** 示範清單的第 3 支：滑第二下才看到，前面有時間先準備。 */
const third = async () => JSON.parse(/<script[^>]*id="hg-data"[^>]*>([\s\S]*?)<\/script>/.exec(await (await fetch(`${demo.url}/?only=y`)).text())[1]).hg.feed.items[2].source.id;

export async function appleChecks() {
  await check("蘋果的 YouTube：點一次以後都用滑的，每一支都有聲音", async (ok) => {
    const p = await apple({});
    ok(await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音")), "沒有請他點");
    await p.tap();
    await wait(400);
    for (const way of [1, 1, 1, 1, -1, -1]) {
      await p.swipe(way > 0 ? {} : { from: 250, to: 650 });
      ok(await runs(p, 1500), `第 ${(await p.st()).i + 1} 支沒動`);
      ok(!(await p.st()).muted, `第 ${(await p.st()).i + 1} 支變靜音`);
    }
    return p;
  });
  for (const what of ["不來", "卡死"])
    await check(`蘋果的 YouTube：${what === "不來" ? "影片的資料一直不來" : "說在播卻卡死"}，自己救回來，之後還是有聲音`, async (ok) => {
      const p = await apple({ [await third()]: what });
      await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"));
      await p.tap();
      await wait(300);
      for (const n of [2, 3, 4]) {
        await p.swipe();
        const ms = await runs(p, 9000);
        ok(ms && ms < (n === 3 ? 6000 : 1500), `第 ${n} 支等了 ${ms || "超過 9000"} 毫秒`);
      }
      ok(!(await p.st()).muted, "之後變靜音了");
      return p;
    });
}
