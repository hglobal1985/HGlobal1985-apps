/**
 * 學習成就（徽章）：條件由超級管理員設定，會員的進度即時從學習紀錄計算（不另外存進度），
 * 達成時記錄取得時間並通知本人。
 */
import type { Achievement, AchievementType } from "./contract.ts";
import type { D1Database } from "./d1.ts";
import { learnLessonSql } from "./lesson-kind.ts";

type Def = { id: string; name: string; description: string; icon: string; condition_type: AchievementType; threshold: number; course_id: string | null; feature: string | null; lesson_id: string | null; unit: string | null; series: string | null };

type Q = { sql: string; args: unknown[] };

/** 可以學習的教材（全站同一份判斷 `learnLessonSql`；章節與教材已統一，杜杜龍 2026-12-11）。 */
const LEARN = learnLessonSql("lessons");
const LEARN_L = learnLessonSql("l");
/** 完整學完某門課（有可以學習的教材，且每一份都完成）。 */
const courseDoneQ = (sub: string, courseId: string): Q => ({
  sql: `SELECT CASE WHEN (SELECT COUNT(*) FROM lessons WHERE course_id = ?1 AND ${LEARN}) > 0 AND (SELECT COUNT(*) FROM lesson_progress WHERE member_sub = ?2 AND course_id = ?1 AND lesson_id IN (SELECT id FROM lessons WHERE ${LEARN})) >= (SELECT COUNT(*) FROM lessons WHERE course_id = ?1 AND ${LEARN}) THEN 1 ELSE 0 END AS n`,
  args: [courseId, sub],
});

/**
 * 每種條件要查的那一句（null＝不用查，進度＝0）。series_completed 要先查系列底下有哪些課，另外處理（見 evaluateAchievements）。
 * 全部徽章的查詢合成一次 db.batch 送出（2026-12-08 深度健康檢查：以前每種條件各送一個查詢，78 個同時排隊，
 * Workers 同時只能開 6 條連線，實際分十幾批、要等好幾趟）。
 */
function plan(sub: string, d: Def): Q | null {
  switch (d.condition_type) {
    case "lessons_completed":
      return { sql: `SELECT COUNT(*) AS n FROM lesson_progress WHERE member_sub = ? AND lesson_id IN (SELECT id FROM lessons WHERE ${LEARN})`, args: [sub] };
    case "courses_enrolled":
      return { sql: "SELECT COUNT(DISTINCT course_id) AS n FROM enrollments WHERE member_sub = ?", args: [sub] };
    case "learning_days":
      return { sql: "SELECT COUNT(DISTINCT date(completed_at, '+8 hours')) AS n FROM lesson_progress WHERE member_sub = ?", args: [sub] };
    case "comments_posted":
      return { sql: "SELECT COUNT(*) AS n FROM course_comments WHERE member_sub = ?", args: [sub] };
    case "courses_completed":
      return {
        sql: `SELECT COUNT(*) AS n FROM (SELECT e.course_id FROM enrollments e WHERE e.member_sub = ?1 GROUP BY e.course_id
           HAVING (SELECT COUNT(*) FROM lessons l WHERE l.course_id = e.course_id AND ${LEARN_L}) > 0
              AND (SELECT COUNT(*) FROM lesson_progress p WHERE p.member_sub = ?1 AND p.course_id = e.course_id AND p.lesson_id IN (SELECT id FROM lessons WHERE ${LEARN})) >= (SELECT COUNT(*) FROM lessons l WHERE l.course_id = e.course_id AND ${LEARN_L}))`,
        args: [sub],
      };
    case "course_completed":
      return d.course_id ? courseDoneQ(sub, d.course_id) : null;
    case "feature_used":
      return d.feature ? { sql: "SELECT COALESCE(MAX(count), 0) AS n FROM feature_uses WHERE member_sub = ? AND feature = ?", args: [sub, d.feature] } : null;
    case "lists_created":
      return { sql: "SELECT COUNT(*) AS n FROM my_lists WHERE owner_sub = ?", args: [sub] };
    case "target_lesson":
    case "material_video":
      return d.lesson_id ? { sql: "SELECT COUNT(*) AS n FROM lesson_progress WHERE member_sub = ? AND lesson_id = ?", args: [sub, d.lesson_id] } : null;
    case "series_completed":
      return null; // 兩段式，另外處理
    case "files_downloaded":
      return { sql: "SELECT COUNT(DISTINCT att_id) AS n FROM material_downloads WHERE member_sub = ?", args: [sub] };
    case "list_people":
      return { sql: "SELECT COALESCE(MAX(c), 0) AS n FROM (SELECT COUNT(*) AS c FROM my_list_visitors v JOIN my_lists l ON l.id = v.list_id WHERE l.owner_sub = ? GROUP BY v.list_id)", args: [sub] };
    case "streak_days":
      return { sql: "SELECT COALESCE(MAX(c), 0) AS n FROM (SELECT COUNT(*) AS c FROM (SELECT d, julianday(d) - ROW_NUMBER() OVER (ORDER BY d) AS g FROM (SELECT DISTINCT date(completed_at, '+8 hours') AS d FROM lesson_progress WHERE member_sub = ?)) GROUP BY g)", args: [sub] };
    case "watch_minutes":
      return { sql: `SELECT CAST(COALESCE(SUM(COALESCE(NULLIF(l.duration_minutes, 0), (l.end_seconds - l.start_seconds) / 60.0, 0)), 0) AS INTEGER) AS n FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE p.member_sub = ? AND ${LEARN_L}`, args: [sub] };
    case "centers_subscribed":
      return { sql: "SELECT COUNT(*) AS n FROM center_subscriptions WHERE member_sub = ? AND center_key NOT LIKE 'series:%'", args: [sub] };
    case "subscriptions_total":
      return { sql: "SELECT COUNT(*) AS n FROM center_subscriptions WHERE member_sub = ?", args: [sub] };
    case "series_subscribed":
      return { sql: "SELECT COUNT(*) AS n FROM center_subscriptions WHERE member_sub = ? AND center_key LIKE 'series:%'", args: [sub] };
    case "categories_explored":
      return { sql: "SELECT COUNT(DISTINCT c.category) AS n FROM lesson_progress p JOIN courses c ON c.id = p.course_id WHERE p.member_sub = ? AND c.category <> ''", args: [sub] };
    case "early_lessons":
      return { sql: "SELECT COUNT(*) AS n FROM lesson_progress WHERE member_sub = ? AND CAST(strftime('%H', completed_at, '+8 hours') AS INTEGER) BETWEEN 4 AND 7", args: [sub] };
    case "night_lessons":
      return { sql: "SELECT COUNT(*) AS n FROM lesson_progress WHERE member_sub = ? AND (CAST(strftime('%H', completed_at, '+8 hours') AS INTEGER) >= 22 OR CAST(strftime('%H', completed_at, '+8 hours') AS INTEGER) < 4)", args: [sub] };
    case "weekend_lessons":
      return { sql: "SELECT COUNT(*) AS n FROM lesson_progress WHERE member_sub = ? AND strftime('%w', completed_at, '+8 hours') IN ('0', '6')", args: [sub] };
    case "lessons_in_a_day":
      return { sql: "SELECT COALESCE(MAX(c), 0) AS n FROM (SELECT COUNT(*) AS c FROM lesson_progress WHERE member_sub = ? GROUP BY date(completed_at, '+8 hours'))", args: [sub] };
  }
}

/** 每一種不同的條件各算一次，一次 db.batch 送出（有「系列全部學完」才會多一趟，查系列底下各課是否學完）。回傳：條件鍵 → 目前進度。 */
async function currentValues(db: D1Database, sub: string, uniq: Map<string, Def>, keyOf: (d: Def) => string): Promise<Map<string, number>> {
  const values = new Map<string, number>();
  const simple: { key: string; q: Q }[] = [];
  const series: { key: string; name: string }[] = [];
  for (const d of uniq.values()) {
    if (d.condition_type === "series_completed") {
      if (d.series) series.push({ key: keyOf(d), name: d.series });
      else values.set(keyOf(d), 0);
      continue;
    }
    const q = plan(sub, d);
    if (q) simple.push({ key: keyOf(d), q });
    else values.set(keyOf(d), 0);
  }
  const stmts = [...simple.map((x) => db.prepare(x.q.sql).bind(...x.q.args)), ...series.map((x) => db.prepare("SELECT id FROM courses WHERE series = ? AND status = 'published'").bind(x.name))];
  const res = stmts.length ? await db.batch(stmts) : [];
  simple.forEach((x, i) => values.set(x.key, Number((res[i]!.results[0] as { n: number } | undefined)?.n ?? 0)));
  if (series.length) {
    const ids = series.map((_, j) => (res[simple.length + j]!.results as { id: string }[]).map((r) => r.id));
    const flat = ids.flat();
    const done = flat.length ? await db.batch(flat.map((id) => { const q = courseDoneQ(sub, id); return db.prepare(q.sql).bind(...q.args); })) : [];
    let at = 0;
    series.forEach((x, j) => {
      let sum = 0;
      for (let k = 0; k < ids[j]!.length; k++) sum += Number((done[at++]!.results[0] as { n: number } | undefined)?.n ?? 0);
      values.set(x.key, sum);
    });
  }
  return values;
}

/**
 * 計算這位會員的所有啟用中徽章：達成的寫入取得時間（只寫一次）。
 * 回傳完整清單與這次「新取得」的徽章（呼叫端用來發通知）。
 */
export async function evaluateAchievements(db: D1Database, sub: string): Promise<{ list: Achievement[]; fresh: Achievement[] }> {
  const [defs, mine] = await Promise.all([
    db
      .prepare("SELECT a.id, a.name, a.description, a.icon, a.condition_type, a.threshold, a.course_id, a.feature, a.lesson_id, a.unit, a.series, (SELECT title FROM courses WHERE id = a.course_id) AS course_title, (SELECT title FROM lessons WHERE id = a.lesson_id) AS lesson_title FROM achievements a WHERE a.active = 1 ORDER BY a.sort_order, a.created_at")
      .all<Def & { course_title: string | null; lesson_title: string | null }>(),
    db.prepare("SELECT achievement_id, earned_at FROM member_achievements WHERE member_sub = ?").bind(sub).all<{ achievement_id: string; earned_at: string }>(),
  ]);
  const got = new Map(mine.results.map((r) => [r.achievement_id, r.earned_at]));
  const list: Achievement[] = [];
  const fresh: Achievement[] = [];
  const inserts = [];
  // 同一種條件只算一次（100 枚徽章只有十幾種不同的算法），而且全部合成一次 db.batch 送出（以前一枚一枚排隊查，要等好幾秒；後來改同時送出但仍是幾十個獨立查詢，見 plan 的說明）。
  const keyOf = (d: Def) => `${d.condition_type}|${d.course_id ?? ""}|${d.feature ?? ""}|${d.lesson_id ?? ""}|${d.series ?? ""}`;
  const uniq = new Map<string, Def>();
  for (const d of defs.results) if (!uniq.has(keyOf(d))) uniq.set(keyOf(d), d);
  const values = await currentValues(db, sub, uniq, keyOf);
  for (const d of defs.results) {
    const need = d.condition_type === "course_completed" || d.condition_type === "target_lesson" ? 1 : d.threshold;
    const now = values.get(keyOf(d)) ?? 0;
    let earnedAt = got.get(d.id) ?? null;
    const earned = !!earnedAt || now >= need;
    const a: Achievement = { id: d.id, name: d.name, description: d.description, icon: d.icon, type: d.condition_type, threshold: need, feature: d.feature, unit: d.unit, series: d.series, lessonTitle: d.lesson_title, courseTitle: d.course_title, current: Math.min(now, need), earned, earnedAt };
    if (earned && !earnedAt) {
      earnedAt = new Date().toISOString();
      a.earnedAt = earnedAt;
      inserts.push(db.prepare("INSERT OR IGNORE INTO member_achievements (member_sub, achievement_id, earned_at) VALUES (?, ?, ?)").bind(sub, d.id, earnedAt));
      fresh.push(a);
    }
    list.push(a);
  }
  if (inserts.length) await db.batch(inserts);
  return { list, fresh };
}
