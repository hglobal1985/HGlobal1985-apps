/** 從哪些 App 點進來要先看到花園大門（packages/server-shared 的 in-app-ua）；LINE、Facebook、Instagram 在 shell.test.ts。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { inAppOf, TELEGRAM_BOOT } from "../../../packages/server-shared/src/in-app-ua.ts";
import { wantsGuide } from "../src/shell/guide.ts";

const ask = (path: string, ua: string, cookie = "") => wantsGuide(path, ua, cookie || null);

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
