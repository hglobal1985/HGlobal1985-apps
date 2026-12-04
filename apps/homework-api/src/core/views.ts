/** 繳作業 API 共用核心：資料轉換：作業卡、設定、姓名、檔案、作業內容（2026-12-04 從 core.ts 拆出）。 */
import { KINDS, PERIOD_UNITS, THEME_IDS, type PeriodUnit, type ThemeId, type ActivitySettings, type CommentView, type FileView, type GroupRewardRow, type ItemCard, type ItemMode, type Kind, type SubmissionView, type SubStatus } from "../contract.ts";
import type { D1Database } from "../env.ts";
import { type Ctx, type Row, fail, num, rid, str } from "./base.ts";
import { retentionOf } from "./notify.ts";

// ───────────── 資料轉換 ─────────────
export function itemCard(r: Row): ItemCard {
  return {
    id: String(r.id),
    lessonId: String(r.lesson_id),
    name: String(r.name),
    note: String(r.note ?? ""),
    mode: r.mode as ItemMode,
    per: num(r.per),
    unit: String(r.unit ?? "件"),
    maxPoints: num(r.max_points),
    minCount: num(r.min_count),
    points: num(r.points),
    fullScore: num(r.full_score),
    inTotal: !!r.in_total,
    kinds: String(r.kinds ?? "").split(",").filter((k) => k in KINDS) as Kind[],
    lateAllowed: r.late_allowed == null ? null : !!r.late_allowed,
    reward: { cash: r.reward_cash == null || Number(r.reward_cash) <= 0 ? null : Number(r.reward_cash), gift: String(r.reward_gift ?? ""), sticker: String(r.reward_sticker ?? "") },
  };
}
/** 實體獎勵欄位（獎金金額、禮物、貼紙）的輸入檢查；獎金空白＝沒有，必須是 1～1,000,000 的整數元。 */
export function parseReward(b: Row, base?: { cash: number | null; gift: string; sticker: string }): { cash: number | null; gift: string; sticker: string } {
  let cash = base?.cash ?? null;
  if ("cash" in b || "rewardCash" in b) {
    const v = "cash" in b ? b.cash : b.rewardCash;
    if (v === null || v === "" || v === undefined) cash = null;
    else {
      const x = Math.round(Number(v));
      if (!Number.isFinite(x) || x < 0 || x > 1_000_000) fail(400, "獎金金額要在 1～1,000,000 元");
      cash = x || null;
    }
  }
  const text = (k: string, k2: string, cur: string, max: number) => (k in b ? str(b[k], max) : k2 in b ? str(b[k2], max) : cur);
  return { cash, gift: text("gift", "rewardGift", base?.gift ?? "", 40), sticker: text("sticker", "rewardSticker", base?.sticker ?? "", 40) };
}
export async function groupRewardsOf(db: D1Database, activityId: string): Promise<GroupRewardRow[]> {
  const rows = (await db.prepare("SELECT rank, cash, gift, sticker FROM group_rewards WHERE activity_id = ? ORDER BY rank").bind(activityId).all<Row>()).results;
  return rows.map((r) => ({ rank: Number(r.rank), reward: { cash: r.cash == null ? null : Number(r.cash), gift: String(r.gift ?? ""), sticker: String(r.sticker ?? "") } }));
}
export function settings(a: Row): ActivitySettings {
  return {
    id: String(a.id),
    shortNo: Number(a.short_no) || 0,
    host: (a.host as string) || null,
    periodUnit: ((PERIOD_UNITS as readonly string[]).includes(String(a.period_unit)) ? a.period_unit : "堂") as PeriodUnit,
    title: String(a.title),
    summary: String(a.summary ?? ""),
    startsOn: (a.starts_on as string) ?? null,
    endsOn: (a.ends_on as string) ?? null,
    status: a.status as ActivitySettings["status"],
    joinCode: String(a.join_code),
    joinPassword: a.join_password ? String(a.join_password) : null,
    lateAllowed: !!a.late_allowed,
    autoRemind: !!a.auto_remind,
    peersSeeScores: !!a.peers_see_scores,
    groupMode: (["teacher", "leader", "self"].includes(String(a.group_mode)) ? a.group_mode : "teacher") as ActivitySettings["groupMode"],
    groupCap: num(a.group_cap),
    theme: ((THEME_IDS as readonly string[]).includes(String(a.theme)) ? a.theme : "ada") as ThemeId,
    showPersonalRank: !!a.show_personal_rank,
    retentionUntil: retentionOf(a),
    filesPurgedAt: (a.files_purged_at as string) ?? null,
  };
}
export async function names(db: D1Database, ids: string[]): Promise<Map<string, { name: string; avatarUrl: string | null }>> {
  const out = new Map<string, { name: string; avatarUrl: string | null }>();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 90) {
    const part = uniq.slice(i, i + 90);
    const rs = await db.prepare(`SELECT member_id, display_name, avatar_url FROM people WHERE member_id IN (${part.map(() => "?").join(",")})`).bind(...part).all<Row>();
    for (const r of rs.results) out.set(String(r.member_id), { name: String(r.display_name || ""), avatarUrl: (r.avatar_url as string) ?? null });
  }
  return out;
}
export const nameOr = (m: Map<string, { name: string }>, id: string) => m.get(id)?.name || "學員";

export function fileView(r: Row): FileView {
  const f: FileView = { id: String(r.id), kind: r.kind as Kind, name: String(r.name ?? ""), size: Number(r.size ?? 0), contentType: String(r.content_type ?? "") };
  if (r.created_at) f.createdAt = String(r.created_at);
  if (r.kind === "link") f.url = String(r.url ?? "");
  if (r.kind === "text") f.body = String(r.body ?? "");
  return f;
}
export const ROLE_LABEL: Record<string, string> = { student: "學員", teacher: "班主任", manager: "助教", leader: "組長" };

export async function submissionView(c: Ctx, s: Row, opts: { hideScores: boolean; withComments: boolean }): Promise<SubmissionView> {
  const db = c.env.DB;
  const fileRows = (await db.prepare("SELECT * FROM files WHERE submission_id = ? ORDER BY position, created_at").bind(s.id).all<Row>()).results;
  const files = fileRows.map(fileView);
  // 照片直接附上 10 分鐘有效的讀取憑證（畫面要顯示縮圖；只有看得到這份作業的人才會拿到）
  const photos = fileRows.filter((f) => f.kind === "photo" && f.r2_key);
  if (photos.length) {
    const exp = Date.now() + 600_000;
    const ts = photos.map((f) => ({ f, t: rid(24) }));
    await db.batch(ts.map(({ f, t }) => db.prepare("INSERT INTO tickets (id, file_id, member_id, expires_at) VALUES (?, ?, ?, ?)").bind(t, f.id, c.sub, exp)));
    for (const { f, t } of ts) {
      const v = files.find((x) => x.id === f.id);
      if (v) v.url = `/f/${t}`;
    }
  }
  let comments: CommentView[] = [];
  if (opts.withComments) {
    const rows = (await db.prepare("SELECT * FROM comments WHERE submission_id = ? AND hidden = 0 ORDER BY created_at").bind(s.id).all<Row>()).results;
    const roles = new Map<string, string>();
    if (rows.length) {
      const ms = await db.prepare("SELECT member_id, role, is_leader FROM members WHERE activity_id = ?").bind(s.activity_id).all<Row>();
      for (const m of ms.results) roles.set(String(m.member_id), m.role === "student" ? (m.is_leader ? "leader" : "student") : String(m.role));
    }
    const nm = await names(db, rows.map((r) => String(r.member_id)));
    comments = rows.map((r) => ({
      id: String(r.id),
      memberId: String(r.member_id),
      name: nameOr(nm, String(r.member_id)),
      roleLabel: ROLE_LABEL[roles.get(String(r.member_id)) ?? "manager"] ?? "助教",
      body: String(r.body),
      createdAt: String(r.created_at),
      mine: r.member_id === c.sub,
    }));
  }
  const nm = await names(db, [String(s.member_id)]);
  const hide = opts.hideScores;
  return {
    id: String(s.id),
    itemId: String(s.item_id),
    memberId: String(s.member_id),
    name: nameOr(nm, String(s.member_id)),
    status: s.status as SubStatus,
    declared: num(s.declared),
    approved: hide ? null : num(s.approved),
    note: String(s.note ?? ""),
    points: hide ? null : num(s.points),
    score: hide ? null : num(s.score),
    stars: hide ? null : num(s.stars),
    comment: hide ? "" : String(s.comment ?? ""),
    leaderNote: String(s.leader_note ?? ""),
    gradedAt: hide ? null : ((s.graded_at as string) ?? null),
    submittedAt: (s.submitted_at as string) ?? null,
    late: !!s.late,
    files,
    comments,
  };
}

export async function totalOf(db: D1Database, activityId: string, sub: string): Promise<number> {
  const r = await db
    .prepare("SELECT COALESCE(SUM(s.points), 0) AS t FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.activity_id = ? AND s.member_id = ? AND s.status = 'graded' AND i.in_total = 1")
    .bind(activityId, sub)
    .first<Row>();
  return Math.round(Number(r?.t ?? 0) * 10) / 10;
}

/**
 * 通知這門課程的班主任與助教（作業流程：學員繳交 → 先通知組長 → 組長確認 OK 後才通知班主任審核與評分；沒有組長的組或沒分組的學員，送出就直接通知班主任）。
 */
