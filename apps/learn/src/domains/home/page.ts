/** 首頁：一次給齊，打開不會一塊一塊跳出來。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { type HomePage, type HomeResume, type HomeStep, type HomeTree, dayDiff, twDay } from "../../shared.ts";
import { didStmt } from "../achieve/uses.ts";
import { groveOf } from "../achieve/rank.ts";
import { type Catalog, type CourseGate, courseCard } from "../catalog/index.ts";
import { headsOf, shown } from "../find/heads.ts";
import { lessonTile } from "../find/tiles.ts";
import { type Mine, mineOf } from "./data.ts";
import { tasksFor } from "./tasks.ts";

/** 每天換一句，全站同一句。 */
export const quoteOf = (list: readonly { text: string }[], day: string): string => (list.length ? list[dayDiff("2026-01-01", day) % list.length]!.text : "");
/** 沒看完、現在還打得開的那幾支。 */
function resumeOf(cat: Catalog, g: CourseGate, open: Mine["open"]): HomeResume[] {
  const out: HomeResume[] = [];
  for (const w of open) {
    const l = cat.plays.get(w.play)?.find((x) => x.course.id === w.course) ?? cat.plays.get(w.play)?.[0];
    if (l && l.media && g.lesson(l).open) out.push({ tile: lessonTile(g, l), pos: w.pos, pct: w.pct });
    if (out.length >= 10) break;
  }
  return out;
}
/** 新會員三步：填好資料、看第一支影片、加好友。加入滿一個月或全部做完就不再出現。 */
async function stepsOf(c: Ctx, cat: Catalog, g: CourseGate, mine: Mine): Promise<HomeStep[]> {
  const v = c.viewer!;
  const today = twDay(c.ms);
  if (v.since ? dayDiff(v.since, today) > 31 : mine.total.lessons > 0) return [];
  const friends = await rows<{ n: number }>(c.chat, "SELECT COUNT(*) AS n FROM (SELECT 1 FROM chat_friends WHERE sub = ? LIMIT 1)", v.id).catch(() => null);
  const first = shown(g, cat.list, today).find((x) => x.lead?.media && g.lesson(x.lead).open) ?? null;
  const steps: HomeStep[] = [
    { key: "profile", title: "填好名字和身分", href: v.needsSetup ? "/me/join" : "/me/settings/profile", done: !v.needsSetup },
    { key: "video", title: "看第一支影片", href: first?.path ?? "/find", done: mine.total.seconds > 0 },
    { key: "friend", title: "加一位好友", href: "/chat?tab=friends", done: friends === null || (friends[0]?.n ?? 0) > 0 },
  ];
  return steps.every((s) => s.done) ? [] : steps;
}

/** GET /home */
export async function homePage(c: Ctx): Promise<HomePage> {
  const me = c.viewer?.id ?? null;
  const today = twDay(c.ms);
  const [cat, g, quotes, set, rank, heads, mine, grove] = await Promise.all([c.catalog(), c.gate(), c.settings("quotes"), c.settings("tasks"), c.settings("rank"), headsOf(c, true), me ? mineOf(c, me) : null, me ? groveOf(c).catch(() => null) : null]);
  const resume = mine ? resumeOf(cat, g, mine.open) : [];
  const [tasks, steps] = mine ? await Promise.all([tasksFor(c, set, mine.today, resume[0]?.tile.path ?? null), stepsOf(c, cat, g, mine)]) : [[], []];
  const tree: HomeTree | null = mine && { ...mine.tree, goal: set.goal };
  // 三件都做完：今天結一顆果實。
  if (tree && mine && tasks.length && tasks.every((t) => t.done) && !mine.fruit) {
    tree.fruits += 1;
    if (!c.viewing) c.after(write(c.db, [didStmt(c, me!, "fruit")]), "今天的果實");
  }
  const list = shown(g, cat.list, today).filter((x) => x.head === "courses");
  const soon = list.filter((x) => x.starts && (x.ends ?? x.starts) >= today).sort((a, b) => a.starts!.localeCompare(b.starts!));
  const fresh = list.filter((x) => !soon.includes(x) && x.items.length > 0).sort((a, b) => (b.starts ?? b.createdAt.slice(0, 10)).localeCompare(a.starts ?? a.createdAt.slice(0, 10)));
  return {
    today, tree, tasks, resume, steps, grove, quote: quoteOf(quotes.list, today),
    soon: soon.slice(0, 10).map((x) => courseCard(c, g, x)), fresh: fresh.slice(0, 10).map((x) => courseCard(c, g, x)),
    heads: heads.map((h) => ({ key: h.key, title: h.title, count: h.count, href: h.href ?? `/find?head=${h.key}` })), rank: rank.on,
  };
}
/** POST /home/water：澆水簽到，一天一次；重複按不會多算。 */
export async function water(c: Ctx): Promise<{ tree: Pick<HomeTree, "streak" | "days" | "watered" | "week"> }> {
  const me = c.me.id;
  const today = twDay(c.ms);
  await write(c.db, [st(c.db, "INSERT OR IGNORE INTO day_done (member_id, day, what, n, at) VALUES (?, ?, 'water', 1, ?)", me, today, c.now)]);
  const { tree } = await mineOf(c, me);
  return { tree: { streak: tree.streak, days: tree.days, watered: true, week: tree.week } };
}
