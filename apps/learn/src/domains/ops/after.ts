/** 後台「搬家以後」：沒有搬過去的資料一筆一筆打勾、上線後的六件大事要不要開始做。「今天」各有一張卡片，處理完就沒有了。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { type AfterPage, afterPage, BIG, BIG_SAY, type BigState, isBig, isSuper, iso, type OldSite } from "../../shared.ts";
import { sendFile } from "../media/range.ts";

const LINK = "/admin/after";
/** 上線幾天後才問六件大事；按「之後再說」隔幾天再問一次。 */
const ASK_AFTER = 7;
const LATER = 30;
const DAY = 86_400_000;

/** GET /admin/after */
export async function afterMove(c: Ctx): Promise<AfterPage> {
  const [list, { value }] = await Promise.all([
    rows<Parameters<typeof afterPage>[0][number]>(c.db, "SELECT id, kind, what, name, why, redo, done_at FROM moved_left ORDER BY id LIMIT 5000"),
    loadSetting(c, "after"),
  ]);
  return afterPage(list, value.big);
}
/** POST /admin/after/left { ids, done }：這幾筆處理好了／還沒。 */
export async function markLeft(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { ids, done } = await c.body<{ ids?: unknown; done?: unknown }>();
  const list = Array.isArray(ids) ? ids.filter((x): x is number => Number.isInteger(x)).slice(0, 5000) : [];
  if (!list.length) return fail(400, "bad_input", "沒有選到哪一筆");
  const on = done !== false;
  const back = undoable(c, "ops.left", on ? "已標示處理好" : "已標示還沒處理", { ids: list, done: !on });
  await write(c.db, [mark(c, list, on), back.stmt]);
  return { undo: back.undo };
}
const mark = (c: Ctx, ids: number[], on: boolean) => st(c.db, "UPDATE moved_left SET done_at = ? WHERE kind = 'row' AND id IN (SELECT value FROM json_each(?))", on ? c.now : null, JSON.stringify(ids));
export const undoLeft = async (c: Ctx, d: { ids: number[]; done: boolean }): Promise<void> => {
  await write(c.db, [mark(c, d.ids, d.done)]);
};

/** POST /admin/after/big { key, state }：六件大事要做、先不要、做好了；{ later: true }＝一個月後再問。 */
export async function answerBig(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { key, state, later } = await c.body<{ key?: unknown; state?: unknown; later?: unknown }>();
  if (later === true) return { undo: (await saveSetting(c, "after", { later: iso(c.ms + LATER * DAY) }, undefined, "一個月後再問")).undo };
  if (!isBig(key) || !Object.hasOwn(BIG_SAY, String(state))) return fail(400, "bad_input", "沒有這一件事");
  const { value } = await loadSetting(c, "after");
  const label = `「${BIG.find((b) => b.key === key)!.title}」${BIG_SAY[state as BigState]}`;
  return { undo: (await saveSetting(c, "after", { big: { ...value.big, [String(key)]: { state, at: c.now } } }, undefined, label)).undo };
}

/** GET /admin/after/old：舊網站每一頁的畫面（還沒放進檔案桶時是空的）。 */
export async function oldSite(c: Ctx): Promise<OldSite> {
  const o = await c.env.MEDIA.get("old-site/index.json");
  return o ? (JSON.parse(await new Response(o.body).text()) as OldSite) : { version: "", pages: [] };
}
/** GET /admin/after/old/:file */
export async function oldShot(c: Ctx): Promise<Response> {
  const file = c.params.file!;
  return (/^\d{1,4}\.jpg$/.test(file) && (await sendFile(c, `old-site/${file}`, { "cache-control": "private, max-age=31536000, immutable" }, "image/jpeg"))) || notFound("這張舊畫面");
}

/** 「今天」：還有幾筆沒搬過去的要重設。 */
export const leftTodo: TodoSource = {
  kind: "after.left", label: "搬家時沒有搬過去的資料", unit: "件", icon: "ph-package-fill", tint: "orange", later: true,
  mine: async (c) => {
    if (!isSuper(c.me)) return { n: 0, items: [] };
    const [n, at] = await Promise.all([
      rows<{ what: string; n: number }>(c.db, "SELECT what, COUNT(*) AS n FROM moved_left WHERE kind = 'row' AND redo <> '' AND done_at IS NULL GROUP BY what ORDER BY n DESC"),
      movedAt(c),
    ]);
    if (!n.length) return { n: 0, items: [] };
    const all = n.reduce((a, x) => a + x.n, 0);
    return { n: 1, items: [{ id: "after.left:1", kind: "after.left", title: `搬家時有 ${all} 筆資料沒有搬過去`, at: at ?? c.now, link: LINK, lines: [n.slice(0, 5).map((x) => `${x.what} ${x.n} 筆`).join("、"), "點進去看是哪一筆、要去哪裡重設，處理好就打勾。"] }] };
  },
  waiting: async () => [],
};
/** 「今天」：上線一週後，問六件大事要不要開始做（計劃裡說好要主動提醒他）。 */
export const bigTodo: TodoSource = {
  kind: "after.big", label: "上線後的六件大事", unit: "件", icon: "ph-rocket-launch-fill", tint: "purple", later: true,
  mine: async (c) => {
    if (!isSuper(c.me)) return { n: 0, items: [] };
    const at = await movedAt(c);
    if (!at || c.ms < Date.parse(at) + ASK_AFTER * DAY) return { n: 0, items: [] };
    const { value } = await loadSetting(c, "after");
    const left = BIG.filter((b) => (value.big[b.key]?.state ?? "wait") === "wait");
    if (!left.length || value.later > c.now) return { n: 0, items: [] };
    return {
      n: 1,
      items: [
        {
          id: "after.big:1", kind: "after.big", title: `新網站用得順的話，還有 ${left.length} 件事可以開始做`, at, link: LINK, lines: [left.map((b) => b.title).join("、")],
          buttons: [{ label: "一個月後再問", path: "/admin/after/big", body: { later: true }, tone: "no" }],
        },
      ],
    };
  },
  waiting: async () => [],
};
const movedAt = async (c: Ctx): Promise<string | null> => (await row<{ name: string }>(c.db, "SELECT name FROM moved_left WHERE kind = 'at' LIMIT 1"))?.name ?? null;
