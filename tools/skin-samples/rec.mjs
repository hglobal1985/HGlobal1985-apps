/* 真的操作一遍、慢動作錄下來：rec.mjs <代號> */
import { mkdirSync, rmSync, writeFileSync } from "node:fs"; import { chromium, base, phone } from "./common.mjs";
const id = process.argv[2], S = Number(process.argv[3] ?? 4), D = `fr/${id}`; rmSync(D, { recursive: true, force: true }); mkdirSync(D, { recursive: true });
const b = await chromium.launch(); const p = await phone(b, id, S);
await p.goto(`${base(id)}/dev/login?as=partner&back=/home`); await p.waitForTimeout(5000);
const shut = async () => { const x = p.getByRole("button", { name: "先不要" }); if (await x.count()) await x.first().tap().catch(() => {}); };
await shut();
// 先每一頁走過一次：錄的時候才不用等下載
const cdp = await p.context().newCDPSession(p); await cdp.send("Animation.enable");
const tab = (n) => p.getByRole("tab", { name: new RegExp("^" + n) }).first();
for (const n of ["找課", "短影音", "聊天", "我的", "首頁"]) { await tab(n).tap().catch((e) => console.log(id, n, e.message.slice(0, 80))); await p.waitForTimeout(2200); await shut(); }
await p.waitForTimeout(6000); await shut();
await p.waitForTimeout(1500); await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / S });
await p.evaluate(() => { const d = document.createElement("div"); d.id = "fg"; d.style.cssText = "position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px;border-radius:50%;background:rgba(255,255,255,.55);box-shadow:0 0 0 2px rgba(60,60,60,.45),0 2px 10px rgba(0,0,0,.35);z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .18s,transform .18s"; document.body.append(d); window.__fg = (x, y, on) => { d.style.left = x + "px"; d.style.top = y + "px"; d.style.opacity = on ? 1 : 0; d.style.transform = on ? "scale(.82)" : "scale(1.25)"; }; });
const t0 = Date.now(), now = () => (Date.now() - t0) / 1000 / S, until = async (t) => { const ms = (t - now()) * 1000 * S; if (ms > 0) await new Promise((r) => setTimeout(r, ms)); };
const list = [], marks = []; let on = true;
const film = (async () => { let n = 0; while (on) { const t = now(); const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true }); const f = `${String(n++).padStart(4, "0")}.jpg`; writeFileSync(`${D}/${f}`, Buffer.from(data, "base64")); list.push([t, f]); } })();
const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
const tap = async (x, y) => { await p.evaluate(([x, y]) => __fg(x, y, true), [x, y]); await until(now() + 0.16); await touch("touchStart", x, y); await until(now() + 0.05); await touch("touchEnd"); await until(now() + 0.1); await p.evaluate(([x, y]) => __fg(x, y, false), [x, y]); };
const tapOn = async (l, what) => { const q = await l.boundingBox({ timeout: 3000 }).catch(() => null); if (!q) return console.log(id, "找不到", what); await tap(q.x + q.width / 2, q.y + q.height / 2); };
const drag = async (x, y0, y1, sec) => { await p.evaluate(([x, y]) => __fg(x, y, true), [x, y0]); await touch("touchStart", x, y0); const n = Math.round(sec * 40); const s = now(); for (let i = 1; i <= n; i++) { const k = i / n, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, y = y0 + (y1 - y0) * e; await touch("touchMove", x, y); await p.evaluate(([x, y]) => __fg(x, y, true), [x, y]); await until(s + sec * k); } await touch("touchEnd"); await p.evaluate(([x, y]) => __fg(x, y, false), [x, y1]); };
const mark = (k) => marks.push([k, now()]);
mark("home"); await until(1.1); await tap(262, 128); mark("hit"); await until(2.3); await tap(120, 150); mark("hit"); await until(3.7);
await tapOn(p.getByRole("button", { name: /^澆水/ }).first(), "澆水"); mark("cheer"); await until(6.5);
await drag(200, 640, 330, 0.7); await until(7.9); await tapOn(tab("找課"), "找課"); mark("find"); await until(9.6); await drag(260, 620, 420, 0.5); await until(10.7);
await tapOn(tab("短影音"), "短影音"); mark("reel"); await until(12.3); await drag(200, 640, 200, 0.35); await until(14);
await tapOn(tab("聊天"), "聊天"); mark("chat"); await until(14.8); await tapOn(p.getByText("全部", { exact: true }).first(), "全部"); await until(15.7); await tap(170, 168); await until(17.7);
await p.evaluate(() => history.back()); await until(18.4); await tapOn(tab("我的"), "我的"); mark("me"); await until(21.1); mark("end"); on = false; await film;
writeFileSync(`${D}/list.json`, JSON.stringify({ list, marks })); console.log(id, list.length, "張", (list.length / now()).toFixed(0), "格/秒"); await b.close();
