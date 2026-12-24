import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { MediaTrOverview, WatchPage } from "../src/contract.ts";
import { hourlyWatch, KINDS, recordIncident, runWatch, setWatchOff, watchPage } from "../src/core/owner-watch.ts";
import { setTranscript } from "../src/core/locker-transcribe.ts";
import { enqueueMediaTr } from "../src/core/media-tr.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-23：「只要有發生，要主動透過站內的聊天通知我，而不是讓我被動的去點選，這樣我會忘記」。
const H = 3600_000;
const T0 = new Date("2026-12-23T04:00:00Z");
const at = (h: number) => new Date(T0.getTime() + h * H);
async function setup(boss = true) {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  if (boss) await run("INSERT INTO member_contacts (member_sub, email, is_admin, is_super) VALUES ('boss', '', 1, 1), ('sec', '', 1, 0)");
  const failTr = (id: string) => run("INSERT INTO media_tr (src, kind, ref, status, note, label) VALUES (?1, 'youtube', ?2, 'failed', '讀不到', ?2)", `youtube:${id}`, id);
  const notes = async () => (await db.prepare("SELECT recipient_sub AS s, type, title, body, link FROM notifications ORDER BY created_at, rowid").all<{ s: string; type: string; title: string; body: string; link: string }>()).results;
  const watch = (h: number, more: object = {}) => runWatch({ env, db, now: at(h), ...more });
  return { db, env, run, failTr, notes, watch };
}

test("有狀況就通知超級管理員（秘書不通知）；同一件事只通知一次；又有新的才再通知", async () => {
  const { failTr, notes, watch } = await setup();
  assert.equal(await watch(0), 0, "沒有狀況不通知");
  await failTr("a1");
  assert.equal(await watch(1), 1);
  assert.equal(await watch(2), 0);
  const n = await notes();
  assert.deepEqual(n.map((x) => [x.s, x.type, x.title, x.link]), [["boss", "watch", "有 1 支教材的逐字稿轉不出來", "/admin/media-tr"]]);
  assert.match(n[0]!.body, /讀不到/);
  await failTr("a2");
  assert.equal(await watch(3), 0, "同一種 12 小時內不連發，先等著一起通知");
  await failTr("a3");
  assert.equal(await watch(14), 1);
  assert.equal((await notes()).at(-1)!.title, "有 2 支教材的逐字稿轉不出來", "只算新的");
});

test("好幾種同時發生：合併成一則，連到主動提醒頁", async () => {
  const { db, env, run, failTr, notes, watch } = await setup();
  await failTr("a1");
  await run("INSERT INTO courses (id, title, status) VALUES ('c1', '營之有道', 'published')");
  await run("INSERT INTO youtube_syncs (id, url, playlist_id, course_id, last_note) VALUES ('s1', 'u', 'PL1', 'c1', '讀取播放清單失敗（404）')");
  for (let i = 0; i < 3; i++) await recordIncident(db, "email", "寄信服務沒有回應", at(0));
  assert.equal(await watch(0), 3);
  const [n, ...rest] = await notes();
  assert.equal(rest.length, 0);
  assert.deepEqual([n!.title, n!.link], ["有 3 件事要請你看一下", "/admin/owner-watch"]);
  assert.match(n!.body, /教材的逐字稿轉不出來\n・有 1 份影片清單同步失敗\n・通知信寄不出去/);
  const page = await watchPage(db);
  assert.deepEqual(page.items.filter((x) => x.n).map((x) => x.kind), ["media-tr", "yt-sync", "email"]);
  assert.ok(env);
});

test("異常消失超過一天後又發生：再通知一次；短時間消失又出現不重複通知", async () => {
  const { run, failTr, notes, watch } = await setup();
  const ok = () => run("UPDATE media_tr SET status = 'done'");
  const bad = () => run("UPDATE media_tr SET status = 'failed'");
  await failTr("a1");
  await watch(0);
  await ok();
  await watch(5);
  await bad();
  assert.equal(await watch(20), 0, "同一件事");
  await ok();
  await watch(46);
  await bad();
  assert.equal(await watch(47), 1, "好了一天以上又壞掉＝新的一次");
  assert.equal((await notes()).length, 2);
});

test("關掉的種類不通知，之後打開也不會一口氣補發；還沒有收件人時先不記，等有人可以通知", async () => {
  const { db, run, failTr, notes, watch } = await setup();
  assert.equal(await setWatchOff(db, "media-tr", true), true);
  assert.equal(await setWatchOff(db, "nope", true), false);
  await failTr("a1");
  assert.equal(await watch(0), 0);
  await setWatchOff(db, "media-tr", false);
  assert.equal(await watch(1), 0);
  assert.equal((await notes()).length, 0);
  await run("UPDATE member_contacts SET is_super = 0");
  await failTr("a2");
  assert.equal(await watch(2), 0);
  await run("UPDATE member_contacts SET is_super = 1 WHERE member_sub = 'boss'");
  assert.equal(await watch(3), 1);
});

test("排程一小時只跑一次；要登入才查得到的種類，排程不查", async () => {
  const { db, env, failTr, notes } = await setup();
  await failTr("a1");
  await hourlyWatch(env, at(0));
  await failTr("a2");
  await hourlyWatch(env, at(0.2));
  assert.equal((await notes()).length, 1);
  const live = new Set(KINDS.filter((k) => k.live).map((k) => k.kind));
  assert.ok(live.size >= 4);
  const page = await watchPage(db);
  assert.ok(page.items.every((x) => (live.has(x.kind) ? x.checkedAt === null : x.checkedAt !== null)), JSON.stringify(page.items.filter((x) => live.has(x.kind) !== (x.checkedAt === null)).map((x) => x.kind)));
});

test("用量保全啟用後：不再自己提醒 Cloudflare 收費（同一件事只通知一次）；主機沒關機照舊提醒", async () => {
  const kinds = KINDS.map((k) => k.kind);
  assert.ok(!kinds.includes("cloud-cost"), "cloud-cost 已由會員中心的用量保全負責，不要加回來");
  assert.ok(kinds.includes("cloud-host"));
  const { db } = await setup();
  assert.ok((await watchPage(db)).already.some((x) => x.desc.includes("用量保全")));
});

test("額度：轉文字每月付費上限用完，同一個月只通知一次，下個月又用完再通知", async () => {
  const { db, run, notes, watch } = await setup();
  const { DEFAULT_MEDIA_TR } = await import("../src/contract.ts");
  const { saveMediaTr } = await import("../src/core/media-tr.ts");
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, running: true, monthlyUsd: 5 });
  const full = 10_000 + Math.ceil((5 / 0.011) * 1000); // 每天免費 10,000 點以外的才算錢
  await run("INSERT INTO ai_usage (day, neurons, paid) VALUES ('2026-12-20', 8000, ?)", full - 8000);
  assert.equal(await watch(0), 1);
  assert.equal(await watch(48), 0);
  assert.match((await notes())[0]!.title, /付費上限用完了/);
  assert.equal(await watch(24 * 12), 0, "一月還沒用完");
  await run("INSERT INTO ai_usage (day, neurons, paid) VALUES ('2027-01-20', 0, ?)", full);
  assert.equal(await watch(24 * 29), 1);
});

test("後台頁：只有超級管理員看得到；開關與立即檢查可以用", async () => {
  const { env, failTr } = await setup();
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const r = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: r.status, data: (await r.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const [admin, student] = [await login("demo-admin"), await login("demo-student")];
  for (const p of ["/admin/owner-watch", "/admin/video-dups"]) assert.deepEqual([(await call("GET", p, student)).status, (await call("GET", p, admin)).status], [403, 200], p);
  await failTr("a1");
  const r = await call<{ sent: number; page: WatchPage }>("POST", "/admin/owner-watch/run", admin);
  assert.deepEqual([r.status, r.data.sent, r.data.page.items.find((x) => x.kind === "media-tr")!.n], [200, 1, 1]);
  const off = await call<WatchPage>("PUT", "/admin/owner-watch", admin, { kind: "media-tr", off: true });
  assert.equal(off.data.items.find((x) => x.kind === "media-tr")!.off, true);
  assert.equal((await call("PUT", "/admin/owner-watch", admin, { kind: "x", off: true })).status, 400);
  assert.equal((await call("POST", "/admin/video-dups/decide", admin, { id: "zz", keep: "a" })).status, 404);
  // 每一種的「前往處理」都要是真的有的頁面
  const { existsSync } = await import("node:fs");
  for (const l of [...r.data.page.items, ...r.data.page.already].map((x) => x.link)) assert.ok(existsSync(new URL(`../../mobile/app${l === "/notices" ? "/(tabs)/notices" : l}.tsx`, import.meta.url)) || existsSync(new URL(`../../mobile/app${l}/index.tsx`, import.meta.url)), `找不到頁面 ${l}`);
});

test("乾淨世界的影片：整批轉文字自動略過並寫出支數；雲端頻道的乾淨世界連結也不能開逐字稿", async () => {
  const { db, env, run } = await setup();
  const GJ = "1j39116j2c3RmRH13RreEKdNJ1v41c";
  await run("DELETE FROM lessons");
  await run("INSERT INTO courses (id, title, status) VALUES ('c1', '營之有道', 'published')");
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES ('g1', 'c1', 1, '乾淨', 6, 'mux', ?, 'material'), ('y1', 'c1', 2, 'YouTube', 6, 'youtube', 'dQw4w9WgXcQ', 'material')", GJ);
  const q = await enqueueMediaTr(env, db, { scope: "all", id: "" }, "boss");
  assert.deepEqual([q.total, q.queued], [1, 1]);
  assert.equal((await enqueueMediaTr(env, db, { scope: "src", id: `mux:${GJ}` }, "boss")).total, 0, "單獨指定也不做");
  assert.deepEqual((await db.prepare("SELECT src FROM media_tr").all<{ src: string }>()).results.map((r) => r.src), ["youtube:dQw4w9WgXcQ"]);
  const { mediaTrOverview } = await import("../src/core/media-tr.ts");
  const o: MediaTrOverview = await mediaTrOverview(env, db);
  assert.deepEqual([o.site!.total, o.skippedGj], [1, 1]);
  const no = await setTranscript(env, db, { id: "i1", kind: "link", mime: "", url: `https://www.ganjingworld.com/video/${GJ}`, owner_sub: "boss", created_by: null } as never, "boss", true);
  assert.deepEqual(no, { ok: false, message: "乾淨世界的影片自動略過逐字稿與轉音檔" });
});
