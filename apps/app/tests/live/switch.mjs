/**
 * 同一支手機換人用（登出、換帳號）：上一個人的東西不可以留給下一個人看；用真的瀏覽器走一次（要先開著本機網站）。
 *   node apps/app/tests/live/switch.mjs 8802         全部
 *   node apps/app/tests/live/switch.mjs 8802 草稿     只跑名字裡有這些字的
 */
import { base, check, done, ready, text, until, wait } from "./lib.mjs";

const as = (p, who, back = "/dev") => p.goto(`${base}/dev/login?as=${who}&back=${encodeURIComponent(back)}`);
const kept = (p, key) => p.evaluate((k) => localStorage.getItem(k), key);
/** 「上次改到一半」的提醒（features/studio/page.tsx）。 */
const HAD = /上次.*改|改到一半/;
const heard = async (p) => JSON.parse((await kept(p, "hg:listen")) ?? "{}");
async function signOut(p) {
  await p.goto(`${base}/me/settings`);
  await ready(p);
  await p.getByRole("button", { name: "登出這台裝置" }).click();
  return until(async () => /登入以後更好用/.test(await text(p)));
}

const jobs = [
  () => check("登出以後，舊網站留下的登入不會又把人登入回來", async (ok, open) => {
    const { p } = await open({ as: "partner" });
    await p.evaluate(() => localStorage.setItem("hglobal.learn.refresh", "old-login-from-the-old-site-0123456789"));
    const asked = [];
    p.on("request", (r) => /session\/upgrade/.test(r.url()) && asked.push(r.url()));
    ok(await signOut(p), "沒有登出");
    await wait(500);
    await p.goto(`${base}/find`);
    ok(await ready(p), "找課沒有畫出來");
    await wait(1500);
    ok(!asked.length, "又拿舊網站的登入去換");
    ok((await kept(p, "hglobal.learn.refresh")) === "old-login-from-the-old-site-0123456789", "舊網站的登入被清掉了（不可以清）");
  }),
  () => check("換了人：上一個人的聽課清單不留著；還沒登入時加的，登入以後還在", async (ok, open) => {
    const { p } = await open({ as: "partner" });
    await p.goto(`${base}/listen?course=c-night&from=l-1`);
    ok(await until(async () => (await heard(p)).items?.length > 0), "聽課清單沒有東西");
    ok((await heard(p)).who === "partner", `清單沒有記是誰的：${(await heard(p)).who}`);
    ok(await signOut(p), "沒有登出");
    await p.goto(`${base}/listen`);
    await ready(p);
    ok(await until(async () => /關掉螢幕也能聽課/.test(await text(p))), "登出以後還看得到上一個人的清單");
    ok(!(await heard(p)).items?.length, "手機裡還留著上一個人的清單");
    const guest = { items: [{ tile: { kind: "lesson", id: "l-1", title: "訪客加的", path: "/night/2026?1", sub: "", pic: null, tint: "", on: null, seconds: 60, gate: null }, course: "c-night", dark: true, pct: 0 }], at: null, who: "" };
    await p.evaluate((q) => localStorage.setItem("hg:listen", JSON.stringify(q)), guest);
    await as(p, "president", "/listen");
    ok(await until(async () => (await heard(p)).who === "president"), "登入以後清單沒有變成他的");
    ok((await heard(p)).items.length === 1, "還沒登入時加的不見了");
    await as(p, "partner", "/listen");
    ok(await until(async () => !(await heard(p)).items.length && (await heard(p)).who === "partner"), "直接換帳號，還看得到上一個人的清單");
  }),
  () => check("換了人：上一個人改到一半的課程草稿只有他自己接得回來", async (ok, open) => {
    const { p } = await open({ as: "super" });
    const edit = `${base}/studio/c-night`;
    const mine = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hg-studio:")));
    await p.goto(edit);
    await until(async () => /還沒有修改/.test(await text(p)), 15_000);
    await p.getByText("成功之夜 2026").nth(1).click();
    const box = p.getByRole("textbox").first();
    await box.waitFor({ timeout: 8000 });
    await box.fill("改到一半的名字");
    ok(await until(async () => (await mine()).includes("hg-studio:super:c-night")), `草稿沒有記是誰的：${await mine()}`);
    await as(p, "secretary", "/studio/c-night");
    ok(await until(async () => /還沒有修改/.test(await text(p)), 15_000), "總部秘書打不開編輯頁");
    await wait(800);
    ok(!HAD.test(await text(p)), "下一個人看得到上一個人的草稿");
    await as(p, "super", "/studio/c-night");
    ok(await until(async () => HAD.test(await text(p)), 15_000), "本人回來，草稿接不回去");
  }),
  () => check("按上一頁回到瀏覽器整頁留著的舊畫面：馬上變成現在這個人", async (ok, open) => {
    // 測試用的瀏覽器不會把上一頁整頁留著：另外開一個分頁登入，再送一個一樣的「回來了」給原本那一頁。
    const { ctx, p } = await open({ as: "guest" });
    await p.goto(`${base}/me/settings`);
    ok(await until(async () => /登入以後更好用/.test(await text(p))), "一開始不是訪客");
    const q = await ctx.newPage();
    await as(q, "partner");
    ok(/登入以後更好用/.test(await text(p)), "還沒回來就變了，這一項沒有測到");
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    ok(await until(async () => /登出這台裝置/.test(await text(p)), 5000), "登入以後按上一頁，還是沒登入的樣子");
  }),
  () => check("用別人的身分看：重新整理以後還是那個人的畫面，結束檢視就變回自己", async (ok, open) => {
    const { p } = await open({ as: "super" });
    const name = (who) => p.evaluate((h) => fetch("/api/v3/boot", { headers: h }).then((r) => r.json()).then((b) => b.viewer.name), who ? { "x-view-as": who } : {});
    const [mine, his] = [await name(""), await name("member:partner")];
    await p.goto(`${base}/me`);
    ok(await until(async () => (await text(p)).includes(mine)), "一開始不是自己的畫面");
    await p.evaluate(() => sessionStorage.setItem("hglobal:learn:view-as", "member:partner"));
    await p.goto(`${base}/me`);
    ok(await until(async () => (await text(p)).includes(`現在看到的是「${his}」的畫面`)), "橫幅上寫的不是那個人");
    await wait(800);
    ok(!(await text(p)).includes(mine), "畫面上還有管理者自己的資料");
    await p.getByRole("button", { name: "結束檢視" }).click();
    ok(await until(async () => (await text(p)).includes(mine) && !(await text(p)).includes("現在看到的是")), "按了結束檢視沒有變回自己");
  }),
];
for (const j of jobs) await j();
await done();
