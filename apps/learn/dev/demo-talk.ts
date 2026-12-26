/** 示範資料專用（正式站沒有）：後台「溝通」要看的東西——手機通知和寄信的紀錄、每月學習報告、LINE 綁定、雲端檔案誰用了多少。 */
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { iso, twDay } from "../src/shared.ts";

const HOUR = 3_600_000;
const ago = (hours: number) => iso(Date.now() - hours * HOUR);
const VENDORS = [["apple", "https://web.push.apple.com/"], ["google", "https://fcm.googleapis.com/fcm/send/"], ["windows", "https://wns2-by3p.notify.windows.com/w/"]] as const;
const WHO = ["super", "secretary", "president", "reviewer", "sound", "founder", "partner", "partner2", "newbie", "consumer"];

async function notices(env: Env): Promise<void> {
  const devices = WHO.flatMap((m, i) => VENDORS.filter((_, v) => v === i % 3 || (v === 0 && i % 4 === 0)).map(([vendor, host]) => ({ m, vendor, host, id: `dev-${m}-${vendor}` })));
  await write(env.DB, devices.map((d, i) => st(env.DB, "INSERT OR IGNORE INTO push_devices (endpoint, id, member_id, p256dh, auth, ua, ok_at, seen_at, created_at) VALUES (?, ?, ?, 'x', 'x', '示範手機', ?, ?, ?)", `${d.host}demo-${d.id}`, d.id, d.m, ago(i + 1), ago(i + 1), ago(900))));
  const log = [];
  for (let day = 0; day < 7; day++)
    for (let i = 0; i < 26 - day * 2; i++) {
      const d = devices[(i * 7 + day) % devices.length]!;
      const bad = (i + day) % 13 === 5;
      log.push(st(env.EVENTS, "INSERT INTO push_log (at, member_id, kind, device, vendor, result, status, ms) VALUES (?, ?, 'notice', ?, ?, ?, ?, 180)", ago(day * 24 + 2 + i / 4), d.m, d.id, d.vendor, bad ? "fail" : "ok", bad ? 500 : 201));
    }
  log.push(...(["notice", "digest", "monthly"] as const).map((kind, i) => st(env.EVENTS, "INSERT INTO mail_log (at, member_id, kind, result, n) VALUES (?, 'partner', ?, 'ok', ?)", ago(20 + i), kind, [6, 14, 9][i]!)));
  log.push(st(env.EVENTS, "INSERT INTO mail_log (at, member_id, kind, result, n) VALUES (?, 'newbie', 'monthly', 'fail', 1)", ago(30)));
  await write(env.EVENTS, log);
  const months = [1, 2, 3].map((n) => twDay(Date.now() - n * 30 * 24 * HOUR).slice(0, 7));
  await write(env.DB, months.flatMap((month, k) => WHO.map((m, i) => {
    const state = i === 8 ? "skip" : i === 9 && k ? "fail" : "sent";
    return st(env.DB, "INSERT OR IGNORE INTO monthly_reports (month, member_id, state, next_at, sent_at, back_at) VALUES (?, ?, ?, ?, ?, ?)", month, m, state, ago(700 * (k + 1)), state === "sent" ? ago(700 * (k + 1)) : null, state === "sent" && i % 3 ? ago(700 * (k + 1) - 5) : null);
  })));
}

const NAMES: Record<string, string[]> = { image: ["活動合照", "會場布置", "白板筆記", "商品擺設"], video: ["晨會分享", "訪問練習", "示範影片"], pdf: ["十二月課表", "活動簡章"], ppt: ["產品說明簡報"], youtube: ["公開演講", "營養小教室"] };
async function cloud(env: Env): Promise<void> {
  const MB = 1024 ** 2;
  // 誰、幾個、平均多大（MB）：有人快滿、有人不限、有人被個別指定、有人獎銜還沒到。
  const plan: [string, number, number][] = [["super", 26, 38], ["founder", 40, 160], ["partner", 34, 210], ["partner2", 18, 52], ["president", 12, 420], ["newbie", 9, 55], ["reviewer", 6, 9], ["consumer", 2, 3]];
  const list = plan.flatMap(([owner, n, mb]) => Array.from({ length: n }, (_, i) => {
    const kind = i % 9 === 8 ? "youtube" : i % 7 === 5 ? "pdf" : i % 7 === 6 ? "ppt" : i % 3 === 2 ? "video" : "image";
    const names = NAMES[kind]!;
    const link = kind === "youtube";
    const at = ago(3 + i * 19 + owner.length);
    return st(
      env.DB, "INSERT OR IGNORE INTO locker_files (id, owner_id, kind, name, file_key, same, url, mime, bytes, seconds, level, source, code, by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      `demo-${owner}-${i}`, owner, kind, `示範${names[i % names.length]} ${i + 1}`, link ? null : `locker/demo/${owner}-${i}`, `demo-${owner}-${i}`, link ? `https://www.youtube.com/watch?v=demoVideo${String(i % 20).padStart(2, "0")}` : null,
      kind === "image" ? "image/avif" : kind === "video" ? "video/mp4" : "", link ? 0 : Math.round(mb * MB * (kind === "video" ? 2.4 : kind === "image" ? 0.3 : 0.8)), kind === "video" ? 90 + i * 7 : 0,
      owner === "founder" ? "platinum" : i % 5 === 4 ? "private" : "public", i % 2 ? "line" : "upload", `demo-${owner}-${i}`, owner, at, at,
    );
  }));
  await write(env.DB, list);
  await write(env.DB, [
    st(env.DB, "INSERT OR IGNORE INTO lockers (member_id, quota_gb, quota_note, created_at) VALUES ('president', 50, '負責拍活動的影片', ?)", ago(2000)),
    st(env.DB, "INSERT OR IGNORE INTO lockers (member_id, quota_gb, quota_note, created_at) VALUES ('super', 0, '', ?)", ago(2000)),
    ...["super", "founder", "partner2", "president", "newbie"].map((m, i) => st(env.DB, "INSERT OR IGNORE INTO line_binds (line_id, member_id, created_at) VALUES (?, ?, ?)", `U${String(i).repeat(6)}${"0123456789abcdef".repeat(2).slice(0, 26)}`, m, ago(300 * (i + 1)))),
    // 綁定頁：/line/bind?c=demonewline（還沒綁）、demootherline（綁在別人）、demolockline（綁在寰宇創辦人）
    ...([["demonewline", "'Udemonew'"], ["demootherline", "'Udemo1'"], ["demolockline", "(SELECT line_id FROM line_binds WHERE member_id = 'founder' LIMIT 1)"]] as const).map(([code, line]) => st(env.DB, `INSERT OR IGNORE INTO line_codes (code, line_id, name, created_at) VALUES (?, ${line}, '小林', ?)`, code, ago(1))),
    ...["fail", "hold", "done", "done", "wait"].map((state, i) => st(env.DB, "INSERT OR IGNORE INTO line_inbox (message_id, line_id, kind, name, state, note, sent_at, created_at, updated_at) VALUES (?, 'Udemo1', 'file', '示範檔案', ?, ?, ?, ?, ?)", `demo-in-${i}`, state, state === "fail" ? "檔案太大" : "", ago(i + 1), ago(i + 1), ago(i + 1))),
  ]);
}
export async function seedTalk(env: Env): Promise<void> {
  if ((await rows(env.DB, "SELECT 1 FROM push_devices WHERE id LIKE 'dev-%' LIMIT 1")).length) return;
  await notices(env);
  await cloud(env);
}
