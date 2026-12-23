/** 寰宇繳作業系統 API 網址：我的、首頁、推播、上傳設定（杜杜龍 2026-11-27 從 api.ts 拆出；這個檔被載入時就把網址登記進路由表）。 */
import { AUTO_PERIOD_TITLE, JOIN_PASSWORD_RE, PERIOD_UNITS, THEME_IDS, periodLabel, type Me } from "../contract.ts";
import { DEFAULT_SHARED_UPLOAD, readSharedUpload, writeSharedUpload } from "../../../../packages/server-shared/src/upload-settings.ts";
import { sendPush, vapidPublicKey } from "../../../../packages/server-shared/src/web-push.ts";
import { centerList, ownAmwayInfo, ownCountry, ownRankLabel } from "../central.ts";
import { PUSH_SUBJECT, type Row, access, activityView, body, bool, fail, home, needManager, notify, now, on, rid, str, superAdmin } from "../core.ts";

on("GET", "/me", async (c) => {
  const p = await c.env.DB.prepare("SELECT display_name, avatar_url FROM people WHERE member_id = ?").bind(c.sub).first<Row>();
  const unread = Number((await c.env.DB.prepare("SELECT COUNT(*) AS n FROM notices WHERE member_id = ? AND read_at IS NULL").bind(c.sub).first<Row>())?.n ?? 0);
  const sa = await superAdmin(c);
  const cards = await home(c);
  const staff = sa || cards.some((a) => a.role !== "student" || a.isLeader);
  const toReview = cards.reduce((n, a) => n + a.toReview, 0);
  const dev = c.token.startsWith("dev:");
  const [info, rank, country] = dev
    ? [{ memberNo: null, center: null, uplinePlatinum: null, uplineDiamond: null, unsure: false }, null, null]
    : await Promise.all([ownAmwayInfo(c.sub, c.token), ownRankLabel(c.sub, c.token), ownCountry(c.sub, c.token)]);
  if (info.unsure || rank === undefined) c.partial = true; // 會員中心有一項暫時沒有回答：畫面會自動再問一次
  const me: Me = { memberId: c.sub, name: String(p?.display_name || ""), avatarUrl: (p?.avatar_url as string) ?? null, superAdmin: sa, unread, staff, toReview, rank: rank ?? null, country: country ?? null, ...(c.unsure || c.partial ? { unsure: true } : {}), profile: { nickname: String(p?.display_name || ""), center: info.center, rank: rank ?? null, memberNo: info.memberNo, uplinePlatinum: info.uplinePlatinum, uplineDiamond: info.uplineDiamond } };
  return me;
});
on("GET", "/home", async (c) => home(c));

// 手機推播（網頁版；共用的開關模組 packages/ui/src/lib/web-push.ts 用同樣的網址）
on("GET", "/push/key", async (c) => ({ publicKey: vapidPublicKey(c.env.VAPID_PRIVATE_JWK) }));
on("POST", "/push/subscribe", async (c, _p, req) => {
  const b = await body(req);
  const keys = (b.keys ?? {}) as Row;
  const endpoint = str(b.endpoint, 1000);
  if (!/^https:\/\//.test(endpoint) || !str(keys.p256dh, 200) || !str(keys.auth, 100)) fail(400, "推播訂閱格式不正確");
  await c.env.DB.prepare("INSERT INTO push_subs (endpoint, member_id, p256dh, auth) VALUES (?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, failures = 0")
    .bind(endpoint, c.sub, str(keys.p256dh, 200), str(keys.auth, 100))
    .run();
  return { ok: true };
});
// 測試推播：只推給自己這個帳號開過推播的每支裝置，回報送到幾支（杜杜龍 2026-11-27：讓杜杜龍自己就能排查收不到的原因）
on("POST", "/push/test", async (c) => {
  if (!vapidPublicKey(c.env.VAPID_PRIVATE_JWK)) fail(503, "推播功能還在設定中");
  const subs = (await c.env.DB.prepare("SELECT endpoint, p256dh, auth FROM push_subs WHERE member_id = ?").bind(c.sub).all<{ endpoint: string; p256dh: string; auth: string }>()).results;
  let ok = 0;
  for (const d of subs) {
    const r = await sendPush(c.env.VAPID_PRIVATE_JWK, PUSH_SUBJECT, d, { title: "測試通知", body: "看到這則就代表推播正常 👍", link: "/me" });
    if (r === "ok") ok++;
    else if (r === "gone") await c.env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(d.endpoint).run();
  }
  return { devices: subs.length, ok };
});
on("POST", "/push/unsubscribe", async (c, _p, req) => {
  await c.env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ? AND member_id = ?").bind(str((await body(req)).endpoint, 1000), c.sub).run();
  return { ok: true };
});

// 上傳壓縮設定：與行動大學共用同一份（Cloudflare KV；杜杜龍 2026-11-26）。任一邊改，另一邊自動跟上。
on("GET", "/upload-settings", async (c) => ({ settings: (await readSharedUpload(c.env.SHARED)) ?? DEFAULT_SHARED_UPLOAD, shared: !!c.env.SHARED, canEdit: await superAdmin(c) }));
on("PUT", "/upload-settings", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以修改上傳設定");
  if (!c.env.SHARED) fail(503, "共用設定儲存區尚未設定");
  return { settings: await writeSharedUpload(c.env.SHARED, await body(req)) };
});

on("POST", "/activities", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以新增作業");
  const b = await body(req);
  const title = str(b.title, 60);
  if (!title) fail(400, "請填作業名稱");
  const id = rid(10);
  const db = c.env.DB;
  const shortNo = Number((await db.prepare("SELECT COALESCE(MAX(short_no), 0) + 1 AS n FROM activities").first<Row>())?.n ?? 1);
  await db.batch([
    db.prepare("INSERT INTO activities (id, title, summary, starts_on, ends_on, join_code, created_by, short_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, title, str(b.summary, 500), str(b.startsOn, 10) || null, str(b.endsOn, 10) || null, String(shortNo), c.sub, shortNo),
    db.prepare("INSERT INTO members (activity_id, member_id, role, status) VALUES (?, ?, 'manager', 'active')").bind(id, c.sub),
  ]);
  return { id };
});
/**
 * 複製課程（杜杜龍 2026-12-02）：複製所有課程設定——名稱（加「（複製）」）、日期、各項開關、佈景主題、分組方式、每一堂（含截止時間）、每個作業項目的全部設定、小組（只複製名稱）。
 * 不複製：成員、繳交、檔案、分數、留言、通知。新課程是草稿，複製的人（超級管理員）是助教；編號與加入網址是新的。
 */
on("POST", "/activities/:id/duplicate", async (c, [id]) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以複製課程");
  const a = await access(c, id);
  needManager(a);
  const db = c.env.DB;
  const src = a.activity;
  const nid = rid(10);
  const shortNo = Number((await db.prepare("SELECT COALESCE(MAX(short_no), 0) + 1 AS n FROM activities").first<Row>())?.n ?? 1);
  const title = `${String(src.title)}（複製）`.slice(0, 60);
  const lessons = (await db.prepare("SELECT * FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const items = (await db.prepare("SELECT * FROM items WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const groups = (await db.prepare("SELECT name, short_no, position FROM groups WHERE activity_id = ? ORDER BY short_no").bind(id).all<Row>()).results;
  const lessonMap = new Map<string, string>(lessons.map((l) => [String(l.id), rid()]));
  const st = [
    db
      .prepare("INSERT INTO activities (id, title, summary, starts_on, ends_on, host, period_unit, status, late_allowed, auto_remind, peers_see_scores, theme, group_mode, group_cap, show_personal_rank, join_code, created_by, short_no) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(nid, title, src.summary ?? "", src.starts_on ?? null, src.ends_on ?? null, src.host ?? null, src.period_unit ?? "堂", src.late_allowed ?? 0, src.auto_remind ?? 0, src.peers_see_scores ?? 0, src.theme ?? "ada", src.group_mode ?? "teacher", src.group_cap ?? null, src.show_personal_rank ?? 0, String(shortNo), c.sub, shortNo),
    db.prepare("INSERT INTO members (activity_id, member_id, role, status) VALUES (?, ?, 'manager', 'active')").bind(nid, c.sub),
    ...groups.map((g) => db.prepare("INSERT INTO groups (id, activity_id, name, position, join_code, short_no) VALUES (?, ?, ?, ?, ?, ?)").bind(rid(), nid, g.name, g.position, `${shortNo}/${g.short_no}`, g.short_no)),
    ...lessons.map((l) => db.prepare("INSERT INTO lessons (id, activity_id, position, title, due_at) VALUES (?, ?, ?, ?, ?)").bind(lessonMap.get(String(l.id)), nid, l.position, l.title, l.due_at ?? null)),
    ...items.map((i) =>
      db
        .prepare("INSERT INTO items (id, activity_id, lesson_id, position, name, note, mode, per, unit, max_points, min_count, points, full_score, in_total, kinds, late_allowed, reward_cash, reward_gift, reward_sticker) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(rid(), nid, lessonMap.get(String(i.lesson_id)), i.position, i.name, i.note ?? "", i.mode, i.per ?? null, i.unit ?? "件", i.max_points ?? null, i.min_count ?? null, i.points ?? null, i.full_score ?? null, i.in_total ?? 1, i.kinds ?? "", i.late_allowed ?? null, i.reward_cash ?? null, i.reward_gift ?? "", i.reward_sticker ?? ""),
    ),
    ...(await db.prepare("SELECT rank, cash, gift, sticker FROM group_rewards WHERE activity_id = ?").bind(id).all<Row>()).results.map((g) => db.prepare("INSERT INTO group_rewards (activity_id, rank, cash, gift, sticker) VALUES (?, ?, ?, ?, ?)").bind(nid, g.rank, g.cash ?? null, g.gift ?? "", g.sticker ?? "")),
  ];
  for (let k = 0; k < st.length; k += 50) await db.batch(st.slice(k, k + 50));
  return { id: nid, shortNo };
});
// 主辦單位清單（正本在會員中心）
on("GET", "/centers", async (c) => ({ centers: c.token.startsWith("dev:") ? ["測試中心"] : await centerList(c.token) }));
on("GET", "/activities/:id", async (c, [id]) => activityView(c, id));
on("PATCH", "/activities/:id", async (c, [id], req) => {
  const a = await access(c, id);
  needManager(a);
  const b = await body(req);
  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown) => {
    sets.push(`${col} = ?`);
    vals.push(v);
  };
  if ("title" in b) set("title", str(b.title, 60) || fail(400, "請填作業名稱"));
  if ("summary" in b) set("summary", str(b.summary, 500));
  const day = (v: unknown, what: string) => {
    const t = str(v, 10);
    if (t && !/^\d{4}-\d{2}-\d{2}$/.test(t)) fail(400, `${what}日期格式不正確`);
    return t || null;
  };
  if ("periodUnit" in b) {
    // 週期顯示單位：存起來，並把所有「沒有自己取名」的每一堂立刻統一改成「第一週」這種名稱
    const u = str(b.periodUnit, 3);
    if (!(PERIOD_UNITS as readonly string[]).includes(u)) fail(400, "週期單位只能是週、次、堂、個月、場、天");
    set("period_unit", u);
    const ls = (await c.env.DB.prepare("SELECT id, position, title FROM lessons WHERE activity_id = ?").bind(id).all<Row>()).results;
    const upd = ls.filter((l) => AUTO_PERIOD_TITLE.test(String(l.title))).map((l) => c.env.DB.prepare("UPDATE lessons SET title = ? WHERE id = ?").bind(periodLabel(Number(l.position), u), l.id));
    for (let k = 0; k < upd.length; k += 50) await c.env.DB.batch(upd.slice(k, k + 50));
  }
  if ("host" in b) {
    // 主辦單位：只能是會員中心「地區教育中心」清單裡的名稱（查不到清單就不能改；清除＝空字串）
    const h = str(b.host, 60);
    if (h && h !== a.activity.host) {
      const list = c.token.startsWith("dev:") ? [h] : await centerList(c.token);
      if (!list.length) fail(503, "暫時查不到主辦單位清單，請稍後再試");
      if (!list.includes(h)) fail(400, "主辦單位必須是會員中心的地區教育中心清單裡的名稱");
    }
    set("host", h || null);
  }
  if ("startsOn" in b) set("starts_on", day(b.startsOn, "開始"));
  if ("endsOn" in b) set("ends_on", day(b.endsOn, "結束"));
  if (("startsOn" in b || "endsOn" in b) && ((("startsOn" in b ? day(b.startsOn, "開始") : (a.activity.starts_on as string | null)) ?? "") > (("endsOn" in b ? day(b.endsOn, "結束") : (a.activity.ends_on as string | null)) ?? "9999"))) fail(400, "結束日期不能早於開始日期");
  if ("status" in b) {
    const st = str(b.status, 10);
    if (!["draft", "open", "closed"].includes(st)) fail(400, "狀態不正確");
    set("status", st);
  }
  if ("joinPassword" in b) {
    // 加入密碼：3～12 位純數字；空白＝取消（只能用加入連結加入）
    const pw = str(b.joinPassword, 20);
    if (pw && !JOIN_PASSWORD_RE.test(pw)) fail(400, "加入密碼要是 3～12 位數字");
    set("join_password", pw || null);
  }
  if ("lateAllowed" in b) set("late_allowed", bool(b.lateAllowed) ? 1 : 0);
  if ("autoRemind" in b) set("auto_remind", bool(b.autoRemind) ? 1 : 0);
  if ("peersSeeScores" in b) set("peers_see_scores", bool(b.peersSeeScores) ? 1 : 0);
  if ("theme" in b) {
    // 佈景主題：只有這份作業的助教能改（上面已 needManager），學員不能切換
    const th = str(b.theme, 20);
    if (!(THEME_IDS as readonly string[]).includes(th)) fail(400, "沒有這種佈景主題");
    set("theme", th);
  }
  if ("groupMode" in b) {
    const gm = str(b.groupMode, 10);
    if (!["teacher", "leader", "self"].includes(gm)) fail(400, "分組方式不正確");
    set("group_mode", gm);
  }
  if ("groupCap" in b) {
    const cap = b.groupCap === null || b.groupCap === "" ? null : Math.round(Number(b.groupCap));
    if (cap !== null && (!Number.isFinite(cap) || cap < 1 || cap > 200)) fail(400, "每組人數上限要在 1～200");
    set("group_cap", cap);
  }
  if ("showPersonalRank" in b) set("show_personal_rank", bool(b.showPersonalRank) ? 1 : 0);
  if ("retentionUntil" in b) {
    const d = str(b.retentionUntil, 10);
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(400, "日期格式不正確");
    set("retention_until", d || null);
  }
  if (!sets.length) return { ok: true };
  set("updated_at", now());
  await c.env.DB.prepare(`UPDATE activities SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  if (b.status === "open" && a.activity.status === "draft") {
    const ids = (await c.env.DB.prepare("SELECT member_id FROM members WHERE activity_id = ? AND role = 'student' AND status = 'active'").bind(id).all<Row>()).results.map((r) => String(r.member_id));
    await notify(c.env.DB, ids, "作業開放了", `「${a.activity.title}」已開放繳交。`, `/activity/${id}`);
  }
  return { ok: true };
});
