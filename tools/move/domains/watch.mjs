/** 看課：進度、學習時數、讚、留言、訂閱、點閱、字幕樣式。 */
import { SETTINGS } from "../../../packages/shared/src/settings/index.ts";
import { addDays } from "../../../packages/shared/src/time.ts";
import { firstCells } from "../../../packages/shared/src/watch/cells.ts";

/** 訪客在新舊兩邊都記成「guest:代號」。 */
const guest = (sub) => /^guest:[\w-]{4,64}$/.test(sub ?? "");
/** 一個人學習過的每一天 → 到最後一天為止連續幾天、最長連續幾天。 */
function runs(days) {
  const list = [...days].sort();
  let [now, best] = [0, 0];
  list.forEach((d, i) => {
    now = i && addDays(list[i - 1], 1) === d ? now + 1 : 1;
    best = Math.max(best, now);
  });
  return { streak: now, best_streak: best, last_day: list.at(-1) ?? "" };
}

export default {
  name: "watch",
  after: ["catalog", "people", "settings", "id"],
  takes: ["lesson_likes", "lesson_guest_likes", "lesson_watch", "lesson_progress", "learning_started", "course_opens", "course_comments", "comment_likes", "comment_reports", "comment_blocks", "channel_subs", "brand_subs", "center_subscriptions", "page_views", "member_prefs"].map((t) => `learn.${t}`),
  skips: {
    "learn.series_views": "更早以前的點閱：哪個人哪一天看過哪個系列；現在的點閱數已經含在內",
    "learn.center_views": "更早以前的點閱：哪個人哪一天看過哪個中心；現在的點閱數已經含在內",
  },
  skipSettings: { "ui_config.app.watchReportSec": "多久回報一次進度，改成固定每 60 秒一次（畫面離開、暫停時馬上補送）" },
  run(m) {
    const { playOf, courseOf, courseIds, seriesId } = m.maps;
    const { learn } = m.old;
    const counts = new Map();
    /** 加起來的數字：讚、留言、點閱都在同一張表。 */
    const plus = (kind, target_id, key, n) => {
      const x = counts.get(`${kind}|${target_id}`) ?? { kind, target_id, likes: 0, guest_likes: 0, comments: 0, shares: 0, views: 0 };
      x[key] += n;
      counts.set(`${kind}|${target_id}`, x);
    };
    likes(m, plus);
    comments(m, plus);
    follows(m);

    // ── 點閱：教材記在影片上（同一支影片放在好幾門課，加在一起）；中心以前有幾種寫法，加成同一個 ──
    const centers = m.now_all("roster", "SELECT id, name FROM units WHERE kind IN ('center', 'hq')");
    const number = (s) => /\d{3}$/.exec(s)?.[0];
    const short = (s) => m.norm(s.replace(/\s*\d{3}$/, ""));
    const center = (name) => m.unit(name) ?? centers.find((u) => (number(name) ? number(u.name) === number(name) : short(u.name) === short(name)))?.id ?? null;
    const find = { lesson: ["play", playOf], course: ["course", (id) => (courseIds.has(id) ? id : null)], series: ["series", seriesId], center: ["center", center] };
    m.maps.viewsLost = 0;
    for (const r of learn.rows("page_views")) {
      const [kind, get] = find[r.kind] ?? [];
      const id = get?.(r.key);
      if (id) plus(kind, id, "views", r.total);
      else (m.maps.viewsLost += r.total), m.skip("點閱數", r.key, r.key, `這個${{ lesson: "教材", course: "課程", series: "系列", center: "中心" }[r.kind] ?? "項目"}已經不在了`);
    }
    m.put("learn", "counts", [...counts.values()]);

    progress(m, new Map([...courseOf]));
    states(m);

    m.put("learn", "cc_styles", learn.rows("member_prefs").flatMap((r) => (r.cc_style && m.member(r.member_sub) ? [{ member_id: m.member(r.member_sub), style_json: r.cc_style, updated_at: m.iso(r.updated_at) ?? m.now }] : [])));

    // ── 設定：看到幾成算開始學、算看完；卡片上的標記 ──
    const rule = { ...SETTINGS.learn.def, startPct: m.setting("ui_config.app.learnStartPct", 1), donePct: m.setting("ui_config.app.learnDonePct", 95) };
    if (JSON.stringify(rule) !== JSON.stringify(SETTINGS.learn.def)) m.putSetting("learn", SETTINGS.learn.clean(rule));
    const old = m.setting("ui_config.ribbons", {});
    const tag = (k) => ({ on: old[k]?.enabled, text: old[k]?.label });
    const tags = SETTINGS.ribbons.clean({ done: tag("completed"), soon: tag("countdown"), now: tag("in_progress"), over: tag("ended") });
    if (JSON.stringify(tags) !== JSON.stringify(SETTINGS.ribbons.def)) m.putSetting("ribbons", tags);
  },
  check(m) {
    const { learn } = m.old;
    const sum = (sql, db = "learn") => m.now_all(db, sql)[0].n ?? 0;
    m.same("教材、課程、系列、中心的點閱", sum("SELECT SUM(views) n FROM counts WHERE kind IN ('play', 'course', 'series', 'center')") + m.maps.viewsLost, learn.one("SELECT SUM(total) n FROM page_views").n);
    m.same("讚的數字和名單", sum("SELECT SUM(likes) n FROM counts WHERE kind IN ('play', 'comment')"), sum("SELECT COUNT(*) n FROM likes WHERE kind IN ('play', 'comment')"));
    m.same("看得到的留言和留言數", sum("SELECT SUM(comments) n FROM counts WHERE kind IN ('play', 'course', 'file')"), sum("SELECT COUNT(*) n FROM comments WHERE status = 'ok'"));
    m.same("學習總時數和每天加起來", sum("SELECT SUM(seconds) n FROM learn_totals", "watch"), sum("SELECT SUM(seconds) n FROM watch_days", "watch"));
    m.same("看完幾支和每天加起來", sum("SELECT SUM(lessons) n FROM learn_totals", "watch"), sum("SELECT COUNT(*) n FROM watch WHERE done_at IS NOT NULL", "watch"));
    // 每一筆進度都要說得出去了哪裡：搬了、併進同一支影片，或列在沒有搬的清單。
    m.same("看課進度", m.count("watch", "watch") + m.maps.watchOther, m.maps.watchAll);
  },
};

/** 讚：同一支影片在好幾門課都按過，只算一個，留最早那次。 */
function likes(m, plus) {
  const { learn } = m.old;
  const mine = new Map();
  for (const r of learn.rows("lesson_likes").sort((a, b) => (a.created_at < b.created_at ? -1 : 1))) {
    const [who, play] = [m.member(r.member_sub), m.maps.playOf(r.lesson_id)];
    if (!who || !play) m.skip("教材的讚", r.lesson_id, r.lesson_id, play ? "按讚的人已經不是會員" : "教材已經刪除");
    else if (!mine.has(`${play}|${who}`)) mine.set(`${play}|${who}`, { kind: "play", target_id: play, member_id: who, at: m.iso(r.created_at) ?? m.now });
  }
  for (const x of mine.values()) plus("play", x.target_id, "likes", 1);
  m.put("learn", "likes", [...mine.values()]);
  for (const r of learn.rows("lesson_guest_likes")) {
    const play = m.maps.playOf(r.lesson_id);
    if (play && r.n > 0) plus("play", play, "guest_likes", r.n);
  }
}

/** 留言：寫在教材上的跟著那支影片，寫在整門課的跟著課程。回覆跟著原本那一則。 */
function comments(m, plus) {
  const { learn } = m.old;
  const who = (sub) => (guest(sub) ? sub : m.member(sub));
  const kept = new Map();
  const old = learn.rows("course_comments").sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  for (const r of old) {
    const [member_id, course, up] = [who(r.member_sub), m.maps.courseIds.has(r.course_id) ? r.course_id : null, r.parent_id ? kept.get(r.parent_id) : null];
    if (!member_id || !course || (r.parent_id && !up)) {
      m.skip("留言", r.id, r.body, !member_id ? "留言的人已經不是會員" : !course ? "這門課已經刪除" : "原本的留言已經不在");
      continue;
    }
    const play = r.lesson_id ? m.maps.playOf(r.lesson_id) : null;
    const spot = up ? { kind: up.kind, target_id: up.target_id, lesson_id: up.lesson_id } : play ? { kind: "play", target_id: play, lesson_id: r.lesson_id } : { kind: "course", target_id: course, lesson_id: null };
    // 以前只記名字；名字還找得到上台的人，點了才會打開他的頁。
    const marks = m.json(r.mentions, []).filter((x) => typeof x === "string").map((name) => ({ name, ...(m.maps.personOf(name) ? { p: m.maps.personOf(name) } : {}) }));
    kept.set(r.id, {
      id: r.id, ...spot, course_id: course, parent_id: r.parent_id, member_id, guest_name: guest(r.member_sub) ? (r.member_name ?? "") : "", body: r.body, at_sec: r.at_sec, mentions_json: marks,
      status: r.status === "visible" ? "ok" : "hidden", hidden_by: m.member(r.hidden_by_sub), pinned_at: m.iso(r.pinned_at), pinned_by: m.member(r.pinned_by), net_hash: r.net_hash ?? "", created_at: m.iso(r.created_at) ?? m.now, edited_at: m.iso(r.edited_at),
    });
  }
  for (const x of kept.values()) if (x.status === "ok") plus(x.kind, x.target_id, "comments", 1);
  m.put("learn", "comments", [...kept.values()]);

  // Line雲端頻道的留言由那一區自己搬（編號不變），讚和這裡的放在同一張舊表，一起搬。
  const there = new Set([...kept.keys(), ...learn.rows("locker_comments").map((r) => r.id)]);
  const loved = [];
  for (const r of learn.rows("comment_likes")) {
    if (!there.has(r.comment_id)) m.skip("留言的讚", r.comment_id, "", "留言已經不在");
    else if (guest(r.liker_sub)) plus("comment", r.comment_id, "guest_likes", 1);
    else if (m.member(r.liker_sub)) loved.push({ kind: "comment", target_id: r.comment_id, member_id: m.member(r.liker_sub), at: m.iso(r.created_at) ?? m.now });
  }
  const one = [...new Map(loved.map((x) => [`${x.target_id}|${x.member_id}`, x])).values()];
  for (const x of one) plus("comment", x.target_id, "likes", 1);
  m.put("learn", "likes", one);
  m.put("learn", "comment_reports", learn.rows("comment_reports").flatMap((r) => (kept.has(r.comment_id) && m.member(r.reporter_sub) ? [{ comment_id: r.comment_id, member_id: m.member(r.reporter_sub), why: r.reason ?? "", at: m.iso(r.created_at) ?? m.now }] : [])));
  m.put("learn", "comment_blocks", learn.rows("comment_blocks").flatMap((r) => (m.member(r.member_sub) && who(r.blocked_sub) ? [{ member_id: m.member(r.member_sub), blocked_id: who(r.blocked_sub), at: m.iso(r.created_at) ?? m.now }] : [])));
}

/** 訂閱：人的頻道、品牌、中心、系列、課程，現在都在同一張表。 */
function follows(m) {
  const { learn } = m.old;
  const list = new Map();
  const add = (sub, kind, target, at, name, gone) => {
    const who = m.member(sub);
    const own = kind === "channel" && who && who === target;
    if (!who || !target || own) return m.skip("訂閱", name, name, own ? "訂閱自己的頻道，新網站不用訂閱自己" : who ? gone : "訂閱的人已經不是會員");
    const key = `${who}|${kind}|${target}`;
    const row = { member_id: who, kind, target_id: target, at: m.iso(at) ?? m.now };
    if (!list.has(key) || list.get(key).at > row.at) list.set(key, row);
  };
  for (const r of learn.rows("channel_subs")) add(r.member_sub, "channel", m.member(r.owner_sub), r.created_at, "會員的頻道", "頻道的主人已經不是會員");
  // 檔案的分類標籤也可以訂閱：以前和品牌放在同一張表，現在用標籤的編號。
  const tagNo = new Map(learn.all("SELECT l.id, l.no FROM file_tag_links l JOIN file_cats c ON c.id = l.id").map((r) => [r.id, String(r.no)]));
  for (const r of learn.rows("brand_subs")) {
    const tag = tagNo.get(r.brand_id);
    add(r.member_sub, tag ? "tag" : "brand", tag ?? (m.maps.brandIds.has(r.brand_id) ? r.brand_id : null), r.created_at, r.brand_id, "品牌已經不在了");
  }
  for (const r of learn.rows("center_subscriptions")) {
    const [, kind, id] = /^(series|course):(.+)$/.exec(r.center_key) ?? [null, "center", r.center_key];
    const target = kind === "series" ? m.maps.seriesId(id) : kind === "course" ? (m.maps.courseIds.has(id) ? id : null) : m.unit(id);
    add(r.member_sub, kind, target, r.created_at, id, `這個${{ series: "系列", course: "課程", center: "中心" }[kind]}已經不在了`);
  }
  m.put("learn", "follows", [...list.values()]);
}

/** 看到哪裡、學習時數。以前只記「看到幾成」，沒記每天看多久：時數算在最後看的那一天。 */
function progress(m, courseOf) {
  const { learn } = m.old;
  const long = new Map(m.now_all("learn", "SELECT l.id, l.minutes, l.start_sec a, l.end_sec b, x.seconds s FROM lessons l LEFT JOIN media x ON x.id = l.media_id").map((l) => [l.id, Math.max(0, (l.b ?? l.s ?? 0) - (l.a ?? 0)) || l.minutes * 60]));
  const done = new Map(learn.rows("lesson_progress").map((r) => [`${r.member_sub}|${r.lesson_id}`, r]));
  // 有「看完」的記號、沒有進度的那幾筆：當作從頭看到尾。
  const list = [...learn.rows("lesson_watch"), ...[...done].filter(([k]) => !learn.one("SELECT 1 x FROM lesson_watch WHERE member_sub = ? AND lesson_id = ?", ...k.split("|"))).map(([, r]) => ({ ...r, ratio: 1, position_sec: null, updated_at: r.completed_at }))];
  const limit = m.setting("ui_config.app.learnDonePct", 95);
  const all = new Map();
  Object.assign(m.maps, { watchAll: list.length, watchOther: 0 });
  for (const r of list) {
    const [who, play] = [m.member(r.member_sub), m.maps.playOf(r.lesson_id)];
    if (!who || !play || all.has(`${who}|${play}`)) m.maps.watchOther++;
    if (!who || !play) {
      m.skip("看課進度", r.lesson_id, r.lesson_id, play ? "這個人已經不是會員（含以前的測試帳號）" : "教材已經刪除");
      continue;
    }
    const at = m.iso(r.updated_at) ?? m.now;
    const pct = Math.min(100, Math.max(0, Math.round((r.ratio ?? 0) * 100)));
    const mark = m.iso(done.get(`${r.member_sub}|${r.lesson_id}`)?.completed_at) ?? (pct >= limit ? at : null);
    const x = all.get(`${who}|${play}`) ?? { member_id: who, play_id: play, pct: 0, seconds: 0, done_at: null, first_at: at, last_at: "", pos_sec: null };
    x.first_at = x.first_at < at ? x.first_at : at;
    if (at >= x.last_at) Object.assign(x, { last_at: at, lesson_id: r.lesson_id, course_id: courseOf.get(r.lesson_id), pos_sec: r.position_sec ?? x.pos_sec });
    x.pct = Math.max(x.pct, pct);
    x.seconds = Math.max(x.seconds, Math.round((pct * (long.get(r.lesson_id) ?? 0)) / 100));
    if (mark && (!x.done_at || mark < x.done_at)) x.done_at = mark;
    all.set(`${who}|${play}`, x);
  }
  m.put("watch", "watch", [...all.values()].map((x) => ({ ...x, cells: firstCells(x.pct) })));

  const unit = new Map(m.now_all("roster", "SELECT id, unit FROM persons").map((p) => [p.id, p.unit ?? ""]));
  const days = new Map();
  const day = (who, at) => {
    const d = m.twDay(at);
    return days.get(`${d}|${who}`) ?? days.set(`${d}|${who}`, { day: d, member_id: who, unit_id: unit.get(who) ?? "", seconds: 0, lessons: 0 }).get(`${d}|${who}`);
  };
  for (const x of all.values()) {
    day(x.member_id, x.last_at).seconds += x.seconds;
    if (x.done_at) day(x.member_id, x.done_at).lessons++;
  }
  const rows = [...days.values()];
  m.put("watch", "watch_days", rows);
  m.put("watch", "learn_totals", [...Map.groupBy(rows, (r) => r.member_id)].map(([member_id, mine]) => ({
    member_id, seconds: mine.reduce((n, r) => n + r.seconds, 0), lessons: mine.reduce((n, r) => n + r.lessons, 0), days: mine.length, ...runs(mine.map((r) => r.day)),
  })));
  m.note("舊網站只記「看到幾成」，沒有記每天看多久：學習時數用看到的比例算，記在最後看的那一天；連續天數也是這樣算出來的");
}

/** 每門課：打開過、開始學、從「學習中」拿掉的。 */
function states(m) {
  const all = new Map();
  const row = (r) => {
    const who = m.member(r.member_sub);
    if (!who || !m.maps.courseIds.has(r.course_id)) return null;
    const key = `${who}|${r.course_id}`;
    return all.get(key) ?? all.set(key, { member_id: who, course_id: r.course_id, opened_at: null, started_at: null, hidden: 0 }).get(key);
  };
  const { learn } = m.old;
  for (const r of learn.rows("course_opens")) {
    const [x, at] = [row(r), m.iso(r.opened_at)];
    if (x && at && at > (x.opened_at ?? "")) x.opened_at = at;
  }
  for (const r of learn.rows("learning_started")) {
    const [x, at] = [row(r), m.iso(r.created_at) ?? m.now];
    if (!x) continue;
    if (!x.started_at || at < x.started_at) x.started_at = at;
    x.hidden = Number(!!r.hidden);
  }
  m.put("watch", "course_state", [...all.values()]);
}
