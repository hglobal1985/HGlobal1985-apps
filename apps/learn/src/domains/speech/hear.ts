/**
 * 聲音 → 文字，一次一分鐘。
 * 每一段先算內容的指紋（ai_speech）：全站任何地方轉過一模一樣的聲音，就直接拿原本的文字，不叫 AI、不用額度。
 * 那裡只記「文字放在哪裡」，不另外存一份：逐字稿被刪掉以後就找不到，不會偷偷留著。
 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, run } from "../../kernel/db.ts";
import { base64 } from "../ai/claude.ts";
import { AiStopped, modelFor, runAi } from "../ai/gate.ts";
import { type Cut, dropWhisperHallucinations, whisperCues, whisperGuardOpts } from "./cut.ts";
import { PART } from "./src.ts";

/** 一模一樣的聲音正在別的地方轉：等一下再來，就能直接用它的。 */
export class SpeechBusy extends Error {}
const BUSY_MS = 3 * 60_000;
/** 一段聲音在失敗次數表（ai_tries）、付費同意（ai_grant_items）裡的名字；整支影片的開頭是 itemOf(src)。 */
export const itemOf = (src: string, part?: number): string => `sp:${src}${part === undefined ? "" : `#${part}`}`;
const hashOf = async (bytes: Uint8Array): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>))].map((x) => x.toString(16).padStart(2, "0")).join("");

/** final＝校過、改過的（以前轉過的那一份才會有）。reused＝沒有用到額度。 */
export type Heard = { lines: Cut[]; final: Cut[] | null; reused: boolean };
/** since＝有人按了「從頭再轉一次」：那之前轉過的都不拿來用。 */
type Ask = { src: string; part: number; bytes: Uint8Array; prompt: string; chars: number; share: number; since: string };
type Mark = { state: string; src: string; part: number; at: string };

/** 以前那一份還在不在。 */
async function kept(b: Base, m: Mark): Promise<Heard | null> {
  const r = await row<{ l: string; r: string | null }>(b.db, "SELECT lines_json AS l, raw_json AS r FROM transcript_parts WHERE src = ? AND part = ?", m.src, m.part);
  if (!r) return null;
  const now = parse<Cut[]>(r.l, []);
  return { lines: r.r ? parse<Cut[]>(r.r, []) : now, final: r.r ? now : null, reused: true };
}
/** 先占住這份聲音；別人轉過就回那一份。 */
async function claim(b: Base, hash: string, o: Ask): Promise<Heard | null> {
  const mine = await run(
    b.db, "INSERT INTO ai_speech (hash, state, at) VALUES (?1, 'busy', ?2) ON CONFLICT(hash) DO UPDATE SET state = 'busy', at = excluded.at WHERE ai_speech.at < CASE ai_speech.state WHEN 'busy' THEN ?3 ELSE ?4 END",
    hash, new Date().toISOString(), new Date(Date.now() - BUSY_MS).toISOString(), o.since,
  );
  if (mine) return null;
  const m = await row<Mark>(b.db, "SELECT state, src, part, at FROM ai_speech WHERE hash = ?", hash);
  if (m?.state !== "done") throw new SpeechBusy("一模一樣的聲音正在轉");
  const old = await kept(b, m);
  if (old) return old;
  // 剛轉好、文字正要存進去（一瞬間）：等它存好，不要搶著再轉一次。
  if (!(m.src === o.src && m.part === o.part) && Date.parse(m.at) > Date.now() - 60_000) throw new SpeechBusy("一模一樣的聲音剛轉好，正在存");
  // 原本的文字已經不在了：換我來轉。
  if (!(await run(b.db, "UPDATE ai_speech SET state = 'busy', at = ?1 WHERE hash = ?2 AND state = 'done' AND at = ?3", new Date().toISOString(), hash, m.at))) throw new SpeechBusy("一模一樣的聲音正在轉");
  return null;
}

/** 轉一段。今天的額度用完丟 AiStopped、AI 沒成功丟 AiFailed、別的地方正在轉同一段丟 SpeechBusy。 */
export async function hear(b: Base, o: Ask): Promise<Heard> {
  let hash: string;
  try {
    hash = await hashOf(o.bytes);
    const had = await claim(b, hash, o);
    if (had) return had;
  } catch (e) {
    if (e instanceof SpeechBusy) throw e;
    // 查不到以前有沒有轉過就不轉：寧可晚一點，也不要重複花額度。
    console.error("聽寫以前先查有沒有轉過：", e instanceof Error ? e.message : "error");
    throw new AiStopped("現在查不到這段聲音以前有沒有轉過，先停下來，避免重複轉", "unreadable");
  }
  let out: unknown;
  try {
    const model = await modelFor(b, "transcribe");
    out = await runAi(b, {
      job: "transcribe", model, input: { audio: base64(o.bytes), language: "zh", ...(o.prompt ? { initial_prompt: o.prompt } : {}), ...whisperGuardOpts(model) },
      work: { minutes: PART / 60 }, item: itemOf(o.src, o.part), share: o.share, paidItem: itemOf(o.src),
    });
  } catch (e) {
    await run(b.db, "DELETE FROM ai_speech WHERE hash = ? AND state = 'busy'", hash).catch(() => undefined);
    throw e;
  }
  const lines = whisperCues(dropWhisperHallucinations(out ?? {}, o.prompt), o.chars);
  await run(b.db, "UPDATE ai_speech SET state = 'done', src = ?2, part = ?3, at = ?4 WHERE hash = ?1", hash, o.src, o.part, new Date().toISOString()).catch(() => undefined);
  return { lines, final: null, reused: false };
}
