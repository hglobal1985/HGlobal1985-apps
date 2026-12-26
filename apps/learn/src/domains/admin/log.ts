/** 後台「操作紀錄」：誰在什麼時候改了什麼。人改的和系統自動做的分開看；保留 90 天（ops/sweep.ts）。 */
import { type Card, LOG_GROUPS, logSay, type LogPage, type LogRow, norm, settingName } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { likeText, rows } from "../../kernel/db.ts";
import { unitsList } from "../../kernel/org.ts";
import { brandPath, centerPath, seriesPath } from "../catalog/cards.ts";
import { lessonPath } from "../social/talk.ts";
import { settingPath } from "./settings.ts";

const PAGE = 40;
const COLS = "audit.id, at, by_id, action, kind, target_id, detail";
type Raw = { id: number; at: string; by_id: string; action: string; kind: string; target_id: string; detail: string };

export async function logPage(c: Ctx): Promise<LogPage> {
  const who = c.q("who") ?? "";
  const text = (c.q("q") ?? "").trim();
  const group = LOG_GROUPS.find((g) => g.key === c.q("group"));
  const where = ["id < ?"];
  const args: (string | number)[] = [c.qn("after", Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER)];
  if (who) where.push("by_id = ?"), args.push(who);
  else where.push(c.q("by") === "auto" ? "by_id = ''" : "by_id <> ''");
  if (text) {
    const ids = JSON.stringify(await idsNamed(c, text));
    where.push("(detail LIKE ? ESCAPE '\\' OR target_id IN (SELECT value FROM json_each(?)) OR by_id IN (SELECT value FROM json_each(?)))");
    args.push(likeText(text), ids, ids);
  }
  const tail = `${where.join(" AND ")} ORDER BY id DESC LIMIT ${PAGE + 1}`;
  // 有選分類：每一種各拿最新的一頁（用得到 audit_kind），再合起來排。
  const got = group
    ? await rows<Raw>(c.db, `SELECT ${COLS} FROM json_each(?) k CROSS JOIN audit WHERE audit.id IN (SELECT id FROM audit WHERE kind = k.value AND ${tail}) ORDER BY audit.id DESC LIMIT ${PAGE + 1}`, JSON.stringify(group.kinds), ...args)
    : await rows<Raw>(c.db, `SELECT ${COLS} FROM audit WHERE ${tail}`, ...args);
  const list = got.slice(0, PAGE);
  return { items: await named(c, list), next: got.length > PAGE ? String(list.at(-1)!.id) : null };
}
/** 紀錄裡存的是編號：打課名、系列、中心、人名，先找出是哪幾個編號。 */
async function idsNamed(c: Ctx, text: string): Promise<string[]> {
  const t = norm(text);
  const [cat, units, people] = await Promise.all([c.catalog(), unitsList(c).catch(() => []), c.roster.people({ text, limit: 20 }).catch(() => [])]);
  const hit = (list: Iterable<{ id: string }>, name: (x: never) => string) => [...list].filter((x) => norm(name(x as never)).includes(t)).map((x) => x.id);
  return [...hit(cat.list, (x: { title: string }) => x.title), ...hit(cat.series.values(), (x: { name: string }) => x.name), ...hit(cat.brands.values(), (x: { name: string }) => x.name), ...hit(units, (x: { name: string }) => x.name), ...hit(cat.people.values(), (x: { name: string }) => x.name), ...people.map((p) => p.id)].slice(0, 300);
}
type Order = { id: string; member_id: string; course_id: string };
/** 照片的用途（photo.add 的說明記的是代碼）。 */
const USES: Record<string, string> = { cover: "封面", edm: "EDM", photo: "照片" };
/** 把編號換成名字和網址。查不到的（已經刪掉了）就空白，說明那一行通常還有寫。 */
async function named(c: Ctx, list: readonly Raw[]): Promise<LogRow[]> {
  const of = (kind: string) => [...new Set(list.filter((r) => r.kind === kind && r.target_id).map((r) => r.target_id))];
  const [cat, units, orders] = await Promise.all([
    c.catalog(),
    of("center").length ? unitsList(c).catch(() => []) : [],
    of("order").length ? rows<Order>(c.db, "SELECT id, member_id, course_id FROM orders WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(of("order"))) : [],
  ]);
  const cards = await c.roster.cards([...new Set([...list.map((r) => r.by_id), ...of("member"), ...orders.map((o) => o.member_id)].filter(Boolean))]).catch(() => new Map<string, Card>());
  const nameOf = (id: string): string => cards.get(id)?.name ?? "";
  const target = (r: Raw): [string, string] => {
    const id = r.target_id;
    if (r.kind === "course") return [cat.courses.get(id)?.title ?? "", cat.courses.get(id)?.path ?? ""];
    if (r.kind === "series") return [cat.series.get(id)?.name ?? "", cat.series.has(id) ? seriesPath(cat.series.get(id)!) : ""];
    if (r.kind === "lesson") return [cat.lessons.get(id)?.title ?? "", cat.lessons.has(id) ? lessonPath(cat.lessons.get(id)!) : ""];
    if (r.kind === "person") return [cat.people.get(id)?.name ?? "", cat.people.has(id) ? `/person/${id}` : ""];
    if (r.kind === "brand") return [cat.brands.get(id)?.name ?? "", cat.brands.has(id) ? brandPath({ id }) : ""];
    if (r.kind === "center") return [units.find((u) => u.id === id)?.name ?? "", units.some((u) => u.id === id) ? centerPath(cat, id) : ""];
    if (r.kind === "setting") return [settingName(id), settingPath(id)];
    if (r.kind === "member") return [nameOf(id), ""];
    if (r.kind === "backup") return ["", `/admin/backups/${id}`];
    if (r.kind === "order") {
      const o = orders.find((x) => x.id === id);
      return o ? [[nameOf(o.member_id) === nameOf(r.by_id) ? "" : nameOf(o.member_id), cat.courses.get(o.course_id)?.title].filter(Boolean).join("・"), cat.courses.get(o.course_id)?.path ?? ""] : ["", ""];
    }
    return ["", ""];
  };
  return list.map((r) => {
    const [name, href] = target(r);
    // 說明只是把名字再寫一次的，不用重複。
    const detail = name.split("・").includes(r.detail) ? "" : r.action.startsWith("photo.") ? (USES[r.detail] ?? r.detail) : r.detail;
    return { id: r.id, at: r.at, by: r.by_id ? { id: r.by_id, name: nameOf(r.by_id) || "已經刪除的帳號", avatar: cards.get(r.by_id)?.avatar ?? null } : null, say: logSay(r.action, r.kind), target: name, href, detail };
  });
}
