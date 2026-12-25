/** 短影音：分享出去的代碼和預覽圖、看過哪些、成效的加總、播放頻率。 */
import { addNums, playedNums, shownNums, zeroNums } from "../../../packages/shared/src/reel-stats.ts";
import { SETTINGS } from "../../../packages/shared/src/settings/index.ts";
import { addDays } from "../../../packages/shared/src/time.ts";

const WHO = { adm: "super", biz: "partner", con: "consumer", non: "outsider", guest: "guest" };
const ZONE = { hglobal: "courses", centers: "centers", amway_material: "amway", amway_brand: "brands" };
/** 設定換了名字的幾格；其他同名的照搬。舊的 1／0 換成是／否。 */
const RENAMED = { promoEvery: "guestPromoEvery", edmBack: "edmMonthsBack", edmAhead: "edmMonthsAhead", maxInARow: "maxSameOwner" };
/** 還沒加總的滑動紀錄；那個人是哪一種身分，和舊網站加總時用同一個判斷。 */
const lateEvents = (learn, from) =>
  learn.all(
    `SELECT date(e.at, '+8 hours') day, CAST(strftime('%H', e.at, '+8 hours') AS INTEGER) hour, e.lesson_id, e.kind, e.sec, e.clip,
       CASE WHEN c.is_admin = 1 THEN 'adm' WHEN h.identity = 'business' THEN 'biz' WHEN h.identity = 'consumer' THEN 'con' ELSE 'non' END who
     FROM reel_events e LEFT JOIN member_hglobal h ON h.member_sub = e.sub LEFT JOIN member_contacts c ON c.member_sub = e.sub WHERE e.id > ? AND e.kind IN ('dwell', 'open', 'like', 'unlike')`,
    from,
  );

export default {
  name: "reels",
  after: ["catalog", "people", "settings"],
  takes: ["learn.reel_codes", "learn.reel_frames", "learn.reel_day", "learn.reel_hour", "learn.reel_starts", "learn.reel_events", "learn.reel_weights", "learn.space_settings"],
  skips: { "learn.reel_pass_tries": "分享密碼猜錯幾次，十分鐘就過期" },
  run(m) {
    const { learn } = m.old;
    const live = new Set(m.now_all("learn", "SELECT id FROM lessons").map((r) => r.id));
    const own = (list, what) => list.filter((r) => live.has(r.lesson_id) || (m.skip(what, r.lesson_id, "", "影片已經刪除"), false));

    // 分享出去的代碼一個都不能少：朋友點開要是同一支、同一秒。
    m.put("learn", "reel_codes", own(learn.rows("reel_codes"), "短影音的舊分享代碼").map((r) => ({ code: r.code, lesson_id: r.lesson_id, start: r.start, at: m.iso(r.created_at) ?? m.now })));
    // 抓好的畫面照用；當時沒抓到、抓到一半的不搬，有人分享時會再抓。
    m.put("learn", "reel_frames", own(learn.rows("reel_frames").filter((r) => r.state === "ok" && r.image_key), "短影音的分享圖").map((r) => ({ lesson_id: r.lesson_id, start: r.start, sec: r.sec, src: r.src, state: "ok", image_key: r.image_key, at: r.at })));

    // ── 成效（只有加總，沒有誰是誰）──
    const space = new Map(learn.rows("space_settings").map((r) => [r.k, r.v]));
    const days = new Map();
    const hours = new Map();
    const day = (day, reel, who) => days.get(`${day}|${reel}|${who}`) ?? days.set(`${day}|${reel}|${who}`, { day, reel, who, ...zeroNums() }).get(`${day}|${reel}|${who}`);
    const hour = (day, hour, who) => hours.get(`${day}|${hour}|${who}`) ?? hours.set(`${day}|${hour}|${who}`, { day, hour, who, shows: 0 }).get(`${day}|${hour}|${who}`);
    // 看超過 3 秒算一次觀看：以前沒有單獨記，就是「滑到的次數」扣掉「3 秒內滑走的」。
    for (const r of own(learn.rows("reel_day"), "短影音成效")) addNums(day(r.day, r.lesson_id, WHO[r.who] ?? "outsider"), { ...r, views: r.shows - r.skips });
    for (const r of learn.rows("reel_hour")) hour(r.day, r.hour, WHO[r.who] ?? "outsider").shows += r.shows;
    // 舊網站每 10 分鐘才加總一次：最後還沒加進去的，在這裡補加。
    const late = lateEvents(learn, Number(space.get("reel-roll") ?? 0)).filter((e) => live.has(e.lesson_id));
    for (const e of late) {
      const x = day(e.day, e.lesson_id, WHO[e.who]);
      if (e.kind === "dwell") {
        addNums(x, { ...shownNums(e.sec), views: Number(e.sec >= 3) });
        addNums(x, playedNums(e.sec, e.clip || 50));
        hour(e.day, e.hour, WHO[e.who]).shows++;
      } else if (e.kind === "open") x.opens++;
      else x.likes += e.kind === "like" ? 1 : -1;
    }
    m.maps.reelLate = late.filter((e) => e.kind === "dwell").length;
    m.put("events", "reel_days", [...days.values()]);
    m.put("events", "reel_hours", [...hours.values()]);
    m.put("events", "reel_starts", own(learn.rows("reel_starts"), "短影音幾秒開始播").map(({ lesson_id, ...r }) => ({ ...r, reel: lesson_id })));

    // ── 每位會員看過哪些（推薦用）：以前一筆一筆記，現在每人每支一列 ──
    const mine = new Map();
    for (const r of learn.rows("reel_events")) {
      const id = m.member(r.sub);
      if (!id || !live.has(r.lesson_id)) continue;
      const key = `${id}|${r.lesson_id}`;
      const x = mine.get(key) ?? { member_id: id, reel: r.lesson_id, n: 0, views: 0, sec: 0, opened: 0, at: "" };
      if (r.kind === "impression") x.n++;
      if (r.kind === "open") x.opened++;
      if (r.kind === "dwell") {
        x.sec = Math.max(x.sec, r.sec);
        if (r.sec >= 3) x.views++;
      }
      const at = m.iso(r.at) ?? m.now;
      if (at > x.at) x.at = at;
      mine.set(key, x);
    }
    m.put("events", "reel_me", [...mine.values()]);

    // ── 設定 ──
    const old = m.json(space.get("reels"), null);
    if (old) {
      const def = SETTINGS.reels.def;
      m.putSetting("reels", SETTINGS.reels.clean(Object.fromEntries(Object.keys(def).flatMap((k) => {
        const v = old[RENAMED[k] ?? k];
        return v === undefined ? [] : [[k, typeof def[k] === "boolean" ? !!v : v]];
      }))));
    }
    const tune = { zone: {}, series: {}, course: {}, block: {}, lesson: {} };
    for (const r of learn.rows("reel_weights")) {
      const id = r.scope === "zone" ? ZONE[r.key] : r.scope === "series" ? m.maps.seriesId(r.key) : r.key;
      if (id && tune[r.scope]) tune[r.scope][id] = r.w;
      else m.skip("短影音播放頻率", r.key, r.key, "這個系列已經不在了", "後台「短影音播放頻率」");
    }
    m.putSetting("reel_tune", SETTINGS.reel_tune.clean(tune));
    // 「先不要」的建議：以前記按下去的時間，現在記到哪一天以前不再出現。
    const no = Object.entries(m.json(space.get("reel-tips-no"), {})).map(([k, at]) => [k.replace(/^\w+/, (w) => WHO[w] ?? w), addDays(m.twDay(at), 30)]);
    if (no.length) m.putSetting("reel_tips", SETTINGS.reel_tips.clean({ no: Object.fromEntries(no) }));
  },
  check(m) {
    const { learn } = m.old;
    m.same("短影音舊分享代碼", m.count("learn", "reel_codes"), learn.count("reel_codes"));
    const sum = (db, sql) => Object.values((db === "old" ? learn.one(sql) : m.now_all("events", sql)[0]) ?? {})[0] ?? 0;
    m.same("短影音成效的出現次數", sum("new", "SELECT SUM(shows) FROM reel_days"), sum("old", "SELECT SUM(shows) FROM reel_day") + m.maps.reelLate);
    m.same("短影音每小時的次數", sum("new", "SELECT SUM(shows) FROM reel_hours"), sum("old", "SELECT SUM(shows) FROM reel_hour") + m.maps.reelLate);
    m.same("短影音開始播的次數", sum("new", "SELECT SUM(n) FROM reel_starts"), sum("old", "SELECT SUM(n) FROM reel_starts"));
  },
};
