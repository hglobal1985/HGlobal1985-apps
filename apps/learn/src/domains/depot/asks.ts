/** 管理員想要的新標籤：送出申請 → 超級管理員在「今天」的待辦按通過或不要 → 通知申請的人。 */
import type { DepotAsk, DepotTag } from "../../shared.ts";
import { isSuper } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type Job, queued } from "../../kernel/jobs.ts";
import { notified, notify, unnotify } from "../../kernel/notify.ts";
import { holders } from "../../kernel/org.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { peersOf } from "../chat/people.ts";
import { TODO_HOME } from "../notices/helper.ts";
import { makeTag, nameIn, stickTo } from "./edit.ts";
import { shelfOf } from "./items.ts";
import { markNas } from "./nas-edits.ts";
import { countTags, toTag } from "./page.ts";
import { allTags } from "./tags.ts";

type Row = { id: string; kind: "brand" | "cat"; name: string; file_id: string; member_id: string; state: "wait" | "ok" | "no"; by_id: string; created_at: string; done_at: string | null };
const KIND = { brand: "品牌", cat: "分類" } as const;
const GROUP = (id: string): string => `depot-ask:${id}`;
/** 按錯了還來得及復原：過一會才通知申請的人。 */
const TELL_AFTER = 15;

/** POST /depot/tags/ask { kind, name, file? }：已經有這個標籤就直接告訴他；同一個名字已經有人申請就不再送。 */
export async function askTag(c: Ctx): Promise<{ state: "have" | "sent" | "waiting"; tag?: DepotTag }> {
  const b = await c.body<{ kind?: unknown; name?: unknown; file?: unknown }>();
  const { kind, name } = nameIn(b.kind, b.name);
  const low = (s: string) => s.normalize("NFKC").trim().toLowerCase();
  const [book, open] = await Promise.all([allTags(c), rows<Row>(c.db, "SELECT * FROM depot_asks WHERE state = 'wait'")]);
  const had = book.list.find((t) => t.kind === kind && low(t.name) === low(name));
  if (had) return { state: "have", tag: toTag(had, countTags((await shelfOf(c)).items).get(had.no) ?? 0) };
  if (open.some((x) => x.kind === kind && low(x.name) === low(name))) return { state: "waiting" };
  const id = newId("ask");
  const n = notified(c, { type: "task", to: await holders(c, ["super_admin"]), group: GROUP(id), title: `有人申請新的${KIND[kind]}標籤`, body: `「${name}」${c.me.name}`, link: TODO_HOME });
  await write(c.db, [
    st(c.db, "INSERT INTO depot_asks (id, kind, name, file_id, member_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", id, kind, name, typeof b.file === "string" ? b.file.slice(0, 64) : "", c.me.id, c.now),
    audit(c, "depot.ask", "file", typeof b.file === "string" ? b.file.slice(0, 64) : "", `${KIND[kind]}「${name}」`), ...n.list,
  ]);
  c.after(n.wake(), "通知有新的標籤申請");
  return { state: "sent" };
}
/** GET /admin/depot/asks：還沒處理的，和最近處理過的 50 個。 */
export async function asksPage(c: Ctx): Promise<{ items: DepotAsk[] }> {
  const list = await rows<Row>(c.db, "SELECT * FROM depot_asks ORDER BY state = 'wait' DESC, COALESCE(done_at, created_at) DESC LIMIT 100");
  const [who, s] = await Promise.all([peersOf(c, list.map((r) => r.member_id)), shelfOf(c)]);
  return { items: list.map((r) => ({ id: r.id, kind: r.kind, name: r.name, by: who.get(r.member_id)!, file: s.byId.has(r.file_id) ? { id: r.file_id, name: s.byId.get(r.file_id)!.name } : null, at: r.created_at, state: r.state })) };
}
/** POST /admin/depot/asks/:id { ok }：通過＝新增標籤，順便貼到他那時候在整理的檔案。 */
export async function decide(c: Ctx): Promise<{ undo: UndoInfo }> {
  if (!isSuper(c.me)) return fail(403, "forbidden", "只有超級管理員可以決定");
  const r = (await row<Row>(c.db, "SELECT * FROM depot_asks WHERE id = ?", c.params["id"]!)) ?? notFound("這個申請");
  if (r.state !== "wait") return fail(409, "done", "這個申請已經處理過了");
  const ok = (await c.body<{ ok?: unknown }>()).ok === true;
  const tag = ok ? (await makeTag(c, r.kind, r.name)).tag : null;
  const u = undoable(c, "depot.ask", ok ? "已新增標籤" : "已回覆不新增", { id: r.id, file: tag ? r.file_id : "", tag: tag?.no ?? 0 });
  const job = queued(c, { kind: "depot.asked", key: GROUP(r.id), payload: { id: r.id }, delay: TELL_AFTER });
  await write(c.db, [
    st(c.db, "UPDATE depot_asks SET state = ?, by_id = ?, done_at = ? WHERE id = ?", ok ? "ok" : "no", c.me.id, c.now, r.id),
    ...(tag ? await stickTo(c, r.file_id, tag) : []), unnotify(c, GROUP(r.id)),
    audit(c, ok ? "depot.ask.ok" : "depot.ask.no", "file", r.file_id, `${KIND[r.kind]}「${r.name}」`), u.stmt, job.stmt,
  ]);
  c.after(job.wake(), "回覆申請標籤的人");
  return { undo: u.undo };
}
/** 復原：申請變回還沒處理；新增的標籤留著（可能已經有人在用），只從那個檔案拿下來。 */
export const undoAsk = async (c: Ctx, d: { id: string; file: string; tag: number }): Promise<void> => {
  const x = d.file ? (await shelfOf(c)).byId.get(d.file) : undefined;
  await write(c.db, [
    st(c.db, "UPDATE depot_asks SET state = 'wait', by_id = '', done_at = NULL WHERE id = ?", d.id),
    x && st(c.db, "DELETE FROM depot_file_tags WHERE tag_no = ? AND file_id IN (SELECT value FROM json_each(?))", d.tag, JSON.stringify(x.ids)),
    x && markNas(c, x.ids),
  ]);
};
/** 工作 depot.asked：告訴申請的人結果（那時候又復原了就不說）。 */
export async function tellAsk(j: Job, p: { id: string }): Promise<void> {
  const r = await row<Row>(j.db, "SELECT * FROM depot_asks WHERE id = ? AND state <> 'wait'", p.id);
  if (!r || r.member_id === r.by_id) return;
  const tag = r.state === "ok" ? (await allTags(j)).list.find((t) => t.kind === r.kind && t.name === r.name) : undefined;
  await notify(j, { type: "apply", to: r.member_id, group: GROUP(r.id), once: true, title: r.state === "ok" ? "你申請的標籤新增好了" : "你申請的標籤這次沒有新增", body: `${KIND[r.kind]}「${r.name}」`, link: tag?.path ?? "/files" });
}

export const tagTodos: TodoSource = {
  kind: "tag-ask",
  label: "新標籤申請",
  unit: "個",
  icon: "ph-tag-fill",
  tint: "blue",
  mine: async (c) => {
    if (!isSuper(c.viewer)) return { n: 0, items: [] };
    const list = await rows<Row>(c.db, "SELECT * FROM depot_asks WHERE state = 'wait' ORDER BY created_at LIMIT 50");
    if (!list.length) return { n: 0, items: [] };
    const [who, s] = await Promise.all([peersOf(c, list.map((r) => r.member_id)), shelfOf(c)]);
    return {
      n: list.length,
      items: list.map((r) => ({
        id: `tag-ask:${r.id}`, kind: "tag-ask", title: `新的${KIND[r.kind]}「${r.name}」`, at: r.created_at, link: "/admin/files?tab=tags",
        lines: [who.get(r.member_id)?.name ?? "", s.byId.has(r.file_id) ? `要貼在「${s.byId.get(r.file_id)!.name}」` : ""].filter(Boolean),
        buttons: [
          { label: "新增", path: `/admin/depot/asks/${r.id}`, body: { ok: true }, tone: "main" as const },
          { label: "不用", path: `/admin/depot/asks/${r.id}`, body: { ok: false }, tone: "no" as const },
        ],
      })),
    };
  },
  waiting: async (b) => {
    const [list, to] = await Promise.all([rows<{ id: string; at: string }>(b.db, "SELECT id, created_at AS at FROM depot_asks WHERE state = 'wait'"), holders(b, ["super_admin"])]);
    return list.map((r) => ({ id: `tag-ask:${r.id}`, at: r.at, to }));
  },
};
