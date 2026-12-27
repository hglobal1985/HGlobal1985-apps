/**
 * 逐字稿給人看：教材的一份、雲端檔案的一份，長得一樣（packages/shared/src/speech.ts 的 Speech）。
 * 看得到字的只有超級管理員、他指定幫忙改稿的人、雲端檔案的主人（readers.ts）。教材只有超級管理員能開始轉，雲端檔案由主人決定要不要做。
 */
import { type Cue, type Speech, type SpeechState, SUMMARY_MAX, clock, cueText, isSuper, speechFile } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { WAIT_TEXT, hasRoom } from "../ai/gate.ts";
import { leftOf } from "../ai/uses.ts";
import type { Lesson } from "../catalog/types.ts";
import { type FileRow, filesOf } from "../locker/rows.ts";
import { isShut, mayEdit, mustSee } from "../locker/see.ts";
import { openLesson } from "../play/page.ts";
import { fixerFor } from "./glossary.ts";
import { mayRead, mustRead } from "./readers.ts";
import { pullOf, pullSay } from "./pull-list.ts";
import { type Have, PART, hasPart, lessonsBySrc, refOf, srcOf, srcOfFile } from "./src.ts";
import { type Row, haveOf, lessonLines, linesOf, rowOf, stateOf } from "./store.ts";
import { batchRest, batchShare, queueSpeech } from "./work.ts";
import { soundFiles } from "./youtube.ts";

/** 一份逐字稿用在哪裡、這個人可以做什麼。 */
export type Place = {
  src: string;
  kind: "lesson" | "file";
  id: string;
  /** 只要影片的這一段（秒）；沒有切是 null。 */
  start: number | null;
  end: number | null;
  /** 影片大約多長；不知道是 0。 */
  seconds: number;
  /** 檔案的主人（用他自己的關鍵字）；教材是空白。 */
  owner: string;
  can: Speech["can"];
  /** open 看得到、shut 不是幫忙改稿的人、off 還沒開始做。 */
  door: "open" | "shut" | "off";
  hidden: boolean;
};
const NO_SOUND = "這一筆沒有可以轉成文字的聲音";
const NO_GJ = "乾淨世界的影片用它自己的字幕，不另外做逐字稿";

export async function lessonPlace(c: Ctx, id = c.params["id"]!): Promise<Place> {
  const l = openLesson(await c.catalog(), await c.gate(), id);
  await mustRead(c);
  const src = srcOf(l);
  const all = !!c.viewer && isSuper(c.viewer) && !c.viewing;
  return {
    src, kind: "lesson", id: l.id, start: l.start, end: l.end, seconds: l.media?.seconds ?? 0, owner: "", door: "open", hidden: false,
    can: { edit: all && !!src, suggest: !!c.viewer && !all && !c.viewing && !!src, run: all && !!src, why: src ? "" : l.media?.type === "gj" ? NO_GJ : NO_SOUND },
  };
}
/** direct：檔案頁是拿著網址來的，「有連結的人看得到」也算。 */
export async function filePlace(c: Ctx, id = c.params["id"]!): Promise<Place & { file: FileRow }> {
  const f = (await filesOf(c, [id]))[0] ?? notFound("這個檔案");
  await mustSee(c, f, true);
  const src = srcOfFile(f);
  const mine = mayEdit(c.viewer, f.owner_id) && !c.viewing;
  const [on, cat, may] = await Promise.all([row<{ shown: number }>(c.db, "SELECT shown FROM transcript_files WHERE file_id = ? AND src = ?", f.id, src), c.catalog(), mayRead(c, f.owner_id)]);
  // 課程也在用同一支影片：改了大家都會看到，主人不是總部的人就要送審。
  const shared = lessonsBySrc(cat).has(src);
  const own = mine && (isSuper(c.viewer!) || !shared);
  return {
    file: f, src, kind: "file", id: f.id, start: null, end: null, seconds: f.seconds, owner: f.owner_id, hidden: on?.shown === 0,
    door: !may ? "shut" : on ? "open" : "off",
    // 只給指定的人看的檔案，審的人看不到裡面的字，所以不收「幫忙改」，由主人自己改。
    can: { edit: own && !!src, suggest: may && !own && !c.viewing && !!src && (shared || !isShut(f)), run: mine && !!src, why: src ? "" : f.kind === "ganjing" ? NO_GJ : NO_SOUND },
  };
}
/** 這一段一共幾分鐘、有字的幾分鐘。 */
function minutesIn(p: Pick<Place, "start" | "end" | "seconds">, have: Have, parts: number): { ready: number; total: number } {
  const first = Math.floor((p.start ?? 0) / PART);
  const end = p.end ?? (p.seconds || null);
  const last = end === null ? parts - 1 : Math.max(first, Math.ceil((end - 3) / PART) - 1);
  let ready = 0;
  for (let i = first; i <= last; i++) if (hasPart(have, i)) ready++;
  return { ready, total: Math.max(0, last - first + 1) };
}
export function stateIn(p: Pick<Place, "start" | "end" | "seconds">, r: Row | null, sounds: ReadonlyMap<string, string>): { state: SpeechState; ready: number; total: number } {
  const n = minutesIn(p, haveOf(r), r?.parts ?? 0);
  if (!r) return { state: "none", ...n };
  if (n.total && n.ready >= n.total) return { state: "done", ...n };
  // 這支影片做過，但這一筆教材要的這一段還沒轉（後來才放上來的）。
  return { state: r.state === "done" ? (n.total ? "none" : "done") : stateOf(r, sounds), ...n };
}

export async function speechAt(c: Ctx, p: Place): Promise<Speech> {
  const start = p.start ?? 0;
  const empty: Speech = { src: p.src, start, state: "none", ready: 0, total: 0, note: p.can.why, lines: [], summary: "", hidden: p.hidden, can: p.can, minutes: null };
  if (!p.src) return empty;
  const [r, left] = await Promise.all([rowOf(c, p.src), p.kind === "file" && p.can.run && c.viewer ? leftOf(c, { card: c.viewer }, ["transcribe"]) : null]);
  // 主人今天的分鐘；超級管理員替別人做，不算自己的。
  const mine = left?.[0] && c.viewer!.id === p.owner ? left[0] : null;
  const minutes = mine && mine.max !== null ? { left: mine.left ?? 0, limit: mine.max } : null;
  // 摘要跟著檔案走：看得到檔案的人都看得到，不管逐字稿開不開放。
  const summary = p.kind === "file" ? (r?.summary ?? "") : "";
  if (p.door === "shut") return { ...empty, summary, note: "逐字稿只給幫忙改稿的人看" };
  if (p.door === "off") return { ...empty, summary, minutes };
  const now = stateIn(p, r, await soundFiles(c));
  const lines = now.ready ? await linesOf(c, p.src, { start: p.start, end: p.end, fix: await fixerFor(c, p.owner) }) : [];
  const set = r?.lane === "batch" ? await c.settings("speech") : null;
  const sound = now.state === "sound" ? pullSay(await pullOf(c, refOf(p.src))) : "";
  const waiting = !sound && r && (r.state === "queued" || r.state === "wait") && !r.note ? !(await hasRoom(c, set ? batchShare(set, c.ms) : 100)) : false;
  return { src: p.src, start, ...now, note: now.state === "done" ? "" : sound || r?.stage || r?.note || (waiting ? (set ? batchRest(set, c.ms) : WAIT_TEXT) : ""), lines, summary, hidden: p.hidden, can: p.can, minutes };
}
export const lessonSpeech = async (c: Ctx): Promise<Speech> => speechAt(c, await lessonPlace(c));
export const fileSpeech = async (c: Ctx): Promise<Speech> => speechAt(c, await filePlace(c));

/** 下載整份文字檔（前面有時間）；看得到的人才下載得到。開頭的記號讓 Windows 的記事本不會變亂碼。 */
export async function speechDoc(c: Ctx, p: Place): Promise<Response> {
  const { lines, start } = await speechAt(c, p);
  if (!lines.length) return notFound("這份逐字稿");
  return new Response(`\ufeff${speechFile(lines, (sec) => clock(Math.max(0, sec - start)))}\n`, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": "attachment; filename=\"transcript.txt\"", "cache-control": "private, no-store" } });
}
/** 開始轉、再試一次、（again）從頭重做一次。 */
export async function startLesson(c: Ctx): Promise<Speech> {
  const p = await lessonPlace(c);
  if (!p.can.run) return fail(403, "forbidden", p.can.why || "只有超級管理員可以開始轉");
  const { again } = await c.body<{ again?: unknown }>();
  await queueSpeech(c, [p.src], { lane: "batch", by: c.me.id, first: true, again: again === true });
  return speechAt(c, p);
}
export async function startFile(c: Ctx): Promise<Speech> {
  const p = await filePlace(c);
  if (!p.can.run) return fail(403, "forbidden", p.can.why || "只有主人可以開始轉");
  const { again } = await c.body<{ again?: unknown }>();
  const boss = isSuper(c.me) && c.me.id !== p.owner;
  if (!boss) {
    const [left] = await leftOf(c, { card: c.me }, ["transcribe"]);
    if (left!.max === 0) return left!.unsure ? fail(503, "busy", "暫時查不到你的獎銜，請稍後再試一次") : fail(403, "no_ai", "你現在的獎銜還不能用 AI 逐字稿");
  }
  if (again === true && !p.can.edit) return fail(403, "shared", "課程也在用這支影片的逐字稿，要重做請告訴總部");
  await run(c.db, "INSERT INTO transcript_files (file_id, src, owner_id, shown, created_at) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT(file_id) DO UPDATE SET src = excluded.src", p.id, p.src, p.owner, c.now);
  const now = stateIn(p, await rowOf(c, p.src), await soundFiles(c));
  // 同一支影片別的地方已經轉好：直接拿來用，不用再轉。
  if (now.state !== "done" || again === true) await queueSpeech(c, [p.src], { lane: "file", by: c.me.id, pay: boss ? "" : p.owner, again: again === true });
  else await enqueue(c, { kind: "speech.sum", key: `speech.sum:${p.src}`, payload: { src: p.src } });
  return speechAt(c, await filePlace(c));
}
/** 開放、關掉給看得到檔案的人看。 */
export async function showFile(c: Ctx): Promise<Speech> {
  const p = await filePlace(c);
  if (!p.can.run) return fail(403, "forbidden", "只有主人可以改");
  const { on } = await c.body<{ on?: unknown }>();
  await run(c.db, "UPDATE transcript_files SET shown = ? WHERE file_id = ?", on === false ? 0 : 1, p.id);
  return speechAt(c, await filePlace(c));
}
export async function saveSummary(c: Ctx): Promise<Speech> {
  const p = await filePlace(c);
  if (!p.can.edit) return fail(403, "forbidden", "只有主人可以改摘要");
  const text = String((await c.body<{ text?: unknown }>()).text ?? "").replace(/\s+/g, " ").trim();
  if (!text) return fail(400, "empty", "摘要不可以是空白");
  if ([...text].length > SUMMARY_MAX) return fail(400, "long", `摘要最多 ${SUMMARY_MAX} 個字`);
  if (!(await run(c.db, "UPDATE transcripts SET summary = ? WHERE src = ?", text, p.src))) return notFound("這份逐字稿");
  return speechAt(c, p);
}

/** 一筆教材的字幕：一句一句，秒數是影片原始的秒數。 */
export async function lessonCues(b: Base, l: Lesson): Promise<Cue[]> {
  if (!(await b.settings("speech")).cc) return [];
  return (await lessonLines(b, l)).flatMap(([s, e, t]) => (cueText(t) ? [{ s, e, t: cueText(t) }] : []));
}
