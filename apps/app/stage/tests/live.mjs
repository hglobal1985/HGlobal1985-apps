/**
 * 短影音舞台的瀏覽器實測：真的開瀏覽器、真的用手指滑，一項一項核對。
 *   node --no-warnings apps/app/stage/tests/live.mjs            全部
 *   node --no-warnings apps/app/stage/tests/live.mjs 滑 字幕     只跑名字裡有這些字的
 * YouTube 連不到時，那幾項會沒過。
 */
import { appleChecks } from "./apple.mjs";
import { nasChecks } from "./nas.mjs";
import { sideChecks } from "./sides.mjs";
import { check, demo, finish, IPHONE, PIXEL, wait } from "./phone.mjs";

await check("第一支：一打開就在播、是靜音、下一頁也畫好了", async (ok, go) => {
  const p = await go();
  ok(await p.playing(4000), "沒有自己播");
  const s = await p.st();
  ok(s.muted && s.i === 0, `狀態不對 ${JSON.stringify(s)}`);
  ok(await p.until(() => document.querySelectorAll(".pg").length >= 3), "後面兩頁沒畫");
  ok(await p.until(() => !document.querySelector(".um").hidden && document.querySelector(".um").getBoundingClientRect().height > 50), "靜音時中間沒有「按右上角喇叭開聲音」的大提示");
  return p;
});
/** 提示和中央播放、暫停鈕（高 78）中間隔幾點；負的＝疊在一起。 */
const gap = () => {
  const [a, b] = [".um", ".bg"].map((s) => document.querySelector(s).getBoundingClientRect());
  return Math.round(b.top + b.height / 2 - 39 - a.bottom);
};
await check("靜音的大提示：只是提示，點它還是暫停和播放；按右上角喇叭才開聲音、提示收起來", async (ok, go) => {
  const p = await go();
  await p.playing();
  const shown = () => p.evaluate(() => document.querySelector(".um").getBoundingClientRect().height > 0);
  ok(await p.until(() => !document.querySelector(".um").hidden), "沒有出現");
  const b = await p.locator(".um p").boundingBox();
  const mid = () => p.tap(b.x + b.width / 2, b.y + b.height / 2);
  await mid();
  await wait(500);
  let s = await p.st();
  ok(s.muted && s.paused && (await shown()) && (await p.evaluate(gap)) >= 10, `點提示應該是暫停、還是靜音、提示和播放鈕分開 ${JSON.stringify(s)}`);
  await mid();
  await wait(500);
  s = await p.st();
  ok(s.muted && !s.paused && (await shown()), `再點一下應該繼續播 ${JSON.stringify(s)}`);
  await p.loud();
  await wait(500);
  s = await p.st();
  ok(!s.muted && !s.paused && !(await shown()), `按喇叭應該開聲音、提示收起來 ${JSON.stringify(s)}`);
  return p;
});
await check("靜音提示不和中央的播放、暫停鈕疊在一起：大小手機、橫放、電腦、橫直影片、字放大", async (ok, go) => {
  for (const [w, h] of [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [1440, 900]]) {
    const p = await go("/?first=h1", { w, h });
    await p.playing();
    await p.until(() => !document.querySelector(".um").hidden);
    const tops = {};
    for (let n = 0; n < 4; n++) {
      for (const tx of [1, 2.2]) {
        await p.evaluate((x) => document.documentElement.style.setProperty("--tx", x), tx);
        await wait(250);
        const g = await p.evaluate(gap);
        const r = await p.evaluate(() => document.querySelector(".um").getBoundingClientRect().toJSON());
        tops[tx] ??= r.top;
        ok(Math.abs(r.top - tops[tx]) <= 1, `${w}x${h} 字 ${tx} 倍第 ${n + 1} 支：提示高度跑掉 ${Math.round(tops[tx])} → ${Math.round(r.top)}`);
        ok(g >= 10 && r.left >= 0 && r.right <= w && r.top >= 0, `${w}x${h} 字 ${tx} 倍第 ${n + 1} 支：相隔 ${g}，位置 ${Math.round(r.left)}～${Math.round(r.right)}／${Math.round(r.top)}`);
      }
      await p.keyboard.press("ArrowDown");
      await wait(600);
    }
    await p.context().close();
  }
});
await check("按喇叭：開聲音不暫停；點畫面：第一次暫停，第二次繼續", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.loud();
  await wait(500);
  let s = await p.st();
  ok(!s.muted && !s.paused, `第一下應該開聲音而且繼續播 ${JSON.stringify(s)}`);
  await wait(400);
  await p.tap();
  await wait(450);
  s = await p.st();
  ok(s.paused && !s.playing, "第二下沒有暫停");
  await p.tap();
  await wait(500);
  ok(!(await p.st()).paused, "第三下沒有繼續");
  return p;
});
await check("連點兩下按讚，不會暫停；再按右邊的讚收回", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.loud();
  await wait(900);
  const n = () => p.evaluate(() => ({ on: document.querySelector(".cu [data-a=like]").classList.contains("on"), liked: window.__stage.state().reel.liked }));
  await p.tap(180, 320, 30);
  await wait(90);
  await p.tap(182, 322, 30);
  await wait(400);
  ok((await n()).on && (await n()).liked, "連點兩下沒有按讚");
  ok(!(await p.st()).paused, "連點兩下被當成暫停");
  await p.evaluate(() => document.querySelector(".cu [data-a=like]").click());
  await wait(100);
  ok(!(await n()).on, "再按一次沒有收回");
  return p;
});
await check("長按 2 倍速，放開恢復", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.loud();
  await wait(900);
  const t = p.tap(150, 320, 900);
  await wait(650);
  ok((await p.st()).rate === 2, "沒有變 2 倍");
  await t;
  await wait(200);
  const s = await p.st();
  ok(s.rate === 1 && !s.paused, `放開沒恢復 ${JSON.stringify(s)}`);
  return p;
});
await check("滑一下：0.2 秒內到下一支，馬上播；滑回來也是", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(900);
  await p.swipe();
  await wait(230);
  ok((await p.st()).i === 1, "沒有換到下一支");
  ok(await p.evaluate(() => Math.abs(document.querySelector(".pg.cu").getBoundingClientRect().top) < 1), "沒有對齊");
  ok(await p.playing(1500), "下一支沒有馬上播");
  await wait(600);
  await p.swipe({ from: 250, to: 650 });
  await wait(230);
  ok((await p.st()).i === 0 && (await p.playing(1200)), "滑回來沒有馬上播");
  return p;
});
await check("用力甩也只換一支；輕輕動一下、拖一半又放回去都不換", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(600);
  await p.swipe({ from: 780, to: 20, ms: 60, steps: 5 });
  await wait(400);
  ok((await p.st()).i === 1, "用力甩跳了不只一支");
  await p.swipe({ from: 500, to: 440, ms: 300, steps: 6, hold: 200 });
  await wait(300);
  ok((await p.st()).i === 1, "輕輕動一下就換了");
  await p.swipe({ from: 100, to: 500, ms: 300, steps: 8, hold: 150 });
  await wait(300);
  ok((await p.st()).i === 0, "慢慢拖超過四分之一應該要換");
  return p;
});
await check("第一支往下拉：拉得動一點、會彈回去", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.swipe({ from: 200, to: 700 });
  await wait(300);
  ok((await p.st()).i === 0, "跑掉了");
  ok(await p.evaluate(() => Math.abs(document.querySelector(".pg.cu").getBoundingClientRect().top) < 1), "沒有彈回去");
  return p;
});
await check("播完自己換下一支；留言開著就原地重播", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(700);
  const end = () => p.evaluate(() => { const v = document.querySelector(".pl.cu video"); v.currentTime = window.__stage.state().reel.end - 0.6; });
  await p.evaluate(() => window.__stage.talk(1));
  await end();
  await wait(1600);
  ok((await p.st()).i === 0 && (await p.st()).sec < 5, "留言開著不可以換，要從頭播");
  await p.evaluate(() => window.__stage.talk(0));
  await end();
  ok(await p.until(() => window.__stage.state().index === 1, 3000), "播完沒有換下一支");
  return p;
});
await check("拖時間軸：放開就從那裡播", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(300);
  const b = await p.evaluate(() => { const r = document.querySelector(".br").getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
  const cdp = await p.context().newCDPSession(p);
  const t = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: b.y }] });
  await t("touchStart", b.x + b.w * 0.2);
  await t("touchMove", b.x + b.w * 0.5);
  ok(await p.evaluate(() => /0:12 \/ 0:24/.test(document.querySelector(".br u").textContent)), "沒有顯示時間");
  await t("touchEnd");
  await wait(700);
  const s = await p.st();
  ok(s.sec > 11.5 && s.sec < 14 && !s.paused && s.i === 0, `沒有從那裡播 ${JSON.stringify(s)}`);
  return p;
});
await check("字幕：預設顯示、可以關、下次記得", async (ok, go) => {
  const p = await go("/?first=m2");
  await p.playing();
  ok(await p.until(() => document.querySelector(".cu .cp").textContent.length > 2, 4000), "沒有出現字幕");
  await p.loud();
  await wait(800);
  await p.evaluate(() => document.querySelector("[data-a=cc]").click());
  await wait(400);
  ok(await p.evaluate(() => document.querySelector(".cu .cp").textContent === ""), "關掉後還在");
  ok(await p.evaluate(() => localStorage.getItem("hg_reels_cc") === "0"), "沒有記住");
  return p;
});
await check("App 還沒好就按留言：先記著，接手後馬上打開；之後的動作直接交給它", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.loud();
  await wait(800);
  await p.evaluate(() => document.querySelector(".cu [data-a=comments]").click());
  await wait(100);
  const got = await p.evaluate(async () => {
    const list = [];
    window.__stage.attach({ action: (a) => list.push(a.type), events: () => undefined });
    await new Promise((r) => setTimeout(r, 60));
    document.querySelector(".cu [data-a=share]").click();
    return list;
  });
  ok(got.join() === "comments,share", `收到 ${got.join()}`);
  return p;
});
await check("留言小卡：影片縮上去、不能換支、有靜音和讚；收起來恢復", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(300);
  await p.evaluate(() => window.__stage.talk(1));
  await p.swipe();
  await wait(300);
  ok((await p.st()).i === 0, "留言開著還能換支");
  const box = await p.evaluate(() => { const r = document.querySelector(".pl.cu").getBoundingClientRect(); return { h: r.height, b: r.bottom, vo: !!document.querySelector(".mi .vo"), like: !!document.querySelector(".mi [data-a=like]") }; });
  ok(box.b < 844 * 0.42 && box.vo && box.like, `小卡不對 ${JSON.stringify(box)}`);
  await p.evaluate(() => window.__stage.talk(0));
  await p.swipe();
  await wait(300);
  ok((await p.st()).i === 1, "收起來後不能滑");
  return p;
});
await check("電腦：滾輪一次一支、方向鍵、空白鍵、M", async (ok, go) => {
  const p = await go("/", { w: 1440, h: 900, touch: false, ua: PIXEL.replace("Linux; Android 14; Pixel 7", "Windows NT 10.0; Win64; x64").replace("Mobile ", "") });
  await p.playing();
  await p.mouse.move(500, 400);
  for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 120), await wait(16);
  await wait(500);
  ok((await p.st()).i === 1, `用力滾一下變成第 ${(await p.st()).i} 支`);
  await p.keyboard.press("ArrowDown");
  await wait(400);
  ok((await p.st()).i === 2, "方向鍵往下沒反應");
  await p.keyboard.press("ArrowUp");
  await wait(600);
  ok((await p.st()).i === 1, "方向鍵往上沒反應");
  const m = (await p.st()).muted;
  await p.keyboard.press("m");
  await wait(100);
  ok((await p.st()).muted !== m, "M 沒有切換聲音");
  await p.keyboard.press("Space");
  await wait(200);
  ok((await p.st()).paused, "空白鍵沒有暫停");
  return p;
});
await check("斷網說清楚，連回來就收掉", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.context().setOffline(true);
  await wait(300);
  ok((await p.st()).note.includes("沒有連上網路"), "斷網沒說");
  await p.context().setOffline(false);
  await wait(300);
  ok(!(await p.st()).note.includes("沒有連上網路"), "連回來還留著");
  return p;
});
await check("離開再回來：停住、從同一秒接著播、回到靜音", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.loud();
  await wait(1200);
  await p.evaluate(() => window.__stage.hide());
  const a = (await p.st()).sec;
  await wait(600);
  const b = await p.st();
  ok(b.paused && Math.abs(b.sec - a) < 0.2, "離開後沒有停住");
  await p.evaluate(() => window.__stage.show());
  await wait(600);
  const c = await p.st();
  ok(!c.paused && c.sec > b.sec && c.sec < b.sec + 1.5, `沒有接著播 ${b.sec} → ${c.sec}`);
  ok(c.muted, "每次進來都要先是靜音");
  return p;
});
await check("離開後繼續播聲音（自己打開的）", async (ok, go) => {
  const p = await go();
  await p.evaluate(() => localStorage.setItem("hg_reels_bg_audio", "1"));
  await p.playing();
  await p.loud();
  await wait(600);
  await p.evaluate(() => window.__stage.hide());
  await wait(500);
  ok(!(await p.st()).paused, "應該繼續播");
  await p.evaluate(() => window.__stage.show());
  await wait(200);
  ok(!(await p.st()).paused && (await p.evaluate(() => !document.getElementById("stage").classList.contains("bk"))), "回來狀態不對");
  return p;
});
await check("換頁再按上一頁：接著看同一支", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.swipe();
  await wait(500);
  const a = await p.st();
  await p.goto(`${demo.url}/find`);
  await wait(200);
  await p.goBack();
  await p.waitForFunction(() => window.__stage);
  await wait(300);
  const b = await p.st();
  ok(b.id === a.id, `回來變成 ${b.id}，原本是 ${a.id}`);
  ok(await p.playing(3000), "回來沒有播");
  return p;
});
await check("上面的分類：訂閱換一批；那一類沒有內容時說清楚", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.evaluate(() => document.querySelector("[data-t=subs]").click());
  ok(await p.until(() => window.__stage.state().tab === "subs" && window.__stage.state().reel?.id === "r-y7"), "訂閱沒換");
  await p.evaluate(() => document.querySelector("[data-t=tech]").click());
  ok(await p.until(() => /目前沒有你可以看的/.test(document.querySelector(".em")?.textContent ?? "")), "沒有內容的那一類沒說明");
  ok(await p.evaluate(() => /免費登入/.test(document.querySelector(".em").textContent)), "訪客沒有登入鈕");
  return p;
});
await check("快看完會自己抓下一批，一直滑得下去", async (ok, go) => {
  const p = await go("/?only=m");
  await p.playing();
  for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowDown"), await wait(260);
  ok((await p.st()).i === 6, `滑到第 ${(await p.st()).i} 支就停了`);
  ok(await p.evaluate(() => document.querySelectorAll(".pg").length <= 4), "頁面沒有收掉");
  return p;
});
await check("會員：沒有登入邀請頁；按讚後自己排第一", async (ok, go) => {
  const p = await go("/", { as: "member" });
  await p.playing();
  ok(await p.evaluate(() => !document.querySelector(".pm") && window.__HG.who === "member"), "會員看到邀請頁");
  await p.evaluate(() => document.querySelector(".cu [data-a=like]").click());
  ok(await p.evaluate(() => /^林示範/.test(document.querySelector(".cu .lk span").textContent)), "自己沒有排第一");
  return p;
});
await check("行為紀錄：出現、開始、觀看、離開都有記", async (ok, go) => {
  demo.events.length = 0;
  const p = await go("/", { as: "member" });
  await p.playing();
  await wait(3600);
  await p.swipe();
  await wait(1200);
  await p.goto(`${demo.url}/find`);
  await wait(400);
  const kinds = new Set(demo.events.map((e) => e.kind));
  for (const k of ["start", "view", "show", "leave"]) ok(kinds.has(k), `沒有記到 ${k}`);
  const start = demo.events.filter((e) => e.kind === "start");
  ok(start[0]?.ms > 0 && start[0].first === true && !start[1]?.first, "剛打開的第一支要另外記");
  ok(demo.speeds.some((x) => x.k === "play" && x.ms > 0), "開始播的速度沒有送去網站健康");
  return p;
});
await check("訪客看過的記在自己的手機：下次先給沒看過的", async (ok, go) => {
  const p = await go("/");
  await p.playing();
  const cookie = async (name) => (await p.context().cookies()).find((x) => x.name === name)?.value ?? "";
  ok((await cookie("hg_clip")) === "m1", "開場短片沒有記到");
  for (let i = 0; i < 6 && (await p.evaluate(() => window.__stage.state().reel?.kind)) !== "lesson"; i++) await p.swipe(), await wait(500);
  ok((await cookie("hg_seen")).length === 3, `看到的影片沒有記到（${await cookie("hg_seen")}）`);
  return p;
});
await check("看完整版：網址帶著現在的秒數", async (ok, go) => {
  const p = await go("/?first=h1");
  await p.playing();
  await wait(1600);
  await p.evaluate(() => window.__stage.attach({ action: (a) => (window.__got = a), events: () => undefined }));
  await p.evaluate(() => document.querySelector(".cu [data-a=full]").click());
  const got = await p.evaluate(() => window.__got);
  ok(got?.type === "open" && /[?&]at=[1-9]\d*$/.test(got.href), `網址是 ${got?.href}`);
  return p;
});
for (const [who, ua] of [["安卓", PIXEL], ["iPhone 的識別字串", IPHONE]])
  await check(`YouTube 連滑五支都會動（${who}）`, async (ok, go) => {
    const p = await go("/?only=y", { ua });
    if (!(await p.playing(12_000))) return ok(false, "第一支沒動（這台連不到 YouTube 的話是正常的）"), p;
    for (let i = 1; i <= 5; i++) {
      await wait(900);
      await p.swipe();
      await wait(230);
      ok(await p.playing(6000), `第 ${i + 1} 支沒動`);
    }
    ok(await p.evaluate(() => document.querySelectorAll("iframe").length <= 4), "播放器超過四個");
    return p;
  });
await check("YouTube 後面兩支先準備好：滑過去 0.4 秒內就在播，滑回來也是", async (ok, go) => {
  const p = await go("/?only=y", { ua: PIXEL });
  if (!(await p.playing(12_000))) return ok(false, "第一支沒動（這台連不到 YouTube 的話是正常的）"), p;
  await p.evaluate(() => {
    window.__ok = new Set();
    addEventListener("message", (e) => {
      const s = /"playerState":1[,}]/.test(String(e.data)) || /"onStateChange","info":1[,}]/.test(String(e.data));
      if (s) window.__ok.add(e.source);
    });
  });
  ok(await p.until(() => window.__ok.size >= 2, 12_000), "後面兩支沒有準備好");
  await wait(600);
  for (const [from, to] of [[600, 200], [600, 200], [250, 650]]) {
    await p.swipe({ from, to });
    ok(await p.playing(700), `滑到第 ${(await p.st()).i + 1} 支沒有馬上播`);
    await wait(300);
  }
  ok((await p.st()).i === 1, "滑兩支再滑回來，不在第 2 支");
  return p;
});

const LINE = "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.19.1/IAB";
await check("在 LINE 裡打開：只有花園，按了把原本的網址原樣帶出去；沒打開才出現複製網址", async (ok, go) => {
  const p = await go("/course/12?r=ABC&m=XL", { ua: LINE });
  ok(await p.until(() => document.querySelector(".og-run .og-go")), "花園沒有開始播");
  ok(await p.evaluate(() => !document.getElementById("hg-data") && !window.__HG && document.querySelectorAll("script[src]").length === 0), "載了 App 的東西");
  const went = [];
  p.on("request", (r) => r.isNavigationRequest() && went.push(r.url().replace(demo.url, "")));
  await p.tap(195, 740);
  await wait(2300);
  ok(went[0] === "/course/12?r=ABC&m=XL&openExternalBrowser=1", `帶出去的網址是 ${went[0]}`);
  ok(await p.until(() => document.querySelector(".og-help button")?.textContent === "複製網址", 5000), "沒打開時沒有說怎麼辦");
  return p;
});
await check("安卓有聲音沒畫面：同一支很快連按兩次停、播，YouTube 重新載；只按一次不動它", async (ok, go) => {
  const p = await go("/?only=y", { ua: PIXEL });
  const mark = () => p.evaluate(() => { const f = document.querySelector(".pl.cu iframe"); return f ? (f.dataset.old = "1") : ""; });
  const old = () => p.evaluate(() => document.querySelector(".pl.cu iframe")?.dataset.old === "1");
  for (let n = 0; n < 6 && !(await mark()); n++) await p.keyboard.press("ArrowDown"), await wait(700);
  ok(await old(), "找不到 YouTube 的影片");
  const flip = async () => (await p.keyboard.press("Space"), await wait(300), await p.keyboard.press("Space"), await wait(300));
  await flip();
  ok(await old(), "只按一次就重新載了");
  await flip();
  ok(!(await old()) && (await p.evaluate(() => !!document.querySelector(".pl.cu iframe"))), "連按兩次沒有重新載");
  return p;
});
await check("安卓：還沒準備好就按到別頁，馬上回來會重新載；已經在播的不動它", async (ok, go) => {
  const p = await go("/?only=y", { ua: PIXEL });
  const look = () => p.evaluate(() => [...document.querySelectorAll(".pl iframe")].filter((f) => f.dataset.old === "1").length);
  await p.until(() => !!document.querySelector(".pl.cu iframe"), 5000);
  const plays = await p.evaluate(() => (document.querySelectorAll(".pl iframe").forEach((f) => (f.dataset.old = "1")), window.__stage.hide(true), window.__stage.state().playing || !!document.querySelector(".pl.cu.on")));
  ok((await look()) > 0, "找不到 YouTube 的影片");
  await wait(120);
  await p.evaluate(() => window.__stage.show());
  await wait(300);
  const kept = await p.evaluate(() => document.querySelector(".pl.cu iframe")?.dataset.old === "1");
  ok(kept === plays, plays ? "已經在播的被重新載了" : "還沒準備好的沒有重新載");
  return p;
});
await check("左下角的資訊：直式三秒後縮、自己按開就一直開著、換一支又照三秒；橫式一直展開", async (ok, go) => {
  const p = await go("/", { as: "member" });
  const look = () => p.evaluate(() => { const g = document.querySelector(`.pg[data-id="${window.__stage.state().reel?.id}"]`); return g && { tall: g.classList.contains("v"), small: g.classList.contains("mn") }; });
  const seen = { tall: 0, wide: 0 };
  for (let n = 0; n < 9 && !(seen.tall && seen.wide); n++) {
    if (n) await p.keyboard.press("ArrowDown"), await wait(500);
    const a = await look();
    if (!a || seen[a.tall ? "tall" : "wide"] || !(await p.playing(4000))) continue;
    ok(!a.small, "一換過來就是縮的");
    await wait(3700);
    ok((await look()).small === a.tall, a.tall ? "直式沒有縮" : "橫式不可以縮");
    if (a.tall) {
      await p.evaluate(() => document.querySelector(".pg.mn [data-a=info]").click());
      await wait(3700);
      ok(!(await look()).small, "自己按開的又縮回去了");
      await p.keyboard.press("ArrowDown");
      await wait(700);
      await p.keyboard.press("ArrowUp");
      await p.playing(4000);
      ok(!(await look()).small, "滑回來一開始要是展開的");
      await wait(3900);
      ok((await look()).small, "換過一支以後，沒有恢復三秒自動縮");
    }
    seen[a.tall ? "tall" : "wide"]++;
  }
  ok(seen.tall && seen.wide, `沒有都試到 ${JSON.stringify(seen)}`);
  return p;
});
await appleChecks();
await nasChecks();
await sideChecks();
await finish();
