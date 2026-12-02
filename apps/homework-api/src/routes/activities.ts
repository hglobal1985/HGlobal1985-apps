/** 寰宇繳作業系統 API 網址：作業活動、堂與項目、加入（杜杜龍 2026-11-27 從 api.ts 拆出；這個檔被載入時就把網址登記進路由表）。 */
import { DEFAULT_KINDS, JOIN_PASSWORD_RE, KINDS, periodLabel, pointsFor, type ExploreCard, type ExploreView, type ItemMode, type LessonView } from "../contract.ts";
import { type Ctx, type Row, access, body, bool, deleteR2, dueAt, fail, groupRewardsOf, itemCard, membership, needManager, needTeacher, notify, num, on, parseReward, rid, str } from "../core.ts";

// 堂與項目
on("POST", "/activities/:id/lessons", async (c, [id], req) => {
  needManager(await access(c, id));
  const b = await body(req);
  const max = Number((await c.env.DB.prepare("SELECT COALESCE(MAX(position), 0) AS p FROM lessons WHERE activity_id = ?").bind(id).first<Row>())?.p ?? 0);
  const lid = rid();
  await c.env.DB.prepare("INSERT INTO lessons (id, activity_id, position, title, due_at) VALUES (?, ?, ?, ?, ?)").bind(lid, id, max + 1, str(b.title, 40) || periodLabel(max + 1, String((await access(c, id)).activity.period_unit || "堂")), dueAt(b.dueAt)).run();
  return { id: lid };
});
on("PATCH", "/lessons/:id", async (c, [id], req) => {
  const l = await c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first<Row>();
  if (!l) fail(404, "找不到這一堂");
  const la = await access(c, String(l!.activity_id));
  needManager(la);
  const b = await body(req);
  // 名稱留空＝回到自動名稱（第一週…）
  const autoName = periodLabel(Number(l!.position), String(la.activity.period_unit || "堂"));
  await c.env.DB.prepare("UPDATE lessons SET title = ?, due_at = ? WHERE id = ?").bind("title" in b ? str(b.title, 40) || autoName : l!.title, "dueAt" in b ? dueAt(b.dueAt) : l!.due_at, id).run();
  if ("dueAt" in b) await c.env.DB.prepare("DELETE FROM reminders_sent WHERE lesson_id = ?").bind(id).run();
  return { ok: true };
});
on("DELETE", "/lessons/:id", async (c, [id]) => {
  const l = await c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first<Row>();
  if (!l) fail(404, "找不到這一堂");
  needManager(await access(c, String(l!.activity_id)));
  const used = await c.env.DB.prepare("SELECT 1 FROM submissions s JOIN items i ON i.id = s.item_id WHERE i.lesson_id = ? LIMIT 1").bind(id).first();
  if (used) fail(400, "這一堂已經有人交作業，不能刪除");
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM items WHERE lesson_id = ?").bind(id), c.env.DB.prepare("DELETE FROM lessons WHERE id = ?").bind(id)]);
  return { ok: true };
});

export function itemFields(b: Row, base?: Row): Row {
  const mode = (("mode" in b ? str(b.mode, 10) : base?.mode) as ItemMode) ?? "count";
  if (!["count", "fixed", "pass", "score", "stars", "onsite"].includes(mode)) fail(400, "計分方式不正確");
  const pick = (k: string, col: string) => (k in b ? num(b[k]) : base ? num(base[col]) : null);
  const kindsIn = "kinds" in b && Array.isArray(b.kinds) ? (b.kinds as unknown[]).map(String).filter((k) => k in KINDS) : null;
  const kinds = mode === "onsite" ? [] : (kindsIn ?? (base ? String(base.kinds).split(",").filter(Boolean) : DEFAULT_KINDS[mode]));
  if (mode !== "onsite" && !kinds.length) fail(400, "請至少勾一種學員可以交的形態");
  const name = "name" in b ? str(b.name, 60) : String(base?.name ?? "");
  if (!name) fail(400, "請填項目名稱");
  const r: Row = {
    name,
    note: "note" in b ? str(b.note, 500) : String(base?.note ?? ""),
    mode,
    per: pick("per", "per"),
    unit: "unit" in b ? str(b.unit, 6) || "件" : String(base?.unit ?? "件"),
    max_points: pick("maxPoints", "max_points"),
    min_count: pick("minCount", "min_count"),
    points: pick("points", "points"),
    full_score: pick("fullScore", "full_score"),
    in_total: "inTotal" in b ? (bool(b.inTotal) ? 1 : 0) : base ? Number(base.in_total) : mode === "onsite" ? 0 : 1,
    kinds: kinds.join(","),
    late_allowed: "lateAllowed" in b ? (b.lateAllowed === null ? null : bool(b.lateAllowed) ? 1 : 0) : (base?.late_allowed ?? null),
  };
  const rw = parseReward(b, base ? { cash: base.reward_cash == null ? null : Number(base.reward_cash), gift: String(base.reward_gift ?? ""), sticker: String(base.reward_sticker ?? "") } : undefined);
  r.reward_cash = rw.cash;
  r.reward_gift = rw.gift;
  r.reward_sticker = rw.sticker;
  if (mode === "count" && (r.per == null || Number(r.per) <= 0)) r.per = 1;
  if (mode === "stars" && (r.per == null || Number(r.per) <= 0)) r.per = 1;
  if ((mode === "fixed" || mode === "pass") && r.points == null) r.points = 5;
  if ((mode === "score" || mode === "onsite") && (r.full_score == null || Number(r.full_score) <= 0)) r.full_score = 100;
  return r;
}
on("POST", "/lessons/:id/items", async (c, [id], req) => {
  const l = await c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first<Row>();
  if (!l) fail(404, "找不到這一堂");
  needManager(await access(c, String(l!.activity_id)));
  const f = itemFields(await body(req));
  const max = Number((await c.env.DB.prepare("SELECT COALESCE(MAX(position), 0) AS p FROM items WHERE lesson_id = ?").bind(id).first<Row>())?.p ?? 0);
  const iid = rid();
  await c.env.DB.prepare(
    "INSERT INTO items (id, activity_id, lesson_id, position, name, note, mode, per, unit, max_points, min_count, points, full_score, in_total, kinds, late_allowed, reward_cash, reward_gift, reward_sticker) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(iid, l!.activity_id, id, max + 1, f.name, f.note, f.mode, f.per, f.unit, f.max_points, f.min_count, f.points, f.full_score, f.in_total, f.kinds, f.late_allowed, f.reward_cash, f.reward_gift, f.reward_sticker)
    .run();
  return { id: iid };
});
on("PATCH", "/items/:id", async (c, [id], req) => {
  const it = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!it) fail(404, "找不到這個項目");
  needManager(await access(c, String(it!.activity_id)));
  const f = itemFields(await body(req), it!);
  const graded = await c.env.DB.prepare("SELECT 1 FROM submissions WHERE item_id = ? AND status = 'graded' LIMIT 1").bind(id).first();
  if (graded && f.mode !== it!.mode) fail(400, "已經有人被評分，不能再換計分方式");
  await c.env.DB.prepare("UPDATE items SET name = ?, note = ?, mode = ?, per = ?, unit = ?, max_points = ?, min_count = ?, points = ?, full_score = ?, in_total = ?, kinds = ?, late_allowed = ?, reward_cash = ?, reward_gift = ?, reward_sticker = ? WHERE id = ?")
    .bind(f.name, f.note, f.mode, f.per, f.unit, f.max_points, f.min_count, f.points, f.full_score, f.in_total, f.kinds, f.late_allowed, f.reward_cash, f.reward_gift, f.reward_sticker, id)
    .run();
  // 規則改了，已評分的照新規則重算（核定件數、分數、星數不變）
  if (graded) {
    const card = itemCard({ ...it!, ...f, id, lesson_id: it!.lesson_id });
    const rows = (await c.env.DB.prepare("SELECT id, approved, score, stars FROM submissions WHERE item_id = ? AND status = 'graded'").bind(id).all<Row>()).results;
    for (const r of rows) await c.env.DB.prepare("UPDATE submissions SET points = ? WHERE id = ?").bind(pointsFor(card, { approved: num(r.approved), score: num(r.score), stars: num(r.stars) }), r.id).run();
  }
  return { ok: true };
});
on("DELETE", "/items/:id", async (c, [id]) => {
  const it = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!it) fail(404, "找不到這個項目");
  needManager(await access(c, String(it!.activity_id)));
  if (await c.env.DB.prepare("SELECT 1 FROM submissions WHERE item_id = ? AND status != 'draft' LIMIT 1").bind(id).first()) fail(400, "已經有人交了，不能刪除");
  const keys = (await c.env.DB.prepare("SELECT f.r2_key FROM files f JOIN submissions s ON s.id = f.submission_id WHERE s.item_id = ? AND f.r2_key IS NOT NULL").bind(id).all<Row>()).results.map((r) => String(r.r2_key));
  await deleteR2(c.env, keys);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM files WHERE submission_id IN (SELECT id FROM submissions WHERE item_id = ?)").bind(id),
    c.env.DB.prepare("DELETE FROM submissions WHERE item_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id),
  ]);
  return { ok: true };
});
on("POST", "/items/:id/move", async (c, [id], req) => {
  const it = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first<Row>();
  if (!it) fail(404, "找不到這個項目");
  needManager(await access(c, String(it!.activity_id)));
  const dir = Number((await body(req)).dir) < 0 ? -1 : 1;
  const list = (await c.env.DB.prepare("SELECT id FROM items WHERE lesson_id = ? ORDER BY position, created_at").bind(it!.lesson_id).all<Row>()).results.map((r) => String(r.id));
  const i = list.indexOf(id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  await c.env.DB.batch(list.map((x, k) => c.env.DB.prepare("UPDATE items SET position = ? WHERE id = ?").bind(k + 1, x)));
  return { ok: true };
});

// 加入
/** 加入網址 `/join/<課程編號>` 與 `/join/<課程編號>/<組別編號>`：兩種長相共用同一套處理（join_code 欄位存的就是這個路徑）。邀請網址另有 /lead、/teach、/admin（見 /invite/:code）。 */
/** 3 位數亂數（100～999）。 */
const rnd3 = () => String(100 + Math.floor(Math.random() * 900));
const both = (method: "GET" | "POST", base: string, h: (c: Ctx, code: string) => Promise<unknown>) => {
  on(method, `${base}/:a`, (c, [a]) => h(c, a!) as Promise<never>);
  on(method, `${base}/:a/:b`, (c, [a, b]) => h(c, `${a}/${b}`) as Promise<never>);
};
both("GET", "/join", async (c, code) => {
  const a = await c.env.DB.prepare("SELECT id, title, status FROM activities WHERE join_code = ?").bind(code).first<Row>();
  const g = a ? null : await c.env.DB.prepare("SELECT g.id AS gid, g.name, a.id, a.title, a.status FROM groups g JOIN activities a ON a.id = g.activity_id WHERE g.join_code = ?").bind(code).first<Row>();
  const r = a ?? g;
  if (!r) fail(404, "這個連結已失效，請向管理員索取新連結");
  const m = await membership(c.env.DB, String(r!.id), c.sub);
  return { activityId: r!.id, title: r!.title, groupName: g ? g.name : null, joined: m ? m.status : null };
});
both("POST", "/join", async (c, code) => {
  const db = c.env.DB;
  const a = await db.prepare("SELECT * FROM activities WHERE join_code = ?").bind(code).first<Row>();
  const g = a ? null : await db.prepare("SELECT * FROM groups WHERE join_code = ?").bind(code).first<Row>();
  const act = a ?? (g ? await db.prepare("SELECT * FROM activities WHERE id = ?").bind(g.activity_id).first<Row>() : null);
  if (!act) fail(404, "這個連結已失效，請向管理員索取新連結");
  if (act!.status === "closed") fail(400, "這份作業已結束");
  const existing = await db.prepare("SELECT * FROM members WHERE activity_id = ? AND member_id = ?").bind(act!.id, c.sub).first<Row>();
  if (!existing || existing.status === "removed") {
    await db
      .prepare("INSERT INTO members (activity_id, member_id, role, status, group_id) VALUES (?, ?, 'student', 'active', ?) ON CONFLICT(activity_id, member_id) DO UPDATE SET status = 'active', role = 'student', group_id = excluded.group_id, is_leader = 0")
      .bind(act!.id, c.sub, g ? g.id : null)
      .run();
    // 透過連結加入就直接加入、不用等核准（杜杜龍 2026-12-02）；從小組連結加入時通知該組的組長與副組長
    if (g) {
      const leaders = (await db.prepare("SELECT member_id FROM members WHERE activity_id = ? AND group_id = ? AND (is_leader = 1 OR is_vice = 1) AND status = 'active'").bind(act!.id, g.id).all<Row>()).results.map((r) => String(r.member_id));
      await notify(db, leaders, "有新組員加入", `「${act!.title}」${g.name}：有新組員透過連結加入，請到分組頁看看。`, `/groups/${act!.id}`);
    }
  } else if (g && existing.role === "student" && !existing.group_id) {
    await db.prepare("UPDATE members SET group_id = ? WHERE activity_id = ? AND member_id = ?").bind(g.id, act!.id, c.sub).run();
  }
  const m = await membership(db, String(act!.id), c.sub);
  return { activityId: act!.id, status: m?.status ?? "active" };
});
on("POST", "/activities/:id/invites", async (c, [id], req) => {
  const a = await access(c, id);
  const b = await body(req);
  const want = str(b.role, 10);
  if (want === "leader") {
    // 組長邀請：老師以上可以發，7 天內有效、只能一人使用；接受後直接成為這一組的組長（不用再等核准）
    needTeacher(a);
    const groupId = str(b.groupId, 40);
    const g = await c.env.DB.prepare("SELECT id FROM groups WHERE id = ? AND activity_id = ?").bind(groupId, id).first<Row>();
    if (!g) fail(404, "找不到這一組");
    // 網址 /lead/<課程編號>/<組別編號>-<3 位數亂數>（亂數讓別人猜不到）；同一組重新產生就取代上一個（重新計算 7 天、可再使用一次）
    const gno = (await c.env.DB.prepare("SELECT short_no FROM groups WHERE id = ?").bind(groupId).first<Row>())?.short_no;
    const code = `lead/${a.activity.short_no}/${gno}-${rnd3()}`;
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM invites WHERE activity_id = ? AND group_id = ? AND role = 'leader'").bind(id, groupId),
      c.env.DB.prepare("INSERT INTO invites (code, activity_id, role, expires_at, created_by, group_id) VALUES (?, ?, 'leader', ?, ?, ?)").bind(code, id, new Date(Date.now() + 7 * 86400_000).toISOString(), c.sub, groupId),
    ]);
    return { code, role: "leader" };
  }
  needManager(a);
  const role = want === "manager" ? "manager" : "teacher";
  // 老師邀請 /teach/<課程編號>-<3 位數亂數>、管理員邀請 /admin/<課程編號>-<3 位數亂數>；重新產生就取代上一個（重新計算 24 小時）
  const code = `${role === "manager" ? "admin" : "teach"}/${a.activity.short_no}-${rnd3()}`;
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM invites WHERE activity_id = ? AND role = ? AND group_id IS NULL").bind(id, role),
    c.env.DB.prepare("INSERT INTO invites (code, activity_id, role, expires_at, created_by) VALUES (?, ?, ?, ?, ?)").bind(code, id, role, new Date(Date.now() + 86400_000).toISOString(), c.sub),
  ]);
  return { code, role };
});
on("GET", "/invite/:code", async (c, [code]) => {
  const inv = await c.env.DB.prepare("SELECT i.role, i.used_by, i.expires_at, a.title, g.name AS group_name FROM invites i JOIN activities a ON a.id = i.activity_id LEFT JOIN groups g ON g.id = i.group_id WHERE i.code = ?").bind(code).first<Row>();
  if (!inv) fail(404, "找不到這個邀請");
  const valid = !inv!.used_by && Date.parse(String(inv!.expires_at)) >= Date.now();
  return { role: String(inv!.role), title: String(inv!.title), groupName: (inv!.group_name as string) ?? null, valid, usedByMe: inv!.used_by === c.sub };
});
on("POST", "/invite/:code", async (c, [code]) => {
  const db = c.env.DB;
  const inv = await db.prepare("SELECT * FROM invites WHERE code = ?").bind(code).first<Row>();
  if (!inv || inv.used_by || Date.parse(String(inv.expires_at)) < Date.now()) fail(410, inv?.role === "leader" ? "這個組長邀請已失效（7 天內、只能一人使用），請向老師索取新的" : "這個邀請已失效（24 小時內、只能一人使用）");
  const ok = await db.prepare("UPDATE invites SET used_by = ? WHERE code = ? AND used_by IS NULL").bind(c.sub, code).run();
  if (!ok.meta?.changes) fail(410, "這個邀請已被使用");
  if (inv!.role === "leader") {
    const me = await db.prepare("SELECT role FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(inv!.activity_id, c.sub).first<Row>();
    if (me && me.role !== "student") {
      await db.prepare("UPDATE invites SET used_by = NULL WHERE code = ?").bind(code).run();
      fail(400, "你在這份作業已經是老師或管理員，不能再當組長；請把連結交給要當組長的人");
    }
    const g = await db.prepare("SELECT id, name FROM groups WHERE id = ?").bind(inv!.group_id).first<Row>();
    if (!g) fail(404, "這一組已被刪除，請向老師索取新的邀請");
    const act = await db.prepare("SELECT title FROM activities WHERE id = ?").bind(inv!.activity_id).first<Row>();
    await db.batch([
      db.prepare("UPDATE members SET is_leader = 0 WHERE activity_id = ? AND group_id = ?").bind(inv!.activity_id, g!.id),
      db
        .prepare("INSERT INTO members (activity_id, member_id, role, status, group_id, is_leader) VALUES (?, ?, 'student', 'active', ?, 1) ON CONFLICT(activity_id, member_id) DO UPDATE SET role = 'student', status = 'active', group_id = excluded.group_id, is_leader = 1, is_vice = 0")
        .bind(inv!.activity_id, c.sub, g!.id),
    ]);
    await notify(db, [c.sub], "你是組長了", `「${act?.title ?? ""}」${g!.name}：到「分組」頁按「分享連結」邀請組員，組員申請後也由你核准。`, `/groups/${inv!.activity_id}`);
    return { activityId: inv!.activity_id, role: "leader" };
  }
  await db
    .prepare("INSERT INTO members (activity_id, member_id, role, status) VALUES (?, ?, ?, 'active') ON CONFLICT(activity_id, member_id) DO UPDATE SET role = excluded.role, status = 'active', group_id = NULL, is_leader = 0")
    .bind(inv!.activity_id, c.sub, inv!.role)
    .run();
  return { activityId: inv!.activity_id, role: inv!.role };
});

// ───────────── 課程公開探索與加入密碼（杜杜龍 2026-12-02） ─────────────
// 所有登入的會員都能看到全部（已開放或已結束）課程的名稱、日期、說明、每一堂與作業項目、獎勵；看不到名單、成績、繳交檔案、留言。
// 從清單加入要輸入課程密碼（3～12 位數字，管理員在課程設定自訂；沒設＝不能從清單加入）；用加入連結進來的人不用密碼。
const exploreCard = (a: Row, joined: boolean, lessons: number, students: number): ExploreCard => ({
  id: String(a.id),
  shortNo: Number(a.short_no) || 0,
  title: String(a.title),
  summary: String(a.summary ?? ""),
  host: (a.host as string) || null,
  startsOn: (a.starts_on as string) ?? null,
  endsOn: (a.ends_on as string) ?? null,
  status: a.status === "closed" ? "closed" : "open",
  joined,
  hasPassword: !!a.join_password,
  lessons,
  students,
});
on("GET", "/explore", async (c): Promise<ExploreCard[]> => {
  const db = c.env.DB;
  const rows = (await db.prepare("SELECT a.*, (SELECT COUNT(*) FROM lessons l WHERE l.activity_id = a.id) AS lessons, (SELECT COUNT(*) FROM members m WHERE m.activity_id = a.id AND m.role = 'student' AND m.status = 'active') AS students FROM activities a WHERE a.status IN ('open', 'closed') ORDER BY a.short_no DESC LIMIT 300").all<Row>()).results;
  const mine = new Set((await db.prepare("SELECT activity_id FROM members WHERE member_id = ? AND status = 'active'").bind(c.sub).all<Row>()).results.map((r) => String(r.activity_id)));
  return rows.map((a) => exploreCard(a, mine.has(String(a.id)), Number(a.lessons), Number(a.students)));
});
on("GET", "/explore/:id", async (c, [id]): Promise<ExploreView> => {
  const db = c.env.DB;
  const a = await db.prepare("SELECT * FROM activities WHERE id = ? AND status IN ('open', 'closed')").bind(id).first<Row>();
  if (!a) fail(404, "找不到這門課程");
  const m = await membership(db, id, c.sub);
  const lessons = (await db.prepare("SELECT * FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const items = (await db.prepare("SELECT * FROM items WHERE activity_id = ? ORDER BY position, created_at").bind(id).all<Row>()).results;
  const students = Number((await db.prepare("SELECT COUNT(*) AS n FROM members WHERE activity_id = ? AND role = 'student' AND status = 'active'").bind(id).first<Row>())?.n ?? 0);
  const detail: LessonView[] = lessons.map((l) => ({ id: String(l.id), position: Number(l.position), title: String(l.title), dueAt: (l.due_at as string) ?? null, items: items.filter((i) => i.lesson_id === l.id).map(itemCard) }));
  const base = exploreCard(a!, m?.status === "active", lessons.length, students);
  return { ...base, periodUnit: String(a!.period_unit || "堂") as ExploreView["periodUnit"], lessonsDetail: detail, groupRewardMode: a!.group_reward_mode === "avg" ? "avg" : "sum", groupRewards: await groupRewardsOf(db, id) };
});
/** 輸入錯誤太多次暫時鎖住（3 位數密碼只有 1000 種，不鎖很容易被猜中）：10 分鐘內錯 5 次，鎖 10 分鐘。 */
const WINDOW_MS = 600_000;
const MAX_FAILS = 5;
on("POST", "/explore/:id/join", async (c, [id], req) => {
  const db = c.env.DB;
  const a = await db.prepare("SELECT * FROM activities WHERE id = ? AND status IN ('open', 'closed')").bind(id).first<Row>();
  if (!a) fail(404, "找不到這門課程");
  if (a!.status === "closed") fail(400, "這門課程已結束，不能加入");
  const m = await membership(db, id, c.sub);
  if (m?.status === "active") return { activityId: id, status: "active" };
  const stored = a!.join_password ? String(a!.join_password) : "";
  if (!stored) fail(403, "這門課程沒有開放從清單加入，請向老師索取加入連結");
  const now = Date.now();
  const at = await db.prepare("SELECT * FROM join_attempts WHERE activity_id = ? AND member_id = ?").bind(id, c.sub).first<Row>();
  if (at && Number(at.locked_until) > now) fail(429, `密碼輸入錯誤太多次，請 ${Math.ceil((Number(at.locked_until) - now) / 60_000)} 分鐘後再試`);
  const given = str((await body(req)).password, 20);
  if (!JOIN_PASSWORD_RE.test(given) || given !== stored) {
    const fresh = !at || now - Number(at.first_at) > WINDOW_MS;
    const fails = fresh ? 1 : Number(at!.fails) + 1;
    await db.prepare("INSERT INTO join_attempts (activity_id, member_id, fails, first_at, locked_until) VALUES (?, ?, ?, ?, ?) ON CONFLICT(activity_id, member_id) DO UPDATE SET fails = excluded.fails, first_at = excluded.first_at, locked_until = excluded.locked_until")
      .bind(id, c.sub, fails, fresh ? now : Number(at!.first_at), fails >= MAX_FAILS ? now + WINDOW_MS : 0).run();
    fail(400, fails >= MAX_FAILS ? "密碼輸入錯誤太多次，請 10 分鐘後再試" : "課程密碼不正確");
  }
  await db.batch([
    db.prepare("INSERT INTO members (activity_id, member_id, role, status, group_id) VALUES (?, ?, 'student', 'active', NULL) ON CONFLICT(activity_id, member_id) DO UPDATE SET status = 'active', role = CASE WHEN members.role IN ('manager', 'teacher') THEN members.role ELSE 'student' END").bind(id, c.sub),
    db.prepare("DELETE FROM join_attempts WHERE activity_id = ? AND member_id = ?").bind(id, c.sub),
  ]);
  return { activityId: id, status: "active" };
});
// 組別獎勵（老師設定）：第幾名的組別，每位成員得到什麼；排名方式（加總／平均）
on("PUT", "/activities/:id/group-rewards", async (c, [id], req) => {
  needTeacher(await access(c, id));
  const b = await body(req);
  const db = c.env.DB;
  const st: ReturnType<typeof db.prepare>[] = [];
  if ("mode" in b) {
    const mode = str(b.mode, 4);
    if (mode !== "sum" && mode !== "avg") fail(400, "排名方式只能是加總或平均");
    st.push(db.prepare("UPDATE activities SET group_reward_mode = ? WHERE id = ?").bind(mode, id));
  }
  if ("rewards" in b) {
    if (!Array.isArray(b.rewards) || b.rewards.length > 10) fail(400, "組別獎勵最多設定 10 個名次");
    const seen = new Set<number>();
    const rows = (b.rewards as Row[]).map((r) => {
      const rank = Math.round(Number(r.rank));
      if (!Number.isInteger(rank) || rank < 1 || rank > 10 || seen.has(rank)) fail(400, "名次要是 1～10，且不能重複");
      seen.add(rank);
      return { rank, ...parseReward(r) };
    }).filter((r) => r.cash || r.gift || r.sticker);
    st.push(db.prepare("DELETE FROM group_rewards WHERE activity_id = ?").bind(id));
    for (const r of rows) st.push(db.prepare("INSERT INTO group_rewards (activity_id, rank, cash, gift, sticker) VALUES (?, ?, ?, ?, ?)").bind(id, r.rank, r.cash, r.gift, r.sticker));
  }
  if (st.length) await db.batch(st);
  return { ok: true };
});
