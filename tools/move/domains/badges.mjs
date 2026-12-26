/** 學習成就：徽章、誰拿到了、用過哪些功能（負責：6 走）。徽章編號不變，拿到的不收回。 */
const KIND = {
  lessons_completed: "lessons", courses_completed: "courses", lessons_in_a_day: "day_lessons", watch_minutes: "minutes", learning_days: "days", streak_days: "streak", early_lessons: "early", night_lessons: "night", weekend_lessons: "weekend",
  courses_enrolled: "joined", categories_explored: "cats", comments_posted: "comments", centers_subscribed: "centers", series_subscribed: "series", subscriptions_total: "follows", feature_used: "feature", files_downloaded: "files",
  lists_created: "lists", list_people: "list_people", material_video: "lesson", target_lesson: "lesson", course_completed: "course", series_completed: "series_done",
};
/** 說明是以前自動寫的句子，裡面的「章節」現在叫「教材」。 */
const say = (s) => String(s ?? "").replaceAll("堂章節", "個教材").replaceAll("章節", "教材").replaceAll("購買", "報名");

export default {
  name: "badges",
  after: ["people", "catalog", "settings"],
  takes: ["learn.achievements", "learn.member_achievements", "learn.feature_uses", "learn.member_prefs"],
  run(m) {
    const { learn } = m.old;
    const closed = [];
    const list = learn.all("SELECT * FROM achievements ORDER BY sort_order, created_at, id").map((r, i) => {
      const kind = KIND[r.condition_type];
      let target = "";
      if (kind === "feature") target = r.feature ?? "";
      else if (kind === "lesson") target = m.maps.playOf(r.lesson_id) ?? "";
      else if (kind === "course") target = m.count("learn", "courses", "id = ?", r.course_id ?? "") ? r.course_id : "";
      else if (kind === "series_done") target = m.maps.seriesId(r.series) ?? "";
      const lost = !kind || (["feature", "lesson", "course", "series_done"].includes(kind) && !target) || target === "broadcast_open";
      if (lost && r.active) closed.push(r.name);
      return { id: r.id, title: r.name, about: say(r.description), icon: r.icon ?? "", kind: kind ?? "lessons", goal: Math.max(1, r.threshold ?? 1), unit: r.unit ?? "", target, level: r.difficulty ?? 1, active: r.active && !lost ? 1 : 0, pos: i, created_at: m.iso(r.created_at) ?? m.now };
    });
    m.put("learn", "badges", list);
    for (const name of closed) m.skip("徽章（搬過去但先關閉）", "", name, "它指定的影片或功能已經沒有了，沒有人拿得到；已經拿到的人照樣留著", "後台「徽章」改成別的條件再打開");
    const known = new Set(list.map((b) => b.id));
    const got = new Map();
    for (const r of learn.all("SELECT * FROM member_achievements ORDER BY earned_at DESC")) {
      const who = m.member(r.member_sub);
      if (who && known.has(r.achievement_id)) got.set(`${who}|${r.achievement_id}`, { member_id: who, badge_id: r.achievement_id, at: m.iso(r.earned_at) ?? m.now });
      else m.skip("拿到的徽章", `${r.member_sub} ${r.achievement_id}`, "", who ? "這一枚徽章已經刪掉了" : "這位會員已經不在（示範帳號或已刪除）");
    }
    for (const r of got.values()) m.put("learn", "member_badges", r);
    // 以前就做到、舊網站沒發的：開站後第一分鐘靜靜補上，不通知（domains/achieve/uses.ts 的 fill）。
    m.put("learn", "jobs", { id: "moved-badges", kind: "achieve.fill", key: "achieve.fill", lane: "fast", payload_json: "{}", status: "wait", run_at: m.now, tries: 0, created_at: m.now });
    const uses = new Map();
    for (const r of learn.rows("feature_uses")) {
      const who = m.member(r.member_sub);
      if (!who || r.feature === "broadcast_open") continue;
      const k = `${who}|${r.feature}`;
      const was = uses.get(k);
      const at = m.iso(r.first_at) ?? m.now;
      uses.set(k, { member_id: who, feature: r.feature, n: (was?.n ?? 0) + (r.count ?? 1), at: was && was.at < at ? was.at : at });
    }
    m.put("learn", "feature_uses", [...uses.values()]);
    m.note("「我的」自己排的快捷（member_prefs 的 me_quick、me_clicks）不搬：這個功能 2026-12-15 已經拿掉");
  },
  check(m) {
    const { learn } = m.old;
    m.same("徽章", m.count("learn", "badges"), learn.count("achievements"));
    const people = learn.all("SELECT DISTINCT member_sub, achievement_id FROM member_achievements").filter((r) => m.member(r.member_sub));
    m.same("拿到的徽章", m.count("learn", "member_badges"), new Set(people.map((r) => `${m.member(r.member_sub)}|${r.achievement_id}`)).size);
  },
};
