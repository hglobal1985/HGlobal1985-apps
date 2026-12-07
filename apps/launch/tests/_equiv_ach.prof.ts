/* eslint-disable -- 一次性的比對工具（從 _rounds.prof.ts 複製出來的載入程式），不是測試檔 */
// 用法：DUMP_DIR=<正式站內容資料表 JSON 資料夾> node --experimental-strip-types --no-warnings tests/_equiv_ach.prof.ts <輸出檔>；改動前（git stash）與改動後各跑一次，用 cmp 比對輸出是否完全一致。
// 量測每支 API 要來回資料庫幾趟（每趟人工延遲 40ms，模擬正式站）。不是測試檔（檔名不符合 *.test.ts）。
import { handleApi } from "../src/api.ts";
import type { D1Database, D1PreparedStatement, Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

const DELAY = 40;
let calls = 0;
let t0 = 0;
const who = () => (new Error().stack ?? '').split('\n').filter((l) => l.includes('/src/') && !l.includes('_rounds')).slice(0, 3).map((l) => /at (?:async )?([\w.<>]+) /.exec(l)?.[1] ?? '?').join('<-');
const rnd = () => `R${String(Math.round((Date.now() - t0) / DELAY)).padStart(2)}`; // 這個查詢是在第幾趟開始的（同一趟＝同時送出）
const log: string[] = [];
const sleep = () => new Promise((r) => setTimeout(r, DELAY));
function slow(db: D1Database): D1Database {
  const wrap = (st: D1PreparedStatement, sql: string): D1PreparedStatement => ({
    ...st,
    bind: (...v: unknown[]) => wrap(st.bind(...v), sql),
    first: async <T,>() => { calls++; log.push(`${rnd()} ${sql.slice(0, 60)} ⟵ ${who()}`); await sleep(); return st.first<T>(); },
    all: async <T,>() => { calls++; log.push(`${rnd()} ${sql.slice(0, 60)} ⟵ ${who()}`); await sleep(); return st.all<T>(); },
    run: async () => { calls++; log.push(`${rnd()} ${sql.slice(0, 60)} ⟵ ${who()}`); await sleep(); return st.run(); },
  } as D1PreparedStatement);
  return { prepare: (sql: string) => wrap(db.prepare(sql), sql), batch: async (s: D1PreparedStatement[]) => { calls++; log.push(`${rnd()} BATCH x${s.length}`); await sleep(); return db.batch(s); } } as D1Database;
}
import { readFileSync, readdirSync } from "node:fs";

const raw = createTestDb();
const DUMP = process.env.DUMP_DIR;
const env: Env = { DB: raw, DEMO_LOGIN: "on" };
const envSlow: Env = { DB: slow(raw), DEMO_LOGIN: "on" };
const call = async <T,>(e: Env, method: string, path: string, token?: string, body?: unknown) => {
  const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), e);
  return { status: res.status, data: (await res.json().catch(() => null)) as T };
};
const login = async (sub: string) => (await call<{ token: string }>(env, "POST", "/auth/demo", undefined, { sub })).data.token;
console.log("start");
const admin = await login("demo-admin");
console.log("admin ok");
const student = await login("demo-student");
console.log("student ok");
// 建一些資料：2 門課（各 3 堂）、1 份清單（含區塊與教材）
const ids: string[] = [];
let listId = "";
if (DUMP) {
  await raw.prepare("PRAGMA foreign_keys = OFF").run();
  for (const f of readdirSync(DUMP).filter((x) => x.endsWith(".json"))) {
    const t = f.replace(".json", "");
    const txt = readFileSync(`${DUMP}/${f}`, "utf8");
    const rows = (JSON.parse(txt.slice(txt.indexOf("["))) as { results: Record<string, unknown>[] }[])[0]!.results;
    for (const r of rows) {
      const cols = Object.keys(r);
      try { await raw.prepare(`INSERT OR REPLACE INTO ${t} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).bind(...cols.map((c) => r[c])).run(); } catch (e) { console.log("skip", t, String(e).slice(0, 80)); break; }
    }
  }
  const pub = (await raw.prepare("SELECT id, is_list FROM courses WHERE status = 'published' AND view_scope = 'all' ORDER BY (SELECT COUNT(*) FROM lessons l WHERE l.course_id = courses.id) DESC").all<{ id: string; is_list: number }>()).results;
  ids.push(pub.find((c) => !c.is_list)!.id, pub.filter((c) => !c.is_list)[5]!.id);
  listId = pub.find((c) => c.is_list)!.id;
  console.log("載入完成 課程", pub.length, "大課", ids[0], "清單", listId);
} else {
  for (const t of ["課程甲", "課程乙"]) {
    const c = await call<{ id: string }>(env, "POST", "/admin/courses", admin, { title: t });
    ids.push(c.data.id);
    for (const l of ["第二堂", "第三堂"]) await call(env, "POST", `/admin/courses/${c.data.id}/lessons`, admin, { title: l });
    await call(env, "PATCH", `/admin/courses/${c.data.id}`, admin, { status: "published", priceTwd: 0 });
  }
  listId = (await call<{ id: string }>(env, "POST", "/admin/courses", admin, { title: "清單", isList: true })).data.id;
  await call(env, "POST", `/admin/courses/${listId}/materials`, admin, { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "影片" });
  await call(env, "PATCH", `/admin/courses/${listId}`, admin, { status: "published" });
}


// 替「測試學員」造一批學習紀錄，再把全部徽章算一遍，輸出成檔案比對前後是否一致。
const sub = "demo-student";
await raw.prepare("PRAGMA foreign_keys = OFF").run();
const lessons = (await raw.prepare("SELECT id, course_id FROM lessons WHERE kind = 'chapter' ORDER BY id").all<{ id: string; course_id: string }>()).results;
let i = 0;
for (const l of lessons) {
  i++;
  if (i % 3 === 0) continue; // 約 2/3 的章節學完（有的課整門學完、有的只學一半）
  const day = String((i % 28) + 1).padStart(2, "0");
  const hour = String((i * 7) % 24).padStart(2, "0");
  await raw.prepare("INSERT OR IGNORE INTO lesson_progress (member_sub, lesson_id, course_id, completed_at) VALUES (?, ?, ?, ?)").bind(sub, l.id, l.course_id, `2026-11-${day}T${hour}:10:00.000Z`).run();
}
for (const c of (await raw.prepare("SELECT id FROM courses ORDER BY id LIMIT 12").all<{ id: string }>()).results) {
  await raw.prepare("INSERT OR IGNORE INTO orders (id, member_sub, status, total_twd, created_at) VALUES (?, ?, 'paid', 0, '2026-11-01')").bind("o-" + c.id, sub).run().catch(() => undefined);
  await raw.prepare("INSERT OR IGNORE INTO enrollments (member_sub, course_id, source_order_id) VALUES (?, ?, ?)").bind(sub, c.id, "o-" + c.id).run().catch(() => undefined);
}
for (const f of ["search", "share", "invite", "voice"]) await raw.prepare("INSERT OR IGNORE INTO feature_uses (member_sub, feature, count) VALUES (?, ?, 7)").bind(sub, f).run().catch(() => undefined);
const { evaluateAchievements } = await import("../src/achievements.ts");
const t = Date.now();
const r = await evaluateAchievements(raw, sub);
const strip = r.list.map((a) => ({ ...a, earnedAt: a.earnedAt ? "x" : null }));
const { writeFileSync } = await import("node:fs");
writeFileSync(process.argv[2]!, JSON.stringify(strip, null, 1));
console.log("徽章", r.list.length, "已取得", r.list.filter((a) => a.earned).length, "有進度", r.list.filter((a) => a.current > 0).length, (Date.now() - t) + "ms");
