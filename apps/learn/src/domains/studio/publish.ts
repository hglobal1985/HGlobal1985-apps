/**
 * 發布：按下去全站馬上看到，沒有草稿。
 * 前台送「改了什麼」，這裡重新讀一次最新的樣子再合進去；別人同時改了別的地方就一起留著，改到同一項才回 409 請他選。
 * 復原、恢復舊版本、從別張卡搬教材過來，走的都是同一條路。
 */
import { type Clash, type Edits, type StudioDoc, artKeys, blankDoc, diff, googleFile, merge, tidyMarks, tidyOrder } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump, type VersionRow, versionsStmt } from "../../kernel/versions.ts";
import { readLater } from "../albums/texts.ts";
import { sizesSoon } from "../media/drive.ts";
import { applyFrames } from "../media/frames.ts";
import { dropFiles } from "../media/store.ts";
import { makeSoon } from "../previews/queue.ts";
import { commit } from "./bulk.ts";
import { derive } from "./derive.ts";
import { type Loaded, loadCourse } from "./load.ts";
import { mediaFor, proveFiles } from "./proof.ts";
import { type Desk, canOf, canOpen, deskOf, mayEdit, newProblems, settle, unsortedOf } from "./rules.ts";
import { type SaveOut, saveStmts } from "./save.ts";
import { dropMade, makeSeries } from "./new-series.ts";
import { movable, moveSoon } from "./originals.ts";
import { moveWatch } from "./rewatch.ts";
import { matchPeople, rememberTitles } from "./speakers.ts";
import { tellLater } from "./tell.ts";
import { trash } from "./trash.ts";
import { planUrls } from "./urls.ts";

export type Change = {
  /** 空白＝新增一張卡；tag＝新的那一張要用的編號（前台開新卡時就取好）。 */
  id: string | null;
  tag?: string;
  /** 這張新卡上一次其實存好了（madeBefore）：照新的一張重新算一遍，再和已經存的比，算出來會和第一次一樣。 */
  again?: boolean;
  /** 從現在的樣子算出新的樣子；撞到別人改的回 clashes。 */
  make: (cur: Loaded | null) => { doc: StudioDoc; clashes?: Omit<Clash, "by" | "at">[]; /** 這次剛勾的（主題、總結只能一個，留它）。 */ prefer?: (path: string) => boolean };
  note?: string;
  /**
   * 伺服器自己組出來的（不是前台送的）：檔案本來就是這門課的，不用再確認是誰傳的。
   * undo＝他剛剛自己做的倒回去，原本就准他做，不再檢查權限。
   */
  as?: "undo" | "server";
  /** 不通知訂閱的人。 */
  quiet?: boolean;
  /** 把原始檔案搬進來的那件工作自己存的：不要再叫自己一次。 */
  moving?: boolean;
};
export type Done = { id: string; ver: number; changed: boolean };
type Ready = { cur: Loaded | null; id: string; out: SaveOut; added: number; change: Change; /** 順便建的新系列。 */ series: string | null; /** 有 Google 雲端的檔案要搬進來。 */ move: boolean; /** 有還不知道多大的 Google 雲端檔案。 */ ask: boolean };

const clashError = async (c: Ctx, cur: Loaded, clashes: Omit<Clash, "by" | "at">[]): Promise<never> => {
  // 是誰改的：從最近的發布紀錄往回找第一個動到同一項的。
  const list = await rows<{ by_id: string; at: string; edits_json: string }>(c.db, "SELECT by_id, at, edits_json FROM course_edits WHERE course_id = ? ORDER BY ver DESC LIMIT 20", cur.id);
  const log = list.map((r) => ({ ...r, edits: parse<Edits>(r.edits_json, {}) }));
  const who = (path: string) => log.find((r) => path in r.edits || path.split(".")[0]! in r.edits) ?? { by_id: cur.editedBy, at: cur.editedAt ?? "" };
  const cards = await c.roster.cards(clashes.map((x) => who(x.path).by_id)).catch(() => new Map());
  return fail(409, "clash", "有人剛剛改了同一個地方", { clashes: clashes.map((x): Clash => ({ ...x, by: cards.get(who(x.path).by_id)?.name ?? "另一位編輯", at: who(x.path).at })) });
};

/** 一張卡：算好要寫什麼（還沒寫）。沒有改變回 null。 */
async function prepare(c: Ctx, d: Desk, x: Change, claimed: Set<string>): Promise<Ready | null> {
  const cur = x.id ? await loadCourse(c, x.id) : null;
  if (x.id && (!cur || cur.trashed)) return notFound("這張卡");
  const can = canOf(d, x.id);
  if (!canOpen(can)) return fail(403, "forbidden", x.id ? "你沒有編輯這張卡的權限" : "你沒有新增課程的權限");
  const id = cur?.id ?? x.tag ?? newId("c");
  const { doc, clashes, prefer } = x.make(cur);
  if (clashes?.length && cur) return clashError(c, cur, clashes);
  const base = x.again ? null : (cur?.doc ?? null);
  const born = makeSeries(c, d, doc);
  let next: StudioDoc = { ...born.doc, order: tidyOrder(doc) };
  // 順便整理的（主辦正式名稱、主題只留一個…）只在他本來就能改的範圍裡做，不然幫手存一筆教材會被說「不能改課程資料」。
  if (can.course) next = settle(d, base, next);
  if (can.materials) next = tidyMarks(next, prefer);
  if (x.as !== "undo") mayEdit(d, can, base, next, diff(base ?? blankDoc(), next));
  const problems = newProblems(d, base, next);
  if (problems.length) return fail(400, "check", problems[0]!.text, { problems });
  if (!x.as) next = await proveFiles(c, d, base, next);
  const media = await mediaFor(c, cur?.media ?? {}, next);
  const people = await matchPeople(c, d.cat, base, next);
  const got = derive(d.cat, base, people.doc, (m) => (m ? (media.get(m) ?? null) : null), c.now);
  const url = planUrls(c, d.cat, id, { course: d.cat.courses.get(id) ?? null, urlName: cur?.urlName ?? null, matUrl: cur?.matUrl ?? null }, got.doc, claimed);
  if (url.problem) return fail(400, "check", url.problem, { problems: [{ path: "c.url", text: url.problem }] });
  const out = saveStmts(c, d.cat, { id, cur, got, url, shortMax: (await c.settings("shorts")).maxMinutes, by: c.me.id, note: x.note ?? "" }, [...people.stmts]);
  if (cur && !Object.keys(out.edits).length) return null;
  out.list.unshift(...born.stmts); // 系列要先有，卡才放得進去
  const titles = await rememberTitles(c, d.ranks, base, got.doc);
  if (titles) out.list.push(titles);
  // 換了海報：請 AI 讀上面的字和日期（搜尋、排活動日期用）；同一張圖只讀一次。
  const had = new Set(base ? artKeys(base.course) : []);
  for (const poster of artKeys(got.doc.course)) if (!had.has(poster)) out.list.push(readLater(c, poster, "poster"));
  // 有系列的卡換專區：整個系列一起換，不會同一個系列拆在兩區；沒有系列的（「未分類」）只換這一張。
  if (cur && got.doc.course.head !== cur.doc.course.head && got.doc.course.series && got.doc.course.series === cur.doc.course.series && got.doc.course.series !== unsortedOf(d.cat)?.id) out.list.push(st(c.db, "UPDATE courses SET head = ? WHERE series_id = ?", got.doc.course.head, got.doc.course.series));
  const links = (doc: StudioDoc | undefined) => new Set(doc ? movable(doc).map((f) => googleFile(f.url)!.id) : []);
  const was = links(cur?.doc);
  const ask = [...links(got.doc)].some((g) => !was.has(g) && !d.cat.sizes.has(g));
  return { ask, cur, id, out, change: x, series: born.id, move: !x.moving && got.doc.course.ownFiles && movable(got.doc).length > 0, added: Object.keys(got.doc.lessons).filter((k) => !cur?.doc.lessons[k]).length };
}

const isTaken = (e: unknown): boolean => /UNIQUE constraint failed: (course_edits|course_slugs|courses\.no|slugs\.slug)/.test(e instanceof Error ? e.message : "");
/** 同一張新卡同時送了兩次：先到的已經存好了。 */
const isMade = (e: unknown): boolean => /UNIQUE constraint failed: (courses|lessons)\.id/.test(e instanceof Error ? e.message : "");
const made = (): never => fail(409, "made", "這張卡剛才已經發布好了，要再改請到「找課」打開那一張");
/** 一次最多放幾張：一張大約十八句資料庫指令，再多會超過一個請求能做的量。更多張就分幾批、一批一批叫。 */
export const PUBLISH_MAX = 40;
/**
 * 存一張或好幾張卡（從一張搬到另一張時，兩張要一起成功）。有人剛好同時發布就重新讀、重新合，最多三次。
 * label＝畫面下方「已發布　復原」那一句。
 * 不靠編輯畫面，伺服器裡直接叫就可以（一次改很多張、匯入、套用系列都走這裡）：權限、舊版本、通知和單張編輯一樣；
 * 整批只留一筆復原，每一張各留一版舊版本（note＝那一版寫什麼）。一張接一張叫也可以，但每次都要重讀目錄，能放同一批就放同一批。
 */
export async function publish(c: Ctx, changes: Change[], label = "已發布", extra: Stmt[] = []): Promise<{ done: Done[]; undo: UndoInfo | null }> {
  if (c.viewing) return fail(403, "view_only", "檢視別人的身分時不能修改");
  for (let round = 0; ; round++) {
    c.fresh = true;
    c.tookVersions((await versionsStmt(c.db).all<VersionRow>()).results);
    c.forget();
    const d = await deskOf(c);
    const ready: (Ready | null)[] = [];
    // 這一批前面的卡剛拿走的網址名稱：後面的卡不可以再拿同一個。
    const claimed = new Set<string>();
    for (const x of changes) ready.push(await prepare(c, d, x, claimed));
    const todo = ready.filter((r): r is Ready => !!r);
    const done = (r: Ready | null, i: number): Done => (r ? { id: r.id, ver: r.out.ver, changed: true } : { id: changes[i]!.id!, ver: 0, changed: false });
    if (!todo.length) return { done: ready.map(done), undo: null };
    const back = undoable(c, "studio.course", label, { list: todo.map((r) => ({ course: r.id, ver: r.out.ver })), series: todo.flatMap((r) => r.series ?? []) });
    let res;
    try {
      res = await c.db.batch<VersionRow>([...todo.flatMap((r) => r.out.list), ...extra, back.stmt, versionsStmt(c.db)]);
    } catch (e) {
      if (isMade(e)) return made();
      if (round >= 2 || !isTaken(e)) throw e;
      continue;
    }
    c.tookVersions(res.at(-1)!.results);
    c.forget();
    // 指定了某一秒當封面、那一格已經抓好的：現在就換上去，發布完馬上看得到。
    const takes = todo.flatMap((r) => r.out.takes);
    if (takes.length && (await applyFrames(c, takes, 20))) await commit(c, [bump(c.db, "catalog")]);
    // 改了起訖：大家看到哪裡跟著搬。卡已經存好了，這裡壞掉也不可以回「沒有發布」。
    await moveWatch(c, d.cat, await c.catalog(), todo.flatMap((r) => (r.cur ? [r.id] : []))).catch((e: unknown) => logError(c, "看到哪裡沒有搬好", e));
    for (const r of todo) {
      if (r.out.gone.length) c.after(() => dropFiles(c, r.out.gone, "replaced", c.me.id), "收舊檔案");
      // 剛改好的先抓幾張，其他的每 10 分鐘那一輪會補。
      for (const id of r.out.takes.slice(0, 10)) c.after(() => enqueue(c, { kind: "media.still", key: `still:${id}`, payload: { id } }), "抓縮圖");
      if (r.move) c.after(() => moveSoon(c, r.id), "排原始檔案搬進來");
      if (!r.change.quiet) c.after(() => tellLater(c, r.id, r.cur, r.added), "排通知");
    }
    // 檔案傳好的時候還沒有人在用，那一輪不會做；現在放進課程了，馬上叫醒，不用等每十分鐘那一次。
    // 新的 Google 雲端連結（匯入、貼上時已經問過的不算）：馬上去問多大，不等下一個小時。
    if (todo.some((r) => r.ask && !r.move)) c.after(() => sizesSoon(c), "排問檔案大小");
    if (todo.some((r) => r.out.filed)) c.after(() => makeSoon(c, 3), "排檔案的封面和文字");
    return { done: ready.map(done), undo: back.undo };
  }
}

/** 前台按「發布」：edits 已經整理過；keep＝撞到時選「用我的」的那幾項。 */
export const fromEdits = (edits: Edits, keep: ReadonlySet<string>): Change["make"] => (cur) => ({ ...merge(cur?.doc ?? blankDoc(), edits, keep), prefer: (path) => !!edits[path]?.[1] });

/**
 * 新的一張卡，上一次其實已經存好、只是回應斷線：回那一張的編號，接著用畫面上的內容存，不會變成兩張。
 * 認得出來是靠前台取好的編號，或是裡面教材的編號（重新整理過網頁的）。後來又有人改過的不蓋掉，請他去改那一張。
 */
export async function madeBefore(c: Ctx, tag: string, edits: Edits): Promise<string | null> {
  const lessons = Object.keys(edits).flatMap((p) => /^l:([\w-]+)$/.exec(p)?.[1] ?? []);
  const had = await row<{ id: string; ver: number }>(
    c.db, "SELECT c.id, c.ver FROM courses c JOIN course_edits e ON e.course_id = c.id AND e.ver = 1 AND e.by_id = ?1 WHERE c.id = ?2 OR c.id IN (SELECT course_id FROM lessons WHERE id IN (SELECT value FROM json_each(?3))) LIMIT 1",
    c.me.id, tag, JSON.stringify(lessons),
  );
  return !had ? null : had.ver === 1 ? had.id : made();
}

type Log = { ver: number; edits_json: string; at: string };
/** 按「復原」：把那一次的修改倒過來合進現在的樣子；中間又有人改到同一項，就不能直接復原。 */
export async function undoPublish(c: Ctx, data: { list: { course: string; ver: number }[]; series?: string[] }): Promise<void> {
  const made = data.list.filter((x) => x.ver === 1).map((x) => x.course);
  const logs = await Promise.all(data.list.filter((x) => x.ver > 1).map(async (x) => ({ id: x.course, log: await row<Log>(c.db, "SELECT ver, edits_json, at FROM course_edits WHERE course_id = ? AND ver = ?", x.course, x.ver) })));
  // 倒過來做時，先把教材放回原本的卡（同一筆教材不能同時在兩張卡）。
  const back = logs.reverse().map(({ id, log }): Change => {
    const edits = parse<Edits>(log?.edits_json, {});
    const inverse = Object.fromEntries(Object.entries(edits).map(([k, [was, now]]) => [k, [now, was]])) as Edits;
    return {
      id, note: "復原", as: "undo", quiet: true,
      make: (cur) => {
        const { doc, clashes } = merge(cur!.doc, inverse);
        return clashes.length ? fail(409, "changed", `這中間又有人改了「${clashes[0]!.name}」，不能直接復原，請到「舊版本」挑要恢復的那一版`) : { doc };
      },
    };
  });
  if (back.length) await publish(c, back, "已復原");
  if (made.length) await trash(c, made, true);
  if (data.series?.length) await dropMade(c, data.series);
}
