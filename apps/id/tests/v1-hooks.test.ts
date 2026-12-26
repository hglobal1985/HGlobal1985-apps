/** 繳作業、點餐收到的通知，和舊會員中心的程式算出來的一個字都不差；登入到一半過期時，回到原本那一款 App。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { sendHooks } from "../src/hooks.ts";
import { sha256Hex } from "../src/lib/crypto.ts";
import { NO_OLD, oldParts, SITE } from "./old.ts";
import { rowsOf, world } from "./world.ts";

type Row = { id: string; type: string; created_at: string; app_id: string; member_id: string; fields: string | null; detail: string | null };
type Old = {
  bodyOf(e: Row): string;
  deriveSecret(key: string, app: string, version: number): Promise<string>;
  signature(secret: string, at: number, body: string): Promise<string>;
  nextDelaySeconds(tries: number): number | null;
  taipeiIso(d: Date): string;
};

test("通知的內容、標頭、簽章、多久以後再送，和舊的一模一樣", { skip: NO_OLD }, async () => {
  const old = await oldParts<Old>("webhooks/events.ts", "lib/time.ts");
  const w = await world();
  w.roster.raw.exec("UPDATE apps SET hook_url = 'https://' || id || '.example.com/hook', hook_on = 1, hook_ver = 3 WHERE id IN ('homework', 'hglobal-join')");
  const at = "2026-12-24T16:00:00.123Z";
  const list: [string, string, string | null, string | null][] = [
    ["homework", "member.profile_changed", '["avatar","legal_name"]', null],
    ["homework", "member.deleted", null, null],
    ["homework", "member.merged", null, '{"kept":"partner","dropped":"newbie"}'],
    // 搬家那一刻舊會員中心還沒送到的，也照原本的樣子接著送
    ["homework", "eco.alert", null, '{"name":"寰宇行動大學","alert":"down","note":"HTTP 500"}'],
    ["hglobal-join", "member.deleted", null, null],
  ];
  for (const [i, [app, type, fields, detail]] of list.entries()) w.roster.raw.prepare("INSERT INTO hooks (id, app, member_id, type, fields_json, detail_json, next_at, created_at) VALUES (?, ?, 'partner', ?, ?, ?, ?, ?)").run(`evt_${i}`, app, type, fields, detail, at, at);
  const got: { url: string; init: RequestInit; headers: Headers; body: string }[] = [];
  w.deps.fetch = async (url, init) => (got.push({ url: String(url), init: init!, headers: new Headers(init?.headers), body: String(init?.body) }), new Response(null, { status: 500 }));
  // 對方一直說壞掉：送七次就算了，每一次隔多久照舊的
  for (let tries = 1; tries <= 7; tries++) {
    got.length = 0;
    await sendHooks(w.ctx());
    assert.equal(got.length, list.length);
    const now = Math.floor(w.clock.now.getTime() / 1000);
    for (const [i, [app, type, fields, detail]] of list.entries()) {
      const x = got.find((g) => g.headers.get("x-hg-event-id") === `evt_${i}`)!;
      const body = old.bodyOf({ id: `evt_${i}`, type, created_at: old.taipeiIso(new Date(at)), app_id: app, member_id: "partner", fields, detail });
      assert.equal(x.body, body);
      assert.deepEqual([x.url, x.init.method, x.init.redirect], [`https://${app}.example.com/hook`, "POST", "manual"]);
      assert.deepEqual(Object.fromEntries(x.headers), {
        "content-type": "application/json", "user-agent": "HGlobal-ID-Webhook/1", "x-hg-event-id": `evt_${i}`, "x-hg-timestamp": String(now), "x-hg-attempt": String(tries),
        "x-hg-signature": await old.signature(await old.deriveSecret("webhook-key", app, 3), now, body),
      });
    }
    const wait = old.nextDelaySeconds(tries);
    const rows = rowsOf<{ state: string; next_at: string }>(w.roster, "SELECT DISTINCT state, next_at FROM hooks");
    assert.deepEqual(rows.map((r) => [r.state, wait === null ? 0 : (Date.parse(r.next_at) - w.clock.now.getTime()) / 1000]), [wait === null ? ["failed", 0] : ["waiting", wait]], `第 ${tries} 次`);
    w.clock.tick(wait ?? 0);
  }
});

test("繳作業、點餐登入回來的網址又被打開一次：說過期了，按鈕回到那一款 App，不會帶去別的地方", async () => {
  const w = await world();
  for (const app of ["homework", "hglobal-join"] as const) {
    const b = w.browser();
    const q = new URLSearchParams({ app_id: app, nonce: await sha256Hex("n"), return: `${SITE[app]}/auth/done`, state: "s".repeat(32) });
    const to = new URL((await b.go(`/auth/google/start?${q}`)).headers.get("location")!);
    const t = { state: to.searchParams.get("state")!, nonce: to.searchParams.get("nonce")! };
    assert.match(await (await b.back("google", t, { sub: "google-x", email: "x@example.com" })).text(), new RegExp(`id="back"[^>]*href="${SITE[app]}/auth/done#id_token=`));
    const again = await b.back("google", t, { sub: "google-x", email: "x@example.com" });
    const html = await again.text();
    assert.deepEqual([again.status, html.includes(`href="${SITE[app]}"`), html.includes(SITE.learn)], [400, true, false], app);
  }
});
