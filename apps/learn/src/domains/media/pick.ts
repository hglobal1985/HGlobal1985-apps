/**
 * AI 挑影片封面：抽幾格 → 淘汰全黑模糊的 → 找人 → 請 AI 打分數 → 留前五名，第一名當封面。
 * 順位：自己傳的封面、自己選的那一秒 → AI 挑的 → 開始後 20 秒。人選過的，之後不會再自動換掉。
 * 自動挑的只有：新加的教材、換過影片或起訖的、新傳進雲端檔案的影片。以前沒挑過的，要有人按才排進來（一次好幾百支，會花 AI 額度）。
 */
import { type CoverAiRules, type CoverCand, type StillFrom, AI_JOBS, CLAUDE_MODEL, COVER_AI_OFF, COVER_TRIES, YT_REST, iso, stillSrc } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { spendStop } from "../../kernel/spend.ts";
import { traditional } from "../../kernel/trad.ts";
import { bump } from "../../kernel/versions.ts";
import { ask } from "../ai/ask.ts";
import { claudeOn } from "../ai/claude.ts";
import { AiFailed, AiStopped, hasRoom, modelFor, runAi, usageDay } from "../ai/gate.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { swapThumb } from "../files/blobs.ts";
import { FRAME_BYTES, frameAt } from "./frame.ts";
import { imageSize } from "./image.ts";
import { newKey } from "./keys.ts";
import { muxShot } from "./mux.ts";
import { type Found, type Frame, type Marked, PROMPT, best, dropBlank, firstMark, marksOf, personMark, sampleTimes, totalOf } from "./score.ts";
import { NoBrowser, Shooter } from "./shots.ts";
import { putStill } from "./stills.ts";

export type PickRow = { target: string; basis: string; status: string; picks_json: string; chosen: number; manual: number; tries: number; note: string; at: string };
export const candsOf = (r: Pick<PickRow, "picks_json"> | null | undefined): CoverCand[] => parse<CoverCand[]>(r?.picks_json, []).filter((x) => typeof x?.key === "string");

// ───────────── 哪些影片要挑 ─────────────
/** 影片和起訖：變了就要重挑。舊網站的秒數有的寫成 12.0，比的時候當成一樣。 */
export const basisOf = (l: Pick<Lesson, "media" | "start" | "end">): string => `${l.media!.type}:${l.media!.ref}:${l.start ?? ""}:${l.end ?? ""}`;
const same = (a: string, b: string): boolean => a.replace(/\.0+(?=:|$)/g, "") === b;
const isVideo = (l: Lesson): boolean => l.media?.type === "youtube" || l.media?.type === "mux";
/** 沒有自己傳封面、也沒有自己選哪一秒的，才用 AI 挑的。 */
const wants = (l: Lesson): boolean => isVideo(l) && !l.cover && l.thumbSec === null;
/** 同一段影片放在好幾張卡，只挑一次、一起換。 */
export type Group = { target: string; lessons: Lesson[] };
export const nameOf = (l: Pick<Lesson, "id">): string => `lesson:${l.id}`;
export function groupsOf(cat: Catalog, had: ReadonlySet<string>): Group[] {
  const plays = new Map<string, Lesson[]>();
  for (const x of cat.list) if (x.status !== "archived") for (const l of [...x.lessons, ...x.full]) if (wants(l)) plays.set(l.play, [...(plays.get(l.play) ?? []), l]);
  return [...plays.values()].map((lessons) => ({ target: nameOf(lessons.find((l) => had.has(nameOf(l))) ?? lessons[0]!), lessons }));
}
/** 這一筆教材的紀錄：可能記在同一段影片的另一張卡上。 */
export async function rowOf(b: Base, cat: Catalog, l: Lesson): Promise<PickRow | null> {
  const all = JSON.stringify((cat.plays.get(l.play) ?? [l]).map(nameOf));
  return row<PickRow>(b.db, "SELECT * FROM cover_picks WHERE target IN (SELECT value FROM json_each(?)) ORDER BY status = 'done' DESC LIMIT 1", all);
}
const waitStmts = (b: Base, list: readonly { target: string; basis: string }[], at = b.now): Stmt[] =>
  list.length ? [st(b.db, "INSERT INTO cover_picks (target, basis, status, at) SELECT value ->> 0, value ->> 1, 'wait', ?2 FROM json_each(?1) WHERE 1 ON CONFLICT(target) DO UPDATE SET status = 'wait', basis = excluded.basis, at = excluded.at", JSON.stringify(list.map((x) => [x.target, x.basis])), at)] : [];
/** 排進去。front＝有人在等，插到最前面。 */
export const putWait = (b: Base, list: readonly { target: string; basis: string }[], front = false): Promise<unknown> => write(b.db, waitStmts(b, list, front ? iso(0) : b.now));

type Seen = Pick<PickRow, "target" | "basis" | "status" | "tries" | "at" | "manual">;
export const seenRows = (b: Base): Promise<Seen[]> => rows<Seen>(b.db, "SELECT target, basis, status, tries, at, manual FROM cover_picks");
export type Todo = { target: string; basis: string };
/** 該自動挑的，和要有人按才挑的（以前沒挑過、試了兩次都失敗的）。 */
export function sortOut(b: Pick<Base, "ms">, cat: Catalog, seen: readonly Seen[]): { groups: Group[]; auto: Todo[]; rest: Todo[] } {
  const by = new Map(seen.map((r) => [r.target, r]));
  const groups = groupsOf(cat, new Set(by.keys()));
  const [auto, rest]: Todo[][] = [[], []];
  const yesterday = iso(b.ms - 86_400_000);
  for (const g of groups) {
    const x = { target: g.target, basis: basisOf(g.lessons[0]!) };
    const r = by.get(g.target);
    if (!r) (g.lessons.some((l) => l.made) ? auto! : rest!).push(x);
    else if (r.status === "wait") continue;
    else if (r.basis && !same(r.basis, x.basis)) auto!.push(x);
    else if (r.status === "fail" && r.tries >= COVER_TRIES) rest!.push(x);
    else if (r.status === "fail" && r.at < yesterday) auto!.push(x);
  }
  return { groups, auto: auto!, rest: rest! };
}
/** 這兩天傳進雲端檔案的影片裡，還沒挑過的。 */
const newFiles = (b: Base): Promise<{ hash: string }[]> =>
  rows(b.db, "SELECT DISTINCT b.hash FROM locker_files f JOIN blobs b ON b.hash = f.hash WHERE f.deleted_at IS NULL AND f.created_at > ? AND f.kind = 'video' AND b.bytes <= ? AND NOT EXISTS (SELECT 1 FROM cover_picks p WHERE p.target = 'blob:' || b.hash) LIMIT 200", iso(b.ms - 2 * 86_400_000), FRAME_BYTES);
async function findNew(b: Base, set: CoverAiRules): Promise<number> {
  const [cat, seen, files] = await Promise.all([b.catalog(), seenRows(b), set.files ? newFiles(b) : []]);
  const list = [...(set.lessons ? sortOut(b, cat, seen).auto : []), ...files.map((f) => ({ target: `blob:${f.hash}`, basis: f.hash }))];
  if (list.length) await putWait(b, list);
  return list.length;
}

// ───────────── 挑一支 ─────────────
type Shot = { target: string; basis: string; type: string; ref: string; lo: number; hi: number | null; group?: Group };
export async function shotOf(b: Base, cat: Catalog, target: string): Promise<Shot | null> {
  if (target.startsWith("blob:")) {
    const hash = target.slice(5);
    const f = await row<{ key: string; bytes: number; seconds: number }>(b.db, "SELECT b.key, b.bytes, MAX(f.seconds) seconds FROM blobs b JOIN locker_files f ON f.hash = b.hash AND f.kind = 'video' AND f.deleted_at IS NULL WHERE b.hash = ?", hash);
    return f?.key && f.bytes <= FRAME_BYTES ? { target, basis: hash, type: "file", ref: f.key, lo: 0, hi: f.seconds || 60 } : null;
  }
  const l = cat.lessons.get(target.slice(7));
  if (!l || !isVideo(l)) return null;
  const lessons = (cat.plays.get(l.play) ?? [l]).filter(wants);
  const lo = l.start ?? 0;
  const seconds = l.media!.seconds || (l.minutes ? lo + l.minutes * 60 : 0);
  return { target, basis: basisOf(l), type: l.media!.type, ref: l.media!.ref, lo, hi: l.end ?? (seconds > lo ? seconds : null), group: { target, lessons } };
}
/** 測試換成假的。 */
export const lens = {
  async grab(b: Base, x: Shot, set: CoverAiRules, shooter: Shooter): Promise<Frame[]> {
    if (x.type === "youtube") return shooter.youtube(x.ref, { lo: x.lo, hi: x.hi, n: set.samples, edge: set.edge });
    const out: Frame[] = [];
    for (const sec of sampleTimes(x.lo, x.hi ?? x.lo + 300, x.type === "file" ? Math.min(6, set.samples) : set.samples, set.edge)) {
      const pic = x.type === "mux" ? await muxShot(b.env, x.ref, sec, 960) : await frameAt(b.env, x.ref, Math.floor(sec), 960).then((a) => a && new Uint8Array(a), () => null);
      if (pic && pic.length > 500) out.push({ sec: x.type === "mux" ? sec : Math.floor(sec), bytes: pic });
    }
    return out;
  },
};
/** 自動挑的時候，每天的免費額度最多用到這裡：剩下的留給大家問 AI。 */
const SHARE = 80;
/** 找人用免費的小模型；額度用完、或它出錯，就當作普通。 */
async function personIn(b: Base, bytes: Uint8Array, share: number): Promise<number> {
  try {
    const r = await runAi<Found[] | { result?: Found[] }>(b, { job: "faces", input: { image: [...bytes] }, work: { images: 1 }, share });
    return personMark(Array.isArray(r) ? r : (r.result ?? []), imageSize(bytes));
  } catch (e) {
    if (e instanceof AiStopped && !(await claudeOn(b))) throw e;
    return 5;
  }
}
async function rank(b: Base, frames: readonly Frame[], set: CoverAiRules, share: number): Promise<Marked[]> {
  const kept = dropBlank(frames);
  const most = Math.max(...kept.map((f) => f.bytes.length));
  const list: Marked[] = [];
  for (const f of kept) {
    const person = set.person ? await personIn(b, f.bytes, share) : 5;
    list.push({ ...f, person, first: firstMark(f.bytes.length, most, person), score: 0 });
  }
  list.sort((x, y) => y.first - x.first);
  const say = await traditional();
  const prompt = set.extra.trim() ? `${PROMPT}\nExtra instruction from the site owner: ${set.extra.trim()}` : PROMPT;
  for (const f of list.slice(0, set.look)) {
    const got = await ask(b, { job: "cover", prompt, maxTokens: 200, images: [{ bytes: f.bytes, type: "image/jpeg" }], share }).then(marksOf, (e: unknown) => {
      if (e instanceof AiFailed) return null; // 這一格沒看成，用初步分數就好
      throw e;
    });
    if (got) Object.assign(f, { marks: got.marks, why: say(got.why) });
  }
  for (const f of list) f.score = totalOf(set.weights, f);
  return best(list);
}
/** 把其中一張換上去：課程的每一筆都換；雲端檔案換它的縮圖。 */
export async function putCand(b: Base, x: Pick<Shot, "target" | "group">, cand: CoverCand): Promise<boolean> {
  const obj = await b.env.MEDIA.get(cand.key);
  if (!obj) return false;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (!x.group) return swapThumb(b, x.target.slice(5), bytes.buffer), true;
  const list = x.group.lessons;
  if (!list.length) return true; // 都自己選了封面：只留著讓人挑
  await run(b.db, "UPDATE lessons SET ai_sec = ? WHERE id IN (SELECT value FROM json_each(?)) AND thumb_sec IS NULL", cand.sec, JSON.stringify(list.map((l) => l.id)));
  for (const l of list) {
    const from: StillFrom = { type: l.media!.type, ref: l.media!.ref, start: l.start, end: l.end, thumbSec: null, aiSec: cand.sec };
    await putStill(b, { id: l.id, src: stillSrc(from)!, old: l.still }, bytes);
  }
  await write(b.db, [bump(b.db, "catalog")]);
  return true;
}
async function forget(b: Base, list: readonly Pick<PickRow, "target" | "picks_json">[]): Promise<void> {
  if (!list.length) return;
  await Promise.all(list.flatMap(candsOf).map((c) => b.env.MEDIA.delete(c.key).catch(() => undefined)));
  await run(b.db, "DELETE FROM cover_picks WHERE target IN (SELECT value FROM json_each(?))", JSON.stringify(list.map((r) => r.target)));
}
/** 挑一支。回 true＝挑好了。AI 額度用完丟 AiStopped，這一支留在排隊的地方、不算失敗。 */
async function pickOne(b: Base, cat: Catalog, old: PickRow, set: CoverAiRules, shooter: Shooter, asked: boolean): Promise<boolean> {
  const x = await shotOf(b, cat, old.target);
  if (!x || (!asked && x.group && !x.group.lessons.length)) return await forget(b, [old]), false; // 教材刪了、或等的時候已經自己選了封面
  const bad = async (why: string) => void (await run(b.db, "UPDATE cover_picks SET status = 'fail', note = ?, tries = tries + 1, basis = ?, at = ? WHERE target = ?", why, x.basis, iso(Date.now()), x.target));
  let frames: Frame[];
  try {
    frames = await lens.grab(b, x, set, shooter);
  } catch (e) {
    if (e instanceof NoBrowser) throw e; // 不是這一支的問題：留在排隊的地方
    return await bad(e instanceof Error ? e.message.slice(0, 80) : "抓不到畫面"), false;
  }
  if (!frames.length) return await bad("抓不到畫面"), false;
  const top = await rank(b, frames, set, asked ? 100 : SHARE);
  const cands: CoverCand[] = [];
  for (const f of top) {
    const key = newKey("aipick", x.target.replace(/[^\w-]+/g, "-"), "jpg");
    await b.env.MEDIA.put(key, f.bytes.slice().buffer as ArrayBuffer, { httpMetadata: { contentType: "image/jpeg" } });
    cands.push({ key, sec: f.sec, score: f.score, ...(f.why ? { why: f.why } : {}) });
  }
  const seen = top.filter((f) => f.marks).length;
  await run(b.db, "UPDATE cover_picks SET status = 'done', picks_json = ?, chosen = 0, manual = 0, tries = 0, basis = ?, note = ?, at = ? WHERE target = ?", JSON.stringify(cands), x.basis, `看了 ${frames.length} 格，AI 評了 ${seen} 格`, iso(Date.now()), x.target);
  await Promise.all(candsOf(old).map((c) => b.env.MEDIA.delete(c.key).catch(() => undefined)));
  await putCand(b, x, cands[0]!);
  return true;
}

// ───────────── 一批 ─────────────
/** YouTube 連續失敗就休息：回到什麼時候；沒有在休息是 null。 */
export async function ytRest(b: Base, cat: Catalog): Promise<string | null> {
  const last = await rows<Pick<PickRow, "target" | "status" | "at">>(
    b.db, "SELECT * FROM (SELECT target, status, at FROM cover_picks WHERE status = 'done' ORDER BY at DESC LIMIT 12) UNION ALL SELECT * FROM (SELECT target, status, at FROM cover_picks WHERE status = 'fail' ORDER BY at DESC LIMIT 12)",
  );
  const yt = last.filter((r) => cat.lessons.get(r.target.slice(7))?.media?.type === "youtube").sort((x, y) => y.at.localeCompare(x.at)).slice(0, YT_REST.after);
  if (yt.length < YT_REST.after || yt.some((r) => r.status !== "fail")) return null;
  const until = iso(Date.parse(yt[0]!.at) + YT_REST.hours * 3_600_000);
  return until > b.now ? until : null;
}
export const pickedToday = async (b: Base): Promise<number> =>
  (await row<{ n: number }>(b.db, "SELECT COUNT(*) n FROM cover_picks WHERE status IN ('done', 'fail') AND at >= ?", usageDay(b)))?.n ?? 0;

/** 做一批，排在前面的先做。only＝有人按「再挑一次」的那一支。 */
export async function pickBatch(j: Job, only?: string): Promise<string> {
  const set = await j.settings("coverAi");
  if (!set.on) return COVER_AI_OFF;
  const [cat, today] = await Promise.all([j.catalog(), pickedToday(j)]);
  const room = only ? 1 : Math.min(set.perRun, set.daily - today);
  if (room <= 0) return `今天挑滿 ${set.daily} 支了，明天繼續`;
  if (!(await claudeOn(j)) && !(await hasRoom(j, only ? 100 : SHARE))) return "今天的免費 AI 額度用完了，明天繼續";
  const shut = await spendStop(j, "browser"); // 雲端瀏覽器的免費時數快用完了
  const rest = only ? null : await ytRest(j, cat);
  const list = await (only ? rows<PickRow>(j.db, "SELECT * FROM cover_picks WHERE target = ? AND status = 'wait'", only) : rows<PickRow>(j.db, "SELECT * FROM cover_picks WHERE status = 'wait' ORDER BY at LIMIT ?", rest || shut ? 60 : room));
  const isYt = (r: PickRow) => cat.lessons.get(r.target.slice(7))?.media?.type === "youtube";
  const until = Date.now() + set.minutes * 60_000;
  const shooter = new Shooter(j);
  let [ok, bad, ytBad] = [0, 0, 0];
  try {
    for (const r of list.filter((x) => !(rest || shut) || !isYt(x)).slice(0, room)) {
      if (Date.now() > until || j.left() < 60_000) break;
      if (ytBad >= YT_REST.after && isYt(r)) continue;
      await j.guard();
      if (await pickOne(j, cat, r, set, shooter, !!only)) ok++;
      else {
        bad++;
        if (isYt(r)) ytBad++;
      }
    }
  } catch (e) {
    if (e instanceof AiStopped || e instanceof NoBrowser) return `挑好 ${ok} 支；${e.message}`;
    throw e;
  } finally {
    await shooter.close();
  }
  return `挑好 ${ok} 支${bad ? `、失敗 ${bad} 支` : ""}${rest || shut ? "；YouTube 先休息" : ""}`;
}
/** 每 10 分鐘：先挑排隊的；沒有排隊的，每小時找一次有沒有新的。 */
export async function tickPicks(j: Job): Promise<{ note: string }> {
  const set = await j.settings("coverAi");
  if (!set.on) return { note: COVER_AI_OFF };
  if (new Date(j.ms).getUTCMinutes() < 10) await findNew(j, set);
  if (!(await row(j.db, "SELECT 1 x FROM cover_picks WHERE status = 'wait' LIMIT 1"))) return { note: "沒有要挑的" };
  return { note: await pickBatch(j) };
}
export const pickJob = async (j: Job, p: { target?: string } | null): Promise<JobOut> => ({ note: await pickBatch(j, p?.target) });

/** 每天：教材、檔案已經刪掉的，候選的圖一起清。 */
export async function sweepPicks(j: Job): Promise<{ note: string }> {
  const cat = await j.catalog();
  const files = new Set((await rows<{ target: string }>(j.db, "SELECT p.target FROM cover_picks p WHERE p.target >= 'blob:' AND p.target < 'blob;' AND EXISTS (SELECT 1 FROM locker_files f WHERE f.hash = SUBSTR(p.target, 6))")).map((r) => r.target));
  const gone = (await rows<Pick<PickRow, "target" | "picks_json">>(j.db, "SELECT target, picks_json FROM cover_picks")).filter((r) => (r.target.startsWith("lesson:") ? !cat.lessons.has(r.target.slice(7)) : !files.has(r.target))).slice(0, 200);
  await forget(j, gone);
  return { note: `清掉 ${gone.length} 支` };
}
/** 自己選的那一秒剛好是 AI 挑過的其中一張：直接用那一張，不用再開瀏覽器抓。 */
export async function candAt(b: Base, lesson: string, sec: number): Promise<Uint8Array | null> {
  const list = await rows<PickRow>(b.db, "SELECT p.picks_json FROM lessons l JOIN lessons o ON o.play_id = l.play_id JOIN cover_picks p ON p.target = 'lesson:' || o.id WHERE l.id = ?", lesson);
  const key = list.flatMap(candsOf).find((c) => Math.abs(c.sec - sec) < 0.05)?.key;
  const obj = key ? await b.env.MEDIA.get(key) : null;
  return obj && new Uint8Array(await obj.arrayBuffer());
}
/** 現在由誰看圖。 */
export const lookerOf = async (b: Base): Promise<string> => (AI_JOBS.cover.claude && (await claudeOn(b)) ? CLAUDE_MODEL : modelFor(b, "cover"));
