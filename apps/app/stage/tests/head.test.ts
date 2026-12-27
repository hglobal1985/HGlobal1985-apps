/** 網頁最開頭的小程式（run/head.ts）：舊版網站的登入正要換成新的人，畫面還沒畫之前就要知道，不可以先叫他登入。 */
import assert from "node:assert/strict";
import { test } from "node:test";

let n = 0;
/** 用這些存著的東西打開一頁，回 <html> 上記了什麼。 */
async function open(saved: Record<string, string>, top = { content: "" }): Promise<Set<string>> {
  const on = new Set<string>();
  const classList = { toggle: (k: string, yes: boolean) => void (yes ? on.add(k) : on.delete(k)) };
  const put = (o: Record<string, unknown>) => {
    for (const [k, value] of Object.entries(o)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  };
  put({
    document: { documentElement: { classList, style: { setProperty: () => undefined } }, createElement: () => ({}), head: { append: () => undefined }, querySelector: (q: string) => (q === "meta[name=theme-color]" ? { setAttribute: (_: string, v: string) => void (top.content = v) } : null) },
    getComputedStyle: () => ({ getPropertyValue: (k: string) => (k === "--strip" ? (on.has("d") ? " #111111" : " #EEEEEE") : "") }),
    localStorage: { getItem: (k: string) => saved[k] ?? null },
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
