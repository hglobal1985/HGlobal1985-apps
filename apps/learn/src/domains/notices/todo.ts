/**
 * 待辦：各區在 domain.ts 的 todos 登記，這裡合在一起。
 * 1. 聊天的「AI助理」和管理中心的「今天」用 myTodos（同一份）。
 * 2. 每天早上提醒一次（remindTodos）：新的一進來就已經通知過負責的人，所以只提醒「放超過一天還沒處理」的，
 *    同一批三天內不再提醒。沒有開手機通知的人收不到即時的那一次，所以隔天早上就會提醒他。
 *    剛搬完家（搬家放的記號 todo.moved）：舊網站留下來的先記著、不通知，三天後還沒處理才照平常提醒。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { notified } from "../../kernel/notify.ts";
import { todoSources } from "../../kernel/sources.ts";
import { type TodoGroup, iso, twDay, twHour } from "../../shared.ts";
import { TODO_HOME } from "./helper.ts";
import { digestAt } from "./mail-flush.ts";

const H = 3600_000;
const AGAIN_DAYS = 3;

/** 我要處理的事；某一區壞掉只少那一段（down 寫出是哪幾段），不可以整頁失敗，也不可以說成「都處理完了」。 */
export async function myTodos(c: Ctx): Promise<{ n: number; groups: TodoGroup[]; down: string[] }> {
  const down: string[] = [];
  const all = todoSources();
  const groups = await Promise.all(
    [...all.filter((s) => !s.later), ...all.filter((s) => s.later)].map(async (s): Promise<TodoGroup> => {
      try {
        return { kind: s.kind, label: s.label, icon: s.icon, tint: s.tint, ...(await s.mine(c)) };
      } catch (e) {
        down.push(s.label);
        c.after(logError(c, `待辦 ${s.kind}`, e), "待辦");
        return { kind: s.kind, label: s.label, n: 0, items: [] };
      }
    }),
  );
  return { n: groups.reduce((a, g) => a + g.n, 0), groups: groups.filter((g) => g.n), down };
}

/** 每天早上一次；回提醒了幾位。 */
export async function remindTodos(j: Job, now = Date.now()): Promise<number> {
  const rules = await j.settings("notices");
  if (!rules.todo || now < digestAt(now, rules.digestHour) || twHour(now) >= 21) return 0;
  if (!(await run(j.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES ('todo', ?)", twDay(now)))) return 0;
  const moved = (await row<{ day: string }>(j.db, "SELECT day FROM day_marks WHERE name = 'todo.moved'"))?.day;
  type Item = { id: string; at: string; kind: string };
  const per = new Map<string, Item[]>();
  for (const s of todoSources()) {
    const list = await s.waiting(j).catch((e) => void j.after(logError(j, `待辦提醒 ${s.kind}`, e), "待辦提醒"));
    for (const x of list ?? []) for (const m of new Set(x.to)) if (!m.startsWith("@")) per.set(m, [...(per.get(m) ?? []), { id: `${s.kind}:${x.id}`, at: x.at, kind: s.kind }]);
  }
  if (!per.size) return 0;
  const people = JSON.stringify([...per.keys()]);
  const IN = "(SELECT value FROM json_each(?))";
  const [last, phones] = await Promise.all([
    rows<{ m: string; items_json: string; at: string }>(j.db, `SELECT member_id AS m, items_json, at FROM todo_reminds WHERE member_id IN ${IN}`, people),
    rows<{ m: string }>(j.db, `SELECT DISTINCT member_id AS m FROM push_devices WHERE fails < 3 AND member_id IN ${IN}`, people),
  ]);
  const had = new Map(last.map((r) => [r.m, r]));
  const phone = new Set(phones.map((r) => r.m));
  const words = (list: Item[]) => todoSources().map((s) => ({ s, n: list.filter((x) => x.kind === s.kind).length })).filter((x) => x.n).map((x) => `${x.n} ${x.s.unit}${x.s.label}`).join("、");
  let sent = 0;
  let wake: (() => Promise<void>) | null = null;
  for (const [m, all] of per) {
    const due = all.filter((x) => !phone.has(m) || Date.parse(x.at) < now - 24 * H);
    const mark = (list: Item[]) =>
      st(j.db, "INSERT INTO todo_reminds (member_id, items_json, at) VALUES (?1, ?2, ?3) ON CONFLICT(member_id) DO UPDATE SET items_json = excluded.items_json, at = excluded.at", m, JSON.stringify(list.map((x) => x.id)), iso(now));
    if (moved && !due.some((x) => x.at >= moved)) {
      await write(j.db, [mark(all)]);
      continue;
    }
    if (!due.length) continue;
    const prev = had.get(m);
    const known = new Set<string>(prev ? (JSON.parse(prev.items_json) as string[]) : []);
    const again = !prev || Date.parse(prev.at) < now - AGAIN_DAYS * 24 * H + H;
    if (!again && due.every((x) => known.has(x.id))) continue;
    const n = notified(j, { type: "task", to: m, group: `todo:${twDay(now)}`, once: true, title: `有 ${due.length} 件待辦等你處理`, body: words(due), link: TODO_HOME });
    await write(j.db, [...n.list, mark(due)]);
    wake = n.wake;
    sent++;
  }
  await wake?.();
  if (moved) await run(j.db, "DELETE FROM day_marks WHERE name = 'todo.moved'");
  return sent;
}
