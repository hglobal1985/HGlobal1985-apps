/**
 * 假的「蘋果上的 YouTube」：把在真的 iPad 上量到的毛病照樣做一份，才測得到自己救回來的那幾條路（真的 iPad 不會每次都出毛病）。
 *
 * - 聲音許可跟著播放器，只有「點一下」那一刻才拿得到（影片還沒來也可以）；沒拿到就開聲音會停住，靜音再「停、播」才會動。
 * - 有的影片第一次載，資料永遠不來（不來）。
 * - 第一次看的影片，YouTube 常常要找 1～3 秒才送來（slow）；下載本身很快。清單是從中間播的（late），開頭那一段馬上就來。
 * - 有的說「在播」、資料也有，秒數卻不動，只有重新載才好（卡死）。
 */
import { check, demo, device, IPHONE, open, wait } from "./phone.mjs";

/** 放在 YouTube 外框裡的假播放器。bad＝{ 影片編號: "不來" | "卡死" | 找幾毫秒才來 }，每一支只出一次毛病。 */
function fake(bad, slow, late) {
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
    if (what !== "不來") setTimeout(() => g === gen && ((loaded = true), info(), play()), Number(what) || (late && at < 60 ? 300 : slow));
  };
  const cmd = {
    playVideo: play,
    pauseVideo: () => state !== -1 && set(2),
    mute: () => (muted = true),
    unMute() {
      muted = false;
      if (performance.now() - tap < 900) may = true;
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
async function apple(bad, slow = 300, late = false) {
  const ctx = await device({ ua: IPHONE });
  await ctx.route(/youtube(-nocookie)?\.com\/embed\//, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: `<script>(${fake})(${JSON.stringify(bad)},${slow},${late})</script>` }));
  await ctx.addInitScript(() => {
    if (window !== top) return;
    window.ManagedMediaSource = class {};
    let [x, y] = [0, 0];
    addEventListener("touchstart", (e) => ([x, y] = [e.touches[0].clientX, e.touches[0].clientY]), true);
    addEventListener("touchend", (e) => Math.hypot(e.changedTouches[0].clientX - x, e.changedTouches[0].clientY - y) < 8 && document.querySelectorAll("iframe").forEach((f) => f.contentWindow.postMessage('{"event":"點了"}', "*")), true);
  });
  return open(`/?only=y${late ? "&late" : ""}`, { ctx });
}
/** 正在看的那一支，秒數真的在走。 */
const runs = async (p, ms) => {
  const look = () => p.evaluate(() => [window.__stage.state().reel.id, window.__stage.state().sec]);
  for (const t = Date.now(); Date.now() - t < ms; await wait(100)) {
    const [id, a] = await look();
    await wait(250);
    const [same, b] = await look(); // 換人的時候秒數會跳，不算在動
    if (same === id && b - a > 0.15 && b - a < 2) return Date.now() - t;
  }
  return 0;
};
/** 示範清單的第幾支（從 1 數）。 */
const nth = async (n) => JSON.parse(/<script[^>]*id="hg-data"[^>]*>([\s\S]*?)<\/script>/.exec(await (await fetch(`${demo.url}/?only=y`)).text())[1]).hg.feed.items[n - 1].source.id;
const who = async (p) => p.evaluate(() => window.__stage.state().reel.source.id);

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
  await check("蘋果的 YouTube：左右滑換分類，換過去、換回來都有聲音", async (ok) => {
    const p = await apple({});
    await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"));
    await p.tap();
    await wait(400);
    await p.swipe();
    ok(await runs(p, 1500), "第 2 支沒動");
    const was = await who(p);
    // 示範的公益第一支不一定是 YouTube，所以只看有沒有變靜音；推薦那一支要真的在動
    for (const [from, to, tab] of [[320, 80, "give"], [80, 320, "for"], [320, 80, "give"], [80, 320, "for"]]) {
      await p.slide({ from, to });
      ok(await p.until((t) => window.__stage.state().tab === t, 3000, tab), `沒有換到 ${tab}`);
      ok(tab === "give" || (await runs(p, 2500)), `${tab} 沒動`);
      ok(!(await p.st()).muted, `${tab} 變靜音`);
      await wait(300);
    }
    ok((await who(p)) === was, "回來不是原本那一支");
    return p;
  });
  for (const what of ["不來", "卡死"])
    await check(`蘋果的 YouTube：${what === "不來" ? "影片的資料一直不來" : "說在播卻卡死"}，自己救回來，之後還是有聲音`, async (ok) => {
      const p = await apple({ [await nth(3)]: what });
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
  await check("蘋果的 YouTube：每一支都要找快三秒，連續快滑不會支支都等", async (ok) => {
    const p = await apple({}, 2700);
    await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"));
    await p.tap();
    await wait(1000);
    // 比他滑的還慢，總有一支要等；但是不可以從那一支開始，後面每一支都要等。
    for (let n = 2, late = 0; n < 9; n++) {
      await p.swipe();
      const ms = await runs(p, 5000);
      late = !ms || ms > 1200 ? late + 1 : 0;
      ok(late < 2, `第 ${n} 支又等了 ${ms || "超過 5000"} 毫秒`);
      await wait(400);
    }
    ok(!(await p.st()).muted, "變靜音了");
    return p;
  });
  await check("蘋果的 YouTube：平常從中間播；滑到了卻還沒好，才改播開頭那一段，滑回來還是同一段", async (ok) => {
    const p = await apple({}, 2700, true);
    ok(await runs(p, 6000), "第一支沒動");
    await p.tap();
    await wait(3500);
    const at = async () => p.evaluate(() => window.__stage.state().reel.start);
    await p.swipe();
    ok((await runs(p, 1500)) && (await at()) > 100, "準備好的不可以換成開頭");
    const seen = [];
    for (let n = 3; n < 7; n++) {
      await p.swipe();
      const ms = await runs(p, 5000);
      ok(ms && ms < 1900, `第 ${n} 支等了 ${ms || "超過 5000"} 毫秒`);
      seen.push(await at());
    }
    ok(seen.some((s) => s < 60), `沒有改播開頭：${seen}`);
    for (let n = 3; n--; ) {
      await p.swipe({ from: 250, to: 650 });
      ok(await runs(p, 2500), "滑回來沒動");
      ok((await at()) === seen[n], "滑回來變成另一段");
    }
    ok(!(await p.st()).muted, "變靜音了");
    return p;
  });
  await check("蘋果的 YouTube：正在看的找很久，先播後面已經好的，不會一直等", async (ok) => {
    const slow = {};
    for (const n of [3, 5, 6]) slow[await nth(n)] = 9000;
    const p = await apple(slow);
    ok(await runs(p, 5000), "第一支沒動");
    await p.tap(); // 他一看到在動就點了，不等請他點的字
    const seen = [(await p.st()).id];
    for (let n = 2; n < 8; n++) {
      await p.swipe();
      await wait(120);
      const ms = await runs(p, 12000);
      ok(ms && ms < 1900, `第 ${n} 支等了 ${ms || "超過 12000"} 毫秒`);
      seen.push((await p.st()).id);
    }
    ok(new Set(seen).size === 7, "有重複的");
    ok(!(await p.st()).muted, "變靜音了");
    ok(p.frames().length <= 6, "一直換新的播放器");
    return p;
  });
  await check("蘋果的 YouTube：第一支找很久，先播已經好的那一支", async (ok) => {
    const id = await nth(1);
    const p = await apple({ [id]: 7000 });
    const ms = await runs(p, 9000);
    ok(ms && ms < 3500, `打開等了 ${ms || "超過 9000"} 毫秒`);
    ok((await who(p)) !== id, "還是在等第一支");
    ok((await p.st()).i === 0, "頁碼跑掉了");
    await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"));
    await p.tap();
    await wait(300);
    const seen = [await who(p)];
    for (let n = 2; n < 6; n++) {
      await p.swipe();
      const t = await runs(p, 9000);
      ok(t && t < 1500, `第 ${n} 支等了 ${t || "超過 9000"} 毫秒`);
      seen.push(await who(p));
    }
    ok(new Set(seen).size === 5, "有重複的");
    return p;
  });
  await check("蘋果的 YouTube：下一支找很久就往後排，往回滑順序不變", async (ok) => {
    const [a, b] = [await nth(1), await nth(3)];
    const p = await apple({ [b]: 6000 });
    await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"));
    await p.tap();
    await wait(300);
    const seen = [await who(p)];
    for (let n = 2; n < 7; n++) {
      await p.swipe();
      const t = await runs(p, 9000);
      ok(t && t < 1500, `第 ${n} 支等了 ${t || "超過 9000"} 毫秒`);
      seen.push(await who(p));
    }
    ok(seen[0] === a && seen[2] !== b && new Set(seen).size === 6, `順序不對：${seen.indexOf(b) + 1}`);
    for (let n = 4; n >= 0; n--) {
      await p.swipe({ from: 250, to: 650 });
      await wait(500);
      ok((await who(p)) === seen[n], `往回滑，第 ${n + 1} 支換人了`);
    }
    return p;
  });
}
