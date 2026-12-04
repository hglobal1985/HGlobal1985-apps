/** 繳作業 API 共用核心：首頁、一份作業、作業項目、交作業與檔案檢查（2026-12-04 從 core.ts 拆出）。 */
import { THEME_IDS, type ThemeId, type ActivityCard, type ActivityView, type ItemView, type Kind, type Role, type SubStatus } from "../contract.ts";
import type { D1Database, Env } from "../env.ts";
import { type Access, access, membership, needActive } from "./access.ts";
import { type Ctx, type Row, fail, now, num, rid, superAdmin } from "./base.ts";
import { deadlinePassed, lateOk } from "./notify.ts";
import { itemCard, nameOr, names, settings, submissionView, totalOf } from "./views.ts";

// ───────────── 首頁 ─────────────
export async function home(c: Ctx): Promise<ActivityCard[]> {
  const db = c.env.DB;
  const sa = await superAdmin(c);
  const rows = sa
    ? (await db.prepare("SELECT a.*, m.role AS m_role, m.status AS m_status, m.group_id, m.is_leader, m.is_vice FROM activities a LEFT JOIN members m ON m.activity_id = a.id AND m.member_id = ? ORDER BY a.created_at DESC").bind(c.sub).all<Row>()).results
    : (await db.prepare("SELECT a.*, m.role AS m_role, m.status AS m_status, m.group_id, m.is_leader, m.is_vice FROM activities a JOIN members m ON m.activity_id = a.id AND m.member_id = ? WHERE m.status != 'removed' ORDER BY a.created_at DESC").bind(c.sub).all<Row>()).results;
  const out: ActivityCard[] = [];
  for (const a of rows) {
    const role: Role = sa ? "manager" : (a.m_role as Role) ?? "student";
    const teacher = role !== "student";
    if (!teacher && a.status === "draft") continue;
    const group = a.group_id ? await db.prepare("SELECT name FROM groups WHERE id = ?").bind(a.group_id).first<Row>() : null;
    const card: ActivityCard = {
      id: String(a.id),
      shortNo: Number(a.short_no) || 0,
      theme: ((THEME_IDS as readonly string[]).includes(String(a.theme)) ? a.theme : "ada") as ThemeId,
      title: String(a.title),
      startsOn: (a.starts_on as string) ?? null,
      endsOn: (a.ends_on as string) ?? null,
      status: a.status as ActivityCard["status"],
      role,
      groupName: group ? String(group.name) : null,
      isLeader: !!a.is_leader,
      isVice: !!a.is_vice,
      total: 0,
      todo: 0,
      returned: 0,
      toReview: 0,
      nextDue: null,
      filesPurged: !!a.files_purged_at,
    };
    const next = await db.prepare("SELECT title, due_at FROM lessons WHERE activity_id = ? AND due_at > ? ORDER BY due_at LIMIT 1").bind(a.id, now()).first<Row>();
    if (next) card.nextDue = { lessonTitle: String(next.title), dueAt: String(next.due_at) };
    if (teacher) {
      card.toReview = Number((await db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE activity_id = ? AND status IN ('submitted','leader_ok')").bind(a.id).first<Row>())?.n ?? 0);
    } else {
      card.total = await totalOf(db, String(a.id), c.sub);
      const st = (await db.prepare("SELECT status FROM submissions WHERE activity_id = ? AND member_id = ?").bind(a.id, c.sub).all<Row>()).results;
      card.returned = st.filter((s) => s.status === "returned").length;
      // 待繳＝已開放、還沒截止（或允許補交）、需要上傳、自己還沒送出的項目
      const open = await db
        .prepare(
          "SELECT COUNT(*) AS n FROM items i JOIN lessons l ON l.id = i.lesson_id WHERE i.activity_id = ? AND i.mode != 'onsite' AND (l.due_at IS NULL OR l.due_at > ?) AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.item_id = i.id AND s.member_id = ? AND s.status IN ('submitted','leader_ok','graded'))",
        )
        .bind(a.id, now(), c.sub)
        .first<Row>();
      card.todo = Number(open?.n ?? 0);
      if (a.is_leader || a.is_vice) card.toReview = Number((await db.prepare("SELECT COUNT(*) AS n FROM submissions s JOIN members m ON m.activity_id = s.activity_id AND m.member_id = s.member_id WHERE s.activity_id = ? AND m.group_id = ? AND s.status = 'submitted' AND s.member_id != ?").bind(a.id, a.group_id, c.sub).first<Row>())?.n ?? 0);
    }
    out.push(card);
  }
  return out;
}

// ───────────── 一份作業 ─────────────
export async function activityView(c: Ctx, id: string): Promise<ActivityView> {
  const a = await access(c, id);
  const db = c.env.DB;
  const lessons = (await db.prepare("SELECT * FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const items = (await db.prepare("SELECT * FROM items WHERE activity_id = ? ORDER BY position, created_at").bind(id).all<Row>()).results.map(itemCard);
  const subs = (await db.prepare("SELECT item_id, member_id, status, points, late FROM submissions WHERE activity_id = ?").bind(id).all<Row>()).results;
  const students = Number((await db.prepare("SELECT COUNT(*) AS n FROM members WHERE activity_id = ? AND role = 'student' AND status = 'active'").bind(id).first<Row>())?.n ?? 0);
  for (const it of items) {
    if (a.teacher) {
      const mine = subs.filter((s) => s.item_id === it.id);
      it.stats = {
        submitted: mine.filter((s) => s.status !== "draft").length,
        toReview: mine.filter((s) => s.status === "submitted" || s.status === "leader_ok").length,
        graded: mine.filter((s) => s.status === "graded").length,
        students,
      };
    } else {
      const s = subs.find((x) => x.item_id === it.id && x.member_id === c.sub);
      it.my = s ? { status: s.status as SubStatus, points: s.status === "graded" ? num(s.points) : null, late: !!s.late } : null;
    }
  }
  const group = a.m?.groupId ? await db.prepare("SELECT name FROM groups WHERE id = ?").bind(a.m.groupId).first<Row>() : null;
  return {
    activity: a.teacher ? settings(a.activity) : { ...settings(a.activity), joinCode: "", joinPassword: a.active ? settings(a.activity).joinPassword : null },
    role: a.role,
    isLeader: !!a.m?.isLeader,
    isVice: !!a.m?.isVice,
    groupId: a.m?.groupId ?? null,
    groupName: group ? String(group.name) : null,
    total: a.teacher ? 0 : await totalOf(db, id, c.sub),
    lessons: lessons.map((l) => ({ id: String(l.id), position: Number(l.position), title: String(l.title), dueAt: (l.due_at as string) ?? null, items: items.filter((i) => i.lessonId === l.id) })),
    counts: {
      students,
      groups: Number((await db.prepare("SELECT COUNT(*) AS n FROM groups WHERE activity_id = ?").bind(id).first<Row>())?.n ?? 0),
      toReview: a.teacher ? subs.filter((s) => s.status === "submitted" || s.status === "leader_ok").length : 0,
    },
  };
}

export async function loadItem(c: Ctx, itemId: string) {
  const item = await c.env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(itemId).first<Row>();
  if (!item) fail(404, "找不到這個作業項目");
  const lesson = (await c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(item!.lesson_id).first<Row>())!;
  const a = await access(c, String(item!.activity_id));
  return { item: item!, lesson, a };
}

export async function itemView(c: Ctx, itemId: string): Promise<ItemView> {
  const { item, lesson, a } = await loadItem(c, itemId);
  needActive(a);
  const db = c.env.DB;
  const card = itemCard(item);
  const passed = deadlinePassed(lesson.due_at);
  const late = lateOk(item, a.activity);
  const mineRow = await db.prepare("SELECT * FROM submissions WHERE item_id = ? AND member_id = ?").bind(itemId, c.sub).first<Row>();
  const my = mineRow ? await submissionView(c, mineRow, { hideScores: false, withComments: true }) : null;
  const purged = !!a.activity.files_purged_at;
  const status = (mineRow?.status as SubStatus) ?? null;
  const canEdit = card.mode !== "onsite" && !purged && (status === null || status === "draft" || status === "returned") && (!passed || late) && a.activity.status !== "closed";
  const view: ItemView = {
    activityId: String(a.activity.id),
    theme: settings(a.activity).theme,
    activityTitle: String(a.activity.title),
    item: card,
    lesson: { id: String(lesson.id), title: String(lesson.title), dueAt: (lesson.due_at as string) ?? null },
    role: a.role,
    isLeader: !!a.m?.isLeader,
    isVice: !!a.m?.isVice,
    deadlinePassed: passed,
    lateAllowed: late,
    canEdit,
    my,
    peers: [],
  };
  // 同組已送出（學員、組長）
  if (a.m?.groupId && !a.teacher) {
    const rows = (
      await db
        .prepare("SELECT s.id, s.member_id FROM submissions s JOIN members m ON m.activity_id = s.activity_id AND m.member_id = s.member_id WHERE s.item_id = ? AND m.group_id = ? AND s.member_id != ? AND s.status != 'draft' ORDER BY s.submitted_at")
        .bind(itemId, a.m.groupId, c.sub)
        .all<Row>()
    ).results;
    const nm = await names(db, rows.map((r) => String(r.member_id)));
    // 一次讀完同組所有人的檔案種類（原本每位組員查一次）
    const kindsBy = new Map<string, Row[]>();
    for (let i = 0; i < rows.length; i += 90) {
      const part = rows.slice(i, i + 90);
      for (const f of (await db.prepare(`SELECT submission_id, kind FROM files WHERE submission_id IN (${part.map(() => "?").join(",")})`).bind(...part.map((r) => r.id)).all<Row>()).results) {
        const k = String(f.submission_id);
        kindsBy.set(k, [...(kindsBy.get(k) ?? []), f]);
      }
    }
    for (const r of rows) {
      const fs = kindsBy.get(String(r.id)) ?? [];
      view.peers.push({ submissionId: String(r.id), memberId: String(r.member_id), name: nameOr(nm, String(r.member_id)), files: fs.length, kinds: [...new Set(fs.map((f) => f.kind as Kind))] });
    }
  }
  // 名單（班主任：全部；組長：自己這組）
  if (a.teacher || a.m?.isLeader || a.m?.isVice) {
    const ms = (
      await db
        .prepare(`SELECT m.member_id, m.group_id, g.name AS gname FROM members m LEFT JOIN groups g ON g.id = m.group_id WHERE m.activity_id = ? AND m.role = 'student' AND m.status = 'active' ${a.teacher ? "" : "AND m.group_id = ?"} ORDER BY g.position, m.joined_at`)
        .bind(...(a.teacher ? [a.activity.id] : [a.activity.id, a.m!.groupId]))
        .all<Row>()
    ).results;
    const subs = new Map((await db.prepare("SELECT * FROM submissions WHERE item_id = ?").bind(itemId).all<Row>()).results.map((s) => [String(s.member_id), s]));
    const nm = await names(db, ms.map((m) => String(m.member_id)));
    view.roster = ms.map((m) => {
      const s = subs.get(String(m.member_id));
      return {
        memberId: String(m.member_id),
        name: nameOr(nm, String(m.member_id)),
        groupName: (m.gname as string) ?? null,
        status: (s?.status as SubStatus) ?? "none",
        submissionId: s ? String(s.id) : null,
        points: s?.status === "graded" ? num(s.points) : null,
        late: !!s?.late,
      };
    });
  }
  return view;
}

/** 讀一份繳交（班主任全部、組長自己這組、同組組員只能看已送出且預設看不到分數、本人）。 */
export async function canSeeSubmission(c: Ctx, s: Row): Promise<{ a: Access; hideScores: boolean; leaderOfIt: boolean }> {
  const picked = s.status !== "draft" && !!(await c.env.DB.prepare("SELECT 1 FROM showcase WHERE submission_id = ?").bind(s.id).first());
  let a: Access;
  try {
    a = await access(c, String(s.activity_id));
    needActive(a);
  } catch (e) {
    // 優秀作品：後花園名片綜合所有課程，沒加入那門課程的登入會員也能欣賞（不顯示分數）
    if (!picked) throw e;
    const activity = (await c.env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(s.activity_id).first<Row>())!;
    return { a: { activity, m: null, role: "student", manager: false, teacher: false, active: false }, hideScores: true, leaderOfIt: false };
  }
  if (a.teacher || s.member_id === c.sub) return { a, hideScores: false, leaderOfIt: false };
  // 優秀作品：班主任挑選的範例作品，所有登入的人都能看（不顯示分數）
  if (picked) return { a, hideScores: true, leaderOfIt: false };
  const owner = await membership(c.env.DB, String(s.activity_id), String(s.member_id));
  const sameGroup = !!a.m?.groupId && owner?.groupId === a.m.groupId;
  if (!sameGroup || s.status === "draft") fail(403, "你沒有權限看這份作業");
  if (a.m?.isLeader || a.m?.isVice) return { a, hideScores: false, leaderOfIt: true };
  return { a, hideScores: !a.activity.peers_see_scores, leaderOfIt: false };
}

export async function mySubmission(c: Ctx, item: Row): Promise<Row> {
  const db = c.env.DB;
  let s = await db.prepare("SELECT * FROM submissions WHERE item_id = ? AND member_id = ?").bind(item.id, c.sub).first<Row>();
  if (!s) {
    await db.prepare("INSERT INTO submissions (id, item_id, activity_id, member_id) VALUES (?, ?, ?, ?)").bind(rid(), item.id, item.activity_id, c.sub).run();
    s = (await db.prepare("SELECT * FROM submissions WHERE item_id = ? AND member_id = ?").bind(item.id, c.sub).first<Row>())!;
  }
  return s;
}
export async function editableSubmission(c: Ctx, itemId: string) {
  const v = await loadItem(c, itemId);
  needActive(v.a);
  if (v.item.mode === "onsite") fail(400, "這一項由班主任現場登錄，不需要上傳");
  if (v.a.activity.files_purged_at) fail(400, "這份作業的檔案已刪除，不能再繳交");
  if (v.a.activity.status === "closed") fail(400, "這份作業已結束");
  if (deadlinePassed(v.lesson.due_at) && !lateOk(v.item, v.a.activity)) fail(400, "已經截止，這一項不開放補交");
  const s = await mySubmission(c, v.item);
  if (!["draft", "returned"].includes(String(s.status))) fail(400, s.status === "graded" ? "班主任已評分，不能再修改" : "已經送出，要修改請先按「收回修改」");
  return { ...v, s };
}

export function sniff(kind: Kind, bytes: Uint8Array, name: string, type: string): { ok: boolean; contentType: string } {
  const b = bytes;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const isJpeg = b[0] === 0xff && b[1] === 0xd8;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp = b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  const isHeic = b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 && ["heic", "heif"].includes(ext);
  const isMp4 = b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;
  if (kind === "photo") {
    if (isJpeg) return { ok: true, contentType: "image/jpeg" };
    if (isPng) return { ok: true, contentType: "image/png" };
    if (isWebp) return { ok: true, contentType: "image/webp" };
    if (isHeic) return { ok: true, contentType: "image/heic" };
    return { ok: false, contentType: "" };
  }
  if (kind === "video") {
    if (isMp4) return { ok: true, contentType: ext === "mov" ? "video/quicktime" : "video/mp4" };
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ok: true, contentType: "video/webm" };
    return { ok: false, contentType: "" };
  }
  // 檔案：PDF、Office、文字檔；影片不收（要用短影片）
  if (isMp4 || ["mp4", "mov", "m4v", "avi", "mkv", "webm"].includes(ext)) return { ok: false, contentType: "" };
  const map: Record<string, string> = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    txt: "text/plain; charset=utf-8",
    key: "application/octet-stream",
    pages: "application/octet-stream",
    numbers: "application/octet-stream",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
  };
  if (!map[ext]) return { ok: false, contentType: "" };
  return { ok: true, contentType: map[ext] || type || "application/octet-stream" };
}

export async function countEntries(db: D1Database, submissionId: unknown): Promise<number> {
  return Number((await db.prepare("SELECT COUNT(*) AS n FROM files WHERE submission_id = ?").bind(submissionId).first<Row>())?.n ?? 0);
}

export async function deleteR2(env: Env, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 500) {
    const part = keys.slice(i, i + 500);
    try {
      await env.FILES.delete(part);
    } catch {
      try {
        await env.FILES.delete(part);
      } catch (e) {
        console.error("r2_delete_failed", part.length, String(e).slice(0, 100));
      }
    }
  }
}
