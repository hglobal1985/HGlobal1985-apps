/**
 * 聲音 → 文字的共用步驟（杜杜龍 2026-12-24「同一支檔案（用內容的雜湊值判斷）轉過就直接用原本的結果，不可以重複轉」）。
 * 三條路都走這裡：課程教材（media-tr.ts）、雲端頻道（locker-transcribe.ts）、舊的單章節音檔（transcribe.ts）。
 *
 * 聲音切成一分鐘一段，每段算內容的雜湊值（SHA-256）：以前轉過一模一樣的內容就直接拿原本的文字，不呼叫 AI、不用額度；檔名、放在哪堂課都不影響。
 * ai_speech 只記「文字放在哪裡」，不另存一份：那份文字被永久刪除之後，這裡也就找不到，不會偷偷留著。
 */
import { dropWhisperHallucinations, mp3Parts, whisperCues, whisperGuardOpts } from "../contract/transcribe.ts";
import { AiStopped } from "../ai-models.ts";
import type { D1Database, Env } from "../d1.ts";
import { runAi } from "./ai-gate.ts";

type Cue = [number, number, string];
export type SpeechPlace = { kind: "tr" | "locker" | "lesson"; ref: string; part: number };
/** text／cues＝原始聽稿；reused＝用的是以前轉過的結果（沒有用到額度），final＝那一份校過的文字（沒校過＝和 text 一樣）。 */
export type Heard = { text: string; cues: Cue[]; reused: boolean; final?: string };
/** 一模一樣的聲音正在別的地方轉：等一下再來，就能直接用它的結果。 */
export class SpeechBusy extends Error {}

const BUSY_MS = 3 * 60_000;
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
const b64 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

const WHERE: Record<SpeechPlace["kind"], string> = {
  // 校稿過的：原始聽稿在 raw_text／raw（字幕時間軸要配原始聽稿）
  tr: "SELECT text AS final, CASE WHEN raw_text <> '' THEN raw_text ELSE text END AS text, CASE WHEN raw_text <> '' THEN raw_segs ELSE segs END AS segs FROM media_tr_parts WHERE src = ? AND part = ?",
  locker: "SELECT text AS final, CASE WHEN raw <> '' THEN raw ELSE text END AS text, segs FROM locker_transcript_parts WHERE item_id = ? AND part = ?",
  lesson: "SELECT text AS final, text, '' AS segs FROM lesson_transcript_parts WHERE lesson_id = ? AND part = ?",
};
/** 以前那一份還在不在：gone＝那份文字不在了；nocues＝在，但沒有字幕時間軸，這裡要用就得重轉。 */
async function kept(db: D1Database, p: SpeechPlace, needCues: boolean): Promise<Heard | "gone" | "nocues"> {
  const r = await db.prepare(WHERE[p.kind]).bind(p.ref, p.part).first<{ text: string; final: string; segs: string }>();
  if (!r) return "gone";
  if (needCues && r.text && !r.segs) return "nocues";
  let cues: Cue[] = [];
  try {
    cues = r.segs ? (JSON.parse(r.segs) as Cue[]) : [];
  } catch {
    return "nocues";
  }
  return { text: r.text, cues, reused: true, final: r.final };
}

/** 這段聲音最多幾分鐘（預扣用）：MP3 一格一格數；數不出來就用已知的長度，都不知道就照很低的音質推（寧可多扣，轉完會改成實際的）。 */
export async function mostMinutes(bytes: Uint8Array, known = 0): Promise<number> {
  const parts = await mp3Parts(async (o, n) => bytes.subarray(o, o + n), bytes.length, 1e9).catch(() => null);
  if (parts?.length) return Math.max(0.05, parts.reduce((n, x) => n + x.seconds, 0) / 60);
  return known > 0 ? known : Math.max(0.05, bytes.length / 1500 / 60);
}

type Speech = {
  model: string;
  bytes: Uint8Array;
  minutes: number;
  prompt?: string;
  ccChars?: number;
  place: SpeechPlace;
  share?: number;
  paidItem?: string;
  now?: Date;
};
/** 一段聲音在失敗次數表裡的名字；整個來源的開頭是 speechItem(kind, ref)。 */
export const speechItem = (kind: SpeechPlace["kind"], ref: string, part?: number) => `sp:${kind}:${ref}#${part ?? ""}`;

/** 把一段聲音轉成文字。額度用完丟 AiStopped、AI 沒成功丟 AiFailed（最多重試 3 次）、別的地方正在轉同一段丟 SpeechBusy。 */
export async function hear(env: Env, db: D1Database, o: Speech): Promise<Heard> {
  const needCues = o.place.kind !== "lesson";
  const now = o.now ?? new Date();
  let hash: string;
  try {
    hash = await sha256Hex(o.bytes);
    // 先占位：同一份內容同時只有一個地方在轉
    const mine = await db
      .prepare("INSERT INTO ai_speech (hash, state, at) VALUES (?1, 'busy', ?2) ON CONFLICT(hash) DO UPDATE SET at = excluded.at WHERE ai_speech.state = 'busy' AND ai_speech.at < ?3")
      .bind(hash, now.toISOString(), new Date(now.getTime() - BUSY_MS).toISOString())
      .run();
    if (!mine.meta?.changes) {
      const r = await db.prepare("SELECT state, kind, ref, part, at FROM ai_speech WHERE hash = ?").bind(hash).first<SpeechPlace & { state: string; at: string }>();
      if (r?.state === "done") {
        const old = await kept(db, r, needCues);
        if (typeof old !== "string") return old;
        // 剛轉好、文字正要存進去（一瞬間）：等它存好，不要搶著再轉一次
        const mineToo = r.kind === o.place.kind && r.ref === o.place.ref && r.part === o.place.part;
        if (old === "gone" && !mineToo && Date.parse(r.at) > now.getTime() - 60_000) throw new SpeechBusy("一模一樣的聲音剛轉好，正在存");
        // 原本的文字已經不在了（被刪掉、或正要重做的就是它）：換我來轉
        const took = await db.prepare("UPDATE ai_speech SET state = 'busy', at = ?1 WHERE hash = ?2 AND state = 'done' AND at = ?3").bind(now.toISOString(), hash, r.at).run();
        if (!took.meta?.changes) throw new SpeechBusy("一模一樣的聲音正在轉");
      } else throw new SpeechBusy("一模一樣的聲音正在轉");
    }
  } catch (e) {
    if (e instanceof SpeechBusy) throw e;
    console.error("ai speech", e instanceof Error ? e.message : "error");
    throw new AiStopped("現在查不到這段聲音以前有沒有轉過，先停下來，避免重複轉", "unreadable");
  }
  let raw: { text?: string };
  try {
    raw = await runAi<{ text?: string }>(env, db, {
      model: o.model,
      input: { audio: b64(o.bytes), language: "zh", ...(o.prompt ? { initial_prompt: o.prompt } : {}), ...whisperGuardOpts(o.model) },
      work: { minutes: o.minutes },
      item: speechItem(o.place.kind, o.place.ref, o.place.part),
      share: o.share,
      paidItem: o.paidItem,
      now: o.now,
    });
  } catch (e) {
    await db.prepare("DELETE FROM ai_speech WHERE hash = ? AND state = 'busy'").bind(hash).run().catch(() => undefined);
    throw e;
  }
  const out = dropWhisperHallucinations(raw ?? {}, o.prompt); // 減少幻覺文字（杜杜龍 2026-12-20）
  await db
    .prepare("UPDATE ai_speech SET state = 'done', kind = ?2, ref = ?3, part = ?4, at = ?5 WHERE hash = ?1")
    .bind(hash, o.place.kind, o.place.ref, o.place.part, now.toISOString())
    .run()
    .catch(() => undefined);
  return { text: (out?.text ?? "").trim(), cues: needCues ? whisperCues(out, o.ccChars) : [], reused: false };
}

/** 記下「這段內容已經轉過，文字在這裡」（補舊資料用）。已經有的不動。 */
export async function rememberSpeech(db: D1Database, bytes: Uint8Array, p: SpeechPlace): Promise<void> {
  await db
    .prepare("INSERT OR IGNORE INTO ai_speech (hash, state, kind, ref, part, at) VALUES (?, 'done', ?, ?, ?, ?)")
    .bind(await sha256Hex(bytes), p.kind, p.ref, p.part, new Date().toISOString())
    .run();
}
