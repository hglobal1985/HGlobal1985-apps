/** 示範資料專用（正式站沒有）：系統房間要看的東西（速度、錯誤、排程、排隊的工作、每一款 App、上線過的版本）。 */
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import type { Cron } from "../src/kernel/cron.ts";
import { daysAgo, iso, speedBox } from "../src/shared.ts";

const ago = (min: number) => iso(Date.now() - min * 60_000);
export async function seedOps(env: Env, crons: readonly Cron[]): Promise<void> {
  if ((await rows(env.DB, "SELECT 1 FROM app_checks LIMIT 1")).length) return;
  const speed = [];
  for (let d = 0; d < 14; d++)
    for (const [kind, base] of [["open", 1300], ["play", 620], ["page", 260]] as const) {
      const slow = d === 4 ? 3.4 : 1 + 0.25 * Math.sin(d * 1.7);
      const boxes = new Map<number, number>();
      for (let i = 0; i < 90; i++) {
        const b = speedBox(base * slow * (0.55 + ((i * 37) % 100) / 62));
        boxes.set(b, (boxes.get(b) ?? 0) + 1);
      }
      for (const [b, n] of boxes) speed.push(st(env.EVENTS, "INSERT OR IGNORE INTO speed_days (day, kind, b, n) VALUES (?, ?, ?, ?)", daysAgo(d), kind, b, n));
    }
  await write(env.EVENTS, speed);
  const err = (sig: string, src: string, message: string, n: number, at: string, back = 0, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari Line/14.1") =>
    st(env.DB, "INSERT OR IGNORE INTO errors (day, sig, src, message, sample_json, n, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", daysAgo(back), sig, src, message, JSON.stringify({ who: "partner", version: "dev", ua, stack: "at Demo (demo.js:1:1)" }), n, at, at);
  await write(env.DB, [
    err("d1", "畫面 /find", "這張卡片沒有封面，畫不出來", 4, ago(25)),
    err("d2", "GET /api/v3/centers/…", "資料庫忙線中，請稍後再試", 2, ago(190), 0, ""),
    err("d3", "排程 imports.sync", "YouTube 沒有回答", 7, ago(60 * 26), 1, ""),
    ...crons.map((c, i) => st(env.DB, "INSERT OR IGNORE INTO crons (name, last_run_at, last_ok_at, last_error, note, ms) VALUES (?, ?, ?, ?, ?, ?)", c.name, ago(3), i === 2 ? ago(60 * 30) : ago(c.every.includes("@") ? 200 : 3), i === 2 ? "對方沒有回答" : null, i === 2 ? "" : "做完了", 420)),
    ...[["j1", "wait"], ["j2", "wait"], ["j3", "fail"], ["j4", "fail"]].map(([id, s]) => st(env.DB, "INSERT OR IGNORE INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, note, created_at) VALUES (?, 'notices.push', ?, 'heavy', 'null', ?, ?, 1, ?, ?)", id!, id!, s!, ago(s === "fail" ? 40 : -600), s === "fail" ? "手機的推播服務回了 500" : "", ago(50))),
    ...[["learn", 1, 240, "dev", ""], ["homework", 1, 180, "a41cd90", ""], ["join", 0, 8000, "77ab210", "等太久沒有回答"], ["id", 1, 150, "c0de123", ""], ["roster", 1, 35, "", ""]].map(([app, ok, ms, ver, note]) =>
      st(env.DB, "INSERT OR IGNORE INTO app_checks (app, ok, ms, ver, note, bad, since, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", app!, ok!, ms!, ver!, note!, ok ? 0 : 4, ago(22), ago(2))),
    st(env.DB, "INSERT OR IGNORE INTO releases (id, sha, note, at, live, prev_id, bad) VALUES ('v3', 'c3c3c3c9', '首頁換新的樣子、找課變快', ?, 0, 'v2', '上線後多了 52 次以前沒有的錯誤，例如「這張卡片沒有封面」'), ('v2', 'b2b2b2b9', '聊天可以回覆訊息', ?, 1, 'v1', ''), ('v1', 'a1a1a1a9', '', ?, 0, '', '')", ago(130), ago(60 * 27), ago(60 * 80)),
  ]);
  await env.SHARED.put("learn:preview", JSON.stringify({ id: "p1", sha: "d4d4d4d", branch: "示範", note: "中心頁換新的樣子", at: ago(300) }));
}
