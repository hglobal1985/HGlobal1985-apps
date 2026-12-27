/** 標準登入（用寰宇帳號登入別的網站）：照規格走得通；每一種想騙、想偷、想重放的都要擋得住。 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { forgetApps } from "../src/apps.ts";
import { signingKeys, signJwt, verifyJwt } from "../src/lib/jwt.ts";
import { as, bigScans, type Browser, LINE, locationOf, partner, rowsOf, world, type World } from "./world.ts";

const BACK = "https://echo.example/callback";
const VERIFIER = "v".repeat(20) + "_-.~" + "A1".repeat(20);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
type Tokens = { access_token: string; refresh_token: string; id_token: string; scope: string; expires_in: number; token_type: string; error?: string; error_description?: string };

/** 登記一個網站；secret＝也發一把密碼。 */
async function site(w: World, o: { id?: string; secret?: boolean; returns?: string[] } = {}) {
  const boss = await as(w, "super");
  const id = o.id ?? "echo";
  await boss.ok("apps/save", { id, name: "繁星範例", kind: "login", url: "https://echo.example", returns: o.returns ?? [BACK], leaves: ["https://echo.example/bye"], create: true });
  w.vault.raw.prepare("UPDATE logins SET stepup_at = ? WHERE member_id = 'super'").run(w.clock.now.toISOString());
  if (!o.secret) return { boss, id, secret: "" };
  return { boss, id, secret: (await boss.ok<{ key: string }>("apps/key", { id })).key };
}
const url = (more: Record<string, string | undefined> = {}): string => {
  const q = { client_id: "echo", redirect_uri: BACK, response_type: "code", scope: "openid profile", state: "s-1", nonce: "n-1", code_challenge: CHALLENGE, code_challenge_method: "S256", ...more };
  return `/oauth/authorize?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, v]])))}`;
};
const post = async (w: World, form: Record<string, string>, headers: Record<string, string> = {}) => {
  const r = await w.open("/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(form).toString() });
  return { status: r.status, headers: r.headers, data: (await r.json()) as Tokens };
};
const swap = (w: World, code: string, more: Record<string, string> = {}) => post(w, { grant_type: "authorization_code", client_id: "echo", code, code_verifier: VERIFIER, redirect_uri: BACK, ...more });
/** 已經登入好的瀏覽器。 */
async function signedIn(w: World): Promise<Browser> {
  partner(w);
  const b = w.browser();
  await b.signIn("line", LINE);
  return b;
}
const codeFrom = async (b: Browser, more: Record<string, string | undefined> = {}): Promise<string> => locationOf(await b.go(url(more))).searchParams.get("code")!;
const userinfo = async (w: World, token: string) => w.open("/oauth/userinfo", { headers: { authorization: `Bearer ${token}` } });

test("整段走一次：沒登入先登入、回到網站、換憑證、問是誰；只給編號、名字、大頭照", async () => {
  const w = await world();
  await site(w);
  partner(w);
  const b = w.browser();
  const login = locationOf(await b.go(url()));
  assert.equal(login.pathname, "/login");
  const page = await (await b.go(login.pathname + login.search)).text();
  const line = /href="(\/go\/line[^"]*)"/.exec(page)![1]!.replaceAll("&amp;", "&");
  const there = locationOf(await b.go(line)).searchParams;
  const again = locationOf(await b.back("line", { state: there.get("state")!, nonce: there.get("nonce")! }, LINE));
  assert.equal(again.pathname, "/oauth/authorize");
  const home = locationOf(await b.go(again.pathname + again.search));
  assert.equal(`${home.origin}${home.pathname}`, BACK);
  assert.deepEqual([home.searchParams.get("state"), home.searchParams.get("iss")], ["s-1", w.env.ISSUER]);
  const { status, headers, data } = await swap(w, home.searchParams.get("code")!);
  assert.deepEqual([status, headers.get("cache-control"), data.token_type, data.expires_in, data.scope], [200, "no-store", "Bearer", 900, "openid profile"]);
  const id = await verifyJwt(data.id_token, (await signingKeys(w.env)).all, { issuer: w.env.ISSUER, audience: "echo", now: w.clock.now.getTime() / 1000, typ: "JWT" });
  assert.deepEqual([id.sub, id.nonce, id.name, id.azp], ["partner", "n-1", "林示範", "echo"]);
  assert.deepEqual(Object.keys(id).filter((k) => !["iss", "sub", "aud", "iat", "exp", "auth_time", "sid", "azp", "nonce", "name", "picture", "updated_at"].includes(k)), [], "沒有多給別的");
  const info = (await (await userinfo(w, data.access_token)).json()) as Record<string, unknown>;
  assert.deepEqual(Object.keys(info).filter((k) => !["sub", "name", "picture", "updated_at"].includes(k)), []);
  assert.deepEqual([info.sub, info.name], ["partner", "林示範"]);
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM app_members WHERE member_id = 'partner' AND app = 'echo'").length, 1);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});
test("還沒填本名：名字先給登入帳號的名稱，填了就是本名；兩種都沒有的不給名字", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  const { data } = await swap(w, await codeFrom(b));
  const info = async () => ((await (await userinfo(w, data.access_token)).json()) as Record<string, unknown>).name;
  const put = (legal: string | null, name: string) => w.roster.raw.prepare("UPDATE persons SET legal_name = ?, name = ? WHERE id = 'partner'").run(legal, name);
  put(null, "小林 LINE");
  assert.equal(await info(), "小林 LINE");
  put(null, "新朋友");
  assert.equal(await info(), undefined);
  put("林示範", "小林 LINE");
  assert.equal(await info(), "林示範");
});
test("拿這個憑證去問會員資料（舊接法）、名冊都不行", async () => {
  const w = await world();
  await site(w);
  const t = (await swap(w, await codeFrom(await signedIn(w)))).data;
  for (const p of ["/v1/me/profile", "/v1/me/amway"]) assert.equal((await w.open(p, { headers: { authorization: `Bearer ${t.access_token}` } })).status, 403, p);
  assert.equal((await w.call("me/profile", {}, t.access_token)).status, 401);
});
test("轉回的網址差一個字都不轉：顯示錯誤頁，不可以變成轉去任何地方的跳板", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  const bad = [`${BACK}/`, `${BACK}?x=1`, `${BACK}#x`, "https://echo.example/callback/../evil", "https://echo.example.evil.com/callback", "http://echo.example/callback", "HTTPS://echo.example/callback", "javascript:alert(1)", "https://echo.example@evil.example/callback", ""];
  for (const redirect_uri of bad) {
    const r = await b.go(url({ redirect_uri }));
    assert.deepEqual([r.status, r.headers.get("location")], [400, null], redirect_uri);
  }
  for (const more of [{ redirect_uri: undefined }, { client_id: "nobody" }, { client_id: undefined }]) assert.equal((await b.go(url(more))).status, 400);
  for (const twice of ["&client_id=other", `&redirect_uri=${encodeURIComponent("https://evil.example")}`, "&scope=openid"]) assert.equal((await b.go(url() + twice)).status, 400, twice);
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM oauth_codes").length, 0);
});
test("要求不對：照規格帶著原因轉回去，而且沒有代碼", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  const want: [Record<string, string | undefined>, string][] = [
    [{ response_type: "token" }, "unsupported_response_type"], [{ response_mode: "fragment" }, "invalid_request"], [{ request: "x" }, "request_not_supported"], [{ scope: "profile" }, "invalid_scope"], [{ scope: "openid phone" }, "invalid_scope"], [{ scope: "openid amway.read" }, "invalid_scope"],
    [{ code_challenge: undefined }, "invalid_request"], [{ code_challenge_method: "plain" }, "invalid_request"], [{ code_challenge_method: undefined }, "invalid_request"], [{ code_challenge: "short" }, "invalid_request"], [{ state: undefined }, "invalid_request"], [{ state: "x".repeat(513) }, "invalid_request"], [{ nonce: "x".repeat(513) }, "invalid_request"], [{ prompt: "none login" }, "invalid_request"], [{ max_age: "-1" }, "invalid_request"],
  ];
  for (const [more, error] of want) {
    const to = locationOf(await b.go(url(more)));
    assert.deepEqual([`${to.origin}${to.pathname}`, to.searchParams.get("error"), to.searchParams.has("code")], [BACK, error, false], JSON.stringify(more));
  }
});
test("代碼：一次、一分鐘、只有那個網站、轉回網址和 PKCE 都要對；用過的再來，換出來的全部作廢", async () => {
  const w = await world();
  await site(w);
  await site(w, { id: "other", returns: ["https://other.example/back"] });
  const b = await signedIn(w);
  const no = async (r: ReturnType<typeof swap>, error = "invalid_grant") => assert.equal((await r).data.error, error);
  await no(swap(w, await codeFrom(b), { code_verifier: `${VERIFIER}x` }));
  await no(swap(w, await codeFrom(b), { code_verifier: "short" }));
  await no(swap(w, await codeFrom(b), { redirect_uri: "https://echo.example/other" }));
  await no(post(w, { grant_type: "authorization_code", client_id: "echo", code: await codeFrom(b), redirect_uri: BACK }), "invalid_request");
  const late = await codeFrom(b);
  w.clock.tick(61);
  await no(swap(w, late));
  const code = await codeFrom(b);
  await no(swap(w, code, { client_id: "other" }));
  const ok = await swap(w, code);
  assert.equal(ok.status, 200, "別的網站拿去試，不會把它用掉");
  await no(swap(w, code));
  await no(post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token: ok.data.refresh_token }));
  const [one, two] = await codeFrom(b).then((x) => Promise.all([swap(w, x), swap(w, x)]));
  assert.deepEqual([one!.status, two!.status].sort(), [200, 400], "兩個一起送來只有一個成功");
});
test("網站的密碼：發過的一定要帶對；沒發過的帶了就是有問題；重複的欄位不收", async () => {
  const w = await world();
  const { secret } = await site(w, { secret: true });
  await site(w, { id: "public" });
  const b = await signedIn(w);
  const basic = (id: string, s: string) => ({ authorization: `Basic ${btoa(`${id}:${s}`)}` });
  const code = await codeFrom(b);
  const form = { grant_type: "authorization_code", code, code_verifier: VERIFIER, redirect_uri: BACK };
  const none = await post(w, { ...form, client_id: "echo" });
  assert.deepEqual([none.status, none.data.error], [401, "invalid_client"]);
  const wrong = await post(w, form, basic("echo", "nope"));
  assert.deepEqual([wrong.status, wrong.headers.get("www-authenticate")], [401, 'Basic realm="hglobal-id"']);
  assert.equal((await post(w, { ...form, client_id: "public" }, basic("echo", secret))).data.error, "invalid_request");
  assert.equal((await post(w, { ...form, client_id: "public", client_secret: "x" })).status, 401);
  assert.equal((await post(w, form, { authorization: "Basic %%%" })).status, 401);
  assert.equal((await post(w, form, basic("echo", secret))).status, 200, "前面沒過的，不會把代碼用掉");
  assert.equal((await post(w, { ...form, code: await codeFrom(b), client_id: "echo", client_secret: secret })).status, 200);
  const twice = await w.open("/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=refresh_token&client_id=public&client_id=echo" });
  assert.equal(twice.status, 400);
  assert.equal((await w.open("/oauth/token", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 400);
  assert.equal((await w.open("/oauth/token")).status, 405);
});
test("長期憑證：每次換一把、舊的不能再用、別的網站不能用、範圍只能縮小；會員登出或停用就結束", async () => {
  const w = await world();
  const { boss } = await site(w);
  await site(w, { id: "other" });
  const b = await signedIn(w);
  const first = (await swap(w, await codeFrom(b))).data;
  const renew = (refresh_token: string, more: Record<string, string> = {}) => post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token, ...more });
  assert.equal((await renew(first.refresh_token, { client_id: "other" })).data.error, "invalid_grant");
  assert.equal((await renew(first.refresh_token, { scope: "openid profile email" })).data.error, "invalid_scope");
  const second = (await renew(first.refresh_token)).data;
  assert.equal((await renew(first.refresh_token)).data.error, "invalid_grant");
  const third = await renew(second.refresh_token, { scope: "openid" });
  assert.deepEqual([third.status, third.data.scope], [200, "openid"], "舊的重送只拒絕那一次");
  assert.deepEqual(await (await userinfo(w, third.data.access_token)).json(), { sub: "partner" });
  await boss.ok("people/off", { id: "partner", reason: "測試" });
  assert.equal((await renew(third.data.refresh_token)).data.error, "invalid_grant");
  assert.equal((await userinfo(w, third.data.access_token)).status, 401, "短期憑證也馬上不能用");
});
test("整款停用、暫停：不能再登入，手上的憑證也馬上不能用", async () => {
  const w = await world();
  const { boss } = await site(w);
  const b = await signedIn(w);
  const t = (await swap(w, await codeFrom(b))).data;
  for (const state of ["paused", "off"]) {
    await boss.ok("apps/state", { id: "echo", state, why: "測試" });
    forgetApps(w.roster);
    assert.equal((await b.go(url())).status, 400, state);
    assert.equal((await post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token: t.refresh_token })).status, 401);
    assert.equal((await userinfo(w, t.access_token)).status, 401);
  }
});
test("憑證：別的用途的、改過的、過期的都不收", async () => {
  const w = await world();
  await site(w);
  const t = (await swap(w, await codeFrom(await signedIn(w)))).data;
  assert.equal((await userinfo(w, t.id_token)).status, 401, "身分憑證不能當通行憑證");
  const [h, p, s] = t.access_token.split(".");
  const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p!, "base64url").toString()), sub: "super" })).toString("base64url");
  assert.equal((await userinfo(w, `${h}.${changed}.${s}`)).status, 401);
  const none = Buffer.from(JSON.stringify({ alg: "none", typ: "at+jwt" })).toString("base64url");
  assert.equal((await userinfo(w, `${none}.${changed}.`)).status, 401);
  assert.equal((await w.open("/oauth/userinfo")).status, 401);
  w.clock.tick(931);
  assert.equal((await userinfo(w, t.access_token)).status, 401);
});
test("要求重新登入：真的重新登入才算；prompt=none 沒登入就回 login_required", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  assert.equal(locationOf(await w.browser().go(url({ prompt: "none" }))).searchParams.get("error"), "login_required");
  assert.ok(await codeFrom(b, { prompt: "none" }));
  w.clock.tick(100);
  assert.ok(await codeFrom(b, { max_age: "3600" }));
  for (const more of [{ prompt: "login" }, { prompt: "select_account" }, { max_age: "50" }]) {
    const to = locationOf(await b.go(url(more)));
    assert.equal(to.pathname, "/login", JSON.stringify(more));
    assert.equal(locationOf(await b.go(to.searchParams.get("return_to")!)).pathname, "/login", "沒有真的重新登入，直接打開後半段也不行");
    w.clock.tick(5);
    await b.signIn("line", LINE);
    assert.ok(locationOf(await b.go(to.searchParams.get("return_to")!)).searchParams.get("code"));
    w.clock.tick(100);
  }
  assert.equal((await b.go("/oauth/authorize?k=nothing")).status, 400);
});
test("登出：外面的網站只登出自己的；沒說是哪個網站要先問，別的網頁送來的表單不算", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  const t = (await swap(w, await codeFrom(b))).data;
  const live = () => rowsOf<{ n: number }>(w.vault, "SELECT COUNT(*) AS n FROM logins WHERE member_id = 'partner' AND ended_at IS NULL")[0]!.n;
  const before = live();
  assert.equal((await b.go(`/oauth/logout?${new URLSearchParams({ id_token_hint: t.id_token, post_logout_redirect_uri: "https://evil.example" })}`)).status, 400);
  assert.equal((await b.go("/oauth/logout?id_token_hint=a.b.c")).status, 400);
  assert.equal((await b.go(`/oauth/logout?${new URLSearchParams({ id_token_hint: t.access_token })}`)).status, 400, "拿別種憑證來不算");
  const out = locationOf(await b.go(`/oauth/logout?${new URLSearchParams({ id_token_hint: t.id_token, post_logout_redirect_uri: "https://echo.example/bye", state: "z" })}`));
  assert.equal(out.href, "https://echo.example/bye?state=z");
  assert.equal((await post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token: t.refresh_token })).data.error, "invalid_grant");
  assert.equal(live(), before, "寰宇的登入照舊");
  assert.match(await (await b.go("/logout")).text(), /要登出嗎/);
  assert.equal((await b.go("/oauth/logout", { method: "POST", headers: { origin: "https://evil.example" } })).status, 400);
  assert.equal(live(), before);
  assert.equal((await b.post("/oauth/logout", {})).status, 303);
  assert.ok(live() < before);
});
test("憑證和代碼只存雜湊；同一把簽章也不會被別的簽發者混用", async () => {
  const w = await world();
  await site(w);
  const code = await codeFrom(await signedIn(w));
  const t = (await swap(w, code)).data;
  const all = JSON.stringify([...["oauth_codes", "oauth_tokens", "job_runs", "access_log"].map((x) => rowsOf(w.vault, `SELECT * FROM ${x}`)), rowsOf(w.roster, "SELECT * FROM changes")]);
  for (const x of [code, t.refresh_token, t.access_token, t.id_token, VERIFIER]) assert.ok(!all.includes(x));
  const { current } = await signingKeys(w.env);
  const fake = await signJwt({ iss: "https://evil.example", aud: w.env.ISSUER, sub: "partner", client_id: "echo", scope: "openid", sid: "x", exp: 9e9 }, current, "at+jwt");
  assert.equal((await userinfo(w, fake)).status, 401);
});

type Info = { sub: string; previous_subs?: string[]; name?: string; email?: string; email_verified?: boolean };
const seen = new WeakMap<World, Browser>();
/** 不經過登入畫面，直接給這位會員一組登入；回他在這個網站看到的樣子（憑證和 userinfo 要一樣）。 */
async function look(w: World, member: string): Promise<Info & { tokens: Tokens }> {
  const b = seen.get(w) ?? (await signedIn(w));
  seen.set(w, b);
  const code = await codeFrom(b, { scope: "openid" });
  w.vault.raw.prepare("INSERT INTO logins (id, member_id, kind, hash, how, auth_at, created_at, seen_at) SELECT 'x-' || lower(hex(randomblob(8))), ?, 'web', lower(hex(randomblob(8))), how, auth_at, created_at, seen_at FROM logins WHERE member_id = (SELECT member_id FROM oauth_codes WHERE used_at IS NULL) LIMIT 1").run(member);
  w.vault.raw.prepare("UPDATE oauth_codes SET member_id = ?1, login = (SELECT id FROM logins WHERE member_id = ?1 AND id LIKE 'x-%' AND ended_at IS NULL LIMIT 1) WHERE used_at IS NULL").run(member);
  const { data } = await swap(w, code);
  const id = await verifyJwt(data.id_token, (await signingKeys(w.env)).all, { issuer: w.env.ISSUER, audience: "echo", now: w.clock.now.getTime() / 1000, typ: "JWT" });
  const info = (await (await userinfo(w, data.access_token)).json()) as Info;
  assert.deepEqual([info.sub, info.previous_subs], [id.sub, id.previous_subs], "兩個地方說的要一樣");
  return { ...info, tokens: data };
}
const mergeBoth = (boss: Awaited<ReturnType<typeof as>>, kept: string, dropped: string) => boss.ok<{ merge: string }>("merge/do", { kept, dropped, picks: {}, ok: "ok" });

test("合併帳號：網站看到的編號不變；手上的憑證照用、登出照樣有效；拆回以後各自拿回原本的", async () => {
  const w = await world();
  const { boss } = await site(w);
  const old = await look(w, "waiting");
  assert.deepEqual([old.sub, old.previous_subs], ["waiting", undefined]);
  w.clock.tick(5);
  const { merge } = await mergeBoth(boss, "newbie", "waiting");
  const held = (await (await userinfo(w, old.tokens.access_token)).json()) as Info;
  assert.equal(held.sub, "waiting", "合併前拿的短期憑證還是同一個人");
  const now = await look(w, "newbie");
  assert.deepEqual([now.sub, now.previous_subs], ["waiting", undefined], "只有一個帳號用過：編號不變，也不多給");
  const renewed = await post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token: old.tokens.refresh_token });
  assert.equal(renewed.status, 200);
  await w.browser().go(`/oauth/logout?${new URLSearchParams({ id_token_hint: old.tokens.id_token })}`);
  assert.equal((await post(w, { grant_type: "refresh_token", client_id: "echo", refresh_token: renewed.data.refresh_token })).data.error, "invalid_grant", "編號和會員不一樣，登出還是有效");
  await boss.ok("merge/undo", { id: merge });
  assert.equal((await look(w, "waiting")).sub, "waiting");
  assert.equal((await look(w, "newbie")).sub, "newbie", "拆回以後不可以兩個人拿到同一個編號");
});
test("兩個帳號都用過這個網站才合併：給比較早的編號，另一個放在 previous_subs；別的網站不受影響", async () => {
  const w = await world();
  const { boss } = await site(w);
  await look(w, "waiting");
  w.clock.tick(5);
  await look(w, "newbie");
  w.vault.raw.prepare("INSERT INTO oauth_subs (id, client, sub, member_id, at) VALUES ('other.waiting', 'other', 'waiting', 'waiting', '2026-01-01')").run();
  await mergeBoth(boss, "newbie", "waiting");
  const x = await look(w, "newbie");
  assert.deepEqual([x.sub, x.previous_subs], ["waiting", ["newbie"]]);
});
test("編號已經是別人的：給一個全新的，不會兩個人共用", async () => {
  const w = await world();
  await site(w);
  w.vault.raw.prepare("INSERT INTO oauth_subs (id, client, sub, member_id, at) VALUES ('echo.newbie', 'echo', 'newbie', 'partner', '2026-01-01')").run();
  const x = await look(w, "newbie");
  assert.ok(x.sub && !["newbie", "partner"].includes(x.sub));
  assert.equal((await look(w, "newbie")).sub, x.sub);
});
test("信箱：登記可以拿的網站、又有要，才給；只給驗證過的登入信箱，自己填的聯絡信箱不給；看過留紀錄", async () => {
  const w = await world();
  await site(w);
  const b = await signedIn(w);
  const ask = { scope: "openid profile email" };
  assert.equal(locationOf(await b.go(url(ask))).searchParams.get("error"), "invalid_scope", "平常的網站不能要");
  w.vault.raw.exec(`UPDATE oauth_clients SET scopes_json = '["openid","profile","email"]' WHERE id = 'echo'; DELETE FROM private_values WHERE member_id = 'partner'; INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('partner', 'contact_email', 'own@example.test', '')`);
  const infoOf = async (more = {}) => (await (await userinfo(w, (await swap(w, await codeFrom(b, more))).data.access_token)).json()) as Info;
  w.vault.raw.exec("UPDATE identities SET email = 'login@example.test', email_ok = 0 WHERE member_id = 'partner'");
  assert.equal((await infoOf(ask)).email, undefined, "沒有驗證過的不給");
  w.vault.raw.exec("UPDATE identities SET email_ok = 1 WHERE member_id = 'partner'");
  const got = await infoOf(ask);
  assert.deepEqual([got.email, got.email_verified], ["login@example.test", true]);
  assert.equal((await infoOf()).email, undefined, "沒有要就不給");
  assert.ok(rowsOf(w.vault, "SELECT 1 FROM access_log WHERE member_id = 'partner' AND app = 'echo' AND what = 'email'").length > 0);
});
