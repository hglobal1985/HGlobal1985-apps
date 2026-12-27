import assert from "node:assert/strict";
import { test } from "node:test";
import { INTERNAL } from "../../id/src/internal.ts";
import { as, oldLogin, rowsOf, U } from "../../id/tests/world.ts";
import { follow } from "../src/domains/members/follow.ts";
import { READS } from "../src/domains/members/routes.ts";
import { manifestWith, openWithPass } from "../src/domains/session/keep.ts";
import { stripOf } from "../../../packages/skins/strip.ts";
import { central, ISSUER, LEARN, LINE, loggedIn } from "./central.ts";

/** 林示範用 LINE 登入過會員中心。 */
async function known() {
  const c = await central();
  c.id.logins([{ member: "partner", provider: "line" }]);
  return c;
}
const live = (c: Awaited<ReturnType<typeof central>>) => rowsOf<{ id: string; kind: string; member_id: string }>(c.id.vault, "SELECT id, kind, member_id FROM logins WHERE ended_at IS NULL ORDER BY kind, created_at");

test("按 LINE 登入：走完整段回到原本那一頁，之後都認得人；瀏覽器裡拿不到登入串", async () => {
  const c = await known();
  const b = c.web();
  const at = await b.login(LINE, "/courses/c-night?t=120");
  assert.equal(at.href, `${LEARN}/courses/c-night?t=120`);
  const boot = await b.api("/boot?path=/me");
  assert.deepEqual([boot.body.viewer.id, boot.body.viewer.name, boot.body.viewer.unsure], ["partner", "林示範", false]);
  assert.equal(boot.res.headers.get("x-hg-who"), "partner");
  assert.ok(b.cookie("__Host-hg")!.startsWith("partner."));
  assert.deepEqual([b.cookie("hg_in"), b.cookie("hg_was"), b.cookie("__Host-hg_go")], ["1", "1", undefined]);
  const list = await b.api("/session/list");
  assert.deepEqual(list.body.devices.map((x: any) => [x.name, x.current]), [["iPhone Safari", true]]);
  // 健康看板要知道登入成不成功：只加次數，不記是誰
  await c.w.drain();
  assert.deepEqual(rowsOf<{ kind: string; n: number }>(c.w.env.EVENTS, "SELECT kind, n FROM speed_days").map((r) => `${r.kind} ${r.n}`), ["login 1"]);
  // 登入串只存雜湊
  assert.equal(c.w.all("SELECT * FROM sessions WHERE token_hash LIKE '%partner%'").length, 0);
});

test("第一次來的人：先問以前來過嗎，按「第一次來」開好帳號就進來；行動大學知道他還沒填基本資料", async () => {
  const c = await central();
  const b = c.web();
  const stop = await b.follow("/api/v3/session/start?via=line&back=/me", { sub: "line-new", name: "新朋友" });
  assert.equal(stop.url.origin, ISSUER, "停在會員中心問他");
  const end = await b.press(stop.res, { choice: "new" });
  // 還沒填基本資料的先去填，填好再回到原本那一頁
  assert.equal(end.url.pathname + end.url.search, "/me/join?back=%2Fme");
  const boot = await b.api("/boot?path=/me");
  // LINE 上的名字是暱稱，不拿來當本名（行動大學不顯示暱稱）：等他自己填。
  assert.deepEqual([boot.body.viewer.name, boot.body.viewer.needsSetup], ["（未填本名）", true]);
});

test("還沒填基本資料的人登入：從邀請頁來的填好就去首頁，綁 LINE 的先把那一件做完", async () => {
  const c = await central();
  for (const [i, [from, to]] of ([["/join/TW1000001", "/me/join"], ["/", "/me/join"], ["/line/bind?t=abc", "/line/bind?t=abc"], ["/me/join?back=%2Ffind", "/me/join?back=%2Ffind"]] as const).entries()) {
    const b = c.web();
    const stop = await b.follow(`/api/v3/session/start?via=line&back=${encodeURIComponent(from)}`, { sub: `line-new-${i}`, name: "新朋友" });
    const { url } = await b.press(stop.res, { choice: "new" });
    assert.equal(url.pathname + url.search, to);
  }
});

test("別人把他自己的登入網址丟給你：不會變成登入他的帳號", async () => {
  const c = await known();
  const bad = c.web();
  const line = (await bad.follow("/api/v3/session/start?via=line&back=/me")).url;
  // 壞人自己登入到最後一步，把帶著通行碼的網址丟出來
  const url = (await bad.go(loggedIn(line).href)).headers.get("location")!;
  assert.ok(new URL(url).searchParams.get("code"));
  const you = c.web();
  const end = await you.follow(url);
  assert.equal(end.url.pathname, "/gate");
  assert.deepEqual([end.url.searchParams.get("why"), end.url.searchParams.get("back")], ["expired", "/me"]);
  assert.equal(await you.who(), null);
});

test("登入回來的網址又被打開一次、按上一頁：安靜地回到原本那一頁，不會多一筆登入", async () => {
  const c = await known();
  const b = c.web();
  const back = (await b.go(loggedIn((await b.follow("/api/v3/session/start?via=line&back=/me")).url).href)).headers.get("location")!;
  for (let i = 0; i < 2; i++) {
    assert.equal((await b.follow(back)).url.pathname, "/me");
    assert.equal(await b.who(), "partner");
  }
  assert.equal(live(c).filter((x) => x.kind === "new").length, 1);
});

test("登入跑到另一個瀏覽器（在 LINE 裡面開始、到 Safari 回來）：會員中心問過以後，自動接好，不用重來", async () => {
  const c = await known();
  const line = (await c.web().follow("/api/v3/session/start?via=line&back=/courses/c-night")).url;
  const safari = c.web();
  const end = await safari.press((await safari.follow(loggedIn(line).href)).res);
  assert.equal(end.url.pathname, "/courses/c-night");
  assert.equal(await safari.who(), "partner");
});

test("按取消、對方壞掉：回到原本那一頁或大門，都有說明", async () => {
  const c = await known();
  const b = c.web();
  assert.equal((await b.follow("/api/v3/session/callback?state=x&back=/me&error=cancelled")).url.pathname, "/me");
  for (const why of ["failed", "expired", "off"]) {
    const { url } = await b.follow(`/api/v3/session/callback?state=x&back=/me&error=${why}`);
    assert.deepEqual([url.pathname, url.searchParams.get("why")], ["/gate", why]);
  }
  // 加登入方式沒成功：人還登入著，留在原本那一頁說一句話，不可以送到大門
  assert.equal((await b.follow("/api/v3/session/callback?state=x~l&back=/me&error=expired")).url.pathname, "/me");
  assert.equal(b.cookie("hg_say"), "link.expired");
  assert.equal((await b.follow("/api/v3/session/callback?state=x~l&back=/me&linked=google")).url.pathname, "/me");
  assert.equal(b.cookie("hg_say"), "linked.google");
  // 網址亂打、想把人帶到別的網站
  for (const back of ["https://bad.example", "//bad.example", "/\\bad.example", "/api/v3/x", "/gate?back=/gate"]) assert.equal((await b.follow(`/api/v3/session/callback?state=x&error=cancelled&back=${encodeURIComponent(back)}`)).url.href, `${LEARN}/`);
  assert.equal((await b.follow("/api/v3/session/start?via=other")).url.pathname, "/gate");
});

test("換一個人登入：上一個人在這個瀏覽器的登入結束，畫面不會混在一起", async () => {
  const c = await known();
  c.id.logins([{ member: "consumer", provider: "google" }]);
  const b = c.web();
  await b.login();
  const first = b.cookie("__Host-hg")!;
  await b.login({ sub: "google-consumer", name: "消費者範例", email: "consumer@example.com" }, "/me", "google");
  assert.equal(await b.who(), "consumer");
  assert.equal(c.w.all("SELECT id FROM sessions WHERE member_id = 'partner' AND revoked_at IS NULL").length, 0);
  await c.w.drain(true);
  assert.deepEqual([...new Set(live(c).map((x) => x.member_id))], ["consumer"]);
  const old = await b.go("/api/v3/session/list", { headers: { authorization: `Bearer ${first}` } });
  assert.equal(old.status, 401);
});

test("舊版的登入換新：不用重新登入；換好的再送一次不會多一筆；沒有登入過的說登出了", async () => {
  const c = await known();
  const refresh = await oldLogin(c.id, U(1), "app", "partner", { app: "learn" });
  const b = c.web();
  const one = await b.api("/session/upgrade", { refreshToken: refresh });
  assert.equal(one.status, 200);
  assert.equal(one.body.viewer.id, "partner");
  assert.equal(one.body.token, undefined, "網頁不給登入串");
  assert.equal(await b.who(), "partner");
  assert.equal((await b.api("/session/upgrade", { refreshToken: refresh })).body.viewer.id, "partner");
  assert.equal(live(c).filter((x) => x.kind === "new").length, 1);
  // 手機 App 沒有 Cookie：登入串直接給它
  const phone = c.web();
  const res = await phone.go("/api/v3/session/upgrade", { method: "POST", headers: { "content-type": "application/json", "x-client-platform": "ios" }, body: JSON.stringify({ refresh }) });
  assert.ok(((await res.json()) as { token: string }).token.startsWith("partner."));
  const none = await c.web().api("/session/upgrade", { refreshToken: `${U(9)}.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` });
  assert.equal(none.status, 401);
});

test("換新以後按登出：舊憑證一起失效，下次打開不會又自動登入回來", async () => {
  const c = await known();
  const refresh = await oldLogin(c.id, U(1), "app", "partner", { app: "learn" });
  const b = c.web();
  await b.api("/session/upgrade", { refreshToken: refresh });
  assert.deepEqual((await b.api("/session/end", {})).body, { ended: 2 });
  assert.deepEqual([b.cookie("__Host-hg"), b.cookie("hg_in"), b.cookie("hg_was")], [undefined, undefined, undefined]);
  assert.equal(await b.who(), null);
  const again = await b.api("/session/upgrade", { refreshToken: refresh });
  assert.deepEqual([again.status, again.body.error.code], [401, "signed_out"]);
});

test("瀏覽器把行動大學的登入清掉了：會員中心還認得這個瀏覽器，前台在背後問一次就接回來；按過登出的不會", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  // 前台問會員中心（packages/kit/src/session/old.web.ts 的 askKnown），再拿通行碼換成登入
  const ask = async () => {
    const state = crypto.randomUUID();
    const res = await b.go(`${ISSUER}/go/ask`, { method: "POST", headers: { origin: LEARN, "content-type": "application/json" }, body: JSON.stringify({ state }) });
    assert.deepEqual([res.status, res.headers.get("access-control-allow-origin"), res.headers.get("access-control-allow-credentials")], [200, LEARN, "true"]);
    return { state, code: ((await res.json()) as { code: string | null }).code };
  };
  for (const name of ["__Host-hg", "hg_in"]) b.jar.delete(name);
  assert.equal(await b.who(), null);
  const got = await ask();
  assert.equal((await b.api("/session/redeem", got)).status, 200);
  assert.equal(await b.who(), "partner");
  b.jar.delete("__Host-hg");
  assert.equal((await b.api("/session/redeem", got)).status, 400, "同一個通行碼不能用兩次");
  assert.equal((await b.api("/session/redeem", await ask())).status, 200);
  await b.api("/session/end", {});
  assert.equal((await ask()).code, null);
});

test("會員中心剛好沒回答時按登出：這裡馬上登出，之後自動補送，正本也結束", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  const token = b.cookie("__Host-hg")!;
  c.off.id = true;
  assert.equal((await b.api("/session/end", {})).status, 200);
  assert.equal(await b.who(), null);
  assert.ok(live(c).length > 0, "正本還沒結束");
  // 工作裡只放登入編號，不放登入串
  assert.ok(!JSON.stringify(c.w.all("SELECT * FROM jobs")).includes(token.split(".")[1]!));
  c.off.id = false;
  await c.w.drain(true);
  assert.equal(live(c).length, 0);
});

test("會員中心、名冊都停了：登入中的人照常認得，不會被登出；沒登入的人看得到說明", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  c.off.id = c.off.roster = true;
  c.newer();
  const boot = await b.api("/boot?path=/me");
  assert.deepEqual([boot.body.viewer.id, boot.body.viewer.unsure], ["partner", true]);
  const busy = await b.api("/session/list");
  assert.deepEqual([busy.status, busy.body.error.code], [503, "identity_busy"]);
  assert.ok(b.cookie("__Host-hg"));
  const other = c.web();
  const refresh = await oldLogin(c.id, U(1), "app", "partner", { app: "learn" });
  assert.equal((await other.api("/session/upgrade", { refreshToken: refresh })).status, 503);
  c.off.id = c.off.roster = false;
  assert.equal((await other.api("/session/upgrade", { refreshToken: refresh })).status, 200, "好了以後再換一次就可以");
});

test("登出別台、登出每一台", async () => {
  const c = await known();
  const [one, two] = [c.web(), c.web()];
  await one.login();
  await two.login();
  const list = await one.api("/session/list");
  const other = list.body.devices.find((x: any) => !x.current);
  assert.equal((await one.api("/session/end", { which: other.id })).status, 200);
  c.newer();
  assert.equal(await two.who(), null);
  assert.equal(await one.who(), "partner");
  await two.login();
  assert.equal((await one.api("/session/end", { which: "all" })).status, 200);
  c.newer();
  assert.deepEqual([await one.who(), await two.who()], [null, null]);
  assert.equal(live(c).length, 0);
});

test("登出過的手機（例如弄丟的那一支），隔再久打開都還是登出的", async () => {
  const c = await known();
  const [mine, lost] = [c.web(), c.web()];
  await mine.login();
  await lost.login();
  const other = (await mine.api("/session/list")).body.devices.find((x: any) => !x.current);
  assert.equal((await mine.api("/session/end", { which: other.id })).status, 200);
  await follow(c.ctx("/"));
  // 名冊只記最近九十天哪幾台登出過：過了以後，靠這裡自己的抄本記得
  c.id.roster.raw.prepare("UPDATE signed_out SET at = '2020-01-01T00:00:00.000Z'").run();
  c.newer();
  assert.deepEqual([await lost.who(), await mine.who()], [null, "partner"]);
});

test("合併帳號以後又拆回：正在用的手機回到自己原本的帳號；中間登出過的還是登出的", async () => {
  const c = await known();
  c.id.logins([{ member: "outsider", provider: "line" }]);
  const [used, idle, out] = [c.web(), c.web(), c.web()];
  for (const b of [used, idle, out]) await b.login({ sub: "line-outsider", name: "非安麗範例" });
  const boss = await as(c.id, "super");
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "consumer", dropped: "outsider", ok: "ok" });
  c.newer();
  assert.equal(await used.who(), "consumer", "行動大學還沒跟上的那一分鐘，已經是合併以後的人");
  await follow(c.ctx("/"));
  const token = out.cookie("__Host-hg")!;
  assert.equal((await out.api("/session/end", {})).status, 200);
  await boss.ok("merge/undo", { id: merge });
  await follow(c.ctx("/"));
  c.newer();
  assert.deepEqual([await used.who(), await idle.who()], ["outsider", "outsider"]);
  const again = await out.go("/api/v3/boot?path=/me", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(((await again.json()) as { viewer: unknown }).viewer, null);
});

test("前台可以用網址直接讀的那幾個功能，會員中心真的都有，而且不是 App 專用的", () => {
  for (const path of READS) assert.ok(INTERNAL[path] && INTERNAL[path].who !== "app", path);
});

test("別的網站不能替他登出、也不能把他換成別的帳號", async () => {
  const c = await known();
  const refresh = await oldLogin(c.id, U(1), "app", "partner", { app: "learn" });
  const b = c.web();
  await b.login();
  for (const [path, body] of [["/session/end", {}], ["/session/upgrade", { refreshToken: refresh }], ["/session/redeem", { pass: "x".repeat(43) }]] as const) {
    assert.equal((await b.api(path, body, { origin: "https://bad.example" })).status, 403, path);
  }
  const quiet = await b.go("/api/v3/session/end", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
  assert.equal(quiet.status, 403, "沒有說自己是哪個網站送的也不收");
  assert.equal(await b.who(), "partner");
});

test("停用的人：登不進來會說原因；登入中的馬上不能用", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  c.id.roster.raw.prepare("UPDATE persons SET state = 'off', ver = ver + 1 WHERE id = 'partner'").run();
  c.newer();
  assert.equal(await b.who(), null);
  assert.equal(b.cookie("__Host-hg"), undefined);
});

test("主畫面圖示：第一次打開就是登入好的，網址變乾淨；用過的通行證不礙事；影片的 ?t=120 不會認錯", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  const pass = (await b.api("/id/session/pass", { for: "install" })).body.pass as string;
  assert.equal(manifestWith({ start_url: "/" }, pass).start_url, `/?t=${pass}`);
  assert.equal(manifestWith({ start_url: "/" }, "120").start_url, "/");
  // 裝在桌面的 App 打開時最上面那一條：過節就是那一款主選單的顏色
  const top = (skin?: "xmas") => manifestWith({ theme_color: "#000000" }, null, skin).theme_color;
  assert.deepEqual([top(), top("xmas")], [stripOf("classic").light, stripOf("xmas").light]);
  // 會員中心剛好沒回答：先照訪客畫，通行證還在，下次再換
  c.off.id = true;
  assert.equal(await openWithPass(c.ctx(`/?t=${pass}`)), null);
  c.off.id = false;
  const first = c.ctx(`/?t=${pass}&from=icon`);
  assert.equal((await openWithPass(first))!.headers.get("location"), "/?from=icon");
  assert.match(first.out.getSetCookie().join(), /__Host-hg=partner\./);
  const list = await b.api("/session/list");
  assert.deepEqual(list.body.devices.map((x: any) => x.name).sort(), ["iPhone Safari", "iPhone 主畫面圖示"]);
  // 圖示以後每次打開都還帶著這張用過的
  assert.equal(await openWithPass(c.ctx(`/?t=${pass}`, { cookie: "__Host-hg=partner.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" })), null, "登入著就不理它");
  const out = c.ctx(`/?t=${pass}`);
  assert.equal((await openWithPass(out))!.headers.get("location"), "/", "登出以後打開：照沒登入的樣子畫");
  assert.equal(out.out.getSetCookie().length, 0);
  assert.equal(await openWithPass(c.ctx("/courses/c-night?t=120")), null);
});

test("前台直接叫會員中心：我的可以、大家的可以，App 專用的叫不到；會員中心停了說忙線", async () => {
  const c = await known();
  const b = c.web();
  await b.login();
  assert.equal((await b.api("/id/login/list", {})).status, 200);
  assert.equal((await c.web().api("/id/login/open", {})).status, 200);
  assert.equal((await c.web().api("/id/login/list", {})).status, 401);
  assert.equal((await b.api("/id/session/close", { sids: ["x"] })).status, 404);
  assert.equal((await b.api("/id/../x", {})).status, 404);
  c.off.id = true;
  const busy = await b.api("/id/login/list", {});
  assert.deepEqual([busy.status, busy.body.error.code], [503, "identity_busy"]);
});

test("大門畫哪幾顆：照手機排，問不到會員中心也畫得出來", async () => {
  const c = await known();
  const b = c.web();
  const ids = async () => (await b.api("/session/ways")).body.ways.map((x: any) => x.id);
  assert.deepEqual(await ids(), ["apple", "line", "google"]);
  b.ua = `${b.ua} Line/14.0`;
  assert.deepEqual(await ids(), ["line", "apple", "google"]);
  c.w.env.MEMORY!.notes.clear();
  c.off.id = true;
  assert.equal((await ids()).length, 3);
});
