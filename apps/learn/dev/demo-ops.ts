/** 示範資料專用（正式站沒有）：系統房間要看的東西（速度、錯誤、排程、排隊的工作、每一款 App、上線過的版本）。 */
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import type { Cron } from "../src/kernel/cron.ts";
import { cloudDay, daysAgo, iso, speedBox, twDay } from "../src/shared.ts";

const ago = (min: number) => iso(Date.now() - min * 60_000);
/** 儲存空間：四十幾天的大小，最新那一天分好類。 */
async function seedFiles(env: Env): Promise<void> {
  const MB = 1024 ** 2;
  const courses = await rows<{ id: string; title: string; unit_id: string | null }>(env.DB, "SELECT c.id, c.title, h.unit_id FROM courses c LEFT JOIN course_hosts h ON h.course_id = c.id AND h.pos = 0 WHERE c.status = 'published' LIMIT 40");
  const units = [...new Set(courses.flatMap((c) => c.unit_id ?? []))];
  const role = (n: number, files: number, types: Record<string, number>) => ({ n: [n * MB, files], types: Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v * MB])) });
  const roles = {
    voice: role(6780, 194, { sound: 6780 }), cloud: role(4164, 545, { video: 2395, file: 1729, photo: 40 }), material: role(1725, 151, { file: 1380, photo: 345 }), sound: role(620, 38, { sound: 620 }),
    pic: role(410, 2214, { photo: 352, video: 58 }), backup: role(260, 1430, { file: 260 }), small: role(188, 9120, { photo: 188 }), clip: role(96, 14, { video: 82, sound: 14 }), trash: role(74, 61, { photo: 40, file: 34 }), none: role(31, 12, { file: 31 }), fresh: role(6, 5, { photo: 6 }),
  };
  const all = Object.values(roles).reduce((a, r) => a + r.n[0]!, 0);
  const owners = Object.fromEntries([...units.map((u, i) => [`u:${u}`, [Math.round((900 * MB) / (i + 1)), Math.round(320 / (i + 1))]]), ["hq", [560 * MB, 410]], ["member", [4164 * MB, 545]], ["auto", [7228 * MB, 10744]]]);
  const big = [
    ...courses.slice(0, 5).map((c, i) => ({ role: "material", name: `${c.title} 簡報.pptx`, bytes: Math.round((212 * MB) / (i + 1)), type: "file", owner: c.unit_id ? `u:${c.unit_id}` : "hq", course: c.id })),
    ...["partner", "founder", "consumer"].map((m, i) => ({ role: "cloud", name: "", bytes: Math.round((640 * MB) / (i + 1)), type: "video", owner: "member", member: m })),
  ];
  const days = Array.from({ length: 45 }, (_, i) => 44 - i).map((back) => [daysAgo(back), Math.round(all - back * 62 * MB - (back > 20 ? 700 * MB : 0) + ((back * 37) % 11) * 9 * MB)] as const);
  await write(env.EVENTS, days.map(([day, bytes], i) => st(env.EVENTS, "INSERT OR IGNORE INTO file_days (day, at, bytes, files, info_json) VALUES (?, ?, ?, ?, ?)", day, i === 44 ? ago(60 * 7) : `${day}T19:46:00.000Z`, i === 44 ? all : bytes, 13_784, i === 44 ? JSON.stringify({ roles, owners, big }) : "{}")));
}
export async function seedOps(env: Env, crons: readonly Cron[]): Promise<void> {
  if ((await rows(env.DB, "SELECT 1 FROM app_checks LIMIT 1")).length) return;
  const speed = [];
  for (let d = 0; d < 14; d++)
    for (const [kind, base] of [["first", 820], ["again", 310], ["open", 1240], ["page", 260], ["play", 940], ["yt", 1500], ["back", 180]] as const) {
      const slow = d === 4 ? 3.4 : 1 + 0.25 * Math.sin(d * 1.7);
      const boxes = new Map<number, number>();
      for (let i = 0; i < 90; i++) {
        const b = speedBox(base * slow * (0.55 + ((i * 37) % 100) / 62));
        boxes.set(b, (boxes.get(b) ?? 0) + 1);
      }
      for (const [b, n] of boxes) speed.push(st(env.EVENTS, "INSERT OR IGNORE INTO speed_days (day, kind, b, n) VALUES (?, ?, ?, ?)", daysAgo(d), kind, b, n));
    }
  for (const [kind, list] of [["offline", [2, 0, 5, 3, 1, 0, 9, 2, 1, 4]], ["saved", [0, 1, 0, 0, 3, 0, 0, 1]]] as const) list.forEach((n, d) => n && speed.push(st(env.EVENTS, "INSERT OR IGNORE INTO speed_days (day, kind, b, n) VALUES (?, ?, 0, ?)", daysAgo(d), kind, n)));
  await write(env.EVENTS, speed);
  await write(env.DB, [st(env.DB, "UPDATE media SET dead_at = ?, dead_why = 'YouTube 找不到這支影片（可能已刪除或設為私人）' WHERE id = 'yt:demoVideo23'", ago(200))]);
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
  const cost = [];
  for (let d = 0; d <= 13; d++) {
    const nth = 13 - d;
    const day = cloudDay(START + nth * 86_400_000);
    cost.push(st(env.DB, "INSERT OR IGNORE INTO cloud_days (day, item, used, usd, now) VALUES (?, 'd1Read', ?, ?, NULL), (?, 'r2Size', ?, ?, ?), (?, 'mux', ?, 0, NULL)", day, nth * 20, [0, 0, 0, 0, 0, 0.1, 0.22, 0.6, 0.64, 0.7, 0.78, 0.8, 0.86, 0.9][nth]!, day, nth * 0.4, nth * 0.004, 12.66 + nth * 0.05, day, nth * 900));
  }
  await seedFiles(env);
  await write(env.DB, [...cost, st(env.DB, "INSERT OR IGNORE INTO ai_spend (month, micro_usd) VALUES (?, 3200000)", cloudDay(Date.now()).slice(0, 7)), st(env.DB, "INSERT OR IGNORE INTO thumb_use (month, kind, n) VALUES (?, 'cover', 1240)", cloudDay(Date.now()).slice(0, 7))]);
  // 今天大家用了幾次 AI、單獨給了誰。
  const uses = (["partner", "partner2", "newbie", "reviewer", "sound"] as const).flatMap((m, i) => [st(env.DB, "INSERT OR IGNORE INTO ai_uses (day, member_id, kind, n) VALUES (?, ?, 'askCourse', ?)", twDay(Date.now()), m, i + 1), st(env.DB, "INSERT OR IGNORE INTO ai_uses (day, member_id, kind, n) VALUES (?, ?, 'transcribe', ?)", twDay(Date.now()), m, 12.5 * i)]);
  await write(env.DB, [...uses, st(env.DB, "INSERT OR IGNORE INTO ai_extras (member_id, kind, n, note, by_id, updated_at) VALUES ('partner', 'askCourse', 10, '在整理第一場活動的稿子', 'super', ?1), ('president', 'transcribe', -1, '', 'super', ?1)", iso(Date.now()))]);
  await seedLog(env);
  await env.SHARED.put("learn:preview", JSON.stringify({ id: "p1", sha: "d4d4d4d", branch: "示範", note: "中心頁換新的樣子", at: ago(300) }));
}
/** 操作紀錄：最近三天，有人改的，也有系統自己做的。 */
async function seedLog(env: Env): Promise<void> {
  const ids = (await rows<{ id: string }>(env.DB, "SELECT id FROM courses WHERE trashed_at IS NULL ORDER BY pos LIMIT 4")).map((r) => r.id);
  const list: [min: number, by: string, action: string, kind: string, target: string, detail: string][] = [
    [60 * 52, "secretary", "course.create", "course", ids[2]!, "新增 3 段教材"], [60 * 50, "", "course.erase", "course", "gone", "很久以前的測試課"], [60 * 49, "super", "editor.set", "member", "sound", "給示範中心的小編權限：新增、編輯別人的"],
    [60 * 27, "secretary", "center.schedule", "center", "u1", "2027-01"], [60 * 26, "", "release.back", "release", "v2", "自動換回上一版：上線後多了 52 次以前沒有的錯誤"], [60 * 25, "super", "setting", "setting", "audience", "會員消費者多看得到「公益」"],
    [60 * 5, "reviewer", "series.settings", "series", "", "「週一線上課」改了封面、主辦單位"], [60 * 4, "super", "setting", "setting", "quotes", "加了一句"], [190, "", "backup.restore", "backup", "2026-12-20", "補回 3 筆"],
    [95, "secretary", "course.update", "course", ids[1]!, "標題；時間；換了 2 段教材的順序"], [40, "super", "course.trash", "course", ids[3]!, ""], [12, "secretary", "photo.add", "center", "u1", "活動照片 12 張"],
  ];
  await write(env.DB, list.map(([min, by, action, kind, target, detail]) => st(env.DB, "INSERT INTO audit (at, by_id, action, kind, target_id, detail) VALUES (?, ?, ?, ?, ?, ?)", ago(min), by, action, kind, target, detail)));
}
/** 假的用量保全：數字是編的，有一款自動暫停了，可以試「恢復」。 */
const START = Math.floor(Date.now() / 86_400_000) * 86_400_000 - 13 * 86_400_000;
/** 影片的關鍵字（後台「影片的關鍵字」）：有看過的、還沒看過的、很像的、不要的。 */
export async function seedWords(env: Env): Promise<void> {
  if ((await rows(env.DB, "SELECT 1 FROM words LIMIT 1")).length) return;
  const play = new Map((await rows<{ id: string; play_id: string }>(env.DB, "SELECT id, play_id FROM lessons")).map((r) => [r.id, r.play_id]));
  const list: [string, string[], string?][] = [["l-g1", ["公益", "閱讀"], "我們一起把書送到偏鄉，讓孩子愛上看書。"], ["l-b1", ["蛋白素", "營養補充"], "早餐補充蛋白質，一整天都有精神。"], ["l-new1", ["新人入門"]], ["l-rank1", ["領導力"]], ...[1, 2, 3, 4].map((n): [string, string[]] => [`l-s${n}`, n % 2 ? ["營養", "健康"] : ["夢想", "領導力"]])];
  const at = iso(Date.now());
  await write(env.DB, [
    ...list.flatMap(([id, ks, quote]) => (play.has(id) ? [...ks.map((k, i) => st(env.DB, "INSERT OR IGNORE INTO play_words (play_id, word, src, pos, quote, sec, at) VALUES (?, ?, 'ai', ?, ?, ?, ?)", play.get(id)!, k, i, i ? "" : (quote ?? ""), quote && !i ? 75 : null, at)), st(env.DB, "INSERT OR IGNORE INTO play_word_state (play_id, basis, at) VALUES (?, ?, ?)", play.get(id)!, quote ? "tr" : "title", at)] : [])),
    ...[...new Set(list.flatMap((x) => x[1])), "直播"].map((k) => st(env.DB, "INSERT OR IGNORE INTO words (word, state, at) VALUES (?, ?, ?)", k, k === "公益" ? "on" : k === "直播" ? "off" : "new", at)),
  ]);
}
export function demoGuard(): NonNullable<Env["GUARD_ADMIN"]> {
  let day = 12;
  let paused: { at: number; reason: string } | null = { at: Date.now() - 25 * 60_000, reason: "資料庫讀取用得太快，照這個速度一天會多花 12 美元" };
  const x = (id: string, name: string, unit: string, used: number, included: number, more: object = {}) => ({ id, name, unit, used, included, share: used / included, extra_usd: 0, period: "這期", now: null, unknown: false, ...more });
  return {
    overview: async () => ({
      ready: true, problem: "", checked_at: Date.now() - 120_000, ok_at: Date.now() - 120_000, cycle_day: day, cycle_start: START, cycle_end: START + 31 * 86_400_000,
      account_name: "示範帳號", notify_email: "owner@example.com", plan_usd: 5, extra_usd: 0.95,
      items: [
        x("d1Read", "資料庫讀取", "億列", 259, 250, { extra_usd: 0.9 }), x("r2Size", "檔案空間", "GB", 5.8, 10, { extra_usd: 0.05, now: 13.31 }), x("ai", "AI 運算", "點", 8420, 10_000, { period: "今天" }),
        x("requests", "網站請求", "萬次", 212, 1000), x("cpu", "網站運算", "分鐘", 96, 500), x("d1Write", "資料庫寫入", "萬列", 410, 5000), x("d1Size", "資料庫空間", "GB", 0.21, 5, { now: 0.46 }), x("queue", "背景工作排隊", "萬次", 1.2, 100),
        x("email", "寄出的信", "封", 380, 3000), x("browser", "雲端瀏覽器", "小時", 1.4, 10), x("kvRead", "設定區讀取", "萬次", 0.003, 1000), x("build", "自動部署時間", "分鐘", 0, 6000, { unknown: true }),
      ],
      apps: [{ id: "learn", name: "行動大學", connected: true, paused }],
    }),
    resume: async () => ((paused = null), true),
    setCycleDay: async (n) => void (day = n),
    saveKey: async ({ key }) => (key.length < 30 ? "這不像是 Cloudflare 的金鑰，請重新複製一次（只要金鑰本身，不要有空白或其他文字）" : ""),
  };
}
