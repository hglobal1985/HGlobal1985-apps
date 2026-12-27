import assert from "node:assert/strict";
import { test } from "node:test";
import type { NewSession } from "../../../packages/member-kit/src/types.ts";
import { codeOf } from "../dev/providers.ts";
import { randomToken } from "../src/lib/crypto.ts";
import { drainOutbox } from "../src/lib/db.ts";
import { appLogin, CALLBACK, LINE, locationOf, oldLogin, partner, rowsOf, U, world } from "./world.ts";

test("用 LINE 登入：送去 LINE、帶通行碼回 App、換到登入、認得人", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const s = await b.start("line");
  const to = locationOf(s.res);
  assert.equal(`${to.origin}${to.pathname}`, "https://access.line.me/oauth2/v2.1/authorize");
  assert.equal(to.searchParams.get("redirect_uri"), "https://id.hglobal1985.com/login/line/callback");
  assert.equal(to.searchParams.get("scope"), "openid profile email");
  assert.equal(to.searchParams.get("bot_prompt"), "normal");
  const back = locationOf(await b.back("line", s, LINE));
  assert.equal(`${back.origin}${back.pathname}`, CALLBACK);
  assert.equal(back.searchParams.get("state"), "app-state-1");
  assert.equal(back.searchParams.get("back"), "/me");
  assert.equal(b.jar.get("hg_was"), "1");
  const r = await w.call<NewSession>("session/redeem", { code: back.searchParams.get("code"), state: "app-state-1", device: "林示範的 iPhone", platform: "ios" });
  assert.equal(r.status, 200);
  assert.ok(r.data.token.startsWith("partner."));
  assert.equal(r.data.answer.card.name, "林示範");
  assert.equal(r.data.answer.needsSetup, false);
  const c = await w.call<{ ok: boolean; sid: string; createdAt: string }>("session/check", {}, r.data.token);
  assert.deepEqual([c.data.ok, c.data.sid], [true, r.data.sid]);
  assert.equal(rowsOf(w.roster, "SELECT * FROM app_members WHERE member_id = 'partner' AND app = 'learn'").length, 1);
  assert.equal(rowsOf<{ n: number }>(w.vault, "SELECT n FROM login_counts WHERE what = 'line.ok'")[0]?.n, 1);
});

test("通行碼：只能用一次、只有這款 App、要同一個 state、60 秒", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const code = async () => (await b.signIn("line", LINE)).searchParams.get("code");
  const redeem = (code: string | null, state = "app-state-1", app = "learn") => w.call("session/redeem", { code, state }, undefined, app);
  const one = await code();
  assert.equal((await redeem(one)).status, 200);
  assert.equal((await redeem(one)).status, 400);
  assert.equal((await redeem(await code(), "app-state-1", "homework")).status, 400);
  assert.equal((await redeem(await code(), "別的 state")).status, 400);
  const late = await code();
  w.clock.tick(61);
  assert.equal((await redeem(late)).status, 400);
  assert.equal((await redeem("x".repeat(43))).status, 400);
});

test("轉回網址一律用登記的：帶別的網址、別的 App、壞掉的路徑都不行", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  assert.equal((await b.go("/go/line?app=learn&state=app-state-1&ret=https://evil.example")).status, 400);
  assert.equal((await b.go("/go/line?app=nobody&state=app-state-1")).status, 404);
  assert.equal((await b.go("/go/line?app=learn&state=x")).status, 400);
  const to = await b.signIn("line", LINE, { back: "//evil.example/x" });
  assert.equal(to.searchParams.get("back"), "/");
  const native = await b.signIn("line", LINE, { ret: "hglobal-learn://auth/callback" });
  assert.equal(native.protocol, "hglobal-learn:");
});

test("同一個瀏覽器打開另一款 App：不用再登入；沒登入過的回 none", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const none = locationOf(await b.go("/go/auto?app=learn&state=app-state-1&back=/find"));
  assert.deepEqual([none.searchParams.get("none"), none.searchParams.get("back"), b.jar.has("hg_was")], ["1", "/find", false]);
  const s = await appLogin(w, b);
  const again = locationOf(await b.go("/go/auto?app=learn&state=app-state-2"));
  const r = await w.call<NewSession>("session/redeem", { code: again.searchParams.get("code"), state: "app-state-2" });
  assert.equal(r.data.answer.card.id, "partner");
  // 直接用網頁程式問，不用整頁跳轉；只回給登記過的網站
  const ask = (origin: string) => b.go("/go/ask", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ state: "app-state-3" }) });
  const res = await ask("https://learn.hglobal1985.com");
  assert.equal(res.headers.get("access-control-allow-origin"), "https://learn.hglobal1985.com");
  const got = await w.call<NewSession>("session/redeem", { code: ((await res.json()) as { code: string }).code, state: "app-state-3" });
  assert.equal(got.data.answer.card.id, "partner");
  assert.equal((await ask("https://evil.example")).status, 403);
  // 按登出：這台的每一款 App 一起登出，瀏覽器也不再自動登入
  assert.equal((await w.call<{ ended: number }>("session/end", { which: "this" }, s.token)).data.ended, 4);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, got.data.token)).data.ok, false);
  assert.equal(locationOf(await b.go("/go/auto?app=learn&state=app-state-4")).searchParams.get("none"), "1");
});

test("第一次看到的 LINE：先問以前來過嗎；第一次來就開新帳號，按兩下也只有一個", async () => {
  const w = await world();
  const b = w.browser();
  const who = { sub: "U-new", name: "  新朋友 小明\n", picture: "https://profile.line-scdn.net/n" };
  const ask = locationOf(await b.back("line", await b.start("line"), who));
  assert.equal(ask.pathname, "/go/new");
  const html = await (await b.go(ask.pathname + ask.search)).text();
  assert.match(html, /你以前來過嗎？/);
  assert.match(html, /我第一次來/);
  assert.equal(rowsOf(w.vault, "SELECT * FROM identities").length, 0);
  const k = ask.searchParams.get("k")!;
  // 別的瀏覽器拿到這個網址也沒用
  assert.equal((await w.browser().post("/go/first", { k })).status, 400);
  const to = locationOf(await b.post("/go/first", { k }));
  const r = await w.call<NewSession>("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1" });
  assert.equal(r.data.answer.needsSetup, true);
  assert.deepEqual([r.data.answer.card.name, r.data.answer.card.kind, r.data.answer.card.avatar], ["新朋友 小明", "outsider", who.picture], "還沒填本名：先顯示登入帳號的名稱");
  assert.equal(r.data.answer.card.noName, true, "要讓畫面分得出這不是本名");
  assert.deepEqual(rowsOf(w.roster, "SELECT name, legal_name FROM persons WHERE id = ?", r.data.answer.card.id), [{ name: "新朋友 小明", legal_name: null }]);
  assert.match(r.data.answer.card.code!, /^TW0\d{6}$/);
  const twice = locationOf(await b.post("/go/first", { k }));
  assert.ok(twice.searchParams.get("code"));
  assert.equal(rowsOf(w.vault, "SELECT * FROM identities").length, 1);
  const parts = rowsOf<{ part: string }>(w.roster, "SELECT part FROM person_parts WHERE member_id = ?", r.data.answer.card.id).map((x) => x.part);
  assert.ok(parts.includes("小明") && !parts.some((x) => /\d/.test(x)), "用顯示的名稱找得到；系統配的號碼不拿來搜尋");
});

test("我來過：用以前的 Google 確認一次就接回原本的帳號，還會通知；下次按 LINE 直接進去", async () => {
  const w = await world();
  w.logins([{ member: "partner", provider: "google", email: "Lin@example.com" }]);
  const b = w.browser();
  const line = { sub: "U-lin", name: "林", email: "lin@example.com" };
  const ask = locationOf(await b.back("line", await b.start("line"), line));
  const html = await (await b.go(ask.pathname + ask.search)).text();
  assert.match(html, /看起來你以前是用 Google 登入的/, "信箱一樣只拿來提示");
  assert.equal(rowsOf(w.vault, "SELECT * FROM identities WHERE provider = 'line'").length, 0, "不可以自動接上");
  const k = ask.searchParams.get("k")!;
  const go = await b.start("google", { claim: k });
  // 先按取消：回到原本那一頁，可以重選
  const cancel = locationOf(await b.go(`/login/google/callback?state=${go.state}&error=access_denied`));
  assert.equal(cancel.pathname, "/go/new");
  // 用一個沒來過的 Google：說清楚，再換一個
  const other = locationOf(await b.back("google", await b.start("google", { claim: k }), { sub: "nobody", name: "別人" }));
  assert.match(await (await b.go(other.pathname + other.search)).text(), /這個 Google 帳號也是第一次看到/);
  const to = locationOf(await b.back("google", await b.start("google", { claim: k }), { sub: "google-partner", email: "lin@example.com", name: "Lin" }));
  const r = await w.call<NewSession>("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1" });
  assert.equal(r.data.answer.card.id, "partner");
  assert.deepEqual(rowsOf(w.roster, "SELECT member_id, type FROM notices"), [{ member_id: "partner", type: "login.linked" }]);
  assert.ok((await w.browser().signIn("line", line)).searchParams.get("code"));
});

test("別人把他自己的新登入塞進你的網址：不會接到你的帳號", async () => {
  const w = await world();
  w.logins([{ member: "partner", provider: "google" }]);
  const [bad, good] = [w.browser(), w.browser()];
  const k = locationOf(await bad.back("line", await bad.start("line"), { sub: "U-bad", name: "壞人" })).searchParams.get("k")!;
  const to = await good.signIn("google", { sub: "google-partner" }, { claim: k });
  assert.ok(to.searchParams.get("code"), "本人照樣登入自己的帳號");
  assert.equal(rowsOf(w.vault, "SELECT * FROM identities WHERE provider = 'line'").length, 0);
});

test("請人幫我接回來：送出一件給超級管理員，再登入時說還在幫忙，也可以改成用新帳號", async () => {
  const w = await world();
  const b = w.browser();
  const who = { sub: "U-help", name: "阿好姨" };
  const ask = locationOf(await b.back("line", await b.start("line"), who));
  const k = ask.searchParams.get("k")!;
  assert.match(await (await b.go(`/go/help?k=${k}`)).text(), /以前用的名字/);
  assert.match(await (await b.post("/go/help", { k, name: " ", note: "" })).text(), /請寫下你的名字/);
  assert.match(await (await b.post("/go/help", { k, name: "陳美好", note: "示範一中心" })).text(), /已經送出/);
  await b.post("/go/help", { k, name: "陳美好", note: "示範一中心，上手是林示範" });
  assert.deepEqual(rowsOf(w.vault, "SELECT provider, subject, name, note, state FROM claims"), [{ provider: "line", subject: "U-help", name: "陳美好", note: "示範一中心，上手是林示範", state: "waiting" }]);
  assert.deepEqual(rowsOf(w.roster, "SELECT member_id, type, payload_json FROM notices"), [{ member_id: "super", type: "claim.new", payload_json: `{"title":"有人想接回原本的帳號","body":"打開看是誰，再接到他原本的帳號。","link":"/admin/claims"}` }], "同一天只通知一次，通知裡沒有他的資料");
  const again = locationOf(await b.back("line", await b.start("line"), who));
  assert.match(await (await b.go(again.pathname + again.search)).text(), /還在幫你接回原本的帳號/);
  assert.ok(locationOf(await b.post("/go/first", { k: again.searchParams.get("k")! })).searchParams.get("code"));
  assert.equal(rowsOf<{ state: string }>(w.vault, "SELECT state FROM claims")[0]!.state, "no");
});

test("登入結果跑到另一個瀏覽器：先看是哪個帳號，按了才登入", async () => {
  const w = await world();
  partner(w);
  const [a, b] = [w.browser(), w.browser()];
  const s = await a.start("line");
  const page = locationOf(await b.back("line", s, LINE));
  assert.equal(page.pathname, "/go/confirm");
  assert.equal(b.jar.has("__Host-hgid_sso"), false, "還沒按之前不可以登入");
  assert.match(await (await b.go(page.pathname + page.search)).text(), /林示範[\s\S]*要用這個帳號登入嗎/);
  const to = locationOf(await b.post("/go/confirm", { k: page.searchParams.get("k")! }));
  assert.ok(to.searchParams.get("code"));
  assert.equal(b.jar.has("__Host-hgid_sso"), true);
});

test("登入結果載入兩次（上一頁、重新整理）：接著走，不用重來；沒登入成功的才說過期", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const s = await b.start("line");
  const first = locationOf(await b.back("line", s, LINE));
  const second = locationOf(await b.back("line", s, LINE));
  assert.ok(second.searchParams.get("code"));
  assert.notEqual(second.searchParams.get("code"), first.searchParams.get("code"));
  assert.match(await (await w.browser().back("line", s, LINE)).text(), /已經過期/);
});

test("按取消、對方壞掉：帶原因回 App，不會留在會員中心", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const s = await b.start("line");
  assert.equal(locationOf(await b.go(`/login/line/callback?state=${s.state}&error=access_denied`)).searchParams.get("error"), "cancelled");
  const t = await b.start("line");
  w.outside.state.down = true;
  const to = locationOf(await b.back("line", t, LINE));
  assert.deepEqual([to.origin + to.pathname, to.searchParams.get("error"), to.searchParams.get("back")], [CALLBACK, "failed", "/me"]);
  w.outside.state.down = false;
  // 憑證上的 nonce 不是這一次的：不算
  const u = await b.start("google");
  assert.equal(locationOf(await b.back("google", { ...u, nonce: "別人的" }, { sub: "google-partner" })).searchParams.get("error"), "failed");
});

test("Apple：用 POST 送回來，換手一次才拿得到 Cookie；代轉信箱不會存成聯絡信箱", async () => {
  const w = await world();
  const b = w.browser();
  const s = await b.start("apple");
  assert.equal(locationOf(s.res).searchParams.get("response_mode"), "form_post");
  const code = codeOf({ sub: "apple-new", nonce: s.nonce, email: "abc@privaterelay.appleid.com", relay: true });
  const form = { state: s.state, code, user: JSON.stringify({ name: { firstName: "大文", lastName: "王" } }) };
  const jar = new Map(b.jar);
  b.jar.clear(); // 別的網站送來的表單，瀏覽器不會帶 Cookie
  const hop = await b.go("/login/apple/callback", { method: "POST", headers: { origin: "https://appleid.apple.com", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
  const next = /id="back"[^>]*href="([^"]+)"/.exec(await hop.text())![1]!;
  assert.doesNotMatch(next, /王|%E7%8E%8B/, "名字不可以出現在網址上");
  b.jar = jar;
  const ask = locationOf(await b.go(next));
  assert.equal(ask.pathname, "/go/new");
  const to = locationOf(await b.post("/go/first", { k: ask.searchParams.get("k")! }));
  const r = await w.call<NewSession>("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1" });
  assert.deepEqual(rowsOf(w.roster, "SELECT name FROM persons WHERE id = ?", r.data.answer.card.id), [{ name: "王大文" }]);
  const mine = await w.call<{ logins: { provider: string; email: string | null }[] }>("login/list", {}, r.data.token);
  assert.deepEqual(mine.data.logins.map((x) => [x.provider, x.email]), [["apple", null]]);
});

test("加一種登入方式：同一個瀏覽器出發又回來才接；別人在用的不接；最後一種不能拿掉", async () => {
  const w = await world();
  partner(w);
  w.logins([{ member: "newbie", provider: "google" }]);
  const b = w.browser();
  const s = await appLogin(w, b);
  const add = async () => {
    const url = new URL((await w.call<{ url: string }>("login/add", { provider: "google" }, s.token)).data.url);
    return Object.fromEntries(url.searchParams) as Record<string, string>;
  };
  const stranger = w.browser();
  assert.equal((await stranger.back("google", await b.start("google", await add()), { sub: "victim" })).headers.get("location")?.includes("error=other_browser"), true);
  assert.equal(locationOf(await b.back("google", await b.start("google", await add()), { sub: "google-newbie" })).searchParams.get("error"), "in_use");
  const link = await add();
  assert.equal(locationOf(await b.back("google", await b.start("google", link), { sub: "google-mine", email: "me@example.com" })).searchParams.get("linked"), "google");
  assert.equal(locationOf((await b.start("google", link)).res).searchParams.get("error"), "expired", "代碼只能用一次");
  const list = await w.call<{ logins: { provider: string; email: string | null }[] }>("login/list", {}, s.token);
  assert.deepEqual(list.data.logins.map((x) => x.provider).sort(), ["google", "line"]);
  assert.equal((await w.call("login/remove", { provider: "line" }, s.token)).status, 200);
  assert.equal((await w.call("login/remove", { provider: "google" }, s.token)).status, 409);
});

test("加一種登入方式：這個瀏覽器登入的不是那個帳號（網址是別人傳來的），先看清楚是誰的帳號，按了才接", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  const add = async () => Object.fromEntries(new URL((await w.call<{ url: string }>("login/add", { provider: "google" }, s.token)).data.url).searchParams) as Record<string, string>;
  const mine = () => rowsOf(w.vault, "SELECT member_id FROM identities WHERE provider = 'google'");
  const friend = w.browser();
  const who = { sub: "google-friend", name: "朋友" };
  const ask = locationOf(await friend.back("google", await friend.start("google", await add()), who));
  assert.equal(ask.pathname, "/go/confirm");
  assert.deepEqual(mine(), [], "還沒按之前不可以接上");
  const html = await (await friend.go(ask.pathname + ask.search)).text();
  assert.match(html, /要加到「林示範」的帳號嗎/);
  assert.equal(new URL(/class="btn plain" href="([^"]+)"/.exec(html)![1]!.replaceAll("&amp;", "&")).searchParams.get("error"), "cancelled", "不是自己的帳號：按了就回去，什麼都沒加");
  assert.equal((await w.browser().post("/go/confirm", { k: ask.searchParams.get("k")! })).status, 400, "別的瀏覽器拿到這個網址也沒用");
  assert.deepEqual(mine(), []);
  // 真的是自己的帳號（例如 Cookie 被清掉過）：按一下就好，按兩下也沒關係
  for (let i = 0; i < 2; i++) assert.equal(locationOf(await friend.post("/go/confirm", { k: ask.searchParams.get("k")! })).searchParams.get("linked"), "google");
  assert.deepEqual(mine(), [{ member_id: "partner" }]);
  assert.equal(friend.jar.has("__Host-hgid_sso"), false, "加登入方式不等於在這個瀏覽器登入");
});

test("舊憑證換新的登入：可以重複換、舊的還在；別款 App 的憑證不能拿來換", async () => {
  const w = await world();
  await oldLogin(w, U(1), "shared", "partner");
  const refresh = await oldLogin(w, U(2), "app", "partner", { app: "learn", shared: U(1) });
  const other = await oldLogin(w, U(3), "app", "partner", { app: "homework" });
  const one = await w.call<NewSession>("session/upgrade", { refreshToken: refresh, platform: "ios" });
  const two = await w.call<NewSession>("session/upgrade", { refreshToken: refresh });
  assert.deepEqual([one.status, two.status], [200, 200]);
  assert.notEqual(one.data.token, two.data.token);
  assert.equal(rowsOf(w.vault, "SELECT id FROM logins WHERE id = ? AND ended_at IS NULL", U(2)).length, 1);
  assert.equal((await w.call("session/upgrade", { refreshToken: other })).status, 401);
  assert.equal((await w.call("session/upgrade", { refreshToken: `${U(2)}.${randomToken()}` })).status, 401);
  assert.equal((await w.call("session/upgrade", {})).status, 400, "什麼都沒收到，不可以說成「登入失效」");
  // 換出來的算同一台裝置
  const list = await w.call<{ devices: { id: string; current: boolean; name: string; apps: { id: string }[] }[] }>("session/list", {}, one.data.token);
  const mine = list.data.devices.find((x) => x.current)!;
  assert.deepEqual([mine.id, mine.name], [U(1), "舊手機"]);
  assert.equal(list.data.devices.length, 2);
});

test("登出全部：四種登入、通行碼、主畫面通行證、外站憑證一起作廢；別人的不受影響", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const s = await appLogin(w, b);
  const pass = (await w.call<{ pass: string }>("session/pass", { for: "install" }, s.token)).data.pass;
  await oldLogin(w, U(4), "shared", "partner");
  await oldLogin(w, U(5), "app", "partner", { app: "homework" });
  await oldLogin(w, U(6), "web", "partner");
  await oldLogin(w, U(7), "app", "newbie", { app: "homework" });
  w.vault.raw.prepare("INSERT INTO oauth_tokens (hash, family, client, member_id, login, scope, auth_at, created_at, expires_at) VALUES ('h', 'f', 'echo', 'partner', 'x', 'openid', '', '', '')").run();
  const code = locationOf(await b.go("/go/auto?app=learn&state=app-state-9")).searchParams.get("code");
  assert.equal((await w.call<{ ended: number }>("session/end", { which: "all" }, s.token)).data.ended, 5);
  assert.deepEqual(rowsOf(w.vault, "SELECT id FROM logins WHERE ended_at IS NULL"), [{ id: U(7) }]);
  assert.equal(rowsOf(w.vault, "SELECT hash FROM oauth_tokens WHERE ended_at IS NULL").length, 0);
  assert.equal((await w.call("session/redeem", { pass })).status, 400);
  assert.equal((await w.call("session/redeem", { code, state: "app-state-9" })).status, 400);
  assert.equal((await w.call("session/list", {}, s.token)).status, 401);
  assert.ok(rowsOf<{ t: string }>(w.roster, "SELECT signed_out_before AS t FROM persons WHERE id = 'partner'")[0]!.t);
  assert.ok(rowsOf(w.roster, "SELECT 1 FROM events WHERE kind = 'signout' AND member_id = 'partner' AND other IS NULL").length);
});

test("登出這台：同一台的每一款 App 一起登出，別台還在；App 從名冊知道是哪一筆", async () => {
  const w = await world();
  partner(w);
  const [phone, desk] = [w.browser(), w.browser()];
  const [a, d] = [await appLogin(w, phone), await appLogin(w, desk)];
  const { pass } = (await w.call<{ pass: string }>("session/pass", { for: "install" }, a.token)).data;
  await w.call("session/end", { which: "this" }, a.token);
  assert.equal((await w.call("session/redeem", { pass })).status, 400, "登出以後，還沒用掉的主畫面通行證也不能用");
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, a.token)).data.ok, false);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, d.token)).data.ok, true);
  assert.deepEqual(rowsOf(w.roster, "SELECT sid FROM signed_out"), [{ sid: a.sid }]);
  // 從裝置清單登出另一台
  const list = await w.call<{ devices: { id: string; current: boolean }[] }>("session/list", {}, d.token);
  assert.equal(list.data.devices.length, 1);
  assert.equal((await w.call<{ ended: number }>("session/end", { which: "不是我的" }, d.token)).data.ended, 0);
});

test("換一個人在同一個瀏覽器登入：上一個人在這個瀏覽器的登入全部結束", async () => {
  const w = await world();
  w.logins([{ member: "partner", provider: "line" }, { member: "newbie", provider: "line" }]);
  const b = w.browser();
  const a = await appLogin(w, b);
  const n = await appLogin(w, b, "line", { sub: "line-newbie", name: "新人範例" });
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, a.token)).data.ok, false);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, n.token)).data.ok, true);
});

test("主畫面通行證：一次性、綁 App；換到的登入算另一台裝置", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  const { pass } = (await w.call<{ pass: string }>("session/pass", { for: "install" }, s.token)).data;
  w.clock.tick(23 * 3600);
  assert.equal((await w.call("session/redeem", { pass }, undefined, "homework")).status, 400);
  const icon = await w.call<NewSession>("session/redeem", { pass, device: "iPhone 主畫面" });
  assert.equal(icon.data.answer.card.id, "partner");
  assert.equal((await w.call("session/redeem", { pass })).status, 400);
  await w.call("session/end", { which: "this" }, s.token);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, icon.data.token)).data.ok, true, "在瀏覽器登出，主畫面圖示還在");
  const old = (await w.call<{ pass: string }>("session/pass", { for: "switch" }, icon.data.token)).data.pass;
  w.clock.tick(601);
  assert.equal((await w.call("session/redeem", { pass: old })).status, 400);
});

test("停用的人：登不進來、手上的登入也不能用；App 收得到是停用", async () => {
  const w = await world();
  partner(w);
  const b = w.browser();
  const s = await appLogin(w, b);
  w.roster.raw.prepare("UPDATE persons SET state = 'off' WHERE id = 'partner'").run();
  assert.equal((await w.call("session/list", {}, s.token)).status, 401);
  assert.equal((await b.back("line", await b.start("line"), LINE)).status, 403);
  assert.equal(locationOf(await b.go("/go/auto?app=learn&state=app-state-1")).searchParams.get("none"), "1");
});

test("名冊寫到一半壞掉：說正在處理，排程接著做完，重做也不會變兩份", async () => {
  const w = await world();
  const b = w.browser();
  const ask = locationOf(await b.back("line", await b.start("line"), { sub: "U-broken", name: "斷線範例" }));
  const real = w.roster.batch;
  w.roster.batch = () => Promise.reject(new Error("D1_ERROR: 名冊暫時連不上"));
  const res = await b.post("/go/first", { k: ask.searchParams.get("k")! });
  assert.equal(res.status, 409);
  assert.match(await res.text(), /帳號正在準備，請過一分鐘再登入一次/);
  w.roster.batch = real;
  assert.equal(rowsOf(w.roster, "SELECT * FROM persons WHERE name = '斷線範例'").length, 0);
  // 這一分鐘裡用舊接法登入：是「等一下」，不是「停用」
  const [{ member_id }] = rowsOf<{ member_id: string }>(w.vault, "SELECT member_id FROM identities WHERE subject = 'U-broken'") as [{ member_id: string }];
  const sso_token = await oldLogin(w, U(8), "shared", member_id);
  const early = await w.open("/v1/auth/sso/exchange", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app_id: "homework", sso_token }) });
  assert.deepEqual([early.status, early.headers.get("retry-after")], [503, "2"]);
  w.clock.tick(30);
  assert.deepEqual(await drainOutbox(w.ctx()), { done: 1, stuck: 0 });
  assert.deepEqual(await drainOutbox(w.ctx()), { done: 0, stuck: 0 });
  assert.equal(rowsOf(w.roster, "SELECT * FROM persons WHERE name = '斷線範例'").length, 1);
  assert.ok((await b.signIn("line", { sub: "U-broken" })).searchParams.get("code"));
});

test("會員中心忙的時候，App 收到的是忙線，不是登出", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  const real = w.vault.prepare;
  w.vault.prepare = () => { throw new Error("D1_ERROR: overloaded"); };
  assert.equal((await w.call("session/check", {}, s.token)).status, 503);
  assert.equal((await w.call("session/list", {}, s.token)).status, 503);
  w.vault.prepare = real;
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, s.token)).data.ok, true);
});

test("已經合併的舊編號：登入繼續有效，回的是併過去的帳號", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  w.roster.raw.prepare("UPDATE persons SET state = 'gone', merged_into = 'newbie' WHERE id = 'partner'").run();
  w.vault.raw.prepare("UPDATE logins SET member_id = 'newbie' WHERE member_id = 'partner'").run();
  const r = await w.call<{ ok: boolean; answer: { card: { id: string } } }>("session/check", {}, s.token);
  assert.deepEqual([r.data.ok, r.data.answer.card.id], [true, "newbie"]);
});

test("在 LINE、Facebook 裡面按 Google：教他換瀏覽器，不送去看英文錯誤", async () => {
  const w = await world();
  const b = w.browser();
  b.ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari Line/14.0.0";
  const html = await (await b.start("google")).res.text();
  assert.match(html, /openExternalBrowser=1/);
  assert.match(html, /改用 LINE 登入/);
  assert.equal((await b.start("line")).res.status, 302);
});

test("登入走過的每一句查詢都用得到索引", async () => {
  const w = await world();
  partner(w);
  const s = await appLogin(w, w.browser());
  await w.call("session/list", {}, s.token);
  await w.call("session/pass", { for: "install" }, s.token);
  await w.call("session/end", { which: "all" }, s.token);
  const small = ["apps", "badge_sets", "badges", "ranks"]; // 幾十筆的小表，整張讀進記憶體
  for (const db of [w.roster, w.vault]) for (const [sql, tables] of db.scans) assert.ok(tables.every((t) => small.includes(t)), `掃了整張表：${tables.join("、")}\n${sql}`);
});
