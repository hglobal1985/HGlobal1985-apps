/**
 * 後花園（杜杜龍 2026-12-03 改版）：不分課程，所有曾經進入過繳作業的會員（含還沒加入任何課程的人；學員、班主任、助教）都在同一張地圖上。
 * - 位置依「經驗值」（跨所有課程累計，和等級同一套算法）由內而外排；每次打開即時計算，沒有每天結算、沒有名次圓牌。
 * - 每位的花園外觀預設畫「完成度分數最高的課程」；點開名片可下拉改看別的課程，也可進他的個人花園（唯讀）。
 * - 班主任／助教與學員一視同仁（只是名字旁多一頂皇冠）；老師標記的優秀作品綜合所有課程。
 * - 分數不公開（這裡只給等級與經驗值）。
 */
import { diamondUpCodes, memberCardInfos, memberCountry, ownRankCode, ownRankLabel } from "../central.ts";
import { levelInfo } from "../contract.ts";
import { readLevelRules } from "./levels.ts";
import { decoLayout } from "./farm.ts";
import type { GlobalGardenMember, GlobalGardenView, MemberCourseView } from "../contract.ts";
import { type Row, fail, on } from "../core.ts";
import { noteEvent } from "./gtasks.ts";

const n = (v: unknown) => Number(v ?? 0) || 0;
const code = (st: string | undefined) => (st === "graded" ? "g" : st === "draft" ? "d" : st === "returned" ? "r" : st ? "s" : "n");

on("GET", "/garden", async (c): Promise<GlobalGardenView> => {
  const db = c.env.DB;
  await noteEvent(db, c.sub, "garden");
  const people = (
    await db
      .prepare("SELECT p.member_id, MIN(m.joined_at) AS joined, MAX(CASE WHEN m.role IN ('teacher','manager') THEN 1 ELSE 0 END) AS staff, p.display_name, p.legal_name, p.avatar_url FROM people p LEFT JOIN members m ON m.member_id = p.member_id AND m.status = 'active' GROUP BY p.member_id")
      .all<Row>()
  ).results;
  const rules = await readLevelRules(db);
  // 經驗值：所有課程已評分的分數 × pointXp ＋ 已繳交項目數 × submitXp（與 /levels 同一套）
  const xpRows = (
    await db
      .prepare("SELECT s.member_id, COALESCE(SUM(CASE WHEN s.status = 'graded' AND it.in_total = 1 THEN s.points ELSE 0 END), 0) AS p, SUM(CASE WHEN s.status IN ('submitted','leader_ok','graded') THEN 1 ELSE 0 END) AS n FROM submissions s JOIN items it ON it.id = s.item_id GROUP BY s.member_id")
      .all<Row>()
  ).results;
  const xp = new Map<string, number>(xpRows.map((r) => [String(r.member_id), n(r.p) * rules.pointXp + n(r.n) * rules.submitXp]));
  // 課程：每位參加過哪些課程、各課程的作業項目順序與繳交狀態
  const acts = new Map<string, string>((await db.prepare("SELECT id, title FROM activities WHERE status != 'draft'").all<Row>()).results.map((r) => [String(r.id), String(r.title)]));
  const itemsOf = new Map<string, string[]>();
  for (const r of (await db.prepare("SELECT i.id, i.activity_id FROM items i JOIN lessons l ON l.id = i.lesson_id ORDER BY l.position, i.position").all<Row>()).results) itemsOf.set(String(r.activity_id), [...(itemsOf.get(String(r.activity_id)) ?? []), String(r.id)]);
  const subs = new Map<string, { st: string; pts: number; total: boolean }>();
  for (const r of (await db.prepare("SELECT s.member_id, s.item_id, s.status, s.points, it.in_total FROM submissions s JOIN items it ON it.id = s.item_id").all<Row>()).results) subs.set(`${r.member_id}|${r.item_id}`, { st: String(r.status), pts: n(r.points), total: r.in_total === 1 });
  const mem = (await db.prepare("SELECT member_id, activity_id FROM members WHERE status = 'active' ORDER BY joined_at").all<Row>()).results;
  const coursesOf = new Map<string, { id: string; title: string; score: number; crops: string }[]>();
  for (const r of mem) {
    const aid = String(r.activity_id);
    const title = acts.get(aid);
    if (title === undefined) continue;
    const mid = String(r.member_id);
    const ids = itemsOf.get(aid) ?? [];
    const crops = ids.map((i) => code(subs.get(`${mid}|${i}`)?.st)).join("");
    const score = ids.reduce((sum, i) => { const x = subs.get(`${mid}|${i}`); return sum + (x && x.st === "graded" && x.total ? x.pts : 0); }, 0);
    coursesOf.set(mid, [...(coursesOf.get(mid) ?? []), { id: aid, title, score: Math.round(score * 10) / 10, crops }]);
  }
  // 商店買的小動物與裝飾
  const cosm = new Map<string, string[]>();
  for (const r of (await db.prepare("SELECT member_id, item_id FROM cosmetics").all<Row>()).results) cosm.set(String(r.member_id), [...(cosm.get(String(r.member_id)) ?? []), String(r.item_id)]);
  // 優秀作品（老師標記）：綜合所有課程
  const picks = new Map<string, GlobalGardenMember["picks"]>();
  for (const r of (
    await db
      .prepare("SELECT sc.submission_id, s.member_id, i.name AS item_name, l.title AS lesson_title, a.id AS aid, a.title AS atitle FROM showcase sc JOIN submissions s ON s.id = sc.submission_id JOIN items i ON i.id = s.item_id JOIN lessons l ON l.id = i.lesson_id JOIN activities a ON a.id = s.activity_id ORDER BY sc.created_at")
      .all<Row>()
  ).results) {
    const k = String(r.member_id);
    picks.set(k, [...(picks.get(k) ?? []), { submissionId: String(r.submission_id), itemName: String(r.item_name), lessonTitle: String(r.lesson_title), courseId: String(r.aid), courseTitle: String(r.atitle) }]);
  }
  const members: GlobalGardenMember[] = people
    .map((p): GlobalGardenMember => {
      const mid = String(p.member_id);
      const cs = (coursesOf.get(mid) ?? []).sort((a, b) => b.score - a.score || b.crops.replace(/[nd]/g, "").length - a.crops.replace(/[nd]/g, "").length);
      const owned = cosm.get(mid) ?? [];
      const li = levelInfo(xp.get(mid) ?? 0, rules);
      return {
        memberId: mid,
        name: String(p.legal_name || p.display_name || "學員"),
        avatarUrl: (p.avatar_url as string) ?? null,
        pos: 0,
        xp: li.xp,
        level: li.level,
        levelInto: li.into,
        levelNeed: li.need,
        mine: mid === c.sub,
        staff: n(p.staff) === 1,
        courses: cs.map((x) => ({ id: x.id, title: x.title, score: x.score })),
        crops: cs[0]?.crops ?? "",
        pet: owned.find((x) => x.startsWith("pet_")) ?? null,
        pets: owned.filter((x) => x.startsWith("pet_")),
        decos: owned.filter((x) => x.startsWith("deco_")),
        picks: picks.get(mid) ?? [],
        joined: String(p.joined ?? "9999"), // 還沒加入任何課程的人排在同經驗值的最後
      };
    })
    .sort((x, y) => y.xp - x.xp || (x.joined < y.joined ? -1 : x.joined > y.joined ? 1 : x.memberId < y.memberId ? -1 : 1));
  members.forEach((m, i) => (m.pos = i + 1));
  return { members };
});

/** 參觀某位的某一門課程花園（唯讀）：課程名稱、每一堂的作業項目與他的繳交狀態。任何登入的人都能看（課程與作業項目本來就公開）。 */
on("GET", "/garden/:member/course/:id", async (c, [member, id]): Promise<MemberCourseView> => {
  const db = c.env.DB;
  const m = await db.prepare("SELECT 1 AS x FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, member).first();
  const a = await db.prepare("SELECT id, title, period_unit, theme FROM activities WHERE id = ? AND status != 'draft'").bind(id).first<Row>();
  if (!m || !a) return fail(404, "找不到這位同學的這門課程");
  if (member !== c.sub) await noteEvent(db, c.sub, "visit", member);
  const lessons = (await db.prepare("SELECT id, title, due_at FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const items = (await db.prepare("SELECT i.id, i.lesson_id, i.name, i.in_total FROM items i JOIN lessons l ON l.id = i.lesson_id WHERE i.activity_id = ? ORDER BY l.position, i.position").bind(id).all<Row>()).results;
  const subs = new Map<string, { st: string; pts: number }>((await db.prepare("SELECT item_id, status, points FROM submissions WHERE activity_id = ? AND member_id = ?").bind(id, member).all<Row>()).results.map((r) => [String(r.item_id), { st: String(r.status), pts: n(r.points) }]));
  return {
    activity: { id: String(a.id), title: String(a.title), periodUnit: String(a.period_unit ?? "堂"), theme: String(a.theme ?? "ada") },
    lessons: lessons.map((l) => ({
      id: String(l.id),
      title: String(l.title),
      dueAt: l.due_at ? String(l.due_at) : null,
      items: items.filter((i) => i.lesson_id === l.id).map((i) => ({ id: String(i.id), name: String(i.name), inTotal: i.in_total === 1, status: subs.get(String(i.id))?.st ?? null, points: subs.get(String(i.id))?.pts ?? null })),
    })),
  };
});

/** 參觀某位的擺設配置。 */
on("GET", "/garden/:member/layout", async (c, [member]) => decoLayout(c.env.DB, String(member)));

/** 參觀某位的花園：他的國家代碼（旗桿國旗用；查不到為 null）。 */
on("GET", "/garden/:member/country", async (c, [member]) => ({ country: await memberCountry(c.env.CENTRAL_SERVICE_SECRET, String(member)) }));

/** 整批的獎銜與中心（後花園一開就載入，點名片時立刻有資料）。回傳 { 會員編號: { rank, center } }。 */
on("GET", "/garden/cards", async (c) => {
  const subs = (await c.env.DB.prepare("SELECT DISTINCT member_id FROM members WHERE status = 'active'").all<Row>()).results.map((r) => String(r.member_id));
  const got = await memberCardInfos(c.env.CENTRAL_SERVICE_SECRET, subs, () => (c.partial = true));
  const own = !c.token.startsWith("dev:") && subs.includes(c.sub) && !got.get(c.sub)?.rank ? await ownRankLabel(c.sub, c.token) : null;
  const dev = c.token.startsWith("dev:");
  const up = dev ? undefined : await diamondUpCodes(c.token);
  const ownCode = !dev && subs.includes(c.sub) ? await ownRankCode(c.sub, c.token) : null;
  const out: Record<string, { rank: string | null; center: string | null; diamond: boolean }> = {};
  for (const s of subs) {
    const v = got.get(s) ?? { rank: null, center: null, code: null };
    const code = s === c.sub ? ownCode ?? v.code : v.code;
    out[s] = { rank: s === c.sub && !v.rank ? (own ?? null) : v.rank, center: v.center, diamond: !!code && !!up?.has(code) };
  }
  return out;
});
