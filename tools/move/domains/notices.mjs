/** 通知、開了手機通知的裝置、收信設定、主動提醒講過哪些、發送紀錄。 */
import { createHash } from "node:crypto";
import { noticeDef } from "../../../packages/shared/src/notice-types/index.ts";
import { addDays, twDay, weekStart } from "../../../packages/shared/src/time.ts";

const sha16 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
/** 主動提醒的種類換了名字：換成新的，講過的才不會搬完家又講一次。 */
const KIND = { "media-tr": "speech", "ai-100": "ai-full", "video-dups": "dups", "yt-sync": "syncs", "drive-sync": "syncs", "page-sync": "syncs" };
const kindOf = (r) => KIND[r.kind] ?? r.kind;
const GONE = "2026-12-13 已經取消線上繳費，不再有繳費提醒";
/** 舊的寄信、響鈴方式 → 新的說法（舊的更早一版只有開和關）。 */
const PUSH = { now: "ring", day: "quiet", off: "none" };
const MAIL = { now: "now", digest: "daily", off: "off" };

/** 每週學習報告：搬家後 24 小時內碰到的那一次先不寄（當作已經排過），從下一個星期一早上 10 點開始。 */
const weeklyLater = (now) => {
  const week = addDays(weekStart(twDay(Date.parse(now) + 14 * 3600_000)), -7);
  return { name: `weekly:${week}`, day: week };
};

export default {
  name: "notices",
  after: ["people", "catalog", "settings"],
  takes: ["learn.notifications", "learn.push_subscriptions", "learn.mail_prefs", "learn.member_contacts", "learn.owner_alerts", "learn.owner_watch", "learn.task_remind", "learn.course_reminders", "learn.notice_log"],
  skips: {
    "learn.push_log": "手機通知的送達紀錄，只留 14 天，新網站自己重新記",
    "learn.mail_log": "寄信紀錄，只留 60 天，新網站自己重新記",
    "learn.monthly_reports": "每月學習報告寄了沒有；還沒寄過（第一次是 2027-01-01）",
    "learn.owner_incidents": "剛發生的失敗累計幾次，一天就過期",
    "learn.daily_jobs": "每天只做一次的背景工作今天做過了沒有，搬家隔天就重新算",
  },
  skipSettings: { "ui_config.app.payRemindDays": GONE, "ui_config.app.payRemindMax": GONE, "ui_config.app.emailModes": "更早一版的寄信設定，已經被現在的設定取代", "ui_config.app.monthlyReport": "舊網站每月學習報告的開關；新網站改成每週一次，有自己的設定（後台「通知設定 › 學習報告」）" },
  run(m) {
    const { learn } = m.old;
    // 舊通知裡的網址換成新的位置；沒換位置的原樣留著。
    const slug = new Map(m.now_all("learn", "SELECT kind || ':' || target_id k, slug FROM slugs WHERE moved = 0").map((r) => [r.k, r.slug]));
    const page = (kind, id) => (id ? `/${slug.get(`${kind}:${id}`) ?? `${kind}/${id}`}` : null);
    const linkOf = (l) => {
      const [path, q = ""] = String(l ?? "").split("?");
      const p = new URLSearchParams(q);
      if (path === "/notices") return "/chat?tab=notices";
      if (path.startsWith("/admin")) return "/admin";
      if (path === "/settings") return "/me/settings";
      if (path === "/achievements" || (path === "/learning" && p.get("tab") === "badges")) return "/achievements";
      if (path === "/learning" && p.get("subs")) return "/me/space?subs=1";
      if (path === "/people" && p.get("sub")) return `/channel/${m.member(p.get("sub")) ?? p.get("sub")}`;
      if (path === "/courses" && p.get("center")) return page("center", m.unit(p.get("center"))) ?? "/find";
      if (path.startsWith("/series/")) return page("series", m.maps.seriesId(decodeURIComponent(path.slice(8)))) ?? "/find";
      return l ?? "";
    };
    // 一律當成推播過、寄過了：不可以搬完家又全部再響一次、再寄一次。
    const list = learn.rows("notifications").map((r) => ({ r, to: m.member(r.recipient_sub) }));
    m.put("learn", "notices", list.filter((x) => x.to).map(({ r, to }) => {
      const at = m.iso(r.created_at) ?? m.now;
      return { id: r.id, member_id: to, type: noticeDef(r.type) ? r.type : "system", group_key: r.group_key ?? "", title: r.title ?? "", body: r.body ?? "", link: linkOf(r.link), n: r.cnt || 1, read_at: m.iso(r.read_at), created_at: at, push_state: "done", push_at: at, mailed_at: m.iso(r.emailed_at) ?? at };
    }));
    m.maps.noticesLeft = list.filter((x) => !x.to).length;

    // 推播網址和兩把鑰匙一個字都不能變，會員的手機才繼續收得到。
    m.put("learn", "push_devices", learn.rows("push_subscriptions").filter((r) => m.member(r.member_sub)).map((r) => ({
      endpoint: r.endpoint, id: sha16(r.endpoint), member_id: m.member(r.member_sub), p256dh: r.p256dh, auth: r.auth, ua: r.user_agent ?? "", fails: r.failures ?? 0,
      ok_at: m.iso(r.last_ok_at), seen_at: m.iso(r.seen_at) ?? m.iso(r.created_at) ?? m.now, created_at: m.iso(r.created_at) ?? m.now,
    })));

    // 收信設定：信裡的退訂連結用同一組亂數，已經寄出去的信才按得動。
    const prefs = new Map(learn.rows("mail_prefs").map((r) => [m.member(r.member_sub), { weekly: r.monthly ?? 1, token: r.token, important: 1, updated_at: m.iso(r.updated_at) ?? m.now }]));
    for (const r of learn.all("SELECT member_sub FROM member_contacts WHERE notify_email = 0")) {
      const id = m.member(r.member_sub);
      if (id) prefs.set(id, { weekly: 1, token: sha16(`mail:${id}`).repeat(2), updated_at: m.now, ...prefs.get(id), important: 0 });
    }
    prefs.delete(null);
    m.put("learn", "mail_prefs", [...prefs].map(([member_id, p]) => ({ member_id, ...p })));

    // 主動提醒：講過的不再講；開關照舊；上次檢查的時間清空，第一次檢查只記下現有的、不通知。
    m.put("learn", "owner_alerts", learn.rows("owner_alerts").map((r) => ({ kind: kindOf(r), k: r.kind === "media-tr" ? r.k.replace(/^youtube:/, "yt:") : r.k, at: m.iso(r.at) ?? m.now, seen_at: m.iso(r.seen_at) ?? m.now })));
    const watch = Map.groupBy(learn.rows("owner_watch").filter((r) => !r.kind.startsWith("_")), kindOf);
    m.put("learn", "owner_watch", [...watch].map(([kind, l]) => ({ kind, n: l.reduce((n, r) => n + (r.n ?? 0), 0), note: l.map((r) => r.note).filter(Boolean).join("、"), off: +l.every((r) => r.off), checked_at: null, notified_at: l.map((r) => m.iso(r.notified_at)).sort().at(-1) ?? null })));
    m.put("learn", "todo_reminds", learn.rows("task_remind").filter((r) => m.member(r.member_sub)).map((r) => ({ member_id: m.member(r.member_sub), items_json: r.items ?? "[]", at: m.iso(r.at) ?? m.now })));
    // todo.moved：這個時間以前就有的待辦，開站第一天只記下來、不通知（domains/notices/todo.ts）。
    m.put("learn", "day_marks", [...learn.rows("course_reminders").map((r) => ({ name: `course:${r.course_id}`, day: r.day })), { name: "todo.moved", day: m.now }, weeklyLater(m.now)]);
    m.put("learn", "notice_sends", learn.rows("notice_log").filter((r) => m.member(r.actor_sub)).map((r) => ({ id: r.id, by_id: m.member(r.actor_sub), title: r.title ?? "", link: linkOf(r.link), sent: r.sent ?? 0, more: r.merged ?? 0, at: m.iso(r.created_at) ?? m.now })));

    // ── 設定 ──
    const app = (k, def) => m.setting(`ui_config.app.${k}`, def);
    const modes = (v, map) => Object.fromEntries(Object.entries(v ?? {}).filter(([k, x]) => noticeDef(k) && map[x]).map(([k, x]) => [k, map[x]]));
    m.putSetting("notices", {
      push: modes(app("pushModes", {}), PUSH), mail: modes(app("mailModes", {}), MAIL),
      quietFrom: app("quietFrom", 20), quietTo: app("quietTo", 8), nightFrom: app("nightFrom", 22), digestHour: app("digestHour", 9), todo: !!app("taskDigest", 1),
      // 杜杜龍 2026-12-26 看過格式說 ok、改成每週一次：星期一早上 10 點。舊網站的「每月」那天先關掉了，不照它。
      weekly: { on: true, day: 1, hour: 10, perDay: 130 },
    });
    m.putSetting("schedule_remind", m.setting("schedule_remind", {}));
  },
  check(m) {
    const { learn } = m.old;
    m.same("通知", m.count("learn", "notices"), learn.count("notifications") - m.maps.noticesLeft);
    if (m.maps.noticesLeft) m.note(`${m.maps.noticesLeft} 則通知的收件人已經不是會員，沒有搬`);
    m.same("還沒讀的通知", m.count("learn", "notices", "read_at IS NULL"), learn.all("SELECT recipient_sub s FROM notifications WHERE read_at IS NULL").filter((r) => m.member(r.s)).length);
    m.same("開了手機通知的裝置", m.count("learn", "push_devices"), learn.all("SELECT member_sub s FROM push_subscriptions").filter((r) => m.member(r.s)).length);
    m.same("主動提醒講過的", m.count("learn", "owner_alerts"), learn.count("owner_alerts"));
    m.same("要再推播的（應該是 0）", m.count("learn", "notices", "push_state = 'wait' OR mailed_at IS NULL"), 0);
  },
};
