import assert from "node:assert/strict";
import { test } from "node:test";
import { inAppOf, TELEGRAM_BOOT } from "../../../packages/server-shared/src/in-app-ua.ts";
import { guidePage, wantsGuide } from "../src/open-guide.ts";

const LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/15.1.0";
const ask = (path: string, ua: string, cookie = "") => {
  const url = new URL(`https://learn.hglobal1985.com${path}`);
  return wantsGuide(new Request(url, { headers: { "user-agent": ua, ...(cookie ? { cookie } : {}) } }), url);
};

test("引導頁：App 內建瀏覽器才送；一般瀏覽器、分享預覽的抓取程式、登入回程網址都不送", () => {
  assert.ok(ask("/", LINE));
  assert.ok(ask("/Amway-DD/dd?61", LINE));
  assert.ok(ask("/courses", "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]"));
  assert.ok(!ask("/", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"));
  assert.ok(!ask("/courses", "facebookexternalhit/1.1;line-poker/1.0"), "LINE 抓分享預覽的程式要拿到原本的網頁");
  assert.ok(!ask("/auth/callback?code=1", LINE));
});

test("引導頁：Threads、X、WhatsApp、Telegram 也送；它們抓分享預覽的程式不送", () => {
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
  const droid = "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
  for (const [ua, app] of [
    [`${ios} Barcelona 400.0.0.20.80 (iPhone16,1; iOS 18_5; zh_TW)`, "Threads"],
    [`${ios} Safari/604.1 Twitter for iPhone/11.20`, "X"],
    [`${droid} TwitterAndroid`, "X"],
    [`${ios} [WAiOS/2.25.1]`, "WhatsApp"],
    [`${droid} WA4A/2.25.1`, "WhatsApp"],
    [`${droid} Telegram-Android/12.1 (Samsung SM-S928B; Android 15; SDK 35; HIGH)`, "Telegram"],
  ] as const) {
    assert.ok(ask("/courses", ua), ua);
    assert.equal(inAppOf(ua)!.app, app);
  }
  for (const bot of ["Twitterbot/1.0", "TelegramBot (like TwitterBot)", "WhatsApp/2.25.10 A", "WhatsApp/2.25.10 i"]) assert.ok(!ask("/courses", bot), `${bot} 要拿到分享預覽`);
  // Telegram 一般聊天點開的網頁和 Chrome 長得一樣，靠網頁開頭小程式記下的 Cookie 認出來。
  assert.ok(!ask("/courses", droid));
  assert.ok(ask("/courses", droid, "a=1; hg_inapp=tg"));
  assert.ok(!ask("/auth/callback?code=1", droid, "hg_inapp=tg"));
});

test("Telegram：開頭小程式只在 Telegram 裡動作、只重新整理一次、登入回程不動", () => {
  const run = (win: object, pathname: string, saved = "", canSave = true) => {
    let jar = saved;
    let reloads = 0;
    const doc = Object.defineProperty({}, "cookie", { get: () => jar, set: (v: string) => void (canSave && (jar = [jar, v.split(";")[0]].filter(Boolean).join("; "))) });
    new Function("window", "location", "document", TELEGRAM_BOOT)(win, { pathname, reload: () => reloads++ }, doc);
    return reloads;
  };
  const tg = { TelegramWebviewProxy: {} };
  assert.equal(run(tg, "/courses"), 1);
  assert.equal(run(tg, "/courses", "hg_inapp=tg"), 0, "記過就不再重新整理");
  assert.equal(run(tg, "/courses", "", false), 0, "存不了 Cookie 不可以一直重新整理");
  assert.equal(run(tg, "/auth/callback"), 0);
  assert.equal(run({}, "/courses"), 0, "一般瀏覽器不受影響");
});

test("引導頁：保留標題與分享預覽，拿掉整個 App 的程式", () => {
  const html = `<!doctype html><html><head><meta charset="utf-8"/><script id="hg-mf">1</script><title>台中中心</title><meta property="og:image" content="x.png"/><style id="hg-boot-css">#hg-boot{}</style><style id="hg-wait-css">#hg-wait{}</style></head><body><div id="root"><div id="hg-boot"></div></div><script src="/_expo/static/js/web/entry.js" defer></script></body></html>`;
  const page = guidePage(html, { "/open-guide.js": { type: "text/javascript", data: Buffer.from('mount("花園</script>")').toString("base64") } })!;
  assert.match(page, /<title>台中中心<\/title>/);
  assert.match(page, /og:image/);
  assert.doesNotMatch(page, /_expo|hg-mf|hg-boot|hg-wait/);
  assert.equal(page.match(/<\/script>/g)!.length, 1, "程式裡的結尾標籤不可以把網頁切斷");
  assert.match(page, /花園/);
  assert.equal(guidePage(html, {}), null, "沒有引導頁程式就照常送 App");
});
