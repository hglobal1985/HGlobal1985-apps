/** 上面那一排分類、在影片上左右滑換分類（杜杜龍 2026-12-27）。由 live.mjs 一起跑。 */
import { check, demo, wait } from "./phone.mjs";

const tab = (p) => p.evaluate(() => window.__stage.state().tab);
/** 整疊頁面回到原位、旁邊那一張收掉了。 */
const calm = () => !document.querySelector(".nx") && !document.querySelector(".ar").style.transform;
const row = (p) => p.evaluate(() => { const b = document.querySelector(".tb"); const [r, on] = [b.getBoundingClientRect(), b.querySelector(".on").getBoundingClientRect()]; return { left: b.scrollLeft, more: b.scrollWidth - b.clientWidth, off: Math.round(on.left + on.width / 2 - r.left - r.width / 2), on: b.querySelector(".on").textContent, lines: new Set([...b.children].map((x) => x.offsetTop)).size }; });

export async function sideChecks() {
  await check("左右滑：往左滑到下一類、往右滑回來；每一類記得看到哪一支", async (ok, go) => {
    const p = await go("/", { as: "member" });
    await p.playing();
    await wait(500);
    await p.swipe();
    await wait(500);
    const was = await p.st();
    ok(was.i === 1 && was.tab === "for", `一開始不對 ${JSON.stringify(was)}`);
    await p.slide();
    ok(await p.until(() => window.__stage.state().tab === "give" && window.__stage.state().index === 0), "沒有換到公益");
    ok(await p.until(calm, 1500), "旁邊那一張沒有收掉");
    ok(await p.playing(3000), "換過去沒有播");
    ok(await p.evaluate(() => ["video", "iframe"].every((k) => document.querySelectorAll(k).length <= 4)), "多開了播放器");
    await p.slide({ from: 80, to: 320 });
    ok(await p.until(() => window.__stage.state().tab === "for"), "沒有換回推薦");
    await wait(300);
    const back = await p.st();
    ok(back.id === was.id && back.i === was.i, `回來變成 ${back.id}，原本是 ${was.id}`);
    ok(await p.playing(3000), "換回來沒有播");
    // 上下滑照舊
    await p.swipe();
    await wait(260);
    ok((await p.st()).i === 2, "換過分類以後，上下滑不動了");
    return p;
  });
  await check("左右滑：畫面跟著手指走，拖一點點放開會回去；上下滑時不動", async (ok, go) => {
    const p = await go("/");
    await p.playing();
    await wait(400);
    await p.slide({ from: 300, to: 230, ms: 200, hold: 150, keep: true });
    ok(await p.evaluate(() => { const [a, b] = [document.querySelector(".ar"), document.querySelector(".nx")].map((x) => x?.getBoundingClientRect().left); return a < -30 && a > -75 && Math.abs(b - a - innerWidth) < 1; }), "兩張沒有並排跟著手指");
    ok(await p.until(() => /\S/.test(document.querySelector(".nx .ti")?.textContent ?? "")), "旁邊沒有出現下一類的第一支");
    await p.drop();
    await wait(350);
    ok((await tab(p)) === "for" && (await p.evaluate(calm)), "拖一點點就換了，或沒有回到原位");
    ok(await p.playing(1500), "放回去以後停住了");
    await p.swipe({ x: 200 });
    await wait(260);
    ok((await p.st()).i === 1 && (await p.evaluate(calm)), "上下滑被影響");
    return p;
  });
  await check("左右滑不誤切：螢幕最左邊、時間軸、留言開著、斜斜的；頭尾不繞圈", async (ok, go) => {
    const p = await go("/");
    await p.playing();
    await wait(400);
    await p.slide({ from: 10, to: 300 });
    await wait(400);
    ok((await tab(p)) === "for", "從最左邊滑（手機的回上一頁）被當成換分類");
    const y = await p.evaluate(() => { const r = document.querySelector(".br").getBoundingClientRect(); return r.top + 10; });
    await p.slide({ y });
    await wait(400);
    ok((await tab(p)) === "for", "拉時間軸被當成換分類");
    await p.slide({ y: 810 });
    await wait(400);
    ok((await tab(p)) === "for", "在主選單上滑被當成換分類");
    await p.evaluate(() => window.__stage.talk(1));
    await p.slide({ y: 200 });
    await wait(400);
    ok((await tab(p)) === "for", "留言開著也換了");
    await p.evaluate(() => window.__stage.talk(0));
    await wait(200);
    await p.slide({ from: 80, to: 320 });
    ok(await p.until(() => window.__stage.state().tab === "subs"), "沒有換到訂閱");
    for (const t of ["biz", "demo"]) {
      await p.until(calm);
      await p.slide({ from: 80, to: 320 });
      ok(await p.until((x) => window.__stage.state().tab === x, 3000, t), `沒有換到 ${t}`);
    }
    await p.until(calm);
    await p.slide({ from: 80, to: 320 });
    await wait(500);
    ok((await tab(p)) === "demo" && (await p.evaluate(calm)), "已經是第一類了還繞圈");
    return p;
  });
  await check("從按鈕、四格上面開始左右滑：換分類，不算按到", async (ok, go) => {
    const p = await go("/");
    await p.playing();
    await p.evaluate(() => { const s = window.__stage; s.attach({ action: (a) => (window.__got = [...(window.__got ?? []), a.type]), events: () => undefined }); s.go("grid-1"); });
    await wait(400);
    await p.slide({ y: 400, from: 330, to: 90 });
    ok(await p.until(() => window.__stage.state().tab === "give"), "四格上面滑不動");
    await p.until(calm);
    const at = await p.evaluate(() => { const r = document.querySelector(".cu [data-a=full]").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await p.slide({ y: at.y, from: at.x, to: at.x + 200 });
    ok(await p.until(() => window.__stage.state().tab === "for"), "從按鈕上開始滑不動");
    await wait(300);
    ok((await p.evaluate(() => window.__got)).every((x) => x === "tab"), `被當成按到按鈕：${await p.evaluate(() => window.__got.join())}`);
    return p;
  });
  await check("網路慢、斷線：先看到那一類的名字；抓不到說清楚，回得去原本那一支", async (ok, go) => {
    const p = await go("/");
    await p.playing();
    await wait(300);
    const was = await p.st();
    await p.route("**/reels/feed?tab=give*", (r) => r.abort());
    await p.slide();
    ok(await p.until(() => /會自己再試/.test(document.querySelector(".em")?.textContent ?? "")), "抓不到沒有說");
    ok(await p.evaluate(() => !document.querySelector(".pg")), "還停在上一類的影片");
    await p.until(calm);
    await p.slide({ from: 80, to: 320 });
    ok(await p.until(() => window.__stage.state().tab === "for" && window.__stage.state().reel), "回不去推薦");
    ok((await p.st()).id === was.id, "回去不是原本那一支");
    await p.unroute("**/reels/feed?tab=give*");
    p.errors.length = 0;
    return p;
  });
  await check("上面那一排：一列、可以左右撥、撥的時候不動影片；選到的移到中間", async (ok, go) => {
    const p = await go("/", { w: 320, h: 568 });
    await p.playing();
    let r = await row(p);
    ok(r.lines === 1 && r.more > 100 && r.on === "AI推薦" && Math.abs(r.off) <= 2, `一開始不對 ${JSON.stringify(r)}`);
    const was = r.left;
    const y = await p.evaluate(() => { const b = document.querySelector(".tb").getBoundingClientRect(); return b.top + b.height / 2; });
    await p.slide({ y, from: 280, to: 60, ms: 200, steps: 12 });
    await wait(500);
    r = await row(p);
    ok(r.left > was + 60, `撥不動 ${JSON.stringify(r)}`);
    ok((await tab(p)) === "for" && (await p.st()).i === 0, "撥那一排，影片或分類跟著換了");
    await p.evaluate(() => document.querySelector("[data-t=tech]").click());
    ok(await p.until(() => window.__stage.state().tab === "tech"), "按了沒換");
    await wait(700);
    r = await row(p);
    ok(r.on === "高科技" && Math.abs(r.off) <= 2, `沒有移到中間 ${JSON.stringify(r)}`);
    return p;
  });
  await check("分類的字：選到的放大兩倍；手指拉到一半，兩邊的字也變到一半；放開、換過去都不跳", async (ok, go) => {
    const p = await go("/");
    await p.playing();
    await wait(400);
    // 每一格看起來的字有多高（字級 × 畫出來的倍數）、中心在哪裡。
    const see = (t) => p.evaluate((x) => { const b = document.querySelector(`.tb [data-t=${x}]`); const r = b.getBoundingClientRect(); return { k: (r.width / b.offsetWidth) * parseFloat(getComputedStyle(b).fontSize), x: r.left + r.width / 2 }; }, t);
    const [big, small] = [await see("for"), await see("give")];
    ok(Math.abs(big.k / small.k - 2) < 0.02 && Math.abs(big.x - 195) < 3, `一開始 ${JSON.stringify([big, small])}`);
    await p.slide({ from: 330, to: 135, ms: 250, hold: 100, keep: true });
    const [a, b] = [await see("for"), await see("give")];
    ok(a.k < big.k * 0.85 && a.k > small.k * 1.2 && b.k > small.k * 1.2 && b.k < big.k * 0.85 && b.x < small.x, `拉到一半 ${JSON.stringify([a, b])}`);
    // 放開到定位：每一格畫面都要更大，最後剛好兩倍、在中間。
    await p.evaluate(() => { window.__k = []; const b = document.querySelector(".tb [data-t=give]"); const f = () => { window.__k.push((b.getBoundingClientRect().width / b.offsetWidth) * parseFloat(getComputedStyle(b).fontSize)); window.__k.length < 60 && requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await p.drop();
    ok(await p.until(() => window.__stage.state().tab === "give"), "沒有換過去");
    await p.until(() => window.__k.length >= 60);
    const ks = await p.evaluate(() => window.__k);
    ok(ks.every((k, i) => !i || k >= ks[i - 1] - 0.3), `變大的時候倒退了 ${ks.map((k) => k.toFixed(1)).join()}`);
    const end = await see("give");
    ok(Math.abs(end.k / (await see("for")).k - 2) < 0.02 && Math.abs(end.x - 195) < 3 && (await p.evaluate(() => [...document.querySelectorAll(".tb button")].every((x) => !x.style.transform))), `最後 ${JSON.stringify(end)}`);
    return p;
  });
  await check("放得下就全部排開；電腦用滑鼠拖影片也能換；左右鍵還是跳五秒", async (ok, go) => {
    const p = await go("/", { w: 1440, h: 900, touch: false });
    await p.playing();
    ok((await row(p)).more <= 1, "電腦放得下卻要撥");
    await p.keyboard.press("ArrowRight");
    await wait(200);
    ok((await tab(p)) === "for", "右鍵換了分類");
    await p.mouse.move(800, 400);
    await p.mouse.down();
    await p.mouse.move(700, 400, { steps: 4 });
    await p.mouse.move(400, 400, { steps: 6 });
    await p.mouse.up();
    ok(await p.until(() => window.__stage.state().tab === "give"), "滑鼠拖不動");
    return p;
  });
  await check("後台改了順序、關掉幾類：下一批拿到就換；左右滑照新的順序", async (ok, go) => {
    demo.tabs = ["for", "cook"];
    const p = await go("/", { as: "member" });
    await p.playing();
    const names = () => p.evaluate(() => [...document.querySelectorAll(".tb button")].map((b) => b.textContent).join());
    ok((await names()) === "AI推薦,烹飪", `伺服器先畫的不對：${await names()}`);
    await p.slide();
    ok(await p.until(() => window.__stage.state().tab === "cook"), "沒有照後台的順序換");
    demo.tabs = ["biz", "for", "cook"];
    await p.evaluate(() => window.__stage.refresh());
    ok(await p.until(() => document.querySelectorAll(".tb button").length === 3), "改了順序沒有跟著換");
    ok((await names()) === "事業,AI推薦,烹飪", await names());
    demo.tabs = undefined;
    return p;
  });
}
