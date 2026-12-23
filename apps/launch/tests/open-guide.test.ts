import assert from "node:assert/strict";
import { test } from "node:test";
import { guidePage, wantsGuide } from "../src/open-guide.ts";

const LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/15.1.0";
const ask = (path: string, ua: string) => {
  const url = new URL(`https://learn.hglobal1985.com${path}`);
  return wantsGuide(new Request(url, { headers: { "user-agent": ua } }), url);
};

test("引導頁：App 內建瀏覽器才送；一般瀏覽器、分享預覽的抓取程式、登入回程網址都不送", () => {
  assert.ok(ask("/", LINE));
  assert.ok(ask("/Amway-DD/dd?61", LINE));
  assert.ok(ask("/courses", "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]"));
  assert.ok(!ask("/", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"));
  assert.ok(!ask("/courses", "facebookexternalhit/1.1;line-poker/1.0"), "LINE 抓分享預覽的程式要拿到原本的網頁");
  assert.ok(!ask("/auth/callback?code=1", LINE));
});

test("引導頁：保留標題與分享預覽，拿掉整個 App 的程式", () => {
  const html = `<!doctype html><html><head><meta charset="utf-8"/><script id="hg-mf">1</script><title>台中中心</title><meta property="og:image" content="x.png"/><style id="hg-boot-css">#hg-boot{}</style></head><body><div id="root"><div id="hg-boot"></div></div><script src="/_expo/static/js/web/entry.js" defer></script></body></html>`;
  const page = guidePage(html, { "/open-guide.js": { type: "text/javascript", data: Buffer.from('mount("花園</script>")').toString("base64") } })!;
  assert.match(page, /<title>台中中心<\/title>/);
  assert.match(page, /og:image/);
  assert.doesNotMatch(page, /_expo|hg-mf|hg-boot/);
  assert.equal(page.match(/<\/script>/g)!.length, 1, "程式裡的結尾標籤不可以把網頁切斷");
  assert.match(page, /花園/);
  assert.equal(guidePage(html, {}), null, "沒有引導頁程式就照常送 App");
});
