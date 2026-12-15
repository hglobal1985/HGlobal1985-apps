/**
 * 問題回報的網址（杜杜龍 2026-12-15；規則見 docs/rules/feedback.md）。
 * 會員：送出回報、補傳截圖與錄音（功能開關 feedback_report 開著才收）。超級管理員：清單、看截圖聽錄音、改狀態（已解決會感謝回報人）。
 */
import { audit, fail, notify, readJson, requireMember, requireSuperAdmin } from "../api-core.ts";
import type { Ctx, Handler } from "../api-core.ts";
import { FEEDBACK_FILE_MAX, FEEDBACK_FLAG, FEEDBACK_KEEP_DAYS, FEEDBACK_KINDS, FEEDBACK_STATUS, FEEDBACK_THANKS, type FeedbackInfo, type FeedbackItem, type FeedbackKind, type FeedbackList, type FeedbackStatus } from "../contract.ts";
import { featureOn } from "../core/feature-flags.ts";
import type { D1Database, Env } from "../d1.ts";

type Row = { id: string; member_sub: string; member_name: string; kind: string; body: string; page: string; info: string; shot_key: string | null; audio_key: string | null; audio_type: string | null; audio_text: string | null; status: string; reply: string; handled_at: string | null; created_at: string };
const isKind = (v: unknown): v is FeedbackKind => FEEDBACK_KINDS.some((k) => k.key === v);
const isStatus = (v: unknown): v is FeedbackStatus => FEEDBACK_STATUS.some((k) => k.key === v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v : "").trim().slice(0, max);
/** 只留站內路徑（/ 開頭、不含網域），當作「前往該頁」與通知連結。 */
export const feedbackPage = (v: unknown): string => {
  const p = text(v, 300);
  return /^\/(?!\/)[^\s]*$/.test(p) ? p : "/";
};
/** 自動附上的資料只留認得的欄位、限制長度。 */
export function feedbackInfo(v: unknown): FeedbackInfo {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const out: FeedbackInfo = {};
  for (const k of ["ua", "screen", "viewport", "version", "mode", "platform", "lang"] as const) if (typeof o[k] === "string" && o[k]) out[k] = (o[k] as string).slice(0, k === "ua" ? 300 : 60);
  for (const k of ["preview", "standalone", "online"] as const) if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  return out;
}
const toItem = (r: Row): FeedbackItem => {
  let info: FeedbackInfo = {};
  try {
    info = feedbackInfo(JSON.parse(r.info));
  } catch {
    /* 舊資料格式不對就當沒有 */
  }
  return { id: r.id, memberSub: r.member_sub, memberName: r.member_name, kind: isKind(r.kind) ? r.kind : "problem", body: r.body, page: r.page, info, hasShot: !!r.shot_key, hasAudio: !!r.audio_key, audioText: r.audio_text ?? "", status: isStatus(r.status) ? r.status : "new", reply: r.reply, handledAt: r.handled_at, createdAt: r.created_at };
};

/** 網頁打不開時的備用回報：每個來源的次數（只放記憶體）。 */
const stuckHits = new Map<string, { at: number; n: number }>();

/** 會員自己剛送出的那一筆（10 分鐘內才能補傳檔案）。 */
async function ownRecent(ctx: Ctx, id: string): Promise<Row> {
  const s = requireMember(ctx);
  const r = await ctx.db.prepare("SELECT * FROM feedback_reports WHERE id = ? AND member_sub = ?").bind(id, s.sub).first<Row>();
  if (!r || Date.now() - Date.parse(r.created_at) > 10 * 60_000) return fail(404, "not_found", "找不到這筆回報");
  return r;
}
async function readFile(ctx: Ctx): Promise<ArrayBuffer> {
  if (!ctx.env.MEDIA) return fail(503, "storage_unavailable", "儲存空間暫時無法使用");
  const data = await ctx.req.arrayBuffer();
  if (!data.byteLength) return fail(400, "empty_file", "檔案是空的");
  if (data.byteLength > FEEDBACK_FILE_MAX) return fail(413, "file_too_large", "檔案太大");
  return data;
}

/** 錄音自動轉成文字（Workers AI；失敗就算了，錄音本身還在）。 */
async function transcribe(env: Env, db: D1Database, id: string, data: ArrayBuffer): Promise<void> {
  if (!env.AI) return;
  try {
    const bytes = new Uint8Array(data);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const res = (await env.AI.run("@cf/openai/whisper-large-v3-turbo" as never, { audio: btoa(bin), language: "zh", initial_prompt: "以下是繁體中文（台灣）的語音。" } as never)) as { text?: string };
    const out = (res.text ?? "").trim().slice(0, 2000);
    if (out) await db.prepare("UPDATE feedback_reports SET audio_text = ? WHERE id = ?").bind(out, id).run();
  } catch (e) {
    console.error("feedback transcribe", e instanceof Error ? e.message : "error");
  }
}

/** 排程：已解決／不處理滿 90 天的回報，清掉截圖與錄音檔（文字紀錄保留）。 */
export async function pruneFeedbackFiles(env: Env): Promise<void> {
  if (!env.MEDIA) return;
  const cut = new Date(Date.now() - FEEDBACK_KEEP_DAYS * 86_400_000).toISOString();
  const rows = await env.DB.prepare("SELECT id, shot_key, audio_key FROM feedback_reports WHERE status IN ('done','skip') AND handled_at < ? AND (shot_key IS NOT NULL OR audio_key IS NOT NULL) LIMIT 50").bind(cut).all<{ id: string; shot_key: string | null; audio_key: string | null }>();
  for (const r of rows.results) {
    const keys = [r.shot_key, r.audio_key].filter((k): k is string => !!k && k.startsWith("feedback/"));
    for (const k of keys) await env.MEDIA.delete(k);
    await env.DB.prepare("UPDATE feedback_reports SET shot_key = NULL, audio_key = NULL WHERE id = ?").bind(r.id).run();
  }
}

export const feedbackRoutes: [string, RegExp, Handler][] = [
  [
    "POST",
    /^\/feedback\/stuck$/,
    async (ctx) => {
      // 網頁整個打不開時的備用回報（og.ts 的 RESCUE_SCRIPT，杜杜龍 2026-12-15）：不用登入；同一個來源每小時最多 3 筆、全站每小時最多 30 筆，避免被灌爆。
      if (!(await featureOn({ ...ctx, session: null }, FEEDBACK_FLAG))) return fail(403, "feedback_off", "問題回報目前沒有開放");
      const ip = ctx.req.headers.get("cf-connecting-ip") ?? "";
      const now = Date.now();
      const hit = stuckHits.get(ip);
      if (hit && now - hit.at < 3_600_000 && hit.n >= 3) return fail(429, "too_many", "回報太多次了，請稍後再試");
      stuckHits.set(ip, hit && now - hit.at < 3_600_000 ? { at: hit.at, n: hit.n + 1 } : { at: now, n: 1 });
      if (stuckHits.size > 500) stuckHits.delete(stuckHits.keys().next().value!);
      const recent = await ctx.db.prepare("SELECT COUNT(*) AS n FROM feedback_reports WHERE member_sub = '' AND created_at > ?").bind(new Date(now - 3_600_000).toISOString()).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 30) return fail(429, "too_many", "回報太多次了，請稍後再試");
      const b = await readJson<{ text?: unknown; page?: unknown; ua?: unknown; viewport?: unknown }>(ctx.req);
      const id = crypto.randomUUID();
      const page = feedbackPage(b.page);
      const watchers = await ctx.db.prepare("SELECT sub FROM feedback_watchers WHERE notify = 1").all<{ sub: string }>();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO feedback_reports (id, member_sub, member_name, kind, body, page, info) VALUES (?, '', ?, 'problem', ?, ?, ?)").bind(id, "（網頁打不開，不知道是誰）", `【網頁打不開】${text(b.text, 1000)}`, page, JSON.stringify(feedbackInfo({ ua: b.ua, viewport: b.viewport, platform: "web" }))),
        ...watchers.results.map((w) => notify(ctx.db, { sub: w.sub }, "feedback", "有新的問題回報（網頁打不開）", `頁面：${page}`, "/admin/feedback")),
      ]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/feedback$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (!(await featureOn(ctx, FEEDBACK_FLAG))) return fail(403, "feedback_off", "問題回報目前沒有開放");
      const b = await readJson<{ kind?: unknown; body?: unknown; page?: unknown; info?: unknown }>(ctx.req);
      if (!isKind(b.kind)) return fail(400, "invalid_kind", "請選擇回報類型");
      // 同一位會員一天最多 30 筆，避免灌爆。
      const today = await ctx.db.prepare("SELECT COUNT(*) AS n FROM feedback_reports WHERE member_sub = ? AND created_at > ?").bind(s.sub, new Date(Date.now() - 86_400_000).toISOString()).first<{ n: number }>();
      if ((today?.n ?? 0) >= 30) return fail(429, "too_many", "今天回報的次數已達上限，明天再試");
      const id = crypto.randomUUID();
      const page = feedbackPage(b.page);
      const kindLabel = FEEDBACK_KINDS.find((k) => k.key === b.kind)!.label;
      const watchers = await ctx.db.prepare("SELECT sub FROM feedback_watchers WHERE notify = 1").all<{ sub: string }>();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO feedback_reports (id, member_sub, member_name, kind, body, page, info) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, s.sub, (s.name ?? "").slice(0, 60), b.kind, text(b.body, 2000), page, JSON.stringify(feedbackInfo(b.info))),
        // 通知內容不寫回報的文字（只寫類型與頁面），要看內容到「問題回報」頁。
        ...watchers.results.filter((w) => w.sub !== s.sub).map((w) => notify(ctx.db, { sub: w.sub }, "feedback", `有新的問題回報（${kindLabel}）`, `頁面：${page}`, "/admin/feedback")),
      ]);
      return { id };
    },
  ],
  [
    "PUT",
    /^\/feedback\/([\w-]{1,40})\/shot$/,
    async (ctx, [id]) => {
      const r = await ownRecent(ctx, id!);
      if (r.shot_key) return { ok: true };
      const data = await readFile(ctx);
      const key = `feedback/${r.id}/shot.jpg`;
      await ctx.env.MEDIA!.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
      await ctx.db.prepare("UPDATE feedback_reports SET shot_key = ? WHERE id = ?").bind(key, r.id).run();
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/feedback\/([\w-]{1,40})\/audio$/,
    async (ctx, [id]) => {
      const r = await ownRecent(ctx, id!);
      if (r.audio_key) return { ok: true };
      const data = await readFile(ctx);
      const mp4 = ctx.url.searchParams.get("type") === "mp4";
      const key = `feedback/${r.id}/audio.${mp4 ? "mp4" : "webm"}`;
      const type = mp4 ? "audio/mp4" : "audio/webm";
      await ctx.env.MEDIA!.put(key, data, { httpMetadata: { contentType: type } });
      await ctx.db.prepare("UPDATE feedback_reports SET audio_key = ?, audio_type = ? WHERE id = ?").bind(key, type, r.id).run();
      const job = transcribe(ctx.env, ctx.db, r.id, data);
      if (ctx.defer) ctx.defer(job);
      else await job;
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/admin\/feedback$/,
    async (ctx): Promise<FeedbackList> => {
      const s = requireSuperAdmin(ctx);
      const st = ctx.url.searchParams.get("status");
      // 超級管理員本人第一次打開這一頁：自動登記「有新回報通知我」（被開放權限的其他人不自動登記）。
      if (s.roles.includes("super_admin")) await ctx.db.prepare("INSERT OR IGNORE INTO feedback_watchers (sub) VALUES (?)").bind(s.sub).run();
      const [rows, counts, me] = await Promise.all([
        (isStatus(st) ? ctx.db.prepare("SELECT * FROM feedback_reports WHERE status = ? ORDER BY created_at DESC LIMIT 200").bind(st) : ctx.db.prepare("SELECT * FROM feedback_reports ORDER BY created_at DESC LIMIT 200")).all<Row>(),
        ctx.db.prepare("SELECT status, COUNT(*) AS n FROM feedback_reports GROUP BY status").all<{ status: string; n: number }>(),
        ctx.db.prepare("SELECT notify FROM feedback_watchers WHERE sub = ?").bind(s.sub).first<{ notify: number }>(),
      ]);
      const c: Record<FeedbackStatus, number> = { new: 0, doing: 0, done: 0, skip: 0 };
      for (const r of counts.results) if (isStatus(r.status)) c[r.status] = r.n;
      return { items: rows.results.map(toItem), counts: c, notify: me?.notify === 1 };
    },
  ],
  [
    "PUT",
    /^\/admin\/feedback\/watch$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const { on } = await readJson<{ on?: unknown }>(ctx.req);
      await ctx.db.prepare("INSERT INTO feedback_watchers (sub, notify) VALUES (?1, ?2) ON CONFLICT(sub) DO UPDATE SET notify = ?2").bind(s.sub, on ? 1 : 0).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/admin\/feedback\/([\w-]{1,40})\/(shot|audio)$/,
    async (ctx, [id, what]) => {
      requireSuperAdmin(ctx);
      const r = await ctx.db.prepare("SELECT shot_key, audio_key, audio_type FROM feedback_reports WHERE id = ?").bind(id).first<{ shot_key: string | null; audio_key: string | null; audio_type: string | null }>();
      const key = what === "shot" ? r?.shot_key : r?.audio_key;
      const obj = key && ctx.env.MEDIA ? await ctx.env.MEDIA.get(key) : null;
      if (!obj) return fail(404, "not_found", "檔案不存在（可能已超過保存期限）");
      return new Response(obj.body as ReadableStream, { headers: { "content-type": what === "shot" ? "image/jpeg" : (r?.audio_type ?? "audio/webm"), "cache-control": "private, max-age=3600" } });
    },
  ],
  [
    "PATCH",
    /^\/admin\/feedback\/([\w-]{1,40})$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ status?: unknown; reply?: unknown }>(ctx.req);
      if (!isStatus(b.status)) return fail(400, "invalid_status", "狀態不正確");
      const r = await ctx.db.prepare("SELECT * FROM feedback_reports WHERE id = ?").bind(id).first<Row>();
      if (!r) return fail(404, "not_found", "找不到這筆回報");
      const reply = text(b.reply, 500);
      const closed = b.status === "done" || b.status === "skip";
      const stmts = [
        ctx.db.prepare("UPDATE feedback_reports SET status = ?, reply = ?, handled_at = ? WHERE id = ?").bind(b.status, reply, closed ? new Date().toISOString() : null, r.id),
        audit(ctx.db, s.sub, "feedback.status", "feedback", r.id, b.status),
      ];
      // 已解決（第一次改成已解決時）：站內通知＋Email 感謝回報人，連結＝他當時回報的頁面。
      if (b.status === "done" && r.status !== "done") stmts.push(notify(ctx.db, { sub: r.member_sub }, "feedback", "感謝你的回報，已經處理好了", `${FEEDBACK_THANKS}${reply ? `\n\n處理說明：${reply}` : ""}`, r.page || "/"));
      await ctx.db.batch(stmts);
      return { ok: true };
    },
  ],
];
