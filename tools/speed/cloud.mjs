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
/**
 * 真的 YouTube 影片（布蘭德基金會公開授權的短片）：示範資料的影片編號是假的，播不出來就量不到。
 * 只用開頭 50 秒：雲端的測試電腦從中間開始播，YouTube 不給資料（真的手機沒有這個問題）。
 */
const YT = ["aqz-KE-bpKQ", "eRsGyueVLvQ", "YE7VzlLtp-4", "R6MlUcmOul8", "TLkA0RELQ1g", "WhWc3b3KhnY", "Y-rmzh0PI3c", "mN0zPOpADL4", "SkVqJ1SGeL0", "_cMxraX_5RE"];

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
export async function startSite({ port, data, dist, hello = 0, cold = false, lag = LAG, log = null }) {
  const { startDev } = await import("../../apps/learn/dev/start.ts");
  const { Memory } = await import("../../apps/learn/src/kernel/memory.ts");
  const s = await startDev({ port, data, ...(dist ? { dist } : {}) });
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
/** 示範資料加上開場短片；YouTube 換成真的影片，不夠換的先當作失效（不會出現在短影音）。 */
async function addClips(s) {
  const { makeMedia } = await import("../../apps/app/stage/demo/make.mjs");
  const folder = makeMedia();
  const put = (key, file, type) => s.env.MEDIA.put(key, new Uint8Array(readFileSync(join(folder, file))), { httpMetadata: { contentType: type } });
  await Promise.all(CLIPS.flatMap((id) => [put(`clip/demo/${id}.mp4`, `${id}.mp4`, "video/mp4"), put(`cover/demo/${id}.webp`, `${id}.webp`, "image/webp")]));
  const db = s.env.DB.raw;
  const targets = db.prepare("SELECT id FROM series ORDER BY pos, id LIMIT ?").all(CLIPS.length);
  const add = db.prepare("INSERT INTO clips (id, kind, target_id, title, file_key, cover_key, seconds, width, height, created_at, updated_at) VALUES (?, 'series', ?, ?, ?, ?, 50, 540, 960, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')");
  // 每張大卡放好幾支（上線時是 5 支）：訪客只看得到一張大卡，前三支也都是自己的短片。
  targets.forEach((t, i) =>
    CLIPS.forEach((_, j) => {
      const file = CLIPS[(i + j) % CLIPS.length];
      add.run(`sp${i}${j}`, t.id, `示範短片 ${i + 1}-${j + 1}`, `clip/demo/${file}.mp4`, `cover/demo/${file}.webp`);
    }),
  );
  db.exec("UPDATE media SET dead_at = '2026-12-01T00:00:00.000Z' WHERE type = 'youtube'");
  // 量分享網址用的「成功之夜 2026」排最前面，一定分得到真的影片。
  const first = db.prepare("SELECT m.id FROM media m LEFT JOIN lessons l ON l.media_id = m.id WHERE m.type = 'youtube' GROUP BY m.id ORDER BY MAX(l.course_id = 'c-night') DESC, m.id LIMIT ?").all(YT.length);
  first.forEach(({ id }, i) => {
    db.prepare("UPDATE media SET ref = ?, seconds = 50, dead_at = NULL WHERE id = ?").run(YT[i], id);
    db.prepare("UPDATE lessons SET start_sec = NULL, end_sec = NULL WHERE media_id = ?").run(id);
  });
  db.exec("UPDATE versions SET n = n + 1");
}
