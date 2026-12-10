/**
 * 花園（杜杜龍 2026-12-10）：一門課程一個花園，每朵花＝一次感謝。網址一律 /flower-garden 開頭、資料表一律 flower_ 開頭；
 * 和「後花園」（/garden、garden.ts、gifts）完全分開，可整包移除（見 docs/rules/homework-app.md「花園：移除方法」）。
 * - 誰看得到：所有登入的會員看得到每一門課程（草稿課程只有該課程的班主任助教與超級管理員）的花園與感謝內容。
 * - 誰能送：同一門課程的成員，可以感謝自己或同課程任何人；不同課程的人只能看。
 * - 次數（這裡檢查，不靠前端）：每人每天 5 次、同一天對同一人（含自己）1 次、大力表揚每人每週 2 次；刪除不會把次數還回來。
 * - 刪除：本人可刪自己送出的；班主任、助教可移除自己課程裡任何一則；超級管理員可移除全部。先進「最近刪除」（30 天），可還原或永久刪除。
 * - 通知：被別人感謝時發站內通知＋推播（同一人一天最多推播 1 次，其餘只發站內通知），不寄 Email；感謝自己不發通知。
 */
import {
  FLOWER_KIND_LABEL,
  FLOWER_KINDS,
  FLOWER_LIMITS,
  cleanMessage,
  flowerStyle,
  paletteOf,
  taipeiDay,
  taipeiWeek,
  type FlowerCourse,
  type FlowerCourses,
  type FlowerDeletedItem,
  type FlowerExport,
  type FlowerGardenView,
  type FlowerIsland,
  type FlowerItem,
  type FlowerKind,
  type FlowerPlot,
  type FlowerPlotDetail,
  type FlowerRole,
  type FlowerSeed,
  type FlowerSendResult,
} from "../flower-garden/contract.ts";
import { type Ctx, type Row, body, fail, nameOr, names, now, on, pushSoon, rid, str, superAdmin } from "../core.ts";

const n = (v: unknown) => Number(v ?? 0) || 0;
const LIVE = "deleted_at IS NULL AND purged_at IS NULL";

type Seat = { activity: Row; inCourse: boolean; staff: boolean; moderator: boolean };
/** 看得到這門課程的花園嗎？回傳我在這門課程的身分。 */
async function seat(c: Ctx, activityId: string): Promise<Seat> {
  const db = c.env.DB;
  const activity = await db.prepare("SELECT id, title, status FROM activities WHERE id = ?").bind(activityId).first<Row>();
  if (!activity) fail(404, "找不到這門課程");
  const m = await db.prepare("SELECT role, status FROM members WHERE activity_id = ? AND member_id = ?").bind(activityId, c.sub).first<Row>();
  const inCourse = m?.status === "active";
  const staff = inCourse && (m!.role === "teacher" || m!.role === "manager");
  const sa = await superAdmin(c);
  if (activity!.status === "draft" && !staff && !sa) fail(404, "找不到這門課程");
  return { activity: activity!, inCourse, staff, moderator: staff || sa };
}
/** 刪除、還原、永久刪除前先讀出那一則，並確認我可以動它。 */
async function thanksFor(c: Ctx, id: string, action: "delete" | "undo"): Promise<Row> {
  const db = c.env.DB;
  const t = await db.prepare("SELECT * FROM flower_thanks WHERE id = ? AND purged_at IS NULL").bind(id).first<Row>();
  if (!t) fail(404, "找不到這朵花");
  const s = await seat(c, String(t!.activity_id));
  const mine = t!.from_member === c.sub;
  // 還原／永久刪除：管理的人都可以；送花的人只能處理自己刪掉的（被班主任移除的不能自己還原）
  const ok = s.moderator || (mine && (action === "delete" || t!.deleted_by === c.sub));
  if (!ok) fail(403, action === "delete" ? "只有送花的人、這門課程的班主任或助教可以刪除" : "只有刪除的人、這門課程的班主任或助教可以還原");
  return t!;
}
/** 「最近刪除」放滿 30 天自動永久刪除；永久刪除留下的空殼過了一週（次數已用不到）也清掉。用到花園時順手做，不另外排程。 */
async function sweep(c: Ctx): Promise<void> {
  const db = c.env.DB;
  const old = new Date(Date.now() - FLOWER_LIMITS.trashDays * 86400_000).toISOString();
  const lastWeek = taipeiDay(Date.now() - 8 * 86400_000);
  await db.batch([
    db.prepare("DELETE FROM flower_thanks WHERE deleted_at IS NOT NULL AND deleted_at < ? AND day < ?").bind(old, lastWeek),
    db.prepare("DELETE FROM flower_thanks WHERE purged_at IS NOT NULL AND day < ?").bind(lastWeek),
  ]);
}
async function quota(c: Ctx): Promise<{ leftToday: number; bigLeft: number; sentToday: Set<string> }> {
  const db = c.env.DB;
  const today = (await db.prepare("SELECT to_member FROM flower_thanks WHERE from_member = ? AND day = ?").bind(c.sub, taipeiDay()).all<Row>()).results;
  const big = await db.prepare("SELECT COUNT(*) AS n FROM flower_thanks WHERE from_member = ? AND week = ? AND kind = 'big'").bind(c.sub, taipeiWeek()).first<Row>();
  return { leftToday: Math.max(0, FLOWER_LIMITS.perDay - today.length), bigLeft: Math.max(0, FLOWER_LIMITS.bigPerWeek - n(big?.n)), sentToday: new Set(today.map((r) => String(r.to_member))) };
}

// 課程清單＋預設打開哪一門（自己的課程；沒有就最熱鬧的那一門）
on("GET", "/flower-garden", async (c): Promise<FlowerCourses> => {
  const db = c.env.DB;
  const sa = await superAdmin(c);
  const rows = (
    await db
      .prepare(
        `SELECT a.id, a.title, a.status, a.created_at,
          (SELECT COUNT(*) FROM members m WHERE m.activity_id = a.id AND m.status = 'active') AS people,
          (SELECT COUNT(*) FROM flower_thanks f WHERE f.activity_id = a.id AND f.deleted_at IS NULL AND f.purged_at IS NULL) AS flowers,
          me.role AS my_role, me.joined_at AS my_joined
        FROM activities a LEFT JOIN members me ON me.activity_id = a.id AND me.member_id = ? AND me.status = 'active'
        ORDER BY a.created_at DESC`,
      )
      .bind(c.sub)
      .all<Row>()
  ).results;
  const seen = rows.filter((r) => (r.status !== "draft" || sa || r.my_role === "teacher" || r.my_role === "manager") && (n(r.people) > 0 || r.my_role));
  const courses: FlowerCourse[] = seen.map((r) => ({ id: String(r.id), title: String(r.title), status: String(r.status), mine: !!r.my_role, flowers: n(r.flowers), people: n(r.people) }));
  const mine = seen.filter((r) => r.my_role).sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || String(b.my_joined).localeCompare(String(a.my_joined)));
  const busiest = [...courses].filter((x) => x.status !== "draft").sort((a, b) => b.flowers - a.flowers || b.people - a.people);
  // 自己的課程排前面，其餘依熱鬧程度
  courses.sort((a, b) => Number(b.mine) - Number(a.mine) || b.flowers - a.flowers || b.people - a.people);
  return { courses, defaultId: mine[0] ? String(mine[0].id) : (busiest[0]?.id ?? null) };
});

// 一門課程的花園：主島（班主任、助教）、各分組浮島、「大家」島（沒有分組的學員）
on("GET", "/flower-garden/:id", async (c, [id]): Promise<FlowerGardenView> => {
  const s = await seat(c, id);
  const db = c.env.DB;
  c.bg(sweep(c).catch(() => undefined));
  const [ms, groups, prefs, flowers, q] = await Promise.all([
    db.prepare("SELECT member_id, role, group_id FROM members WHERE activity_id = ? AND status = 'active' ORDER BY joined_at").bind(id).all<Row>(),
    db.prepare("SELECT id, name FROM groups WHERE activity_id = ? ORDER BY position, created_at").bind(id).all<Row>(),
    db.prepare("SELECT member_id, hidden, seen_at FROM flower_prefs WHERE activity_id = ?").bind(id).all<Row>(),
    db.prepare(`SELECT from_member, to_member, style, created_at FROM flower_thanks WHERE activity_id = ? AND ${LIVE} ORDER BY created_at`).bind(id).all<Row>(),
    quota(c),
  ]);
  const hidden = new Set(prefs.results.filter((p) => p.hidden).map((p) => String(p.member_id)));
  const mySeen = prefs.results.find((p) => p.member_id === c.sub)?.seen_at as string | undefined;
  const nm = await names(db, ms.results.map((m) => String(m.member_id)));
  const bloomsOf = new Map<string, string[]>();
  const thankersOf = new Map<string, Set<string>>();
  let total = 0;
  let newCount = 0;
  for (const f of flowers.results) {
    const to = String(f.to_member);
    const self = f.from_member === to;
    bloomsOf.set(to, [...(bloomsOf.get(to) ?? []), `${f.style}${self ? "*" : ""}`]);
    if (!self) thankersOf.set(to, (thankersOf.get(to) ?? new Set()).add(String(f.from_member)));
    total += 1;
    if (to === c.sub && !self && (!mySeen || String(f.created_at) > mySeen)) newCount += 1;
  }
  const plot = (m: Row): FlowerPlot => {
    const mid = String(m.member_id);
    const blooms = bloomsOf.get(mid) ?? [];
    return { memberId: mid, name: nameOr(nm, mid), avatarUrl: nm.get(mid)?.avatarUrl ?? null, role: m.role as FlowerRole, palette: paletteOf(mid), blooms, count: blooms.length, thankers: thankersOf.get(mid)?.size ?? 0, mine: mid === c.sub, hidden: hidden.has(mid), thankedToday: q.sentToday.has(mid) };
  };
  // 隱藏的花圃：別人看不到；本人、這門課程的班主任助教與超級管理員看得到（標示「已隱藏」，方便管理內容）
  const visible = ms.results.filter((m) => !hidden.has(String(m.member_id)) || m.member_id === c.sub || s.moderator);
  const islands: FlowerIsland[] = [];
  const staff = visible.filter((m) => m.role !== "student");
  if (staff.length) islands.push({ id: "main", name: "主島", kind: "main", plots: staff.map(plot) });
  const students = visible.filter((m) => m.role === "student");
  for (const g of groups.results) {
    const ps = students.filter((m) => m.group_id === g.id);
    if (ps.length) islands.push({ id: String(g.id), name: String(g.name), kind: "group", plots: ps.map(plot) });
  }
  const groupIds = new Set(groups.results.map((g) => String(g.id)));
  const rest = students.filter((m) => !m.group_id || !groupIds.has(String(m.group_id)));
  if (rest.length) islands.push({ id: "all", name: "大家", kind: "all", plots: rest.map(plot) });
  return {
    course: { id, title: String(s.activity.title), status: String(s.activity.status) },
    me: { memberId: c.sub, inCourse: s.inCourse, canModerate: s.moderator, hidden: hidden.has(c.sub), leftToday: q.leftToday, bigLeft: q.bigLeft, newCount: s.inCourse ? newCount : 0 },
    islands,
    total,
  };
});

// 3D 花園：這門課程看得到的每一朵花（隱藏的花圃只有本人與管理的人看得到）
on("GET", "/flower-garden/:id/seeds", async (c, [id]): Promise<FlowerSeed[]> => {
  const s = await seat(c, id);
  const db = c.env.DB;
  const hidden = new Set((await db.prepare("SELECT member_id FROM flower_prefs WHERE activity_id = ? AND hidden = 1").bind(id).all<Row>()).results.map((r) => String(r.member_id)));
  const rows = (
    await db
      .prepare(`SELECT f.id, f.from_member, f.to_member, f.kind, f.message, f.style, f.created_at FROM flower_thanks f JOIN members m ON m.activity_id = f.activity_id AND m.member_id = f.to_member AND m.status = 'active' WHERE f.activity_id = ? AND f.deleted_at IS NULL AND f.purged_at IS NULL ORDER BY f.created_at`)
      .bind(id)
      .all<Row>()
  ).results;
  return rows
    .filter((r) => !hidden.has(String(r.to_member)) || r.to_member === c.sub || s.moderator)
    .map((r) => ({ id: String(r.id), from: String(r.from_member), to: String(r.to_member), kind: r.kind as FlowerKind, message: String(r.message ?? ""), style: String(r.style), createdAt: String(r.created_at) }));
});

// 點一塊花圃：這個人收到的每朵花（誰送的、哪一天、什麼種類、那句話）
on("GET", "/flower-garden/:id/plots/:mid", async (c, [id, mid]): Promise<FlowerPlotDetail> => {
  const s = await seat(c, id);
  const db = c.env.DB;
  const m = await db.prepare("SELECT member_id, role FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, mid).first<Row>();
  if (!m) fail(404, "找不到這位成員的花圃");
  const pref = await db.prepare("SELECT hidden FROM flower_prefs WHERE activity_id = ? AND member_id = ?").bind(id, mid).first<Row>();
  const isHidden = !!pref?.hidden;
  if (isHidden && mid !== c.sub && !s.moderator) fail(404, "找不到這位成員的花圃");
  const rows = (await db.prepare(`SELECT id, from_member, to_member, kind, message, style, day, created_at FROM flower_thanks WHERE activity_id = ? AND to_member = ? AND ${LIVE} ORDER BY created_at DESC`).bind(id, mid).all<Row>()).results;
  const nm = await names(db, [mid, ...rows.map((r) => String(r.from_member))]);
  const q = await quota(c);
  const flowers: FlowerItem[] = rows.map((r) => ({
    id: String(r.id),
    from: String(r.from_member),
    fromName: nameOr(nm, String(r.from_member)),
    to: mid,
    kind: r.kind as FlowerKind,
    message: String(r.message ?? ""),
    style: String(r.style),
    day: String(r.day),
    createdAt: String(r.created_at),
    self: r.from_member === mid,
    canDelete: r.from_member === c.sub || s.moderator,
  }));
  const thankers = new Set(flowers.filter((f) => !f.self).map((f) => f.from)).size;
  return {
    plot: { memberId: mid, name: nameOr(nm, mid), avatarUrl: nm.get(mid)?.avatarUrl ?? null, role: m!.role as FlowerRole, palette: paletteOf(mid), count: flowers.length, thankers, mine: mid === c.sub, hidden: isHidden, thankedToday: q.sentToday.has(mid) },
    flowers,
  };
});

// 送花（感謝）：次數限制全部在這裡檢查
on("POST", "/flower-garden/:id/thanks", async (c, [id], req): Promise<FlowerSendResult> => {
  const s = await seat(c, id);
  if (!s.inCourse) fail(403, "只有這門課程的成員可以送花，其他課程的人只能看");
  const b = await body(req);
  const kind = str(b.kind, 10) as FlowerKind;
  if (!FLOWER_KINDS.includes(kind)) fail(400, "請選擇感謝的種類");
  const message = cleanMessage(b.message);
  if (message === null) fail(400, `那句話最多 ${FLOWER_LIMITS.messageMax} 個字`);
  const to = str(b.to, 80);
  const db = c.env.DB;
  const target = await db.prepare("SELECT member_id FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, to).first<Row>();
  if (!target) fail(404, "只能感謝同一門課程的人");
  const self = to === c.sub;
  if (!self) {
    const pref = await db.prepare("SELECT hidden FROM flower_prefs WHERE activity_id = ? AND member_id = ?").bind(id, to).first<Row>();
    if (pref?.hidden) fail(404, "找不到這位成員的花圃");
  }
  const day = taipeiDay();
  const week = taipeiWeek();
  const tid = rid();
  const style = flowerStyle(kind, to, tid);
  // 一個指令同時檢查每天 5 次、大力表揚每週 2 次；同一天同一人由唯一索引擋（同時按兩次也不會多送）
  const ins = await db
    .prepare(
      `INSERT OR IGNORE INTO flower_thanks (id, activity_id, from_member, to_member, kind, message, style, day, week, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM flower_thanks WHERE from_member = ? AND day = ?) < ?
         AND (? <> 'big' OR (SELECT COUNT(*) FROM flower_thanks WHERE from_member = ? AND week = ? AND kind = 'big') < ?)`,
    )
    .bind(tid, id, c.sub, to, kind, message, style, day, week, now(), c.sub, day, FLOWER_LIMITS.perDay, kind, c.sub, week, FLOWER_LIMITS.bigPerWeek)
    .run();
  if (!(ins.meta?.changes ?? 0)) {
    const q = await quota(c);
    if (q.sentToday.has(to)) fail(409, self ? "今天已經感謝過自己了，明天再來" : "今天已經感謝過他了，明天再來");
    if (q.leftToday <= 0) fail(429, `每天最多送 ${FLOWER_LIMITS.perDay} 次，今天的次數用完了，明天再來`);
    if (kind === "big" && q.bigLeft <= 0) fail(429, `大力表揚每週最多 ${FLOWER_LIMITS.bigPerWeek} 次，這週已經用完了`);
    fail(409, "送花沒有成功，請再試一次");
  }
  if (!self) {
    // 同一個人一天最多推播 1 次：今天已經有別人送過花，這則只發站內通知（標記成已推播）
    const before = await db.prepare("SELECT COUNT(*) AS n FROM flower_thanks WHERE to_member = ? AND day = ? AND from_member <> to_member AND id <> ?").bind(to, day, tid).first<Row>();
    const quiet = n(before?.n) > 0;
    const nm = await names(db, [c.sub]);
    const verb = kind === "big" ? "大力表揚了你" : kind === "praise" ? "讚美了你" : "謝謝你";
    const title = `${nameOr(nm, c.sub)}${verb}`.slice(0, 80);
    const text = message ? `「${message}」——${s.activity.title}的花園` : `在「${s.activity.title}」的花園送你一朵花`;
    await db
      .prepare("INSERT INTO notices (id, member_id, title, body, link, email, pushed) VALUES (?, ?, ?, ?, ?, 0, ?)")
      .bind(rid(), to, title, text.slice(0, 300), `/flower-garden?c=${encodeURIComponent(id)}&p=${encodeURIComponent(to)}`, quiet ? 1 : 0)
      .run();
    if (!quiet) pushSoon?.();
  }
  const q = await quota(c);
  return { id: tid, style, leftToday: q.leftToday, bigLeft: q.bigLeft };
});

// 刪除（進「最近刪除」）
on("DELETE", "/flower-garden/thanks/:tid", async (c, [tid]) => {
  const t = await thanksFor(c, tid, "delete");
  if (!t.deleted_at) await c.env.DB.prepare("UPDATE flower_thanks SET deleted_at = ?, deleted_by = ? WHERE id = ?").bind(now(), c.sub, tid).run();
  return { ok: true };
});
// 還原
on("POST", "/flower-garden/thanks/:tid/restore", async (c, [tid]) => {
  const t = await thanksFor(c, tid, "undo");
  if (!t.deleted_at) fail(400, "這朵花沒有被刪除");
  await c.env.DB.prepare("UPDATE flower_thanks SET deleted_at = NULL, deleted_by = NULL WHERE id = ?").bind(tid).run();
  return { ok: true };
});
// 永久刪除：內容立刻清空；只留「誰在哪天送過」到下週，次數限制才不會被「刪除再送」繞過
on("POST", "/flower-garden/thanks/:tid/purge", async (c, [tid]) => {
  const t = await thanksFor(c, tid, "undo");
  if (!t.deleted_at) fail(400, "要先刪除，才能永久刪除");
  await c.env.DB.prepare("UPDATE flower_thanks SET purged_at = ?, message = '', style = '' WHERE id = ?").bind(now(), tid).run();
  return { ok: true };
});
// 最近刪除：班主任、助教、超級管理員看這門課程全部；其他人看自己刪掉的
on("GET", "/flower-garden/:id/deleted", async (c, [id]): Promise<FlowerDeletedItem[]> => {
  const s = await seat(c, id);
  const db = c.env.DB;
  await sweep(c);
  const rows = s.moderator
    ? (await db.prepare("SELECT * FROM flower_thanks WHERE activity_id = ? AND deleted_at IS NOT NULL AND purged_at IS NULL ORDER BY deleted_at DESC").bind(id).all<Row>()).results
    : (await db.prepare("SELECT * FROM flower_thanks WHERE activity_id = ? AND deleted_at IS NOT NULL AND purged_at IS NULL AND from_member = ? AND deleted_by = ? ORDER BY deleted_at DESC").bind(id, c.sub, c.sub).all<Row>()).results;
  const nm = await names(db, rows.flatMap((r) => [String(r.from_member), String(r.to_member), String(r.deleted_by ?? "")]));
  return rows.map((r) => ({
    id: String(r.id),
    from: String(r.from_member),
    fromName: nameOr(nm, String(r.from_member)),
    to: String(r.to_member),
    toName: nameOr(nm, String(r.to_member)),
    kind: r.kind as FlowerKind,
    message: String(r.message ?? ""),
    day: String(r.day),
    deletedAt: String(r.deleted_at),
    deletedByName: r.deleted_by === c.sub ? "你" : nameOr(nm, String(r.deleted_by ?? "")),
    purgeOn: taipeiDay(Date.parse(String(r.deleted_at)) + FLOWER_LIMITS.trashDays * 86400_000),
  }));
});
// 隱藏／顯示我的花圃
on("POST", "/flower-garden/:id/hide", async (c, [id], req) => {
  const s = await seat(c, id);
  if (!s.inCourse) fail(403, "你不是這門課程的成員");
  const hidden = (await body(req)).hidden ? 1 : 0;
  await c.env.DB.prepare("INSERT INTO flower_prefs (member_id, activity_id, hidden) VALUES (?, ?, ?) ON CONFLICT(member_id, activity_id) DO UPDATE SET hidden = excluded.hidden").bind(c.sub, id, hidden).run();
  return { ok: true, hidden: !!hidden };
});
// 看過了（「你有 N 朵新花」小卡出現後呼叫）
on("POST", "/flower-garden/:id/seen", async (c, [id]) => {
  const s = await seat(c, id);
  if (!s.inCourse) return { ok: true };
  await c.env.DB.prepare("INSERT INTO flower_prefs (member_id, activity_id, seen_at) VALUES (?, ?, ?) ON CONFLICT(member_id, activity_id) DO UPDATE SET seen_at = excluded.seen_at").bind(c.sub, id, now()).run();
  return { ok: true };
});
// 班主任、助教、超級管理員匯出這門課程的所有感謝（前端轉成 CSV）
on("GET", "/flower-garden/:id/export", async (c, [id]): Promise<FlowerExport> => {
  const s = await seat(c, id);
  if (!s.moderator) fail(403, "只有這門課程的班主任或助教可以匯出");
  const db = c.env.DB;
  const rows = (await db.prepare(`SELECT from_member, to_member, kind, message, day, created_at FROM flower_thanks WHERE activity_id = ? AND ${LIVE} ORDER BY created_at`).bind(id).all<Row>()).results;
  const nm = await names(db, rows.flatMap((r) => [String(r.from_member), String(r.to_member)]));
  const time = (iso: string) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(11, 16);
  return {
    title: String(s.activity.title),
    rows: [
      ["日期", "時間", "送花的人", "收花的人", "種類", "那句話", "送給自己"],
      ...rows.map((r) => [String(r.day), time(String(r.created_at)), nameOr(nm, String(r.from_member)), nameOr(nm, String(r.to_member)), FLOWER_KIND_LABEL[r.kind as FlowerKind] ?? String(r.kind), String(r.message ?? ""), r.from_member === r.to_member ? "是" : ""]),
    ],
  };
});
