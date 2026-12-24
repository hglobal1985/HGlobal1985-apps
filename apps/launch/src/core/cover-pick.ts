import type { D1Database, Env } from "../d1.ts";
import { normalizeCoverAi, type CoverAiCand, type CoverAiSettings, type CoverAiWeights } from "../contract/media-misc.ts";
import { AiStopped, callClaude, CLAUDE_MODEL, DETR_MODEL, estimateTokens, loadSettings } from "../ai-models.ts";
import { AI_WAIT_TEXT } from "../contract/ai-quota.ts";
import { aiRoom, runAi, VISION_IMAGE_TOKENS } from "./ai-gate.ts";
import { aiResponseText } from "../ai-image.ts";
import { gjSql } from "../contract/ganjing.ts";
import { dropImage } from "./image-store.ts";
import { pausedNow } from "./guard.ts";
import { GUARD_WAIT_TEXT } from "../contract/guard.ts";

/**
 * AI 挑封面（杜杜龍 2026-12-21「舊影片也重挑，字卡加分，要 5 選 1，可接受分天跑，要有一個後台專屬頁面可以讓我改設定參數」）。
 * 流程（每支影片）：
 *  1. 抽格：區間內（剪輯開始～結束；沒有結束＝影片長度）頭尾各跳過 edgePct%，平均抽 samples 格。
 *     YouTube＝伺服器端瀏覽器一次開網頁依序跳（yt-frame.ts youtubeFrames）；Mux＝簽名縮圖 API；Line儲存櫃影片檔＝Cloudflare 影片處理（100MB 內、最多 6 格）。
 *  2. 初步篩選（免費）：JPEG 檔案特別小（不到中位數 55%）＝全黑、純色、很模糊、轉場，直接淘汰。
 *  3. 找人（personDetect）：物件偵測 detr-resnet-50，人太小、被切掉、前景大後腦勺扣分。
 *  4. 視覺 AI 評分：初步分數最高的 aiCount 格送給視覺模型，各項 0～10 分（臉、表情、清晰、字卡、沒被擋、整體）。
 *  5. 照設定頁的比重算總分（0～100），前 5 名存成候選（雲端儲存 aipick/），第 1 名自動當封面。
 * 順位：手動上傳的封面＞你指定的那一格（thumb_second）＞AI 挑的（ai_second）＞開始時間＋20 秒。手動選過（5 選 1）的不會被自動重挑蓋掉。
 * 額度：走 ai-gate.ts 的 runAi（全站共用每日用量上限），用完就停、隔天繼續；每天最多 dailyMax 支。
 */
export const COVER_AI_KEY = "cover_ai";
const KEEP = 5;
/** 每支最多試幾次（杜杜龍 2026-12-22：4 次改 2 次，少浪費瀏覽器額度）。 */
const MAX_TRIES = 2;
/** YouTube 連續失敗這麼多支（跨輪計算）就先停 YouTube 幾小時（杜杜龍 2026-12-22）；儲存櫃的影片檔不受影響。 */
export const YT_FAIL_STREAK = 2;
export const YT_PAUSE_HOURS = 6;
const WORKING_MS = 15 * 60_000;

export async function loadCoverAi(db: D1Database): Promise<CoverAiSettings> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(COVER_AI_KEY).first<{ value: string }>();
  try {
    return normalizeCoverAi(row ? JSON.parse(row.value) : {});
  } catch {
    return normalizeCoverAi({});
  }
}
export async function saveCoverAi(db: D1Database, v: CoverAiSettings): Promise<void> {
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(COVER_AI_KEY, JSON.stringify(normalizeCoverAi(v))).run();
}

/** 教材的「挑的時候的影片與時間」：改了影片或剪輯時間就重挑。 */
export const LESSON_BASIS = "(l.media_type || ':' || l.media_ref || ':' || COALESCE(CAST(l.start_seconds AS TEXT), '') || ':' || COALESCE(CAST(l.end_seconds AS TEXT), ''))";
const LESSON_VIDEO = `l.media_type IN ('youtube','mux') AND l.media_ref IS NOT NULL AND l.media_ref <> '' AND NOT ${gjSql("l.")} AND l.kind <> 'section'`; // 乾淨世界的影片用它自己的封面圖
/** 需要 AI 挑的教材：影片、沒有手動上傳封面、沒有指定那一格。 */
export const LESSON_ELIGIBLE = `${LESSON_VIDEO} AND l.thumb_second IS NULL AND l.cover_key IS NULL`;
export const VIDEO_COVER_MAX = 100 * 1024 * 1024;

type Frame = { sec: number; bytes: Uint8Array };
type Scored = Frame & { pre: number; size: number; person: number; parts?: Partial<Record<keyof CoverAiWeights, number>>; reason?: string; ai?: boolean; score: number };
export type Job = { target: string; kind: "lesson"; id: string; mediaType: string; ref: string; lo: number; hi: number | null; basis: string } | { target: string; kind: "blob"; hash: string; key: string; dur: number; basis: string };
type Shared = { browser?: { close(): Promise<void> } };

const toBase64 = (b: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
/** 讀 JPEG 的寬高（物件偵測回的是像素座標，要換算成比例）。 */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]!;
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5]! << 8) | b[i + 6]!, w: (b[i + 7]! << 8) | b[i + 8]! };
    i += 2 + len;
  }
  return null;
}
/** 平均分配的抽格時間（頭尾各跳過 edgePct%）。 */
export function sampleTimes(lo: number, hi: number, n: number, edgePct: number): number[] {
  const span = Math.max(0, hi - lo);
  const a = lo + (span * edgePct) / 100;
  const b = hi - (span * edgePct) / 100;
  if (!(b > a)) return [Math.round(((lo + hi) / 2) * 1000) / 1000];
  return Array.from({ length: n }, (_, i) => Math.round((a + ((b - a) * (i + 0.5)) / n) * 1000) / 1000);
}

/** 抽格。 */
async function grabFrames(env: Env, job: Job, st: CoverAiSettings, shared: Shared): Promise<Frame[]> {
  if (job.kind === "lesson" && job.mediaType === "youtube") {
    const { youtubeFrames } = await import("../yt-frame.ts");
    return youtubeFrames(env, job.ref, { lo: job.lo, hi: job.hi, n: st.samples, edgePct: st.edgePct }, shared as never);
  }
  if (job.kind === "lesson") {
    const { muxThumbnail } = await import("../mux.ts");
    const out: Frame[] = [];
    for (const sec of sampleTimes(job.lo, job.hi ?? job.lo + 300, st.samples, st.edgePct)) {
      const f = await muxThumbnail(env, job.ref, sec, 960);
      if (f && f.bytes.byteLength > 500) out.push({ sec, bytes: f.bytes });
    }
    return out;
  }
  if (!env.VIDEO || !env.MEDIA) return [];
  const out: Frame[] = [];
  const dur = job.dur > 0 ? job.dur : 60;
  for (const sec of sampleTimes(0, dur, Math.min(6, st.samples), st.edgePct)) {
    const obj = await env.MEDIA.get(job.key);
    if (!obj) break;
    try {
      const res = await env.VIDEO.input(obj.body as ReadableStream<Uint8Array>).transform({ width: 960, fit: "scale-down" }).output({ mode: "frame", time: `${Math.floor(sec)}s`, format: "jpg" }).response();
      const buf = res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
      if (buf && buf.byteLength > 500) out.push({ sec: Math.floor(sec), bytes: buf });
    } catch (e) {
      console.error("cover ai frame", job.hash.slice(0, 8), sec, e instanceof Error ? e.message.slice(0, 120) : "error");
    }
  }
  return out;
}

/** 物件偵測找人：0～10 分（沒有人＝4，交給 AI 判斷是不是字卡）。 */
async function personScore(env: Env, db: D1Database, f: Frame): Promise<number> {
  if (!env.AI) return 5;
  const size = jpegSize(f.bytes);
  if (!size) return 5;
  const res = await runAi<{ label?: string; score?: number; box?: { xmin: number; ymin: number; xmax: number; ymax: number } }[] | { result?: unknown }>(env, db, { model: DETR_MODEL, input: { image: [...f.bytes] }, work: { images: 1 } });
  const list = (Array.isArray(res) ? res : Array.isArray((res as { result?: unknown }).result) ? ((res as { result: unknown[] }).result as typeof res) : []) as { label?: string; score?: number; box?: { xmin: number; ymin: number; xmax: number; ymax: number } }[];
  const people = list.filter((d) => d.label === "person" && (d.score ?? 0) >= 0.6 && d.box);
  if (!people.length) return 4;
  const area = (d: (typeof people)[number]) => ((d.box!.xmax - d.box!.xmin) * (d.box!.ymax - d.box!.ymin)) / (size.w * size.h);
  const main = people.reduce((a, b) => (area(b) > area(a) ? b : a));
  const a = area(main);
  const bx = main.box!;
  let s = 7;
  if (a >= 0.04 && a <= 0.6) s += 2;
  else if (a < 0.015) s -= 2;
  // 前景的大後腦勺／觀眾：很大、貼著畫面下緣
  if (a > 0.35 && bx.ymax >= size.h * 0.97 && bx.ymin > size.h * 0.25) s -= 5;
  // 人被左右切掉一大半
  if ((bx.xmin <= 2 || bx.xmax >= size.w - 2) && a > 0.1 && (bx.xmax - bx.xmin) < size.w * 0.25) s -= 2;
  return Math.max(0, Math.min(10, s));
}

const PROMPT = `You are choosing the best thumbnail frame for a lecture / talk / training video.
Rate THIS frame from 0 to 10 on each item:
- face: the main speaker's face is clearly visible, facing the camera, eyes open (0 if no face)
- expression: natural, pleasant expression (not blinking, not mid-word grimace)
- clear: sharp, well lit, not blurry, not dark, not a transition
- text: the frame is a title card or slide with large readable text (0 if no such text)
- noBlock: nothing blocks the subject (10 = clean; 0 = e.g. back of an audience member's head, hands or objects in the foreground)
- overall: how attractive it is as the video cover
The "reason" MUST be written in Traditional Chinese (繁體中文), never English.
Reply with JSON only, no other words:
{"face":n,"expression":n,"clear":n,"text":n,"noBlock":n,"overall":n,"reason":"一句繁體中文理由（15 字以內）"}`;

/** 視覺 AI 評分；額度用完丟 AiStopped（整輪停）。 */
async function aiScore(env: Env, db: D1Database, st: CoverAiSettings, f: Frame): Promise<{ parts: Partial<Record<keyof CoverAiWeights, number>>; reason: string } | null> {
  const prompt0 = st.extraPrompt.trim() ? `${PROMPT}\nExtra instruction from the site owner: ${st.extraPrompt.trim()}` : PROMPT;
  // Claude 模式（杜杜龍 2026-12-21「Claude 能做的全部優先用 Claude」）：看圖打分數改用 Claude；額度用完 callClaude 自動切回 Cloudflare 模式並丟 AiStopped。
  if ((await loadSettings(db)).mode === "claude") {
    const r = await callClaude(env, db, CLAUDE_MODEL, { prompt: prompt0, maxTokens: 200, images: [{ bytes: f.bytes, type: "image/jpeg" }] });
    return r.refused ? null : parseScore(r.text);
  }
  if (!env.AI) return null;
  let out = "";
  try {
    const res = await runAi<Parameters<typeof aiResponseText>[0]>(env, db, {
      model: st.model,
      input: { messages: [{ role: "user", content: [{ type: "text", text: prompt0 }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${toBase64(f.bytes)}` } }] }], max_tokens: 160 },
      work: { inputTokens: estimateTokens(prompt0) + VISION_IMAGE_TOKENS, outputTokens: 160 },
    });
    out = aiResponseText(res);
  } catch (e) {
    if (e instanceof AiStopped) throw e;
    return null;
  }
  return parseScore(out);
}
function parseScore(out: string): { parts: Partial<Record<keyof CoverAiWeights, number>>; reason: string } | null {
  const m = out.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const n = (v: unknown) => (typeof v === "number" ? Math.max(0, Math.min(10, v)) : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Math.max(0, Math.min(10, Number(v))) : undefined);
    const parts: Partial<Record<keyof CoverAiWeights, number>> = {};
    for (const k of ["face", "expression", "clear", "text", "noBlock", "overall"] as const) {
      const v = n(j[k]);
      if (v !== undefined) parts[k] = v;
    }
    if (!Object.keys(parts).length) return null;
    return { parts, reason: typeof j.reason === "string" ? j.reason.slice(0, 40) : "" };
  } catch {
    return null;
  }
}

/** 照比重算總分（0～100）。沒有 AI 分數的格：用初步分數，最高 40 分（排在 AI 評過的後面）。 */
export function totalScore(w: CoverAiWeights, f: { pre: number; person: number; parts?: Partial<Record<keyof CoverAiWeights, number>> }): number {
  if (!f.parts) return Math.round(Math.min(40, f.pre * 4) * 10) / 10;
  const parts = { ...f.parts, person: f.person };
  let sum = 0;
  let wt = 0;
  for (const k of Object.keys(w) as (keyof CoverAiWeights)[]) {
    const v = parts[k];
    if (v === undefined || !w[k]) continue;
    sum += v * w[k];
    wt += w[k];
  }
  return wt ? Math.round((sum / wt) * 100) / 10 : 0;
}

/** 一支影片：抽格 → 篩選 → 找人 → AI 評分 → 前 5 名。回傳排好的候選（還沒存）。 */
export async function scoreFrames(env: Env, db: D1Database, st: CoverAiSettings, frames: Frame[]): Promise<Scored[]> {
  if (!frames.length) return [];
  const sizes = frames.map((f) => f.bytes.byteLength).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)]!;
  const maxSize = sizes[sizes.length - 1]!;
  let list: Scored[] = frames.map((f) => ({ ...f, size: f.bytes.byteLength, pre: 0, person: 5, score: 0 }));
  // 初步篩選：檔案特別小＝全黑、純色、模糊、轉場（至少留 3 格）
  const kept = list.filter((f) => f.size >= median * 0.55);
  if (kept.length >= Math.min(3, list.length)) list = kept;
  // 找人用的是 Cloudflare AI：額度用完時，Claude 模式照樣挑（只是不找人），Cloudflare 模式整批停下來等明天
  const claude = (await loadSettings(db)).mode === "claude";
  for (const f of list) {
    if (st.personDetect)
      f.person = await personScore(env, db, f).catch((e) => {
        if (e instanceof AiStopped && !claude) throw e;
        return 5;
      });
    f.pre = (f.size / maxSize) * 5 + f.person / 2; // 0～10：畫面細節多（不模糊）＋有人
  }
  list.sort((a, b) => b.pre - a.pre);
  for (const f of list.slice(0, st.aiCount)) {
    const r = await aiScore(env, db, st, f);
    if (r) Object.assign(f, { parts: r.parts, reason: r.reason, ai: true });
  }
  for (const f of list) f.score = totalScore(st.weights, f);
  list.sort((a, b) => b.score - a.score || b.pre - a.pre);
  // 太接近的時間（同一個鏡頭）只留分數高的，讓 5 選 1 有變化
  const out: Scored[] = [];
  for (const f of list) if (!out.some((o) => Math.abs(o.sec - f.sec) < 1)) out.push(f);
  return out.slice(0, KEEP);
}

const slugOf = (target: string) => target.replace(/[^\w-]+/g, "-").slice(0, 60);
const randId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);

/** 把某一個候選套用成封面（自動挑的第 1 名、或編輯 5 選 1）。 */
export async function applyCand(env: Env, db: D1Database, target: string, cand: CoverAiCand): Promise<boolean> {
  if (!env.MEDIA) return false;
  const obj = await env.MEDIA.get(cand.key);
  if (!obj) return false;
  const bytes = await new Response(obj.body).arrayBuffer();
  if (target.startsWith("lesson:")) {
    const id = target.slice(7);
    const { FRAME_WANT } = await import("../lesson-frames.ts");
    const { shrinkImage } = await import("../image-store.ts");
    const cur = await db.prepare("SELECT frame_key, thumb_second FROM lessons WHERE id = ?").bind(id).first<{ frame_key: string | null; thumb_second: number | null }>();
    if (!cur) return false;
    if (cur.thumb_second != null) {
      await db.prepare("UPDATE lessons SET ai_second = ? WHERE id = ?").bind(cand.sec, id).run();
      return true; // 你指定的那一格優先：只記下 AI 挑的秒數
    }
    const shrunk = await shrinkImage(env, bytes, "image/jpeg", "general");
    const ext = shrunk.type === "image/png" ? "png" : shrunk.type === "image/webp" ? "webp" : shrunk.type === "image/avif" ? "avif" : "jpg";
    const key = `lesson/frame/${id}-${Date.now().toString(36)}.${ext}`;
    await env.MEDIA.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
    // 秒數和封面圖一起改（同一個交易），排程的固定縮圖（lesson-frames.ts）看到的來源就是這一格，不會再重抓
    const [, res] = await db.batch([db.prepare("UPDATE lessons SET ai_second = ? WHERE id = ?").bind(cand.sec, id), db.prepare(`UPDATE lessons SET frame_key = ?, frame_src = (${FRAME_WANT}) WHERE id = ? AND thumb_second IS NULL`).bind(key, id)]);
    if (!res?.meta?.changes) await env.MEDIA.delete(key).catch(() => undefined);
    else if (cur.frame_key && cur.frame_key !== key) await dropImage(env, cur.frame_key);
    return true;
  }
  if (target.startsWith("blob:")) {
    const { setBlobThumb } = await import("./file-blobs.ts");
    const hash = target.slice(5);
    await setBlobThumb(env, db, hash, bytes);
    await db.prepare("UPDATE file_blobs SET cover_srv = 1 WHERE hash = ?").bind(hash).run();
    return true;
  }
  return false;
}

/** 讀一筆挑選紀錄的候選。 */
export function parseCands(raw: string | null | undefined): CoverAiCand[] {
  try {
    const v = JSON.parse(raw ?? "[]") as CoverAiCand[];
    return Array.isArray(v) ? v.filter((c) => c && typeof c.key === "string") : [];
  } catch {
    return [];
  }
}

/** 搶下這支影片（同時只有一個工作在挑同一支）。 */
async function claim(db: D1Database, target: string): Promise<boolean> {
  const now = new Date();
  const r = await db
    .prepare("INSERT INTO cover_picks (target, status, at) VALUES (?1, 'working', ?2) ON CONFLICT(target) DO UPDATE SET status = 'working', at = ?2 WHERE cover_picks.status <> 'working' OR cover_picks.at < ?3")
    .bind(target, now.toISOString(), new Date(now.getTime() - WORKING_MS).toISOString())
    .run();
  return !!r.meta?.changes;
}

/** 挑一支影片（排程、立即跑、編輯「重挑這支」都用這個）。回傳結果說明。 */
export async function pickOne(env: Env, db: D1Database, st: CoverAiSettings, job: Job, shared: Shared): Promise<{ ok: boolean; note: string }> {
  if (!(await claim(db, job.target))) return { ok: false, note: "正在挑選中" };
  const prev = await db.prepare("SELECT cands, tries, manual, basis FROM cover_picks WHERE target = ?").bind(job.target).first<{ cands: string; tries: number; manual: number; basis: string }>();
  const done = async (status: string, note: string, cands: CoverAiCand[] | null, tries = 0) => {
    const nowIso = new Date().toISOString();
    if (cands) await db.prepare("UPDATE cover_picks SET status = ?, note = ?, cands = ?, chosen = 0, manual = 0, basis = ?, tries = 0, at = ? WHERE target = ?").bind(status, note, JSON.stringify(cands), job.basis, nowIso, job.target).run();
    else await db.prepare("UPDATE cover_picks SET status = ?, note = ?, tries = ?, at = ?, basis = ? WHERE target = ?").bind(status, note, tries, nowIso, job.basis, job.target).run(); // 記下來源：失敗的照重試間隔再試，不會馬上又排進來
  };
  let frames: Frame[] = [];
  try {
    frames = await grabFrames(env, job, st, shared);
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 80) : "抓不到畫面";
    await done("fail", msg, null, (prev?.tries ?? 0) + 1);
    return { ok: false, note: msg };
  }
  if (!frames.length) {
    await done("fail", "抓不到畫面", null, (prev?.tries ?? 0) + 1);
    return { ok: false, note: "抓不到畫面" };
  }
  let best: Scored[];
  try {
    best = await scoreFrames(env, db, st, frames);
  } catch (e) {
    // 額度用完：放回排隊（不算失敗），整輪停
    await db.prepare("UPDATE cover_picks SET status = CASE WHEN cands = '[]' THEN '' ELSE 'done' END, at = ? WHERE target = ?").bind(new Date(0).toISOString(), job.target).run();
    throw e;
  }
  if (!env.MEDIA || !best.length) {
    await done("fail", "沒有可用的畫面", null, (prev?.tries ?? 0) + 1);
    return { ok: false, note: "沒有可用的畫面" };
  }
  const slug = slugOf(job.target);
  const cands: CoverAiCand[] = [];
  for (const [i, f] of best.entries()) {
    const key = `aipick/${slug}/${i}-${randId()}.jpg`;
    await env.MEDIA.put(key, f.bytes.slice().buffer, { httpMetadata: { contentType: "image/jpeg" } });
    cands.push({ key, sec: f.sec, score: f.score, ...(f.parts ? { parts: { ...f.parts, person: f.person } } : { parts: { person: f.person } }), ...(f.reason ? { reason: f.reason } : {}), ...(f.ai ? { ai: true } : {}) });
  }
  const aiN = cands.filter((c) => c.ai).length;
  await done("done", `抽 ${frames.length} 格，AI 評 ${aiN} 格`, cands);
  for (const c of parseCands(prev?.cands)) await env.MEDIA.delete(c.key).catch(() => undefined);
  await applyCand(env, db, job.target, cands[0]!);
  return { ok: true, note: `挑好了（${cands[0]!.score} 分）` };
}

/** 排隊中的教材與影片檔。 */
export async function pendingJobs(db: D1Database, st: CoverAiSettings, limit: number): Promise<Job[]> {
  const now = Date.now();
  const busy = new Date(now - WORKING_MS).toISOString();
  const retry = new Date(now - 86400_000).toISOString();
  const jobs: Job[] = [];
  if (st.locker) {
    const { results } = await db
      .prepare(
        `SELECT b.hash, b.r2_key AS key, MAX(i.duration_sec) AS dur FROM locker_items i JOIN file_blobs b ON b.hash = i.blob_hash LEFT JOIN cover_picks p ON p.target = 'blob:' || b.hash
         WHERE i.kind = 'video' AND b.bytes <= ? AND (p.target IS NULL OR p.status = '' OR p.basis = '' OR (p.status = 'fail' AND p.tries < ? AND p.at < ?)) AND NOT (COALESCE(p.status, '') = 'working' AND p.at > ?)
         GROUP BY b.hash ORDER BY (p.target IS NOT NULL), MAX(i.created_at) DESC LIMIT ?`,
      )
      .bind(VIDEO_COVER_MAX, MAX_TRIES, retry, busy, limit)
      .all<{ hash: string; key: string; dur: number | null }>();
    for (const r of results) jobs.push({ target: `blob:${r.hash}`, kind: "blob", hash: r.hash, key: r.key, dur: Number(r.dur) || 0, basis: r.hash });
  }
  if (st.lessons) {
    const { results } = await db
      .prepare(
        `SELECT l.id, l.media_type, l.media_ref, l.start_seconds, l.end_seconds, l.duration_minutes, ${LESSON_BASIS} AS basis FROM lessons l LEFT JOIN cover_picks p ON p.target = 'lesson:' || l.id
         WHERE ${LESSON_ELIGIBLE} AND (p.target IS NULL OR p.status = '' OR p.basis <> ${LESSON_BASIS} OR (p.status = 'fail' AND p.tries < ? AND p.at < ?)) AND NOT (COALESCE(p.status, '') = 'working' AND p.at > ?)
         ORDER BY (p.target IS NOT NULL), l.rowid DESC LIMIT ?`,
      )
      .bind(MAX_TRIES, retry, busy, limit)
      .all<{ id: string; media_type: string; media_ref: string; start_seconds: number | null; end_seconds: number | null; duration_minutes: number | null; basis: string }>();
    for (const r of results) {
      const lo = r.start_seconds && r.start_seconds > 0 ? r.start_seconds : 0;
      const hi = r.end_seconds != null && r.end_seconds > lo ? r.end_seconds : r.duration_minutes && r.duration_minutes > 0 ? lo + r.duration_minutes * 60 : null;
      jobs.push({ target: `lesson:${r.id}`, kind: "lesson", id: r.id, mediaType: r.media_type, ref: r.media_ref, lo, hi, basis: r.basis });
    }
  }
  // 影片檔和教材輪流挑
  const a = jobs.filter((j) => j.kind === "blob");
  const b = jobs.filter((j) => j.kind === "lesson");
  const mixed: Job[] = [];
  for (let i = 0; mixed.length < limit && (i < a.length || i < b.length); i++) {
    if (b[i]) mixed.push(b[i]!);
    if (a[i] && mixed.length < limit) mixed.push(a[i]!);
  }
  return mixed;
}

/** 某一支的工作（編輯「重挑這支」、5 選 1 用）。 */
export async function jobFor(db: D1Database, target: string): Promise<Job | null> {
  if (target.startsWith("lesson:")) {
    const r = await db
      .prepare(`SELECT l.id, l.media_type, l.media_ref, l.start_seconds, l.end_seconds, l.duration_minutes, ${LESSON_BASIS} AS basis FROM lessons l WHERE l.id = ? AND ${LESSON_VIDEO}`)
      .bind(target.slice(7))
      .first<{ id: string; media_type: string; media_ref: string; start_seconds: number | null; end_seconds: number | null; duration_minutes: number | null; basis: string }>();
    if (!r) return null;
    const lo = r.start_seconds && r.start_seconds > 0 ? r.start_seconds : 0;
    const hi = r.end_seconds != null && r.end_seconds > lo ? r.end_seconds : r.duration_minutes && r.duration_minutes > 0 ? lo + r.duration_minutes * 60 : null;
    return { target, kind: "lesson", id: r.id, mediaType: r.media_type, ref: r.media_ref, lo, hi, basis: r.basis };
  }
  if (target.startsWith("blob:")) {
    const r = await db.prepare("SELECT b.hash, b.r2_key AS key, b.bytes, (SELECT MAX(duration_sec) FROM locker_items WHERE blob_hash = b.hash) AS dur FROM file_blobs b WHERE b.hash = ?").bind(target.slice(5)).first<{ hash: string; key: string; bytes: number; dur: number | null }>();
    if (!r || r.bytes > VIDEO_COVER_MAX) return null;
    return { target, kind: "blob", hash: r.hash, key: r.key, dur: Number(r.dur) || 0, basis: r.hash };
  }
  return null;
}

/** 今天（UTC）已經挑了幾支。 */
export async function pickedToday(db: D1Database): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  return (await db.prepare("SELECT COUNT(*) AS n FROM cover_picks WHERE at >= ? AND status IN ('done','fail')").bind(day).first<{ n: number }>())?.n ?? 0;
}

/** 刪掉已經不存在的教材／影片檔的挑選紀錄與候選圖。 */
async function pruneOrphans(env: Env, db: D1Database): Promise<void> {
  const { results } = await db
    .prepare("SELECT target, cands FROM cover_picks WHERE (target LIKE 'lesson:%' AND NOT EXISTS (SELECT 1 FROM lessons WHERE id = substr(target, 8))) OR (target LIKE 'blob:%' AND NOT EXISTS (SELECT 1 FROM locker_items WHERE blob_hash = substr(target, 6))) LIMIT 20")
    .all<{ target: string; cands: string }>();
  for (const r of results) {
    for (const c of parseCands(r.cands)) await env.MEDIA?.delete(c.key).catch(() => undefined);
    await db.prepare("DELETE FROM cover_picks WHERE target = ?").bind(r.target).run();
  }
}

/** 功能關閉時的說明（杜杜龍 2026-12-22「設計一個關閉此功能的開關」）：enabled＝整個功能的總開關，關掉＝排程、立即跑一批、重挑都停，已挑好的封面不變。 */
export const COVER_AI_OFF = "AI 挑封面已關閉，請先到「設定 › AI 挑封面」打開";

/** YouTube 暫停到什麼時候（沒有暫停＝空字串）：看最近幾支教材的結果，連續失敗就從最後一次失敗起算 6 小時。 */
export async function ytPausedUntil(db: D1Database, now = Date.now()): Promise<string> {
  const { results } = await db.prepare("SELECT status, at FROM cover_picks WHERE target LIKE 'lesson:%' AND status IN ('done','fail') AND at <> '' ORDER BY at DESC LIMIT ?").bind(YT_FAIL_STREAK).all<{ status: string; at: string }>();
  if (results.length < YT_FAIL_STREAK || results.some((r) => r.status !== "fail")) return "";
  const until = Date.parse(results[0]!.at) + YT_PAUSE_HOURS * 3600_000;
  return until > now ? new Date(until).toISOString() : "";
}

/** 跑一批（排程與「立即跑一批」共用；總開關關閉就不跑）。 */
export async function runCoverAi(env: Env, o: { limit?: number; budgetMs?: number } = {}): Promise<{ done: number; failed: number; stopped: string }> {
  const db = env.DB;
  const st = await loadCoverAi(db);
  const res = { done: 0, failed: 0, stopped: "" };
  if (!env.AI || !env.MEDIA) return { ...res, stopped: "伺服器沒有開啟 AI 或雲端儲存" };
  if (!st.enabled) return { ...res, stopped: COVER_AI_OFF };
  await pruneOrphans(env, db).catch(() => undefined);
  const left = st.dailyMax - (await pickedToday(db));
  if (left <= 0) return { ...res, stopped: `今天已挑滿 ${st.dailyMax} 支，明天繼續` };
  if ((await loadSettings(db)).mode !== "claude" && !(await aiRoom(env, db))) return { ...res, stopped: AI_WAIT_TEXT };
  const until = Date.now() + (o.budgetMs ?? st.budgetMin * 60_000);
  const paused = st.lessons ? await ytPausedUntil(db) : "";
  const jobs = await pendingJobs(db, paused ? { ...st, lessons: false } : st, Math.min(left, o.limit ?? st.perRun));
  if (!jobs.length && paused) return { ...res, stopped: `YouTube 連續失敗，先休息 ${YT_PAUSE_HOURS} 小時，時間到會自動繼續` };
  if (!jobs.length) return { ...res, stopped: "全部都挑好了" };
  const shared: Shared = {};
  let ytFails = 0;
  try {
    for (const job of jobs) {
      if (Date.now() > until) {
        res.stopped = "這一輪時間到了，下一輪繼續";
        break;
      }
      if (await pausedNow()) {
        res.stopped = GUARD_WAIT_TEXT; // 用量保全暫停：做完手上這支就停，恢復後排程接著做
        break;
      }
      if (job !== jobs[0] && !(await loadCoverAi(db)).enabled) {
        res.stopped = COVER_AI_OFF; // 跑到一半被關掉：做完手上這支就停
        break;
      }
      if (ytFails >= YT_FAIL_STREAK && job.kind === "lesson") continue; // YouTube 連續擋兩次：這一輪先不抓 YouTube
      try {
        const r = await pickOne(env, db, st, job, shared);
        if (r.ok) res.done++;
        else {
          res.failed++;
          if (job.kind === "lesson") ytFails++;
        }
      } catch (e) {
        if (e instanceof AiStopped) {
          res.stopped = e.message;
          break;
        }
        console.error("cover ai", job.target, e instanceof Error ? e.message.slice(0, 160) : "error");
        res.failed++;
      }
    }
  } finally {
    await shared.browser?.close().catch(() => undefined);
  }
  return res;
}
