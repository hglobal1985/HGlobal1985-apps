/**
 * 杜杜龍的永久規定：每一次更新都不可以讓已經登入的人被登出。換整個會員中心也一樣。
 * 這裡用真的舊程式簽發登入 → 用真的搬資料程式搬過去 → 用新程式認同一組登入。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fakeCtx } from "../../../packages/devkit/src/index.ts";
import type { NewSession } from "../../../packages/member-kit/src/types.ts";
import { publicFetch } from "../src/app.ts";
import { V1 } from "../src/v1/index.ts";
import { ISSUER } from "./helpers.ts";
import { NO_OLD, oldWorld, type Tokens } from "./old.ts";
import { rowsOf, world } from "./world.ts";

const LIN = { sub: "google-lin", name: "林示範", email: "lin@example.com", picture: "https://lh3.googleusercontent.com/a/lin" };
const WANG = { sub: "line-wang", name: "王範例", picture: "https://profile.line-scdn.net/wang" };
const CHEN = { sub: "apple-chen", email: "chen@example.com" };
const skip = NO_OLD;
type Upgraded = { status: number; data: NewSession & { error?: { code: string } } };

test("行動大學舊畫面存在手機裡的登入（Google、LINE、Apple 三種）：換成新的，是同一個人，舊的還可以再換一次", { skip }, async () => {
  const old = await oldWorld();
  const who: [Tokens, string][] = [];
  for (const [provider, person] of [["google", LIN], ["line", WANG], ["apple", CHEN]] as const) {
    const t = await old.phone("learn").signIn(provider, person, "我的手機");
    who.push([t, t.user!.member_id]);
  }
  // 有人登入完過了一個月才打開；有人剛剛才換過一次短期憑證
  old.clock.tick(30 * 86_400);
  const w = await old.move();
  for (const [t, member] of who) {
    const r = (await w.call("session/upgrade", { refreshToken: t.refresh_token, device: "iPhone", platform: "web" })) as Upgraded;
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.answer.card.id, member);
    assert.equal((await w.call("me/profile", {}, r.data.token)).status, 200, "新的登入可以用");
    assert.equal((await w.call("session/upgrade", { refreshToken: t.refresh_token })).status, 200, "換到一半斷線：同一份舊的還可以再換");
  }
  old.end();
});

test("換過號的、短期憑證還沒過期的、手機裡共用的登入：四種舊憑證都認得", { skip }, async () => {
  const old = await oldWorld();
  const phone = old.phone("learn");
  const { user } = await phone.signIn("google", LIN);
  const { sso_token } = await phone.ok<{ sso_token: string }>("POST", "/v1/auth/sso/start", {});
  const { access_token, refresh_token } = await phone.refresh();
  // 2026-12-15 以前每次換都會給新的一把，上一把也還收：把現在這一把當成「上一把」
  const [id, secret] = refresh_token.split(".") as [string, string];
  old.db.raw.prepare("UPDATE app_sessions SET previous_refresh_hash = refresh_hash, refresh_hash = 'x' WHERE id = ?").run(id);
  assert.equal(secret.length, 43);
  const w = await old.move();
  for (const body of [{ refreshToken: refresh_token }, { accessToken: access_token }, { ssoToken: sso_token }]) {
    const r = (await w.call("session/upgrade", body)) as Upgraded;
    assert.equal(r.status, 200, `${Object.keys(body)[0]}：${JSON.stringify(r.data)}`);
    assert.equal(r.data.answer.card.id, user!.member_id);
  }
  old.end();
});

test("同一支手機免再登入：瀏覽器裡的記號搬過去照樣認得，打開任何一款 App 都不用再按登入", { skip }, async () => {
  const old = await oldWorld();
  const phone = old.phone("learn");
  const { user } = await phone.signIn("google", LIN);
  assert.ok(phone.browser.jar.get("__Host-hgid_sso"), "舊程式真的有在瀏覽器留記號");
  const w = await old.move();
  const browser = w.browser();
  browser.jar = phone.browser.jar;
  const res = await browser.go("/go/auto?app=learn&state=app-state-1&back=/me");
  const to = new URL(res.headers.get("location")!);
  assert.equal(to.origin + to.pathname, "https://learn.hglobal1985.com/api/v3/session/callback");
  const r = (await w.call("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1" })) as Upgraded;
  assert.equal(r.data.answer?.card.id, user!.member_id, JSON.stringify(r.data));
  old.end();
});

test("只在舊會員中心網頁登入過的人：Cookie 照樣認得；主畫面圖示的通行證也照樣能換", { skip }, async () => {
  const old = await oldWorld();
  const phone = old.phone("learn");
  const { user } = await phone.signIn("google", LIN);
  const { sso_token } = await phone.ok<{ sso_token: string }>("POST", "/v1/auth/sso/start", {});
  const { code } = await phone.ok<{ code: string }>("POST", "/v1/auth/sso/web-code", { sso_token }, null);
  await phone.browser.go(`/auth/sso/adopt?${new URLSearchParams({ c: code, app_id: "learn", return: "https://id.hglobal1985.com/my/edit" })}`);
  const session = phone.browser.jar.get("__Host-hgid_session");
  assert.ok(session, "舊程式真的有發會員中心網頁的登入");
  const { transfer_code } = await phone.ok<{ transfer_code: string }>("POST", "/v1/auth/transfer", { purpose: "install" });
  const w = await old.move();

  const browser = w.browser();
  browser.jar = new Map([["__Host-hgid_session", session]]);
  const to = new URL((await browser.go("/go/auto?app=learn&state=app-state-1&back=/me")).headers.get("location")!);
  const r = (await w.call("session/redeem", { code: to.searchParams.get("code"), state: "app-state-1" })) as Upgraded;
  assert.equal(r.data.answer?.card.id, user!.member_id, JSON.stringify(r.data));

  const icon = (await w.call("session/redeem", { pass: transfer_code })) as Upgraded;
  assert.equal(icon.data.answer?.card.id, user!.member_id, JSON.stringify(icon.data));
  old.end();
});

test("繳作業、點餐存在手機裡的登入：換會員中心以後照常換憑證、查會員、共用登入，過一年再打開也一樣", { skip }, async () => {
  const old = await oldWorld();
  const [homework, join] = [old.phone("homework"), old.phone("hglobal-join")];
  const { user } = await homework.signIn("google", LIN);
  await join.signIn("google", LIN);
  const { sso_token } = await homework.ok<{ sso_token: string }>("POST", "/v1/auth/sso/start", {});
  const before = homework.tokens!;
  const w = await old.move();
  type Me = { member_id: string };
  // 舊程式剛發的短期憑證，在十五分鐘過期以前新的也認得（畫面開到一半換會員中心，不會跳出來）
  const phone = homework.on(w.open);
  assert.equal((await phone.ok<Me>("GET", "/v1/me/profile")).member_id, user!.member_id);
  for (const days of [0, 1, 400]) {
    w.clock.tick(days * 86_400);
    for (const p of [phone, join.on(w.open)]) {
      const t = await p.refresh();
      assert.equal(t.member_id ?? t.user?.member_id ?? user!.member_id, user!.member_id);
      assert.equal(t.refresh_token.split(".")[0], p.app === "homework" ? before.refresh_token.split(".")[0] : join.tokens!.refresh_token.split(".")[0], "還是同一筆登入");
      assert.equal((await p.ok<Me>("GET", "/v1/eligibility/context")).member_id, user!.member_id);
    }
    // 手機裡那把長期憑證一個字都沒變：App 就算沒存到新的也不會怎樣
    phone.tokens = { ...phone.tokens!, refresh_token: before.refresh_token };
  }
  const other = await phone.ok<Tokens>("POST", "/v1/auth/sso/exchange", { app_id: "hglobal-join", sso_token }, null);
  assert.equal(other.user!.member_id, user!.member_id, "同一支手機的別款 App 一樣免登入");
  old.end();
});

test("自己按過登出的、停用的，不會因為搬家又變成登入中；合併過的帳號，舊的登入變成留下來的那一位", { skip }, async () => {
  const old = await oldWorld();
  const [out, off, kept, dropped] = [old.phone("learn"), old.phone("learn"), old.phone("learn"), old.phone("learn")];
  const a = await out.signIn("google", LIN);
  await out.ok("POST", "/v1/auth/logout");
  const b = await off.signIn("line", WANG);
  old.db.raw.prepare("UPDATE members SET status = 'disabled' WHERE id = ?").run(b.user!.member_id);
  const k = await kept.signIn("apple", CHEN);
  const d = await dropped.signIn("line", { sub: "line-chen", name: "陳範例" });
  // 超級管理員在舊後台按「合併綁定」
  old.db.raw.prepare("INSERT INTO staff_roles (member_id, role, granted_at) VALUES (?, 'super_admin', '2026-11-20T10:00:00.000+08:00')").run(k.user!.member_id);
  await kept.ok("POST", "/v1/members/merge", { keep: k.user!.member_id, drop: d.user!.member_id });
  const w = await old.move();
  assert.equal((await w.call("session/upgrade", { refreshToken: a.refresh_token })).status, 401, "登出就是登出");
  assert.equal(((await w.call("session/upgrade", { refreshToken: b.refresh_token })) as Upgraded).data.error?.code, "account_off");
  const r = (await w.call("session/upgrade", { refreshToken: d.refresh_token })) as Upgraded;
  assert.equal(r.data.answer?.card.id, k.user!.member_id, JSON.stringify(r.data));
  old.end();
});

test("新畫面讀舊登入的位置，和舊畫面存的一模一樣（差一個字就會全部的人被登出）", { skip }, () => {
  const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
  const [was, now] = [read("apps/mobile/src/api/central.ts"), read("packages/kit/src/session/old.web.ts")];
  for (const key of ["hglobal.learn.refresh", "hglobal.learn.access", "hglobal.learn.access-expiry", "hglobal.learn.last-provider", "hglobal-learn-keep"]) {
    assert.ok(was.includes(`"${key}"`), `舊畫面沒有 ${key}`);
    assert.ok(now.includes(`"${key}"`), `新畫面沒有讀 ${key}`);
  }
  assert.ok(was.includes('createObjectStore("kv")') && now.includes('objectStore("kv")'), "備份那一份放在同一格");
});

test("搬過去的登入，數量一個都不少", { skip }, async () => {
  const old = await oldWorld();
  for (const app of ["learn", "homework", "hglobal-join"] as const) {
    const phone = old.phone(app);
    await phone.signIn("google", { ...LIN, sub: `google-${app}`, email: `${app}@example.com` });
  }
  const live = rowsOf<{ n: number }>(old.db, "SELECT COUNT(*) AS n FROM app_sessions WHERE revoked_epoch IS NULL")[0]!.n;
  const w = await old.move();
  assert.equal(rowsOf<{ n: number }>(w.vault, "SELECT COUNT(*) AS n FROM logins WHERE kind = 'app' AND ended_at IS NULL")[0]!.n, live);
  assert.equal(live, 3);
  old.end();
});

test("停機的時候，每一個舊接法的網址都是 503，一個 401 都沒有（繳作業、點餐把 401 當成登出）", async () => {
  const w = await world();
  const env = { ...w.env, CLOSED: "1" };
  const list = [...V1.map((r) => [r.method, `/v1${r.path.replace(/:\w+/g, "homework")}`]), ["GET", "/oauth/jwks"], ["POST", "/oauth/token"], ["GET", "/auth/sso/check"], ["GET", "/auth/sso/adopt"], ["GET", "/auth/google/start"]] as [string, string][];
  assert.ok(list.length > 15);
  for (const [method, path] of list)
    for (const authorization of ["", "Bearer expired"]) {
      const headers = { origin: "https://homework.hglobal1985.com", "content-type": "application/json", ...(authorization ? { authorization } : {}) };
      const res = await publicFetch(new Request(ISSUER + path, { method, headers, ...(method === "GET" ? {} : { body: "{}" }) }), env, fakeCtx(), w.deps);
      assert.equal(res.status, 503, `${method} ${path}`);
      assert.equal(res.headers.get("access-control-allow-origin"), "https://homework.hglobal1985.com", "網頁讀得到「升級中」");
    }
});
