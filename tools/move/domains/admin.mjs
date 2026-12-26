/** 操作紀錄、全站統計、杜杜龍自己的裝置、影片的關鍵字（負責：3 後台）。 */
import { fpText, isFp } from "../../../packages/shared/src/index.ts";
import { logOf, squash } from "../lib/old-log.mjs";

const FEEDBACK = "問題回報：這個功能已經拿掉（杜杜龍 2026-12-25 同意）；舊的 5 筆都是試用時送出的，沒有要處理的";
const VISIT = { mobile: { ios: "iphone" }, tablet: { ios: "ipad" } };
const OTHER = { mobile: "android", tablet: "tablet", desktop: "computer" };
/** 哪些表看得出「這位會員哪一天來過」：算「第一次來是哪一天」用。 */
const SEEN = [
  ["sessions", "member_sub", "created_at"], ["orders", "member_sub", "created_at"], ["course_opens", "member_sub", "opened_at"], ["learning_started", "member_sub", "created_at"], ["lesson_watch", "member_sub", "updated_at"],
  ["lesson_progress", "member_sub", "completed_at"], ["lesson_likes", "member_sub", "created_at"], ["course_comments", "member_sub", "created_at"], ["channel_subs", "member_sub", "created_at"], ["push_subscriptions", "member_sub", "created_at"],
  ["member_devices", "member_sub", "first_at"], ["my_lists", "owner_sub", "created_at"], ["member_achievements", "member_sub", "earned_at"],
];

export default {
  name: "admin",
  after: ["people", "catalog", "settings", "walk", "lists", "orders", "studio", "library"],
  takes: ["learn.audit_log", "learn.usage_stats", "learn.daily_active", "learn.kw_words", "learn.lesson_keywords", "learn.lesson_kw_state"],
  skips: {
    "learn.usage_owner_nets": "只記了用過哪些網路，沒有記是哪一台裝置；現在要裝置和網路都一樣才算自己人，登入一次就會自己記住",
    "learn.feature_flags": "新功能先開給誰的兩個開關：一個是問題回報（已經拿掉），一個是推薦規則「說一句話就能改」（現在只有超級管理員看得到那一頁）",
    "learn.feedback_reports": FEEDBACK,
    "learn.feedback_watchers": FEEDBACK,
  },
  skipSettings: { "ui_config.statsRoles": "哪些職務可以看統計：現在固定只有超級管理員和總部秘書，舊的也沒有另外設" },
  run(m) {
    log(m);
    visits(m);
    people(m);
    devices(m);
    words(m);
    // 這兩件每天半夜才做一次。寫成「從來沒做過」，新網站打開後一分鐘內就先做，統計和儲存空間才不會整天是 0。
    m.put("learn", "crons", ["stats.roll", "ops.storage"].map((name) => ({ name, last_run_at: null })));
  },
  check(m) {
    const { learn } = m.old;
    const { log: l, visits: v, words: w } = m.maps.admin;
    m.same("操作紀錄（搬了＋併成一筆＋沒搬）", m.count("learn", "audit") - m.maps.fileLog.length + l.same + l.left, learn.count("audit_log"));
    m.same("操作紀錄沒有中文說明的", l.odd, 0);
    m.same("打開網站的次數", m.now_all("events", "SELECT COALESCE(SUM(n), 0) n FROM visits")[0].n, v);
    m.same("來過的會員都有第一天", m.now_all("events", "SELECT COUNT(*) n FROM views WHERE page = 'open' AND who NOT LIKE 'g:%' AND who NOT IN (SELECT member_id FROM first_days)")[0].n, 0);
    m.same("關鍵字字典", m.count("learn", "words"), learn.count("kw_words"));
    m.same("有關鍵字的影片", m.now_all("learn", "SELECT COUNT(DISTINCT play_id) n FROM play_words")[0].n, w);
    m.same("沒在字典裡的關鍵字", m.now_all("learn", "SELECT COUNT(*) n FROM play_words WHERE word NOT IN (SELECT word FROM words)")[0].n, 0);
  },
};

/** 操作紀錄：動作換成新的說法，說明改成中文。 */
function log(m) {
  const { learn } = m.old;
  const by = (table, key, value) => new Map(learn.rows(table).map((r) => [r[key], r[value]]));
  const live = new Map(m.now_all("learn", "SELECT id, title FROM courses").map((r) => [r.id, r]));
  // 已經刪掉的課：當時的紀錄裡有寫名字。
  const dead = new Map(learn.all("SELECT target_id, action, detail FROM audit_log WHERE action IN ('course.create', 'course.delete') ORDER BY action").map((r) => [r.target_id, r.action === "course.create" ? r.detail : m.json(r.detail, {}).title]));
  // 中心以前叫「高雄 195」、現在叫「高雄中心 195」：名字對不到就看後面的號碼。
  const noOf = (name) => /(\d{3})\s*$/.exec(name)?.[1];
  const byNo = new Map(m.now_all("roster", "SELECT id, name FROM units WHERE kind = 'center'").map((u) => [noOf(u.name), u.id]));
  const unit = (name) => m.unit(name) ?? m.unit(`${name}中心`) ?? byNo.get(noOf(name) ?? "無") ?? null;
  const [lessons, recipes, syncs] = [by("lessons", "id", "title"), by("recipes", "id", "title"), new Map([...by("youtube_syncs", "id", "course_id"), ...by("drive_syncs", "id", "course_id")])];
  const orders = new Set(m.now_all("learn", "SELECT id FROM orders").map((r) => r.id));
  const x = {
    course: (id) => live.get(id) ?? (dead.get(id) ? { id: null, title: dead.get(id) } : null),
    lesson: (id) => lessons.get(id)?.trim(), series: m.maps.seriesId, unit, person: m.maps.personOf, member: m.member, brand: (id) => m.maps.brandIds.has(id), order: (id) => orders.has(id), recipe: (id) => recipes.get(id), sync: (id) => syncs.get(id),
  };
  const left = new Map();
  const keep = [];
  const all = learn.all("SELECT * FROM audit_log ORDER BY created_at, rowid");
  for (const r of all) {
    const who = m.member(r.actor_sub);
    const got = who || r.action.startsWith("webhook.") || r.actor_sub === "central" ? logOf(r, x) : "示範帳號、已經刪除的帳號做的";
    if (typeof got === "string" || !who) left.set(got, (left.get(got) ?? 0) + 1);
    else keep.push({ at: m.iso(r.created_at) ?? m.now, by_id: who, ...got });
  }
  const list = squash(keep);
  // 檔案庫自己的操作紀錄（library.mjs 整理好的）照時間排進來。
  m.put("learn", "audit", [...list, ...m.maps.fileLog].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)));
  const gone = [...left].sort((a, b) => b[1] - a[1]);
  const n = gone.reduce((a, [, k]) => a + k, 0);
  m.maps.admin = { log: { same: keep.length - list.length, left: n, odd: left.get("看不懂的舊動作") ?? 0 } };
  m.note(`操作紀錄 ${all.length} 筆：搬了 ${list.length} 筆（十分鐘內重複做同一件事的 ${keep.length - list.length} 筆併在一起），沒搬 ${n} 筆——${gone.map(([k, c]) => `${k} ${c}`).join("、")}`);
}

/** 打開網站的次數（幾點、哪一種裝置）。以前沒有記從哪裡來、在哪一國，寫 old，畫面上不列進來源。 */
function visits(m) {
  const { learn } = m.old;
  const sum = new Map();
  let n = 0;
  for (const r of learn.all("SELECT day, hour, device, os, admin, n FROM usage_stats WHERE kind = 'visit'")) {
    const device = VISIT[r.device]?.[r.os] ?? OTHER[r.device] ?? "computer";
    const k = `${r.day}|${r.hour}|${device}|${r.admin ? 1 : 0}`;
    const had = sum.get(k) ?? { day: r.day, hour: r.hour, device, src: "old", country: "", self: r.admin ? 1 : 0, n: 0 };
    had.n += r.n;
    n += r.n;
    sum.set(k, had);
  }
  m.put("events", "visits", [...sum.values()]);
  m.maps.admin.visits = n;
  const other = learn.one("SELECT COALESCE(SUM(n), 0) n FROM usage_stats WHERE kind LIKE 'card_%'").n;
  const album = learn.one("SELECT COALESCE(SUM(n), 0) n FROM usage_stats WHERE kind LIKE 'album_%'").n;
  m.note(`舊的使用統計裡，點卡片 ${other} 次、相簿裡按了哪個鈕 ${album} 次沒有搬：以前只記次數、沒有記幾個人，新的排行是算人數，合不起來（每一門課、每個系列一共打開過幾次有另外搬）`);
}

/** 哪一天誰來過、每位會員第一次來是哪一天。 */
function people(m) {
  const { learn } = m.old;
  const own = new Set(m.now_all("roster", "SELECT member_id FROM roles WHERE role = 'super_admin'").map((r) => r.member_id));
  const first = new Map();
  const see = (id, day) => {
    if (id && day && (!first.has(id) || day < first.get(id))) first.set(id, day);
  };
  const list = new Map();
  for (const r of learn.rows("daily_active")) {
    const who = r.member ? m.member(r.who) : r.who;
    if (!who) continue;
    const at = `${r.day}T04:00:00.000Z`;
    list.set(`${r.day}|${who}`, { day: r.day, who, page: "open", target_id: "", n: 1, first_at: at, last_at: at, device: "", self: own.has(who) ? 1 : 0 });
    if (r.member) see(who, r.day);
  }
  m.put("events", "views", [...list.values()]);
  for (const [table, col, at] of SEEN) if (learn.has(table)) for (const r of learn.all(`SELECT ${col} who, MIN(${at}) at FROM ${table} GROUP BY 1`)) see(m.member(r.who), r.at ? m.twDay(r.at) : null);
  m.put("events", "first_days", [...first].map(([member_id, day]) => ({ member_id, day })));
}

/** 登記過「這一台是我的」的裝置：不列入統計。 */
function devices(m) {
  for (const d of m.setting("usage_owner_devices", []) ?? []) {
    const label = String(d.label ?? "").split("・")[0].slice(0, 20);
    if (!isFp(d.fp) || !d.nets?.length) {
      m.skip("算成自己的裝置", d.fp, isFp(d.fp) ? fpText(d.fp) : label, "當時只記了裝置，沒有記到網路，兩個都有才認得出來", "用那台裝置登入一次就會自動記住（或在「全站統計」按「把這一台算成我的」）");
      continue;
    }
    m.put("events", "own_devices", [...new Set(d.nets)].map((net) => ({ fp: d.fp, net, label, fixed: 1, at: m.iso(d.at) ?? m.now })));
  }
}

/** 影片的關鍵字：以前一筆教材一份，現在一支影片一份（同一支放在好幾門課只算一次）。 */
function words(m) {
  const { learn } = m.old;
  m.put("learn", "words", learn.rows("kw_words").map((r) => ({ word: r.word, state: r.status, into_word: r.into_word || null, at: m.iso(r.at) ?? m.now })));
  const tags = Map.groupBy(learn.all("SELECT * FROM lesson_keywords ORDER BY rowid"), (r) => r.lesson_id);
  const state = new Map(learn.rows("lesson_kw_state").map((r) => [r.lesson_id, r]));
  // 同一支影片有好幾筆教材：人改過的優先，再來是看逐字稿讀的、比較新的。
  const rank = (r) => [r.locked ? 1 : 0, r.basis === "tr" ? 1 : 0, tags.has(r.lesson_id) ? 1 : 0, r.at ?? ""];
  const better = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((v, k) => v !== y[k]);
    return i >= 0 && x[i] > y[i];
  };
  const best = new Map();
  for (const lesson of new Set([...state.keys(), ...tags.keys()])) {
    const play = m.maps.playOf(lesson);
    if (!play) continue;
    const r = state.get(lesson) ?? { lesson_id: lesson, basis: "title", locked: 0, tries: 0, at: tags.get(lesson)[0].at };
    if (!best.has(play) || better(r, best.get(play))) best.set(play, r);
  }
  m.put("learn", "play_word_state", [...best].map(([play_id, r]) => ({ play_id, basis: r.basis, locked: r.locked, tries: r.tries, at: m.iso(r.at) ?? m.now })));
  let n = 0;
  for (const [play_id, r] of best) {
    const list = tags.get(r.lesson_id) ?? [];
    if (list.length) n++;
    m.put("learn", "play_words", list.map((k, pos) => ({ play_id, word: k.word, src: k.src === "ai" ? "ai" : "me", pos, quote: k.quote ?? "", sec: k.sec, at: m.iso(k.at) ?? m.now })));
  }
  m.maps.admin.words = n;
}
