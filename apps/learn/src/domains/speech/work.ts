/**
 * 背景把聲音轉成文字（工作 speech.run，兩條線互不等）：
 * batch＝後台整批：看總開關，最多用掉每天 AI 額度的 N%。file＝會員自己的檔案：用他今天的分鐘，不受總開關影響。
 * 一分鐘一段、轉好就存：中途停掉、額度用完、程式更新，都從下一段接著做，不會重轉。
 * YouTube 的影片只接「已經有聲音」的；拿聲音是另外一條線（pulls.ts），那邊次數用完、拿不到，這裡照樣轉別支。
 */
import { type Card, type SettingValue } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, many, row, rows, run, st, write } from "../../kernel/db.ts";
import { Hold, type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";
import { AiFailed, AiStopped, RETRIES, WAIT_TEXT, clearTries, hasRoom, resumesAt } from "../ai/gate.ts";
import { addUse, leftOf } from "../ai/uses.ts";
import { Later, NoSound, isTemp, soundOf, whyOf } from "./audio.ts";
import { spread } from "./after.ts";
import { myWords, siteWords } from "./glossary.ts";
import { type Heard, SpeechBusy, hear, itemOf } from "./hear.ts";
import { polishStop, skipPolish } from "./polish.ts";
import { failWaiting, pullAgain, wakeSound } from "./pull-list.ts";
import { PART, PARTS_MAX, hasPart, lessonsBySrc, neededParts, toHave } from "./src.ts";
import { type Row, haveOf, savePart } from "./store.ts";
import { hintOf } from "./words.ts";
import { soundFiles } from "./youtube.ts";

export type SpeechLane = Row["lane"];
/** 失敗幾次才算沒做成。 */
const TRIES = 4;
/** 占住多久：每存一段就延長，做到一半斷掉的三分鐘後別人可以接手。 */
const HOLD = 3 * 60_000;
/** 剩不到這麼久就不接新的一支、不送新的一段。 */
const ENOUGH = 150_000;
const LAST_PART = 45_000;
const soon = (ms = 0): string => new Date(Date.now() + ms).toISOString();
/** 杜杜龍同意過付費的那幾支。 */
const PAID = "EXISTS (SELECT 1 FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = 'sp:' || t.src AND g.status = 'active' AND g.until_at > ?2)";
const OPEN = "t.state IN ('queued', 'work', 'wait') AND t.lane = ?1";
/** 手上有聲音可以轉的：YouTube 要先存好聲音；其他的（傳上來的檔案、Mux）輪到再準備。 */
const HEARD = "(substr(t.src, 1, 3) <> 'yt:' OR t.audio_key IS NOT NULL OR EXISTS (SELECT 1 FROM yt_audio y WHERE y.video = substr(t.src, 4)))";

/** 接手下一支（一次只有一個人拿得到）：優先的、做到一半的先。paid＝免費額度用完了，只接同意過付費的。 */
const claim = (b: Base, lane: SpeechLane, paid: boolean): Promise<Row | null> =>
  row<Row>(
    b.db,
    `UPDATE transcripts SET held_until = ?3, state = 'work', updated_at = ?2 WHERE src = (SELECT t.src FROM transcripts t WHERE ${OPEN} AND ${HEARD} AND t.wake_at <= ?2 AND t.held_until < ?2${paid ? ` AND ${PAID}` : ""}
       ORDER BY t.prio DESC, t.have_json = '[]', t.created_at LIMIT 1) RETURNING *`,
    lane, soon(), soon(HOLD),
  );
/** 還有沒有可以轉的（還在等聲音的不算）、最早什麼時候可以再看。 */
export async function readyAt(b: Base, lane: SpeechLane, paid = false): Promise<number | null> {
  const r = await row<{ at: string | null }>(b.db, `SELECT MIN(MAX(t.wake_at, t.held_until)) AS at FROM transcripts t WHERE ${OPEN} AND ${HEARD}${paid ? ` AND ${PAID}` : " AND ?2 = ?2"}`, lane, soon());
  return r?.at === null || r?.at === undefined ? null : r.at ? Date.parse(r.at) : Date.now();
}
/** 台灣的晚上 10 點（額度在早上 8 點重新算，兩個都在同一個「額度日」裡）。 */
const night = (ms: number): number => Math.floor(ms / 86_400_000) * 86_400_000 + 14 * 3600_000;
const early = (set: SettingValue<"speech">, ms: number): boolean => set.dayShare < set.share && ms < night(ms);
/** 整批現在最多可以用到今天額度的百分之幾：白天先留一些給大家問 AI，晚上 10 點以後才把剩下的用完。 */
export const batchShare = (set: SettingValue<"speech">, ms = Date.now()): number => (early(set, ms) ? set.dayShare : set.share);
/** 整批停下來等的時候說什麼。 */
export const batchRest = (set: SettingValue<"speech">, ms = Date.now()): string => (early(set, ms) ? "白天先把 AI 額度留給大家問問題，晚上 10 點以後自動接著轉" : WAIT_TEXT);
const shareOf = (lane: SpeechLane, set: SettingValue<"speech">): number => (lane === "batch" ? batchShare(set) : 100);

export async function runSpeech(j: Job, p: { lane?: string } | null): Promise<JobOut> {
  const lane: SpeechLane = p?.lane === "file" ? "file" : "batch";
  let n = 0;
  for (;;) {
    await j.guard();
    const set = await j.settings("speech");
    if (lane === "batch" && !set.on) return { note: "整批轉文字的總開關關著" };
    const room = await hasRoom(j, shareOf(lane, set));
    const r = await claim(j, lane, !room);
    if (!r) {
      const at = await readyAt(j, lane, !room);
      const ms = Date.now();
      const more = lane === "batch" && early(set, ms) ? night(ms) : Date.parse(resumesAt({ ms })) + 60_000;
      const back = room ? at : Math.min(at ?? Infinity, more);
      const left = room ? at !== null : (await readyAt(j, lane, false)) !== null;
      return left && back ? { again: Math.max(15, Math.ceil((back - Date.now()) / 1000)), note: room ? `做好 ${n} 支，等一下接著做` : lane === "batch" ? batchRest(set, ms) : WAIT_TEXT } : { note: `做好 ${n} 支，手上有聲音的都轉完了` };
    }
    if (await one(j, r, set)) n++;
    if (j.left() < ENOUGH) return { again: 5, note: `做好 ${n} 支，接著做` };
  }
}
/** 每十分鐘看一次有沒有該做卻沒人在做的（排隊的訊息不見了、程式中途被關掉）。 */
export async function tickSpeech(j: Job): Promise<{ note: string }> {
  const set = await j.settings("speech");
  const awake: string[] = [];
  for (const lane of ["file", "batch"] as const) {
    if (lane === "batch" && !set.on) continue;
    const at = await readyAt(j, lane, !(await hasRoom(j, shareOf(lane, set))));
    if (at === null || at > Date.now()) continue;
    await wakeSpeech(j, lane);
    awake.push(lane);
  }
  return { note: awake.length ? `叫醒 ${awake.join("、")}` : "沒有要做的" };
}
export const wakeSpeech = (b: Base, lane: SpeechLane): Promise<void> => enqueue(b, { kind: "speech.run", key: `speech.run:${lane}`, payload: { lane } });

/** 這一位會員今天還能轉幾分鐘；後台整批的不算任何人的。 */
async function purse(b: Base, r: Row): Promise<{ card: Card | null; left: number; max: number | null }> {
  if (!r.pay_id) return { card: null, left: Infinity, max: null };
  const card = await b.roster.card(r.pay_id).catch(() => {
    throw new Later(600, "會員中心暫時沒有回答，等一下再接著轉");
  });
  if (!card) return { card: null, left: 0, max: 0 };
  const [x] = await leftOf(b, { card }, ["transcribe"]);
  return { card, left: x!.left ?? Infinity, max: x!.max };
}
/** 台灣的明天剛過零點：會員的分鐘那時候重新算。 */
const tomorrow = (): number => Math.ceil((86_400_000 - ((Date.now() + 8 * 3600_000) % 86_400_000)) / 1000) + 120;

/** 做一支，做到完成、時間到、或被擋下來；做完回 true。 */
async function one(j: Job, r: Row, set: SettingValue<"speech">): Promise<boolean> {
  const { src } = r;
  let said = "";
  const say = async (stage: string): Promise<void> => {
    if (stage === said) return;
    said = stage;
    await run(j.db, "UPDATE transcripts SET stage = ?, held_until = ?, updated_at = ? WHERE src = ?", stage, soon(12 * 60_000), soon(), src);
  };
  /** 放回去：wake 幾秒後再看。人按了「先停下來」就照人的。 */
  const back = async (state: Row["state"], note: string, wake = 0, tries = r.tries): Promise<false> => {
    await run(j.db, "UPDATE transcripts SET state = ?2, note = ?3, stage = '', held_until = '', wake_at = ?4, tries = ?5, updated_at = ?6 WHERE src = ?1 AND state = 'work'", src, state, note.slice(0, 300), wake ? soon(wake * 1000) : "", tries, soon());
    return false;
  };
  /** 放開就好，下一輪接著做。 */
  const letGo = (): Promise<number> => run(j.db, "UPDATE transcripts SET held_until = '' WHERE src = ?", src);
  /** 沒成功：還有機會就過一會再試，試滿了才算沒做成。 */
  const missed = (why: string, wake: number): Promise<false> => {
    const tries = r.tries + 1;
    return tries >= TRIES ? back("failed", why, 0, tries) : back("work", `剛剛沒成功，等一下再試（${why}）`, wake, tries);
  };
  const stopped = (e: AiStopped): Promise<false> => {
    if (e.reason !== "quota") return back("queued", e.message, e.reason === "unreadable" ? 600 : 6 * 3600);
    // 會員自己的檔案寫明「等明天」；整批的八百多支不一支一支改，後台上面寫一次就好。
    return r.pay_id ? back("wait", e.message, Math.max(60, (Date.parse(resumesAt({ ms: Date.now() })) - Date.now()) / 1000)) : back("queued", e.message);
  };
  try {
    const [using, file, pay] = await Promise.all([j.catalog().then((cat) => lessonsBySrc(cat).get(src) ?? []), row<{ file_id: string }>(j.db, "SELECT file_id FROM transcript_files WHERE src = ? LIMIT 1", src), purse(j, r)]);
    if (!using.length && !file) return await back("stopped", "已經沒有教材在用這支影片");
    if (!pay.max && pay.left <= 0) return await back("stopped", "現在的獎銜還不能用逐字稿");
    const spent = `今天的 ${pay.max} 分鐘用完了，明天自動接著轉`;
    if (pay.left <= 0) return await back("wait", spent, tomorrow());
    const { audio, key } = await soundOf(j, r, say);
    if (key && key !== r.audio_key) await run(j.db, "UPDATE transcripts SET audio_key = ? WHERE src = ?", key, src);
    if (!audio.parts) throw new NoSound("這支影片沒有聲音");
    if (audio.parts > PARTS_MAX) throw new NoSound(`這支影片太長，最長可以轉 ${PARTS_MAX / 60} 小時`);

    const had = haveOf(r);
    const want = (file ? null : neededParts(using, audio.parts)) ?? Array.from({ length: audio.parts }, (_, i) => i);
    const todo = want.filter((p) => !hasPart(had, p));
    const have = new Set(want.filter((p) => hasPart(had, p)));
    // 以前為別的教材轉過、現在用不到的分鐘也要記著，不可以當成沒有。
    const old = had.flatMap(([a, z]) => Array.from({ length: z - a + 1 }, (_, i) => a + i));
    await run(j.db, "UPDATE transcripts SET parts = ?, stage = '', note = '', held_until = ? WHERE src = ? AND state = 'work'", want.length, soon(HOLD), src);
    const words = [...(r.pay_id ? await myWords(j, r.pay_id) : []), ...(await siteWords(j))];
    const hint = hintOf(words, set.words);
    const prompt = `以下是台灣繁體中文的逐字稿，請使用繁體中文與全形標點。${hint ? `常出現的詞：${hint}。` : ""}`;

    let { left } = pay;
    const flag = { halt: null as AiStopped | null, gone: false, busy: false, dead: "", errors: 0, why: "" };
    const next = async (): Promise<void> => {
      while (todo.length && left > 0 && !flag.halt && !flag.gone && !flag.dead && flag.errors < 3 && j.left() > LAST_PART) {
        await j.guard();
        // 好幾段同時在跑：等完保全檢查再看一次還有沒有分鐘，不可以多轉。
        const part = left > 0 ? todo.shift() : undefined;
        if (part === undefined) return;
        const minutes = Math.min(1, Math.max(0.1, Math.round((audio.seconds / PART - part) * 10) / 10));
        left -= minutes;
        let got: Heard;
        try {
          const bytes = await audio.part(part);
          // 幾乎沒有資料＝這一分鐘是空的，不用送出去。
          got = bytes.length < 400 ? { lines: [], final: null, reused: true } : await hear(j, { src, part, bytes, prompt, chars: set.ccChars, share: shareOf(r.lane, set), since: r.redo_at });
        } catch (e) {
          left += minutes;
          if (e instanceof AiStopped) flag.halt = e;
          else if (e instanceof SpeechBusy) flag.busy = true;
          else {
            flag.errors++;
            flag.why = whyOf(e);
            if (e instanceof AiFailed && e.gaveUp) flag.dead = `第 ${part + 1} 分鐘試了 ${RETRIES + 1} 次都沒有成功：${flag.why}`;
          }
          continue;
        }
        have.add(part);
        const saved = await write(j.db, [
          savePart(j, src, part, got.final ?? got.lines, got.final ? got.lines : null),
          st(j.db, "UPDATE transcripts SET have_json = ?, held_until = ?, updated_at = ?, tries = 0 WHERE src = ? AND state = 'work'", JSON.stringify(toHave([...old, ...have])), soon(HOLD), soon(), src),
        ]);
        if (got.reused) left += minutes;
        else if (pay.card) await addUse(j, { card: pay.card }, "transcribe", minutes);
        // 沒有改到＝有人按了「先停下來」或刪掉了：馬上停。
        if (!saved[1]) flag.gone = true;
      }
    };
    await Promise.all(Array.from({ length: Math.min(set.parallel, Math.max(1, todo.length)) }, next));

    if (flag.gone) return false;
    if (want.every((p) => have.has(p))) {
      await finish(j, src, key || r.audio_key);
      return true;
    }
    if (flag.halt) return await stopped(flag.halt);
    if (flag.dead) return await back("failed", flag.dead);
    if (left <= 0) return await back("wait", spent, tomorrow());
    if (flag.errors) return await missed(flag.why, 60);
    if (flag.busy) return await back("work", "有一段和別的影片一模一樣，等它轉好直接拿來用", 60);
    // 這一輪的時間到了。
    await letGo();
    return false;
  } catch (e) {
    if (e instanceof Hold) {
      await letGo();
      throw e;
    }
    if (e instanceof Later) return back(r.lane === "file" ? "wait" : "queued", e.message, Math.ceil(e.sec));
    if (e instanceof NoSound) return back("failed", e.message);
    return e instanceof AiStopped ? stopped(e) : missed(whyOf(e), 90);
  }
}

/** 做好了：刪掉暫存的聲音；課程教材先請 Claude 校一次，校好才去讀關鍵字，不會讀兩次。 */
async function finish(j: Job, src: string, key: string | null): Promise<void> {
  await write(j.db, [st(j.db, "UPDATE transcripts SET state = 'done', told = 0, done_at = ?1, updated_at = ?1, note = '', stage = '', held_until = '', wake_at = '', audio_key = NULL, mux_json = NULL, tries = 0 WHERE src = ?2", soon(), src), bump(j.db, "speech")]);
  if (isTemp(key)) await j.env.MEDIA.delete(key).catch(() => undefined);
  if (!lessonsBySrc(await j.catalog()).has(src)) await skipPolish(j, src);
  else if (!(await polishStop(j))) {
    await enqueue(j, { kind: "speech.find", key: "speech.find" });
    await enqueue(j, { kind: "speech.polish", key: "speech.polish" });
    return;
  }
  await spread(j, src);
}

export type Queue = { lane: SpeechLane; by: string; /** 用哪一位會員今天的分鐘。 */ pay?: string; first?: boolean; /** 從頭再轉一次。 */ again?: boolean };
/** 排進去做。正在做的不動；做好的只有「再轉一次」或又多了要轉的分鐘時才會進來。回排了幾支。 */
export async function queueSpeech(b: Base, list: readonly string[], o: Queue): Promise<number> {
  if (!list.length) return 0;
  const all = JSON.stringify([...new Set(list)]);
  const stuck = await rows<{ src: string }>(b.db, "SELECT src FROM transcripts WHERE state = 'failed' AND src IN (SELECT value FROM json_each(?))", all);
  const forget: Stmt[] = o.again ? [st(b.db, "UPDATE transcripts SET have_json = '[]', polish_tries = 0, redo_at = ?2 WHERE state <> 'work' AND src IN (SELECT value FROM json_each(?1))", all, new Date().toISOString())] : [];
  const prio = o.first ? Math.floor(Date.now() / 1000) : 0;
  const done = await write(b.db, [
    ...forget,
    st(
      b.db,
      `INSERT INTO transcripts (src, state, lane, prio, pay_id, by_id, created_at, updated_at) SELECT value, 'queued', ?2, ?3, ?4, ?5, ?6, ?6 FROM json_each(?1) WHERE true
       ON CONFLICT(src) DO UPDATE SET state = 'queued', lane = excluded.lane, prio = MAX(prio, excluded.prio), pay_id = excluded.pay_id, by_id = excluded.by_id, tries = 0, wake_at = '', note = '', stage = '', updated_at = excluded.updated_at
       WHERE transcripts.state <> 'work'`,
      all, o.lane, prio, o.pay ?? "", o.by, b.now,
    ),
  ]);
  for (const { src } of stuck) await clearTries(b, itemOf(src, undefined), true);
  await askSound(b, [...new Set(list)].flatMap((src) => (src.startsWith("yt:") ? [src.slice(3)] : [])), o);
  await wakeSpeech(b, o.lane);
  return done[done.length - 1] ?? 0;
}
/** 還沒有聲音的 YouTube 影片：馬上去拿。以前試滿了拿不到的，總部按就重新試；會員自己按的，一天最多重新試一輪，不然直接說拿不到。 */
async function askSound(b: Base, videos: readonly string[], o: Queue): Promise<void> {
  const has = await soundFiles(b);
  const list = videos.filter((v) => !has.has(v));
  if (!list.length) return;
  await pullAgain(b, list, o.lane === "file" ? new Date(Date.now() - 86_400_000).toISOString() : undefined);
  await failWaiting(b, list);
  await wakeSound(b);
}
/** 先停下來：轉好的留著，之後可以從停下來的地方接著做。 */
export const stopSpeech = async (b: Base, list: readonly string[]): Promise<number> =>
  run(b.db, "UPDATE transcripts SET state = 'stopped', note = '', stage = '', held_until = '', wake_at = '', updated_at = ?2 WHERE state IN ('queued', 'work', 'wait') AND src IN (SELECT value FROM json_each(?1))", JSON.stringify(list), b.now);
/** 刪掉一份逐字稿：文字、紀錄、暫存的聲音都拿掉（YouTube 的聲音檔照規定留著）。 */
export async function dropSpeech(b: Base, src: string): Promise<void> {
  const [r] = await many<{ audio_key: string | null }[]>(b.db, st(b.db, "SELECT audio_key FROM transcripts WHERE src = ?", src));
  await write(b.db, [
    st(b.db, "DELETE FROM transcript_parts WHERE src = ?", src), st(b.db, "DELETE FROM transcripts WHERE src = ?", src),
    st(b.db, "DELETE FROM ai_speech WHERE src = ?", src), bump(b.db, "speech"),
  ]);
  const key = r?.[0]?.audio_key ?? null;
  if (isTemp(key)) await b.env.MEDIA.delete(key).catch(() => undefined);
}
/** 雲端檔案永久刪除：沒有教材、別的檔案在用同一份逐字稿，就一起刪掉。 */
export async function dropForFiles(b: Base, files: readonly string[]): Promise<void> {
  const ids = JSON.stringify(files);
  const had = (await rows<{ src: string }>(b.db, "SELECT DISTINCT src FROM transcript_files WHERE file_id IN (SELECT value FROM json_each(?))", ids)).map((r) => r.src);
  if (!had.length) return;
  await run(b.db, "DELETE FROM transcript_files WHERE file_id IN (SELECT value FROM json_each(?))", ids);
  const [cat, others] = await Promise.all([b.catalog(), rows<{ src: string }>(b.db, "SELECT DISTINCT src FROM transcript_files WHERE src IN (SELECT value FROM json_each(?))", JSON.stringify(had))]);
  const used = new Set([...lessonsBySrc(cat).keys(), ...others.map((r) => r.src)]);
  for (const src of had) if (!used.has(src)) await dropSpeech(b, src);
}
