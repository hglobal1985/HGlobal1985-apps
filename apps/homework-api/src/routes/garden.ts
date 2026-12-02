/**
 * 後花園（杜杜龍 2026-12-02，取代原本的「展覽館」）：同一份作業所有同學的花園，一次給 App 畫成可左右拖曳、可放大縮小的地圖。
 * - 位置依總分排（一律公開）；每天結算一次（garden_ranks），同一天內不亂跳，並與前一天比較給「上升／下降」。
 * - 顯示本名（people.legal_name，沒有就退回顯示名稱）。
 * - 班主任標記的優秀作品（showcase）在對應同學的花園有記號，點了看作品。
 * - 分數：只有班主任、本人，或作業設定「同組互看分數」開著時才給（位置本身公開）。
 */
import { positionsFor, type Scored } from "../garden.ts";
import { decoLayout } from "./farm.ts";
import { memberCardInfo, memberCardInfos, memberCountry, ownRankLabel } from "../central.ts";
import { levelInfo } from "../contract.ts";
import { readLevelRules } from "./levels.ts";
import type { GardenMember, GardenPick, GardenTeacher, GardenView } from "../contract.ts";
import { type Row, access, fail, needActive, on, settings } from "../core.ts";

const n = (v: unknown) => Number(v ?? 0) || 0;
const twDay = (t = Date.now()) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10); // 台灣時間的今天

on("GET", "/activities/:id/garden", async (c, [id]): Promise<GardenView> => {
  const a = await access(c, id);
  needActive(a);
  const db = c.env.DB;
  const s = settings(a.activity);
  const day = twDay();

  const people = (
    await db
      .prepare("SELECT m.member_id, m.joined_at, m.group_id, m.is_leader, m.is_vice, g.name AS gname, p.display_name, p.legal_name, p.avatar_url FROM members m LEFT JOIN groups g ON g.id = m.group_id LEFT JOIN people p ON p.member_id = m.member_id WHERE m.activity_id = ? AND m.role = 'student' AND m.status = 'active'")
      .bind(id)
      .all<Row>()
  ).results;
  const totals = new Map<string, number>(
    (await db.prepare("SELECT s.member_id, COALESCE(SUM(s.points), 0) AS t FROM submissions s JOIN items i ON i.id = s.item_id WHERE s.activity_id = ? AND s.status = 'graded' AND i.in_total = 1 GROUP BY s.member_id").bind(id).all<Row>()).results.map((r) => [String(r.member_id), n(r.t)]),
  );
  const scored: Scored[] = people.map((p) => ({ id: String(p.member_id), total: totals.get(String(p.member_id)) ?? 0, joinedAt: String(p.joined_at ?? "") }));

  // 今天的位置：沒有就結算一次（第一個打開的人觸發）；有人當天才加入，接在最後面
  const todayRows = (await db.prepare("SELECT member_id, pos FROM garden_ranks WHERE activity_id = ? AND day = ?").bind(id, day).all<Row>()).results;
  const snapshot = todayRows.length ? new Map(todayRows.map((r) => [String(r.member_id), n(r.pos)])) : null;
  const { pos, fresh } = positionsFor(scored, snapshot);
  if (fresh || (snapshot && [...pos.keys()].some((k) => !snapshot.has(k)))) {
    const ins = [...pos.entries()].filter(([k]) => !snapshot?.has(k)).map(([k, p]) => db.prepare("INSERT OR IGNORE INTO garden_ranks (activity_id, day, member_id, pos) VALUES (?, ?, ?, ?)").bind(id, day, k, p));
    for (let i = 0; i < ins.length; i += 50) await db.batch(ins.slice(i, i + 50));
  }
  // 前一天的位置：最近一個比今天早的結算日
  const prevDay = (await db.prepare("SELECT MAX(day) AS d FROM garden_ranks WHERE activity_id = ? AND day < ?").bind(id, day).first<Row>())?.d;
  const prev = new Map<string, number>(prevDay ? (await db.prepare("SELECT member_id, pos FROM garden_ranks WHERE activity_id = ? AND day = ?").bind(id, String(prevDay)).all<Row>()).results.map((r) => [String(r.member_id), n(r.pos)]) : []);

  // 花園外觀：每個作業項目一格（依堂次、項目順序）；商店買的小動物與裝飾；班主任標記的優秀作品
  const lessons = (await db.prepare("SELECT id, title FROM lessons WHERE activity_id = ? ORDER BY position").bind(id).all<Row>()).results;
  const items = (await db.prepare("SELECT i.id, i.lesson_id FROM items i JOIN lessons l ON l.id = i.lesson_id WHERE i.activity_id = ? ORDER BY l.position, i.position").bind(id).all<Row>()).results;
  const subs = new Map<string, string>(
    (await db.prepare("SELECT member_id, item_id, status FROM submissions WHERE activity_id = ?").bind(id).all<Row>()).results.map((r) => [`${r.member_id}|${r.item_id}`, String(r.status)]),
  );
  const ids = people.map((p) => String(p.member_id));
  const cosm = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    for (const r of (await db.prepare(`SELECT member_id, item_id FROM cosmetics WHERE member_id IN (${part.map(() => "?").join(",")})`).bind(...part).all<Row>()).results) {
      const k = String(r.member_id);
      cosm.set(k, [...(cosm.get(k) ?? []), String(r.item_id)]);
    }
  }
  // 每位同學的等級（跨課程累積：所有課程已評分的分數與已繳交項目數，依等級規則換算）
  const rules = await readLevelRules(db);
  const xp = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const q = part.map(() => "?").join(",");
    for (const r of (await db.prepare(`SELECT s.member_id, COALESCE(SUM(CASE WHEN s.status = 'graded' AND it.in_total = 1 THEN s.points ELSE 0 END), 0) AS p, SUM(CASE WHEN s.status IN ('submitted','leader_ok','graded') THEN 1 ELSE 0 END) AS n FROM submissions s JOIN items it ON it.id = s.item_id WHERE s.member_id IN (${q}) GROUP BY s.member_id`).bind(...part).all<Row>()).results)
      xp.set(String(r.member_id), (Number(r.p) || 0) * rules.pointXp + (Number(r.n) || 0) * rules.submitXp);
  }
  const picks = new Map<string, GardenPick[]>();
  for (const r of (
    await db
      .prepare("SELECT sc.submission_id, s.member_id, i.name AS item_name, l.title AS lesson_title FROM showcase sc JOIN submissions s ON s.id = sc.submission_id JOIN items i ON i.id = s.item_id JOIN lessons l ON l.id = i.lesson_id WHERE sc.activity_id = ? ORDER BY sc.created_at")
      .bind(id)
      .all<Row>()
  ).results) {
    const k = String(r.member_id);
    picks.set(k, [...(picks.get(k) ?? []), { submissionId: String(r.submission_id), itemName: String(r.item_name), lessonTitle: String(r.lesson_title) }]);
  }

  const code = (st: string | undefined) => (st === "graded" ? "g" : st === "draft" ? "d" : st === "returned" ? "r" : st ? "s" : "n");
  const scoresVisible = a.teacher || s.peersSeeScores;
  const members: GardenMember[] = people
    .map((p): GardenMember => {
      const mid = String(p.member_id);
      const mine = mid === c.sub;
      const cs = cosm.get(mid) ?? [];
      return {
        memberId: mid,
        name: String(p.legal_name || p.display_name || "學員"),
        avatarUrl: (p.avatar_url as string) ?? null,
        pos: pos.get(mid) ?? 0,
        prevPos: prev.get(mid) ?? null,
        total: mine || scoresVisible ? Math.round((totals.get(mid) ?? 0) * 10) / 10 : null,
        mine,
        groupName: p.gname ? String(p.gname) : null,
        isLeader: !!p.is_leader,
        isVice: !!p.is_vice,
        ...((li) => ({ level: li.level, levelInto: li.into, levelNeed: li.need }))(levelInfo(xp.get(mid) ?? 0, rules)),
        crops: items.map((it) => code(subs.get(`${mid}|${it.id}`))).join(""),
        pet: cs.find((x) => x.startsWith("pet_")) ?? null,
        pets: cs.filter((x) => x.startsWith("pet_")),
        decos: cs.filter((x) => x.startsWith("deco_")),
        picks: picks.get(mid) ?? [],
      };
    })
    .sort((x, y) => x.pos - y.pos);
  // 班主任與助教（可能很多位）：不排名、沒有花園縮圖，只在地球上方顯示頭像、名字與獎銜（獎銜是 Amway 資料，只有本人看得到自己的）
  const staff = (
    await db
      .prepare("SELECT m.member_id, p.display_name, p.legal_name, p.avatar_url FROM members m LEFT JOIN people p ON p.member_id = m.member_id WHERE m.activity_id = ? AND m.role IN ('teacher', 'manager') AND m.status = 'active' ORDER BY m.joined_at")
      .bind(id)
      .all<Row>()
  ).results;
  // 獎銜不在這裡查（中央查詢要等外部服務、會拖慢整張地圖）：前端另外呼叫 /garden/cards 整批取得再合併（杜杜龍 2026-12-02：後花園讀取太慢）
  const teachers: GardenTeacher[] = staff.map((t) => ({ memberId: String(t.member_id), name: String(t.legal_name || t.display_name || "班主任"), avatarUrl: (t.avatar_url as string) ?? null, rank: null }));
  return { day, teachers, lessons: lessons.map((l) => ({ title: String(l.title), items: items.filter((it) => it.lesson_id === l.id).length })), scoresVisible, members };
});

/** 參觀同學花園時，他的擺設配置（這門課程的成員才看得到）。 */
on("GET", "/activities/:id/garden/:member/layout", async (c, [id, member]) => {
  const a = await access(c, id);
  needActive(a);
  const m = await c.env.DB.prepare("SELECT 1 AS x FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, member).first();
  if (!m) fail(404, "找不到這位同學");
  return decoLayout(c.env.DB, String(member));
});

/** 參觀同學花園：他的國家代碼（旗桿國旗用；查不到為 null）。 */
on("GET", "/activities/:id/garden/:member/country", async (c, [id, member]) => {
  const a = await access(c, id);
  needActive(a);
  const m = await c.env.DB.prepare("SELECT 1 AS x FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, member).first();
  if (!m) fail(404, "找不到這位同學");
  return { country: await memberCountry(c.env.CENTRAL_SERVICE_SECRET, String(member)) };
});

/** 整批的獎銜與中心（後花園一開就載入，點同學或班主任的資訊卡時立刻有資料；杜杜龍 2026-12-02）。回傳 { 會員編號: { rank, center } }。 */
on("GET", "/activities/:id/garden/cards", async (c, [id]) => {
  const a = await access(c, id);
  needActive(a);
  const rows = (await c.env.DB.prepare("SELECT member_id FROM members WHERE activity_id = ? AND status = 'active'").bind(id).all<Row>()).results;
  const subs = rows.map((r) => String(r.member_id));
  const got = await memberCardInfos(c.env.CENTRAL_SERVICE_SECRET, subs);
  const own = !c.token.startsWith("dev:") && subs.includes(c.sub) && !got.get(c.sub)?.rank ? await ownRankLabel(c.sub, c.token) : null;
  const out: Record<string, { rank: string | null; center: string | null }> = {};
  for (const s of subs) {
    const v = got.get(s) ?? { rank: null, center: null };
    out[s] = s === c.sub && !v.rank ? { rank: own, center: v.center } : v;
  }
  return out;
});

/** 點一位同學時顯示的獎銜與中心（來自會員中心；只有這門課程的成員看得到，沒有設定或讀不到為 null）。 */
on("GET", "/activities/:id/garden/:member/profile", async (c, [id, member]) => {
  const a = await access(c, id);
  needActive(a);
  const m = await c.env.DB.prepare("SELECT 1 AS x FROM members WHERE activity_id = ? AND member_id = ? AND status = 'active'").bind(id, member).first();
  if (!m) fail(404, "找不到這位同學");
  const own = member === c.sub && !c.token.startsWith("dev:") ? await ownRankLabel(c.sub, c.token) : null;
  const info = await memberCardInfo(c.env.CENTRAL_SERVICE_SECRET, String(member));
  return { rank: info.rank ?? own, center: info.center };
});
