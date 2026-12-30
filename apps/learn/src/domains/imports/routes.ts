/** 匯入的網址。能改這張卡教材的人，就能管這張卡的匯入；全部的清單和重複的影片在管理中心。 */
import { type FoundList, type SyncDone, type SyncEdit, type SyncMark, type SyncNew, type SyncOutDone, type SyncRow, SYNC_EVERY, canPage, cleanSync } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { loadCourse } from "../studio/load.ts";
import { publish, undoPublish } from "../studio/publish.ts";
import { canOf, deskOf } from "../studio/rules.ts";
import { decideDup, dupView, scanDups } from "./dups.ts";
import { lookAgain, tellBroken } from "./lost.ts";
import { readSource, sourceOf } from "./read.ts";
import { type OwnMark, type Raw, knownOf, marksStmt, nextRun, ownOf, rawOf, rowsOf, runSync, straysOf, takeOut } from "./sync.ts";

const NOT = "這不是播放清單或雲端資料夾的網址";
/** 這張卡的教材他能不能改。 */
async function mayFill(c: Ctx, course: string): Promise<void> {
  const d = await deskOf(c);
  if (!d.cat.courses.has(course)) return notFound("這張卡");
  if (!canOf(d, course).materials) return fail(403, "forbidden", "你沒有編輯這張卡的權限");
}
const one = async (c: Ctx, id: string): Promise<SyncRow> => (await rowsOf(c, [await rawOf(c, id)]))[0]!;
const mine = async (c: Ctx): Promise<Raw> => {
  const r = await rawOf(c, c.params.id!);
  await mayFill(c, r.course_id);
  return r;
};
function clean(b: Partial<SyncEdit>): SyncEdit {
  const every = SYNC_EVERY.some((e) => e.key === String(b.every)) ? Number(b.every) : 7;
  const wd = Number(b.weekday ?? NaN);
  return { label: String(b.label ?? "").trim().slice(0, 60), block: typeof b.block === "string" ? b.block.slice(0, 40) : "", rule: cleanSync(b.rule), every, weekday: every >= 7 && Number.isInteger(wd) && wd >= 0 && wd <= 6 ? wd : null };
}

/** 「每個月開一門課」會自己開新的課直接上架，不只是動這張卡，所以只有超級管理員可以打開；本來就開著的，改別的設定時照舊。 */
const mayMonthly = (c: Ctx, now: SyncEdit["rule"], was = false): void => void (now.monthly && !was && !canPage(c.viewer, "imports") && fail(403, "forbidden", "「每個月開一門課」只有超級管理員可以打開"));

/** 讀一份清單給人看（還沒加進去）；course＝要加進哪一張卡，會標出「這張卡加過又刪掉的」。 */
async function read(c: Ctx): Promise<FoundList> {
  const b = await c.body<{ url?: unknown; course?: unknown }>();
  const course = typeof b.course === "string" ? b.course : "";
  if (course) await mayFill(c, course);
  else if (!(await c.reach()).any) return fail(403, "forbidden", "你沒有編輯課程的權限");
  const src = sourceOf(String(b.url ?? "")) ?? fail(400, "bad_url", NOT);
  const [known, cur] = course ? await Promise.all([knownOf(c, course), loadCourse(c, course)]) : [new Map<string, SyncMark>(), null];
  return readSource(c, src, course, known, cur?.doc ?? null, await c.gate());
}
/** 設好的那一份現在讀到什麼：改規則時，看得到名稱會變成什麼。 */
async function found(c: Ctx): Promise<FoundList> {
  const r = await mine(c);
  const [known, cur, own] = await Promise.all([knownOf(c, r.course_id), loadCourse(c, r.course_id), ownOf(c, r.id)]);
  return { ...(await readSource(c, r, r.course_id, known, cur?.doc ?? null, await c.gate())), mine: own.map((m) => m.ref) };
}
const list = async (c: Ctx, where = "", ...p: string[]): Promise<{ items: SyncRow[] }> => ({ items: await rowsOf(c, await rows<Raw>(c.db, `SELECT * FROM syncs ${where} ORDER BY pos, created_at`, ...p)) });

async function add(c: Ctx): Promise<SyncDone> {
  const b = await c.body<Partial<SyncNew>>();
  const course = String(b.course ?? "");
  await mayFill(c, course);
  const src = sourceOf(String(b.url ?? "")) ?? fail(400, "bad_url", NOT);
  const e = clean(b);
  mayMonthly(c, e.rule);
  if (await row(c.db, "SELECT 1 FROM syncs WHERE course_id = ? AND kind = ? AND ref = ? AND block_id = ? AND rule_json = ?", course, src.kind, src.ref, e.block, JSON.stringify(e.rule))) return fail(409, "had", "這張卡已經設過一樣的匯入");
  const id = newId("sy");
  const skip = (Array.isArray(b.skip) ? b.skip : []).filter((x): x is string => typeof x === "string" && x.length <= 300).slice(0, 1000);
  await write(c.db, [
    st(c.db, "INSERT INTO syncs (id, kind, ref, url, label, course_id, block_id, rule_json, every, weekday, pos, next_at, by_id, created_at, ver) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(pos), 0) + 1, ?, ?, ?, ? FROM syncs", id, src.kind, src.ref, src.url, e.label, course, e.block, JSON.stringify(e.rule), e.every, e.weekday, nextRun(e.every, e.weekday, id), c.me.id, c.now, newId("v")),
    marksStmt(c, course, id, skip.map((ref) => ({ ref, lesson: null, name: "" }))),
    audit(c, "import.add", "course", course, src.url),
  ]);
  // 第一次就讀不到（清單設成私人、網址不對）：什麼都不留，修好再加。
  const out = await runSync(c, id).catch(async (e: unknown) => {
    await write(c.db, [st(c.db, "DELETE FROM syncs WHERE id = ?", id), st(c.db, "DELETE FROM sync_items WHERE sync_id = ?", id)]);
    throw e;
  });
  return { item: await one(c, id), added: out.added, undo: out.undo };
}
async function edit(c: Ctx): Promise<{ item: SyncRow }> {
  const r = await mine(c);
  const b = await c.body<Partial<SyncEdit> & { ver?: string }>();
  if (b.ver !== r.ver) return fail(409, "changed", "這一份剛剛有人改過，請重新打開再改");
  const e = clean(b);
  mayMonthly(c, e.rule, cleanSync(parse(r.rule_json, {})).monthly);
  await write(c.db, [
    st(c.db, "UPDATE syncs SET label = ?, block_id = ?, rule_json = ?, every = ?, weekday = ?, next_at = ?, ver = ? WHERE id = ?", e.label, e.block, JSON.stringify(e.rule), e.every, e.weekday, nextRun(e.every, e.weekday, r.id), newId("v"), r.id),
    audit(c, "import.edit", "course", r.course_id, e.label),
  ]);
  return { item: await one(c, r.id) };
}
/** 現在檢查一次。back＝刪掉過的也加回來。 */
async function check(c: Ctx): Promise<SyncDone> {
  const r = await mine(c);
  const out = await runSync(c, r.id, { back: (await c.body<{ back?: unknown }>()).back === true });
  return { item: await one(c, r.id), added: out.added, undo: out.undo };
}

type Gone = { row: Raw; items: SyncMark[]; course: string; ver: number };
/** 拿掉一份設定；?lessons=1＝加進來的教材也一起刪。 */
async function remove(c: Ctx): Promise<{ undo: UndoInfo; lessons: number }> {
  const r = await mine(c);
  const items = await rows<SyncMark>(c.db, "SELECT ref, lesson_id AS lesson, name FROM sync_items WHERE sync_id = ?", r.id);
  let [ver, n] = [0, 0];
  if (c.q("lessons") === "1") {
    const ids = new Set(items.map((x) => x.lesson));
    const { done } = await publish(c, [{
      id: r.course_id, as: "server", quiet: true, note: `刪除「${r.label || "匯入"}」加進來的教材`,
      make: (cur) => {
        const keep = Object.entries(cur!.doc.lessons).filter(([id]) => !ids.has(id));
        n = Object.keys(cur!.doc.lessons).length - keep.length;
        return { doc: { ...cur!.doc, order: cur!.doc.order.filter((x) => !ids.has(x)), lessons: Object.fromEntries(keep) } };
      },
    }]);
    ver = done[0]!.changed ? done[0]!.ver : 0;
  }
  const back = undoable(c, "imports.gone", n ? `已拿掉，${n} 筆教材也刪掉了` : "已拿掉，教材都還在", { row: r, items, course: r.course_id, ver } satisfies Gone);
  await write(c.db, [st(c.db, "DELETE FROM syncs WHERE id = ?", r.id), st(c.db, "DELETE FROM sync_items WHERE sync_id = ?", r.id), back.stmt, audit(c, "import.remove", "course", r.course_id, `${r.label}${n ? `（連同 ${n} 筆教材）` : ""}`)]);
  return { undo: back.undo, lessons: n };
}
export async function undoRemove(c: Ctx, x: Gone): Promise<void> {
  if (x.ver) await undoPublish(c, { list: [{ course: x.course, ver: x.ver }] });
  const cols = Object.keys(x.row) as (keyof Raw)[];
  await write(c.db, [st(c.db, `INSERT OR IGNORE INTO syncs (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...cols.map((k) => x.row[k])), marksStmt(c, x.course, x.row.id, x.items)]);
}
type Out = { list: { course: string; ver: number }[]; course: string; sync: string; items: OwnMark[] };
/** 匯入錯了：把某一次加的，或不是打勾的檔案類型，整批拿掉；別的教材都不動。 */
async function out(c: Ctx): Promise<SyncOutDone> {
  const r = await mine(c);
  const b = await c.body<Partial<{ at: unknown; other: unknown }>>();
  const at = typeof b.at === "string" ? b.at : "";
  if (!at && b.other !== true) return fail(400, "bad_input", "請先選要拿掉哪一次加的");
  const items = at ? (await ownOf(c, r.id)).filter((m) => m.made === at) : await straysOf(c, r);
  for (const id of new Set(items.map((m) => m.course))) if (id !== r.course_id) await mayFill(c, id);
  const got = await takeOut(c, r.id, items, at ? `拿掉「${r.label || "匯入"}」那一次加的` : "拿掉不是打勾的檔案類型", !at);
  if (!got.n) return { n: 0, undo: null };
  const back = undoable(c, "imports.out", `已拿掉 ${got.n} 筆`, { list: got.list, course: r.course_id, sync: r.id, items: at ? [] : items } satisfies Out);
  await write(c.db, [back.stmt, audit(c, "import.out", "course", r.course_id, `${r.label}（${got.n} 筆）`)]);
  return { n: got.n, undo: back.undo };
}
export async function undoOut(c: Ctx, x: Out): Promise<void> {
  await undoPublish(c, { list: x.list });
  const marks = marksStmt(c, x.course, x.sync, x.items);
  if (marks) await write(c.db, [marks]);
}
async function order(c: Ctx): Promise<{ ok: true }> {
  const ids = (await c.body<{ ids?: unknown }>()).ids;
  if (!Array.isArray(ids) || ids.length > 500) return fail(400, "bad_input", "順序不正確，請重新整理再試");
  await run(c.db, "UPDATE syncs SET pos = (SELECT j.key FROM json_each(?1) j WHERE j.value = syncs.id) WHERE id IN (SELECT value FROM json_each(?1))", JSON.stringify(ids));
  return { ok: true };
}
/** 「從我的 Google 雲端硬碟挑」要的公開設定；還沒設定好回 null（畫面就不出現那個按鈕）。 */
function picker(c: Ctx): { picker: { client: string; key: string; app: string } | null } {
  const [client, key, app] = [c.env.GOOGLE_CLIENT_ID, c.env.GOOGLE_PICKER_API_KEY, c.env.GOOGLE_PROJECT_NUMBER].map((x) => x?.trim());
  return { picker: client && key && app ? { client, key, app } : null };
}
const scan = async (c: Ctx): Promise<{ fresh: number; open: number; left: number }> => {
  c.fresh = true;
  return scanDups(c);
};

export const routes: Routes = [
  post("/imports/read", "member", read),
  get("/imports/picker", "member", picker),
  get("/imports/courses/:id", "member", async (c) => {
    await mayFill(c, c.params.id!);
    return list(c, "WHERE course_id = ?", c.params.id!);
  }),
  get("/imports/syncs", "page:imports", (c) => list(c)),
  post("/imports/syncs", "member", add),
  put("/imports/syncs/order", "page:imports", order),
  put("/imports/syncs/:id", "member", edit),
  get("/imports/syncs/:id/found", "member", found),
  post("/imports/syncs/:id/run", "member", check),
  post("/imports/syncs/:id/out", "member", out),
  del("/imports/syncs/:id", "member", remove),
  post("/imports/lost/:id/again", "super", lookAgain),
  post("/lessons/:id/broken", "guest", tellBroken),
  get("/imports/dups", "page:dups", dupView),
  post("/imports/dups/scan", "page:dups", scan),
  post("/imports/dups/:id", "page:dups", async (c) => decideDup(c, c.params.id!, String((await c.body<{ keep?: unknown }>()).keep ?? ""))),
];
