/** 登入的收尾：換好新登入以後的舊憑證、補送的登出、哪些路徑不能從前台網頁叫。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { idClient } from "../../../packages/member-kit/src/id-client.ts";
import { deviceOf } from "../../../packages/member-kit/src/device.ts";
import type { NewSession } from "../../../packages/member-kit/src/types.ts";
import { internalFetch } from "../src/internal.ts";
import { rosterFetch } from "../src/roster/handler.ts";
import { ISSUER } from "./helpers.ts";
import { appLogin, oldLogin, partner, rowsOf, U, world } from "./world.ts";

test("用舊憑證換好新登入以後按登出：舊憑證一起失效，下次打開不會又被它登入回來", async () => {
  const w = await world();
  const refresh = await oldLogin(w, U(1), "app", "partner", { app: "learn" });
  const s = (await w.call<NewSession>("session/upgrade", { refreshToken: refresh })).data;
  const again = (await w.call<NewSession>("session/upgrade", { refreshToken: refresh })).data;
  assert.equal((await w.call<{ ended: number }>("session/end", { which: "this" }, s.token)).data.ended, 3);
  assert.equal((await w.call("session/upgrade", { refreshToken: refresh })).status, 401);
  assert.equal((await w.call("session/list", {}, again.token)).status, 401);
});

test("App 補送的登出：只結束自己這款的；要整台登出時，同一台的其他 App 也一起", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const one = await appLogin(w, b);
  const two = await appLogin(w, b);
  // 重新登入過一次：只有舊的那一筆不用了，這個瀏覽器還是登入的
  assert.equal((await w.call<{ ended: number }>("session/close", { sids: [one.sid] })).data.ended, 1);
  assert.equal((await w.call("session/list", {}, one.token)).status, 401);
  assert.equal((await w.call("session/list", {}, two.token)).status, 200);
  // 別款 App 不能結束這款的登入
  assert.equal((await w.call<{ ended: number }>("session/close", { sids: [two.sid], device: true }, undefined, "homework")).data.ended, 0);
  assert.equal((await w.call<{ ended: number }>("session/close", { sids: [two.sid], device: true })).data.ended, 2);
  assert.equal(rowsOf(w.vault, "SELECT id FROM logins WHERE ended_at IS NULL").length, 0);
  assert.equal(rowsOf(w.roster, "SELECT sid FROM signed_out").length, 2);
  assert.equal((await w.call<{ ended: number }>("session/close", { sids: [two.sid] })).data.ended, 0, "送兩次也沒關係");
});

test("從前台網頁轉過來的：App 自己才能叫的功能一律當作沒有", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  const id = idClient({ fetch: (u, init) => internalFetch(new Request(u, init), w.env, w.exec, w.deps) }, { app: "learn" });
  const web = (path: string, body: unknown = {}) => id.forward(path, new Request("https://learn.test/api/v3/id/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), s.token);
  for (const path of ["session/close", "session/redeem", "session/upgrade", "session/check"]) assert.equal((await web(path, { sids: [s.sid] })).status, 404, path);
  assert.equal((await web("session/list")).status, 200);
  assert.equal((await web("login/open")).status, 200);
  // 名單上沒有的字，剛好是程式本來就有的名字也一樣：是「沒有這個功能」，不是「會員中心忙」
  for (const path of ["constructor", "toString", "__proto__", "nothing"]) {
    assert.equal((await w.call(path, {}, s.token)).status, 404, path);
    assert.equal((await rosterFetch(new Request(`https://roster/${path}`, { method: "POST", headers: { "x-hg-app": "learn" }, body: "{}" }), { DB: w.roster, ISSUER })).status, 404, `名冊 ${path}`);
  }
});

test("裝置的名字認得出是哪一台", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.equal(deviceOf(iphone), "iPhone Safari");
  assert.equal(deviceOf(iphone, true), "iPhone 主畫面圖示");
  assert.equal(deviceOf(`${iphone} Line/14.1.0`), "iPhone LINE 裡面");
  assert.equal(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"), "Windows 電腦 Edge");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"), "Android 手機 Chrome");
  assert.equal(deviceOf(null), null);
});
