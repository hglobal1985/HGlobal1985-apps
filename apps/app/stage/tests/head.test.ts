/** 網頁最開頭的小程式（run/head.ts）：舊版網站的登入正要換成新的人，畫面還沒畫之前就要知道，不可以先叫他登入。 */
import assert from "node:assert/strict";
import { test } from "node:test";

type Bar = { firstChild: { textContent: string }; offsetWidth: number; style: { cssText: string }; parentElement: { classList: { toggle: (k: string, yes: boolean) => void } } };
let n = 0;
/** 用這些存著的東西打開一頁，回 <html> 上記了什麼。 */
async function open(saved: Record<string, string>, top = { content: "" }, bar?: Bar): Promise<Set<string>> {
  const on = new Set<string>();
  const classList = { toggle: (k: string, yes: boolean) => void (yes ? on.add(k) : on.delete(k)) };
  const put = (o: Record<string, unknown>) => {
    for (const [k, value] of Object.entries(o)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  };
  put({
    document: { documentElement: { classList, style: { setProperty: () => undefined } }, createElement: () => ({}), head: { append: () => undefined }, querySelector: (q: string) => (q === "meta[name=theme-color]" ? { setAttribute: (_: string, v: string) => void (top.content = v) } : q === ".sh header h1" ? (bar ?? null) : null) },
    requestAnimationFrame: (f: () => void) => (f(), 1),
    getComputedStyle: () => ({ getPropertyValue: (k: string) => (k === "--strip" ? (on.has("d") ? " #111111" : " #EEEEEE") : "") }),
    localStorage: { getItem: (k: string) => saved[k] ?? null },
    sessionStorage: { getItem: (k: string) => saved[k] ?? null },
    navigator: { userAgent: "Android", maxTouchPoints: 5 },
    window: globalThis,
    location: { pathname: "/home", search: "" },
    matchMedia: () => ({ matches: false }),
    screen: { width: 390, height: 844 },
    innerWidth: 390,
    innerHeight: 844,
    CSS: { supports: () => false },
    addEventListener: () => undefined,
  });
  await import(`../run/head.ts?n=${n++}`);
  return on;
}
const REFRESH = "hglobal.learn.refresh";

test("有舊版網站的登入：記在 <html> 上，先畫的內容就不放「登入」；沒有、會員中心說早就登出了的不算", async () => {
  const old = "old-login-of-somebody-1234567890";
  assert.ok((await open({ [REFRESH]: old })).has("o"));
  assert.ok(!(await open({})).has("o"));
  assert.ok(!(await open({ [REFRESH]: old, "hg:old-login-dead": old.slice(-12) })).has("o"));
});

test("手機最上面那一條：畫面還沒畫之前就換成那一款的顏色；他自己切成深色的，用深色那一個", async () => {
  const top = { content: "#000000" };
  await open({}, top);
  assert.equal(top.content, "#EEEEEE");
  await open({ "hg:prefs:v1": JSON.stringify({ mode: "dark" }) }, top);
  assert.equal(top.content, "#111111");
});

test("靜音鈕：背景音樂和按鈕的聲音都關著才是靜音，畫面還沒畫之前就要知道", async () => {
  const q = async (p: object) => (await open({ "hg:in": "1", "hg:prefs:v1": JSON.stringify(p) })).has("q");
  assert.deepEqual([await q({}), await q({ music: false }), await q({ sound: false }), await q({ music: false, sound: false })], [false, false, false, true]);
  assert.ok(!(await open({ "hg:in": "1" })).has("q"));
  assert.ok((await open({})).has("q"), "剛進來的一律先靜音");
});

test("外框的標題：字放很大、被按鈕擠到剩一點點時，自己排到下面一行；放得下就不動", async () => {
  const on = new Set<string>();
  const bar = (textContent: string, offsetWidth: number): Bar => ({ firstChild: { textContent }, offsetWidth, style: { cssText: "" }, parentElement: { classList: { toggle: (k, yes) => void (yes ? on.add(k) : on.delete(k)) } } });
  const big = { "hg:prefs:v1": JSON.stringify({ simple: true, size: 2.2, follow: false }) };
  await open(big, undefined, bar("夜深了，林示範", 80));
  assert.ok(on.has("tw"));
  const short = bar("我的", 60);
  await open(big, undefined, short);
  assert.ok(!on.has("tw") && short.style.cssText.includes("22px"), "兩個字的縮小一點就放得下");
  await open({}, undefined, bar("夜深了，林示範", 200));
  assert.ok(!on.has("tw"));
});
