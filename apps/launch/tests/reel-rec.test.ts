import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { handleApi } from "../src/api.ts";
import { DEFAULT_REC, blockedBy, cleanKw, cleanRec, giveWay, maxOf, planOf, recDiff, roundTo, setWant, type KwBook, type RecDoc, type RecStudio, type RecTry, type RecVideo, type RecVideoDetail, type ReelStats } from "../src/contract.ts";
import { setAskAi } from "../src/core/ai-ask.ts";
import { AiStopped } from "../src/ai-models.ts";
import { runKeywords } from "../src/core/reel-keywords.ts";
import { forgetPlan, forgetRec } from "../src/core/reel-rec.ts";
import { rollReels } from "../src/core/reel-stats.ts";
import { setAspectFetch } from "../src/core/reels-tune.ts";
import { startView, statView } from "../src/contract/reel-stats.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：短影音推薦後台（三種身分、標籤、關鍵字）、短影音成效。規則見 docs/rules/reels-recommend.md。
const V: RecVideo[] = [
  { id: "t", tags: ["cat:培訓"], w: 40 },
  { id: "b", tags: ["brand:x"], w: 30 },
  { id: "c", tags: ["brand:b6k7zky3"], w: 10 },
  { id: "u", tags: ["series:寰宇文化"], w: 10 },
  { id: "o", tags: [], w: 10 },
];
const n = (d: RecDoc, who: "non" | "con" | "biz") => Object.fromEntries(planOf(d, who, V).rows.map((r) => [r.group.id, r.n]));

test("推薦計算：指定支數的先拿走，其他照「平常 × 倍數」分，總和一定 100", () => {
  assert.deepEqual(n(DEFAULT_REC, "biz"), { biz: 40, char: 10, cult: 10, brand: 30, found: 0, oth: 10 });
  const non = n(DEFAULT_REC, "non");
  assert.equal(non.biz, 0);
  assert.deepEqual([non.char, non.cult, non.brand, non.oth], [22, 21, 43, 14], "多一半的要比沒調的多（平常各 10 → 15，品牌 30 不動，再放大成 100 支）");
  const char = planOf(DEFAULT_REC, "non", V).rows.find((r) => r.group.id === "char")!;
  assert.equal(char.base, 16, "平常＝只把這一色改回平常會是幾支");
  assert.equal(planOf(setWant(DEFAULT_REC, "non", "char", null), "non", V).rows.find((r) => r.group.id === "char")!.n, char.base, "和按「平常」的結果一樣");
  const biz = planOf(DEFAULT_REC, "non", V).rows.find((r) => r.group.id === "biz")!;
  assert.equal(biz.base, planOf(setWant(DEFAULT_REC, "non", "biz", null), "non", V).rows.find((r) => r.group.id === "biz")!.n);
  assert.equal(Object.values(non).reduce((a, b) => a + b, 0), 100);
  assert.equal(n(DEFAULT_REC, "con").biz, 9, "培訓、事業只留兩成（40 → 8，再放大成 100 支）");
  assert.equal(n(setWant(DEFAULT_REC, "biz", "oth", { n: 25 }), "biz").oth, 25);
  assert.equal(maxOf(setWant(DEFAULT_REC, "biz", "oth", { n: 25 }), "biz", V, "brand"), 75);
  assert.deepEqual(giveWay(setWant(DEFAULT_REC, "biz", "cult", { n: 30 }), "biz", V, "cult"), { dir: "from", names: ["培訓・事業", "品牌產品"] });
  assert.equal(recDiff(DEFAULT_REC, setWant(DEFAULT_REC, "biz", "cult", { n: 30 }), V), "經營者：寰宇文化 10 → 30");
  assert.deepEqual(roundTo(100, [1, 1, 1]), [34, 33, 33]);
});

test("推薦計算：排除優先——同時有公益和培訓標籤的，對不看培訓的身分就不出現", () => {
  assert.equal(blockedBy(DEFAULT_REC, "non", ["brand:b6k7zky3", "cat:培訓"])?.id, "biz");
  assert.equal(blockedBy(DEFAULT_REC, "biz", ["brand:b6k7zky3", "cat:培訓"]), null);
});

test("推薦設定：格式不對的丟掉、固定支數加起來最多 100", () => {
  const d = cleanRec({ groups: [{ id: "a", name: "甲", color: "red", tags: ["kw:淨水", "亂寫"] }, { id: "a", name: "重複", tags: ["kw:x1"] }, { id: "b", name: "", tags: ["kw:x1"] }], set: { non: { a: { n: 80 }, oth: { n: 50 }, zz: { n: 3 } }, con: { a: { x: 1 } } } });
  assert.deepEqual(d.groups.map((g) => [g.id, g.tags.join()]), [["a", "kw:淨水"]]);
  assert.deepEqual(d.set.non, { oth: { n: 50 }, a: { n: 50 } });
  assert.deepEqual(d.set.con, {});
  assert.equal(cleanKw("「睡眠」"), "睡眠");
  assert.equal(cleanKw("2026"), "");
});

// ───────────── 網址 ─────────────
let env: Env;
const call = async <T>(method: string, path: string, token?: string, body?: unknown) => {
  const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: res.status, data: (await res.json()) as T };
};
const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
beforeEach(async () => {
  setAspectFetch(async () => new Response("", { status: 404 }));
  setAskAi(null);
  forgetRec();
  forgetPlan();
  env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  await db.prepare("DELETE FROM lessons").run();
  await db.prepare("INSERT INTO courses (id, title, category, status, zone, series) VALUES ('kb', '培訓課', '培訓', 'published', 'hglobal', '小線'), ('kc', '文化課', '', 'published', 'hglobal', '寰宇文化'), ('kp', '淨水器', '', 'published', 'amway_brand', '')").run();
  for (const [c, k] of [["kb", 30], ["kc", 30], ["kp", 30]] as const)
    for (let i = 0; i < k; i++) await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES (?, ?, ?, ?, 'youtube', ?)").bind(`${c}${i}`, c, `${c} 第 ${i} 支`, i + 1, `${c}${String(i).padStart(9, "0")}`).run();
});

test("短影音動態牆：訪客看不到培訓；經營者看得到（和以前一樣）", async () => {
  const ids = async (token?: string) => {
    const out: string[] = [];
    let cur = "";
    for (let i = 0; i < 5; i++) {
      const r = (await call<{ items: { id: string }[]; cursor: string | null }>("GET", `/reels/feed?cursor=${cur}`, token)).data;
      out.push(...r.items.map((x) => x.id));
      if (!(cur = r.cursor ?? "")) break;
    }
    return out;
  };
  const guest = await ids();
  assert.ok(guest.length > 20);
  assert.equal(guest.filter((x) => x.startsWith("kb")).length, 0);
  const token = await login("demo-student");
  const sub = "demo-student";
  await env.DB.prepare("INSERT OR REPLACE INTO member_hglobal (member_sub, hglobal, identity, checked_at) VALUES (?, 1, 'business', '2026-12-22')").bind(sub).run();
  assert.ok((await ids(token)).some((x) => x.startsWith("kb")));
});

test("推薦後台：只有超級管理員能看；儲存留紀錄、可還原；全部不出現會擋下", async () => {
  const admin = await login("demo-admin"), user = await login("demo-student");
  assert.equal((await call("GET", "/admin/reels-rec", user)).status, 403);
  const st = (await call<RecStudio>("GET", "/admin/reels-rec", admin)).data;
  assert.equal(st.videos.length, 90);
  assert.ok(Math.abs(st.videos.reduce((a, v) => a + v.w, 0) - 100) < 3);
  assert.ok(st.tags.some((t) => t.key === "series:寰宇文化" && t.count === 30));
  const next = setWant(st.doc, "non", "cult", { n: 60 });
  const saved = (await call<{ doc: RecDoc; log: { id: number; text: string }[] }>("PUT", "/admin/reels-rec", admin, { doc: next })).data;
  assert.deepEqual(saved.doc.set.non.cult, { n: 60 });
  assert.match(saved.log[0]!.text, /非安麗會員：寰宇文化 \d+ → 60/);
  assert.equal(saved.log[1]!.text, "系統預設");
  const t = (await call<RecTry>("POST", "/admin/reels-rec/try", admin, { doc: next, who: "non", seed: 5 })).data.items;
  assert.equal(t.filter((x) => x.id.startsWith("kb")).length, 0);
  assert.ok(t.slice(0, 50).filter((x) => x.group === "cult").length >= 28, "寰宇文化約六成");
  const back = (await call<{ doc: RecDoc }>("POST", "/admin/reels-rec/restore", admin, { id: saved.log[1]!.id })).data;
  assert.deepEqual(back.doc.set, DEFAULT_REC.set);
  const none = { ...st.doc, set: { ...st.doc.set, non: Object.fromEntries([...st.doc.groups.map((g) => g.id), "oth"].map((id) => [id, { x: 0 }])) } };
  assert.equal((await call("PUT", "/admin/reels-rec", admin, { doc: none })).status, 400);
});

test("關鍵字：標題先抓、逐字稿好了重抓並附上哪一句、人工改過就鎖住", async () => {
  const admin = await login("demo-admin");
  const db = env.DB;
  await db.prepare("DELETE FROM lessons WHERE id NOT IN ('kp0', 'kp1')").run();
  setAskAi(async (_e, _d, o) => (o.prompt.includes("逐字稿：") ? '[{"w":"睡眠","n":2},{"w":"淨水器","n":1}]' : '```json\n[{"i":1,"k":["淨水","2026"]},{"i":2,"k":["淨水","口腔保健"]}]\n```'));
  assert.deepEqual((await call("POST", "/admin/reels-kw/run", admin)).data, { did: 2, stop: null });
  await db.prepare("INSERT INTO media_tr (src, kind, ref, status) SELECT 'youtube:' || media_ref, 'youtube', media_ref, 'done' FROM lessons WHERE id = 'kp0'").run();
  await db.prepare("INSERT INTO media_tr_parts (src, part, text, segs) SELECT 'youtube:' || media_ref, 0, 'x', ? FROM lessons WHERE id = 'kp0'").bind(JSON.stringify([[0, 3, "水很重要"], [65, 70, "睡得好很重要"]])).run();
  await runKeywords(env, db, 1000);
  let d = (await call<RecVideoDetail>("GET", "/admin/reels-rec/video/kp0", admin)).data;
  assert.equal(d.basis, "tr");
  assert.deepEqual(d.tags.filter((t) => t.src === "ai").map((t) => t.label).sort(), ["淨水器", "睡眠"].sort());
  assert.ok(d.lines.some((l) => l.s === 65 && l.text.includes("睡得好")));
  d = (await call<RecVideoDetail>("PUT", "/admin/reels-rec/video/kp1", admin, { remove: "口腔保健" })).data;
  assert.equal(d.locked, true);
  d = (await call<RecVideoDetail>("PUT", "/admin/reels-rec/video/kp1", admin, { add: "家庭用水" })).data;
  assert.deepEqual(d.tags.filter((t) => t.key.startsWith("kw:")).map((t) => `${t.label}/${t.src}`).sort(), ["家庭用水/me", "淨水/ai"].sort());
  // 併進同義詞：設定裡用到舊詞的也一起換
  await call("PUT", "/admin/reels-rec", admin, { doc: { ...DEFAULT_REC, groups: [{ id: "w1", name: "水", color: "#123456", tags: ["kw:淨水器"] }, ...DEFAULT_REC.groups] } });
  const book = (await call<KwBook>("PUT", "/admin/reels-kw", admin, { act: "into", word: "淨水器", to: "淨水" })).data;
  const w = book.words.find((x) => x.w === "淨水")!;
  assert.equal(w.n, 2);
  assert.deepEqual(w.also, ["淨水器"]);
  const st = (await call<RecStudio>("GET", "/admin/reels-rec", admin)).data;
  assert.deepEqual(st.doc.groups[0]!.tags, ["kw:淨水"]);
  assert.equal(st.videos.filter((v) => v.tags.includes("kw:淨水")).length, 2);
  assert.ok(!(await call<KwBook>("PUT", "/admin/reels-kw", admin, { act: "off", word: "睡眠" })).data.words.some((x) => x.w === "睡眠"));
  // 額度用完：不扣次數、告訴畫面原因
  await db.prepare("DELETE FROM lesson_kw_state").run();
  await db.prepare("DELETE FROM media_tr").run();
  setAskAi(async () => {
    throw new AiStopped("今天的額度用完了");
  });
  assert.deepEqual((await call("POST", "/admin/reels-kw/run", admin)).data, { did: 0, stop: "今天的額度用完了" });
  assert.equal((await db.prepare("SELECT MAX(tries) AS n FROM lesson_kw_state").first<{ n: number }>())!.n, 0);
});

test("短影音成效：會員與訪客都算、重複加總不會多算、管理員自己的分開", async () => {
  const user = await login("demo-student"), admin = await login("demo-admin");
  const ev = (id: string, sec: number) => ({ id, kind: "dwell", sec, clip: 50 });
  await call("POST", "/reels/event", user, { events: [ev("kc0", 1), ev("kc0", 2), ev("kc0", 12), ev("kc0", 49), ev("kc0", 100), { id: "kc0", kind: "open" }] });
  await call("POST", "/reels/event", undefined, { events: [ev("kc0", 1), ev("沒有這支", 1), { id: "nope", kind: "dwell", sec: 3 }, { id: "kc0", kind: "impression" }] });
  await env.DB.prepare("UPDATE member_contacts SET is_admin = 0").run();
  await Promise.all([rollReels(env.DB), rollReels(env.DB)]);
  await rollReels(env.DB);
  const s = (await call<ReelStats>("GET", "/admin/reels-stats?days=7", admin)).data;
  assert.equal(s.rows.length, 2);
  const all = statView(s, "all", false, (t) => t);
  assert.deepEqual(all.total, { shows: 6, skips: 3, s10: 1, s30: 0, fulls: 2, agains: 1, secs: 165, opens: 1, likes: 0 });
  assert.deepEqual(all.leave.map((x) => x.n), [3, 0, 1, 0, 2]);
  assert.equal(statView(s, "guest", false, (t) => t).total.shows, 1);
  assert.equal(all.hours.reduce((a, b) => a + b, 0), 6);
  assert.equal(all.never.length, 89);
  assert.equal((await call("POST", "/admin/reels-stats/weight", admin, { id: "kc0", w: 0 })).status, 200);
  assert.ok(!(await call<RecStudio>("GET", "/admin/reels-rec", admin)).data.videos.some((v) => v.id === "kc0"), "不要出現的就不在短影音裡");
});

test("短影音成效：幾秒開始播——會員訪客都算、分裝置、不寫進個人紀錄", async () => {
  const user = await login("demo-student"), admin = await login("demo-admin");
  const st = (sec: number, plat: string, more = {}) => ({ id: "kc0", kind: "start", sec, plat, first: false, ok: true, ...more });
  const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM reel_events").first<{ n: number }>())!.n;
  await call("POST", "/reels/event", user, { events: [st(0.6, "iphone"), st(3, "iphone"), st(12, "iphone"), st(5, "iphone", { ok: false }), st(2.5, "iphone", { first: true })] });
  await call("POST", "/reels/event", undefined, { events: [st(1.5, "android"), st(1, "亂填的"), { ...st(1, "iphone"), id: "沒有這支" }] });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM reel_events").first<{ n: number }>())!.n, before);
  const s = (await call<ReelStats>("GET", "/admin/reels-stats?days=7", admin)).data;
  const v = startView(s.starts, "iphone");
  assert.deepEqual(v.next, { n: 3, secs: 15.6, b1: 1, b2: 0, b4: 1, b8: 0, fails: 1 });
  assert.equal(v.first.n, 1);
  assert.deepEqual(v.slowest, [{ id: "kc0", avg: 5.2, n: 3, fails: 1 }]);
  assert.equal(startView(s.starts, "android").next.b2, 1);
  assert.equal(startView(s.starts, "other").next.n, 1);
});

test("短影音成效：某一色明顯比較常滑走，會建議少一點；先不要就不再提", async () => {
  const admin = await login("demo-admin");
  const put = (id: string, who: string, shows: number, skips: number) => env.DB.prepare("INSERT INTO reel_day (day, lesson_id, who, shows, skips) VALUES (date('now', '+8 hours'), ?, ?, ?, ?)").bind(id, who, shows, skips).run();
  await put("kb1", "biz", 50, 40);
  await put("kc1", "biz", 50, 5);
  const s = (await call<ReelStats>("GET", "/admin/reels-stats?days=7", admin)).data;
  const tip = statView(s, "all", false, (t) => t).tip!;
  assert.equal(tip.key, "biz:biz:less");
  assert.ok(tip.to < tip.from);
  assert.equal((await call("POST", "/admin/reels-stats/tip", admin, { key: tip.key, yes: true, days: 7 })).status, 200);
  const st = (await call<RecStudio>("GET", "/admin/reels-rec", admin)).data;
  assert.deepEqual(st.doc.set.biz.biz, { n: tip.to });
  assert.match(st.log[0]!.text, /照成效建議/);
});

test("說一句話就能改：關掉開關就用不到；規則讀得懂的不問 AI", async () => {
  const admin = await login("demo-admin");
  let asked = 0;
  setAskAi(async () => (asked++, '{"reply":"好","ops":[{"who":["con"],"target":"cult","do":"more"},{"who":["xx"],"target":"cult","do":"more"},{"who":["con"],"target":"沒有","do":"off"}]}'));
  const say = (text: string) => call<{ ops: unknown[]; reply: string }>("POST", "/admin/reels-say", admin, { text, who: "non", doc: DEFAULT_REC });
  assert.deepEqual((await say("公益多一點")).data.ops, [{ who: ["non"], target: "char", do: { rel: 1.5 } }]);
  assert.equal(asked, 0);
  assert.deepEqual((await say("我想讓消費者更認識寰宇是什麼樣的團隊")).data.ops, [{ who: ["con"], target: "cult", do: { rel: 1.5 } }]);
  assert.equal(asked, 1);
  assert.equal((await call("PUT", "/admin/feature-flags/reels_rec_say", admin, { mode: "off" })).status, 200);
  assert.equal((await say("公益多一點")).status, 404);
});
