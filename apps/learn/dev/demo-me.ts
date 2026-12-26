/** 示範資料專用（正式站沒有）：「我的」、首頁要看的個人紀錄——看到一半、看完的影片、按過的讚、誰訂閱我。 */
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { addDays, iso, twDay } from "../src/shared.ts";

/** [播放編號, 課程, 看到幾成, 停在第幾秒]；100＝看完。最近看的在前面。 */
const SAW: [string, string, number, number][] = [
  ["l-n2", "c-night", 62, 900], ["l-new1", "c-new", 35, 210], ["l-g1", "c-good", 18, 43], ["l-h1", "c-hg", 74, 590], ["l-b1", "c-brand", 8, 33],
  ["l-n1", "c-night", 100, 0], ["l-n3", "c-night", 100, 0], ["l-new2", "c-new", 100, 0], ["l-s1", "c-short", 100, 0], ["l-s2", "c-short", 100, 0],
];
export async function seedMe(env: Env): Promise<void> {
  if ((await rows(env.WATCH, "SELECT 1 FROM watch LIMIT 1")).length) return;
  const today = twDay();
  const ago = (hours: number) => iso(Date.now() - hours * 3600_000);
  for (const who of ["partner", "super", "newbie"]) {
    await write(env.WATCH, [
      ...SAW.map(([play, course, pct, pos], i) =>
        st(env.WATCH, "INSERT INTO watch (member_id, play_id, lesson_id, course_id, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", who, play, play, course, pct, pos, pct * 9, pct === 100 ? ago(i * 9 + 1) : null, ago(i * 9 + 3), ago(i * 9 + 1)),
      ),
      ...[0, 1, 2, 3, 5, 6].map((d) => st(env.WATCH, "INSERT OR REPLACE INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES (?, ?, 'u1', ?, 1)", addDays(today, -d), who, 600 + d * 240)),
      st(env.WATCH, "INSERT OR REPLACE INTO learn_totals (member_id, seconds, lessons, days, streak, best_streak, last_day) VALUES (?, 310000, 24, 41, 4, 12, ?)", who, today),
    ]);
  }
  await write(env.DB, [
    ...["l-n1", "l-g1", "l-s1", "l-new1"].map((id, i) => st(env.DB, "INSERT OR IGNORE INTO likes (kind, target_id, member_id, at) VALUES ('play', ?, 'partner', ?)", id, ago(i * 20))),
    ...["newbie", "super", "president", "sound"].map((id, i) => st(env.DB, "INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES (?, 'channel', 'partner', ?)", id, ago(i * 30))),
    // 陪伴夥伴：小夥伴同意讓上手看、上手的上手正在問他，也送過花。
    st(env.DB, "INSERT OR IGNORE INTO companions (member_id, mate_id, state, at) VALUES ('newbie', 'partner', 'ok', ?1), ('partner', 'president', 'ask', ?1)", ago(3)),
    st(env.DB, "INSERT OR IGNORE INTO flowers (to_id, from_id, n, day) VALUES ('partner', 'president', 3, ?1), ('newbie', 'partner', 2, ?1)", addDays(today, -2)),
  ]);
}
