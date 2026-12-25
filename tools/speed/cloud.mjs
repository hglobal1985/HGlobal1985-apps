/**
 * 本機的整站＋雲端的來回時間：真的伺服器程式、真的畫面、示範資料，資料庫和名冊每問一次都故意等一下。
 * 本機的資料庫一瞬間就回答，「一個等一個」的寫法看不出來；上線後每多等一趟就慢一次。給 run.mjs、server.mjs 用。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "../../packages/devkit/src/hooks.mjs";

/** 新加坡的機器問資料庫、KV、名冊各要多久（毫秒，抓保守一點）。 */
export const LAG = { d1: 40, kv: 25, rpc: 15 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** 假的影片網址（示範短片放在自己的主機）。 */
const CLIPS = ["m1", "m2", "m3"];
/** 真的 YouTube 影片：量「分享出來的 YouTube 短影音」。 */
const YT = ["jNQXAC9IVRw", "aqz-KE-bpKQ"];

/** log 給一個陣列，就會記下每一次問了什麼、從什麼時候到什麼時候。 */
export function slowDown(s, lag = LAG, log = null) {
  const lagged = async (what, ms, run) => {
    const from = performance.now();
    await wait(ms);
    const v = await run();
    log?.push({ what, from, to: performance.now() });
    return v;
  };
  const brief = (sql) => sql.replace(/\s+/g, " ").slice(0, 100);
  const statement = (x, sql, name) =>
    new Proxy(x, {
      get(t, k) {
        if (k === "bind") return (...v) => statement(t.bind(...v), sql, name);
        if (k === "sql") return sql;
        return k === "all" || k === "first" || k === "run" ? (...a) => lagged(`${name} ${brief(sql)}`, lag.d1, () => t[k](...a)) : t[k];
      },
    });
  const database = (name, db) =>
    new Proxy(db, {
      get(t, k) {
        if (k === "prepare") return (sql) => statement(t.prepare(sql), sql, name);
        if (k === "batch") return (list) => lagged(`${name} 一趟 ${list.length} 句 ${brief(list[0]?.sql ?? "")}`, lag.d1, () => t.batch(list));
        return t[k];
      },
    });
  const others = (name, o, ms) => new Proxy(o, { get: (t, k) => (typeof t[k] === "function" ? (...a) => lagged(`${name} ${String(k)}`, ms, () => t[k](...a)) : t[k]) });
  for (const k of ["DB", "WATCH", "EVENTS", "CHAT"]) s.env[k] = database(k, s.env[k]);
  s.env.SHARED = others("KV", s.env.SHARED, lag.kv);
  const deps = s.app.o.deps;
  s.app.o.deps = (env) => ({ ...deps(env), roster: others("名冊", s.roster, lag.rpc) });
}
/** 開整站。cold＝每次打開網頁都當成剛開的機器；hello＝打開網頁前先等幾毫秒（第一次連線的來回）。 */
export async function startSite({ port, data, hello = 0, cold = false, lag = LAG, log = null }) {
  const { startDev } = await import("../../apps/learn/dev/start.ts");
  const { Memory } = await import("../../apps/learn/src/kernel/memory.ts");
  const s = await startDev({ port, data });
  s.env.MEDIA_URL_SECRET ??= "speed-test";
  if (!data) await addClips(s);
  const fresh = () => {
    s.env.MEMORY = new Memory();
  };
  fresh();
  if (lag) slowDown(s, lag, log);
  const answer = s.app.fetch.bind(s.app);
  s.app.fetch = async (req, ...rest) => {
    if (/text\/html/.test(req.headers.get("accept") ?? "")) {
      if (cold) fresh();
      await wait(hello);
    }
    return answer(req, ...rest);
  };
  return { ...s, fresh };
}
/** 示範資料加上開場短片和兩支真的 YouTube。 */
async function addClips(s) {
  const { makeMedia } = await import("../../apps/app/stage/demo/make.mjs");
  const { courseRows } = await import("../../apps/learn/dev/seed.ts");
  const folder = makeMedia();
  const put = (key, file, type) => s.env.MEDIA.put(key, new Uint8Array(readFileSync(join(folder, file))), { httpMetadata: { contentType: type } });
  await Promise.all(CLIPS.flatMap((id) => [put(`clip/demo/${id}.mp4`, `${id}.mp4`, "video/mp4"), put(`cover/demo/${id}.webp`, `${id}.webp`, "image/webp")]));
  const db = s.env.DB;
  const targets = db.raw.prepare("SELECT id FROM series ORDER BY pos, id LIMIT ?").all(CLIPS.length);
  const add = db.raw.prepare("INSERT INTO clips (id, kind, target_id, title, file_key, cover_key, seconds, width, height, created_at, updated_at) VALUES (?, 'series', ?, ?, ?, ?, 50, 540, 960, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')");
  targets.forEach((t, i) => add.run(`sp${i}`, t.id, `示範短片 ${i + 1}`, `clip/demo/${CLIPS[i]}.mp4`, `cover/demo/${CLIPS[i]}.webp`));
  await db.batch(courseRows(db, {
    id: "c-speed", no: 91, title: "量速度用的 YouTube", kind: "list", url: "speed", blocks: [{ id: "bk-speed", title: "影片" }],
    lessons: YT.map((id, i) => ({ id: `sy${i + 1}`, block: "bk-speed", title: `YouTube 影片 ${i + 1}`, media: `yt:${id}`, seconds: 19 + i * 600, ratio: 16 / 9, who: [] })),
  }));
  db.raw.exec("UPDATE versions SET n = n + 1");
}
