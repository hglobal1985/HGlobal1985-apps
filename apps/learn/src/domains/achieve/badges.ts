/** 我的徽章；後台「徽章任務」：新增、修改、停用、刪除、指定教材、抽選安麗影片。 */
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { type AdminBadge, BADGE_UNITS, type BadgeKind, FEATURES, type MyBadge, type MyBadges, badgeKind, badgeLine, clip, isListed, norm, twDay, wordsOf } from "../../shared.ts";
import { type Catalog, type CourseGate, seriesPath } from "../catalog/index.ts";
import { type BadgeRow, badgeRows } from "./data.ts";
import { factsOf } from "./facts.ts";
import { checkBadges, track } from "./uses.ts";

/** 指定的功能、教材、課、系列叫什麼。 */
export function targetName(cat: Catalog, b: Pick<BadgeRow, "kind" | "target">): string {
  const what = badgeKind(b.kind)?.target;
  if (what === "feature") return FEATURES[b.target as keyof typeof FEATURES]?.label ?? "已經拿掉的功能";
  if (what === "lesson") return cat.plays.get(b.target)?.[0]?.title ?? "已下架的教材";
  if (what === "course") return cat.courses.get(b.target)?.title ?? "已下架的課";
  if (what === "series") return cat.series.get(b.target)?.title || cat.series.get(b.target)?.name || "已刪除的系列";
  return "";
}
const base = (cat: Catalog, b: BadgeRow) => ({ id: b.id, title: b.title, about: b.about || badgeLine(b, targetName(cat, b)), icon: b.icon, kind: b.kind, goal: b.goal, unit: b.unit || (badgeKind(b.kind)?.unit ?? ""), target: b.target, level: b.level });

/** 指定的教材、課、系列在哪一頁；他看不到的是 null（那一枚就不列出來）。沒有指定東西的是空字串。 */
function placeOf(cat: Catalog, g: CourseGate, b: BadgeRow): string | null {
  const what = badgeKind(b.kind)?.target;
  if (what === "lesson") {
    const l = cat.plays.get(b.target)?.find((x) => g.lesson(x).open);
    const no = l?.course.nos.get(l.id);
    return l ? (no ? `${l.course.path}?${no}` : l.course.path) : null;
  }
  if (what === "course") {
    const x = cat.courses.get(b.target);
    return x && g.course(x).see && g.fits(x) ? x.path : null;
  }
  if (what === "series") {
    const s = cat.series.get(b.target);
    return s?.courses.some((x) => g.course(x).see && g.fits(x)) ? seriesPath(s) : null;
  }
  return "";
}
/** GET /badges：還沒拿到的寫目前做到多少；以前拿到、現在停發的也留著。 */
export async function myBadges(c: Ctx): Promise<MyBadges> {
  const [cat, g, book, had, now] = await Promise.all([c.catalog(), c.gate(), badgeRows(c), rows<{ badge_id: string; at: string }>(c.db, "SELECT badge_id, at FROM member_badges WHERE member_id = ?", c.me.id), factsOf(c, c.me.id)]);
  const at = new Map(had.map((r) => [r.badge_id, r.at]));
  const items = book.flatMap((b): MyBadge[] => {
    const group = badgeKind(b.kind)?.group;
    const path = placeOf(cat, g, b);
    if (!group || !(at.has(b.id) || (b.active && path !== null))) return [];
    return [{ ...base(cat, b), group, now: at.has(b.id) ? b.goal : Math.min(b.goal, now(b)), at: at.get(b.id) ?? null, path: path || null }];
  });
  // 條件已經到了、只是還沒發的，馬上補發。
  if (!c.viewing && items.some((x) => !x.at && x.now >= x.goal)) c.after(checkBadges(c, c.me.id), "補發徽章");
  track(c, "achievements_view");
  const got = items.filter((x) => x.at).sort((a, b) => b.at!.localeCompare(a.at!));
  return { got: got.length, latest: got.slice(0, 4), items };
}

const list = async (c: Ctx): Promise<AdminBadge[]> => {
  const [cat, book, got] = await Promise.all([c.catalog(), badgeRows(c), rows<{ id: string; n: number }>(c.db, "SELECT badge_id AS id, COUNT(*) AS n FROM member_badges GROUP BY badge_id")]);
  const n = new Map(got.map((r) => [r.id, r.n]));
  return book.map((b) => ({ ...base(cat, b), about: b.about, active: b.active === 1, got: n.get(b.id) ?? 0, targetName: targetName(cat, b) }));
};
/** GET /admin/badges：people＝全部會員有幾位（算「多少人拿到」）。 */
export async function adminBadges(c: Ctx): Promise<{ items: AdminBadge[]; people: number }> {
  const [items, page] = await Promise.all([list(c), c.roster.filter({ limit: 1 }).catch(() => null)]);
  return { items, people: page?.total ?? 0 };
}
/** 送來的內容整理成一列；不合規定的說清楚哪裡不對。 */
async function clean(c: Ctx, old: BadgeRow | null): Promise<Omit<BadgeRow, "id" | "pos" | "created_at">> {
  const b = { ...(old ?? {}), ...(await c.body<Partial<AdminBadge>>()) } as Partial<AdminBadge>;
  const kind = badgeKind(String(b.kind)) ?? fail(400, "bad_kind", "請選這枚徽章要做什麼");
  const cat = await c.catalog();
  const target = kind.target ? String(b.target ?? "") : "";
  const known = kind.target === "feature" ? Object.hasOwn(FEATURES, target) : kind.target === "lesson" ? cat.plays.has(target) : kind.target === "course" ? cat.courses.has(target) : kind.target === "series" ? cat.series.has(target) : true;
  if (!known && target !== old?.target) return fail(400, "no_target", kind.target === "feature" ? "請選哪一個功能" : "請選指定的內容");
  const goal = kind.one ? 1 : Math.min(100_000, Math.max(1, Math.round(Number(b.goal) || 1)));
  const unit = (BADGE_UNITS as readonly string[]).includes(String(b.unit)) ? String(b.unit) : "";
  const about = clip(String(b.about ?? "").trim(), 100);
  const row = { kind: String(b.kind) as BadgeKind, goal, unit: unit === kind.unit ? "" : unit, target, about, icon: String(b.icon ?? "").trim().slice(0, 40), level: ([1, 2, 3] as const).find((x) => x === Number(b.level)) ?? 1, active: Number(Boolean(b.active ?? 1)) };
  return { ...row, title: clip(String(b.title ?? "").trim(), 30) || clip(badgeLine({ ...row, unit: row.unit }, targetName(cat, row)), 30) };
}
const put = (c: Ctx, id: string, r: Omit<BadgeRow, "id" | "pos" | "created_at">): Stmt => st(c.db, "UPDATE badges SET title = ?, about = ?, icon = ?, kind = ?, goal = ?, unit = ?, target = ?, level = ?, active = ? WHERE id = ?", r.title, r.about, r.icon, r.kind, r.goal, r.unit, r.target, r.level, r.active, id);
const add = (c: Ctx, id: string, r: Omit<BadgeRow, "id" | "pos" | "created_at">, at = c.now): Stmt =>
  st(c.db, "INSERT OR IGNORE INTO badges (id, title, about, icon, kind, goal, unit, target, level, active, pos, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(pos), 0) + 1, ? FROM badges", id, r.title, r.about, r.icon, r.kind, r.goal, r.unit, r.target, r.level, r.active, at);
const save = async (c: Ctx, stmts: (Stmt | null)[]): Promise<void> => {
  await write(c.db, [...stmts, bump(c.db, "settings")]);
  c.fresh = true;
};
const one = async (c: Ctx): Promise<BadgeRow> => (await row<BadgeRow>(c.db, "SELECT * FROM badges WHERE id = ?", c.params.id!)) ?? notFound("這枚徽章");

/** POST /admin/badges */
export async function addBadge(c: Ctx): Promise<{ id: string; undo: UndoInfo }> {
  const r = await clean(c, null);
  const id = newId("ach");
  const back = undoable(c, "badges.new", "已新增徽章", { ids: [id] });
  await save(c, [add(c, id, r), audit(c, "badge.add", "badge", id, r.title), back.stmt]);
  return { id, undo: back.undo };
}
/** PUT /admin/badges/:id：送來哪幾項就改哪幾項。已經拿到的人不受影響。 */
export async function setBadge(c: Ctx): Promise<{ undo: UndoInfo }> {
  const old = await one(c);
  const r = await clean(c, old);
  const back = undoable(c, "badges.set", "已改好", old);
  await save(c, [put(c, old.id, r), audit(c, "badge.edit", "badge", old.id, r.title), back.stmt]);
  return { undo: back.undo };
}
/** DELETE /admin/badges/:id：會員拿到的紀錄也一起拿掉（要留著紀錄就用「停用」）。 */
export async function removeBadge(c: Ctx): Promise<{ undo: UndoInfo }> {
  const old = await one(c);
  const got = await rows<{ member_id: string; at: string }>(c.db, "SELECT member_id, at FROM member_badges WHERE badge_id = ?", old.id);
  const back = undoable(c, "badges.remove", "已刪除徽章", { row: old, got: got.map((g) => [g.member_id, g.at]) });
  await save(c, [st(c.db, "DELETE FROM badges WHERE id = ?", old.id), st(c.db, "DELETE FROM member_badges WHERE badge_id = ?", old.id), audit(c, "badge.remove", "badge", old.id, old.title), back.stmt]);
  return { undo: back.undo };
}
export const undos = {
  "badges.new": (c: Ctx, d: { ids: string[] }) => save(c, [st(c.db, "DELETE FROM badges WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(d.ids))]),
  "badges.set": (c: Ctx, r: BadgeRow) => save(c, [put(c, r.id, r)]),
  "badges.remove": (c: Ctx, d: { row: BadgeRow; got: [member: string, at: string][] }) =>
    save(c, [
      add(c, d.row.id, d.row, d.row.created_at),
      st(c.db, "UPDATE badges SET pos = ? WHERE id = ?", d.row.pos, d.row.id),
      st(c.db, "INSERT OR IGNORE INTO member_badges (member_id, badge_id, at) SELECT json_extract(value, '$[0]'), ?, json_extract(value, '$[1]') FROM json_each(?)", d.row.id, JSON.stringify(d.got)),
    ]),
};
/** GET /admin/badge-targets、/admin/tasks/targets?kind=lesson|course|series|event&q=：指定的是哪一個（最多 20 筆）；event＝還可以報名的活動。 */
export async function badgeTargets(c: Ctx): Promise<{ items: { id: string; title: string; sub: string }[] }> {
  const cat = await c.catalog();
  const words = wordsOf(c.q("q"));
  const hit = (t: string) => words.every((w) => norm(t).includes(w));
  const kind = c.q("kind");
  if (kind === "series") return { items: [...cat.series.values()].filter((s) => hit(`${s.name} ${s.title}`)).slice(0, 20).map((s) => ({ id: s.id, title: s.title || s.name, sub: `${s.courses.length} 門課` })) };
  const on = cat.list.filter(isListed);
  if (kind === "event") {
    const today = twDay(c.ms);
    const soon = on.filter((x) => x.starts && (x.ends ?? x.starts) >= today && hit(`${x.title} ${x.series?.name ?? ""}`)).sort((a, b) => a.starts!.localeCompare(b.starts!));
    return { items: soon.slice(0, 20).map((x) => ({ id: x.id, title: x.title, sub: x.starts!.replaceAll("-", "/") })) };
  }
  if (kind === "course") return { items: on.filter((x) => hit(`${x.title} ${x.series?.name ?? ""}`)).slice(0, 20).map((x) => ({ id: x.id, title: x.title, sub: `${x.learn.length} 堂` })) };
  const seen = new Set<string>();
  const items = on.flatMap((x) => x.learn.filter((l) => hit(`${l.title} ${x.title}`)).map((l) => ({ id: l.play, title: l.title, sub: x.title }))).filter((x) => !seen.has(x.id) && !!seen.add(x.id));
  return { items: items.slice(0, 20) };
}
/**
 * POST /admin/badges/draw：從安麗官方資源、品牌館的每一段隨機挑 1～2 支影片（超過 5 支挑 2 支），每支一枚徽章，看完就拿到。
 * 可以重複按：只補還沒有徽章的那幾段，不重抽、不刪已經有的。
 */
export async function drawBadges(c: Ctx): Promise<{ added: number; undo: UndoInfo | null }> {
  const [cat, book] = await Promise.all([c.catalog(), badgeRows(c)]);
  const used = new Set(book.filter((b) => b.kind === "lesson").map((b) => b.target));
  const made: { id: string; stmt: Stmt }[] = [];
  for (const x of cat.list) {
    if (!isListed(x) || x.kind !== "list" || (x.head !== "amway" && x.head !== "brands")) continue;
    const parts = [...x.blocks.map((b) => b.lessons.filter((l) => l.course === x)), x.lessons.filter((l) => !l.block)];
    for (const part of parts) {
      const videos = part.filter((l) => l.media?.type === "youtube");
      const have = videos.filter((l) => used.has(l.play)).length;
      const pool = videos.filter((l) => !used.has(l.play)).sort(() => Math.random() - 0.5);
      for (const l of pool.slice(0, Math.max(0, (videos.length > 5 ? 2 : Math.min(1, videos.length)) - have))) {
        used.add(l.play);
        const id = newId("ach");
        made.push({ id, stmt: add(c, id, { title: clip(`看完：${l.title}`, 30), about: clip(`看完「${l.title}」（${x.title}）`, 100), icon: "@amway", kind: "lesson", goal: 1, unit: "", target: l.play, level: 1, active: 1 }) });
      }
    }
  }
  if (!made.length) return { added: 0, undo: null };
  const back = undoable(c, "badges.new", `新增了 ${made.length} 枚影片徽章`, { ids: made.map((m) => m.id) });
  for (let i = 0; i < made.length; i += 50) await write(c.db, made.slice(i, i + 50).map((m) => m.stmt));
  await save(c, [audit(c, "badge.draw", "badge", "", `抽選影片徽章 ${made.length} 枚`), back.stmt]);
  return { added: made.length, undo: back.undo };
}
