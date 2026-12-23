/**
 * 教材逐字稿批次（杜杜龍 2026-12-17「全網站所有的影片，不論多長，都要逐字稿辨識」；規則見 docs/rules/media-transcribe.md）。
 *
 * 單位是「聲音來源」（src＝種類:編號）：同一支影片切成好幾個章節只轉一次，章節用自己的起訖秒數取出對應的段落。
 * 流程：排隊 → 準備聲音（音檔＝直接用；Mux＝請 Mux 產生只有聲音的檔再下載；YouTube＝外部服務下載）→ 每 60 秒一段送 AI → 完成後刪掉暫存的聲音檔。
 * 全部在背景佇列 learn-jobs 跑（訊息 type＝"media-tr"，一輪最多約 11 分鐘，做不完自己再排下一輪）；每 10 分鐘的排程是保險（接手卡住的、隔天把「額度用完」的叫回來）。
 */
import { reviewStats, tickReview } from "./tr-review.ts";
import { glossaryFixer, glossaryPrompt } from "./glossary.ts";
import type { D1Database, Env } from "../d1.ts";
import {
  DEFAULT_MEDIA_TR,
  normalizeMediaTr,
  whisperCues,
  dropWhisperHallucinations,
  whisperGuardOpts,
  type CaptionCue,
  type LessonCaptions,
  type MediaTrCourse,
  type MediaTrKind,
  type MediaTrOverview,
  type MediaTrSettings,
  type MediaTrSource,
  type MediaTrStatus,
  type MediaTrText,
} from "../contract/transcribe.ts";
import {
  AiStopped,
  estimateNeurons,
  FREE_DAILY_NEURONS,
  loadSelection,
  loadSettings,
  markExhausted,
  monthKey,
  refundAi,
  reserveAi,
  todayUsed,
  usageDay,
} from "../ai-models.ts";
import { toBase64 } from "../transcribe.ts";
import { openAudio } from "./audio-extract.ts";
import { streamToR2 } from "../material-files.ts";
import { muxApi, muxStaticUrl } from "../mux.ts";
import {
  bindYtAudio,
  downloadYoutubeAudio,
  keptYtAudio,
  ytAudioCallsMonth,
  ytKeepKey,
} from "./locker-transcribe.ts";
import { lockerYoutubeId } from "../contract/locker.ts";
import { gjSql, mediaKind } from "../contract/ganjing.ts";
import { gjCues } from "./ganjing.ts";
import { loadConfig } from "../ui-config.ts";

const KEY = "media_tr_settings";
const PART_SEC = 60;
/** Cloudflare 超過免費額度後的價格：每 1000 點 0.011 美元。 */
export const USD_PER_NEURON = 0.011 / 1000;
const STALE_MS = 180_000;
const MAX_TRIES = 4;
const TMP_MAX = 1024 * 1024 * 1024;
const KINDS: MediaTrKind[] = ["audio", "mux", "youtube"];

type Row = {
  src: string;
  kind: MediaTrKind;
  ref: string;
  label: string;
  status: MediaTrStatus;
  stage: string;
  pct: number;
  parts_total: number;
  parts_done: number;
  note: string;
  tries: number;
  by_sub: string;
  file_key: string;
  file_tmp: number;
  mux_asset: string;
  mux_rend: string;
  mux_made: number;
  updated_at: string;
};

const iso = (ms = Date.now()) => new Date(ms).toISOString();
export const srcOf = (kind: string, ref: string) => `${kind}:${ref}`;
const tmpKey = (src: string) =>
  `tr-media/${src.replace(/[^\w-]/g, "_").slice(0, 120)}.bin`;

export async function loadMediaTr(db: D1Database): Promise<MediaTrSettings> {
  const r = await db
    .prepare("SELECT value FROM ui_settings WHERE key = ?")
    .bind(KEY)
    .first<{ value: string }>()
    .catch(() => null);
  try {
    return normalizeMediaTr(r ? JSON.parse(r.value) : DEFAULT_MEDIA_TR);
  } catch {
    return DEFAULT_MEDIA_TR;
  }
}
export async function saveMediaTr(
  db: D1Database,
  raw: unknown,
): Promise<MediaTrSettings> {
  const st = normalizeMediaTr(raw);
  await db
    .prepare(
      "INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(KEY, JSON.stringify(st))
    .run();
  return st;
}

/** 叫背景開始做（丟一則訊息進佇列；沒有佇列＝測試、本機，不做事）。 */
export const kickMediaTr = (env: Env, delaySeconds = 0) =>
  env.JOBS?.send(
    { type: "media-tr" },
    delaySeconds ? { delaySeconds } : undefined,
  ).catch(() => undefined) ?? Promise.resolve();

// ---------- 選對象：課程／系列／中心／全站 ----------
export type MediaTrScope = {
  scope: "course" | "series" | "center" | "all" | "src";
  id?: string;
};
function scopeSql(s: MediaTrScope): { where: string; binds: string[] } {
  const id = (s.id ?? "").trim();
  if (s.scope === "all") return { where: "1 = 1", binds: [] };
  if (!id) throw new Error("沒有指定對象");
  if (s.scope === "course") return { where: "c.id = ?", binds: [id] };
  if (s.scope === "series") return { where: "c.series = ?", binds: [id] };
  if (s.scope === "center")
    return {
      where: "('、' || c.host_unit || '、') LIKE ?",
      binds: [`%、${id.replace(/[%_]/g, "")}、%`],
    };
  return { where: "(l.media_type || ':' || l.media_ref) = ?", binds: [id] };
}
const LESSON_FROM =
  `FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.media_type IN ('audio', 'mux', 'youtube') AND COALESCE(l.media_ref, '') <> '' AND NOT ${gjSql("l.")}`; // 乾淨世界的影片不轉逐字稿，字幕用它自己的（gjCues）

/**
 * 把對象底下的聲音來源排進佇列。已完成的不動（redo＝true 才清掉重做）；失敗、停止、暫停的重新排隊；正在做的不動。
 * 回傳這次新排了幾個、本來就完成幾個。
 */
export async function enqueueMediaTr(
  env: Env,
  db: D1Database,
  s: MediaTrScope,
  by: string,
  o: { redo?: boolean } = {},
): Promise<{ queued: number; already: number; total: number }> {
  const { where, binds } = scopeSql(s);
  const { results } = await db
    .prepare(
      `SELECT l.media_type AS kind, l.media_ref AS ref, MIN(c.title) AS course, MIN(l.title) AS lesson, COUNT(*) AS n ${LESSON_FROM} AND ${where} GROUP BY l.media_type, l.media_ref`,
    )
    .bind(...binds)
    .all<{
      kind: MediaTrKind;
      ref: string;
      course: string;
      lesson: string;
      n: number;
    }>();
  let queued = 0;
  let already = 0;
  const now = iso();
  for (const r of results) {
    const src = srcOf(r.kind, r.ref);
    const label =
      `${r.course}｜${r.n > 1 ? `${r.n} 個章節共用` : r.lesson}`.slice(0, 200);
    const cur = await db
      .prepare("SELECT status FROM media_tr WHERE src = ?")
      .bind(src)
      .first<{ status: MediaTrStatus }>();
    if (cur?.status === "done" && !o.redo) {
      // 已完成，但後來新增或調整的章節用到還沒轉過的分鐘 → 只補那幾分鐘（不清掉已經轉好的）
      if (await missingParts(db, r.kind, r.ref, src)) {
        await db
          .prepare(
            "UPDATE media_tr SET status = 'queued', note = '', stage = '', tries = 0, wake_at = '', claimed_at = '', by_sub = ?, updated_at = ? WHERE src = ?",
          )
          .bind(by, now, src)
          .run();
        queued++;
      } else already++;
      continue;
    }
    if (
      cur &&
      (cur.status === "queued" ||
        cur.status === "preparing" ||
        cur.status === "working") &&
      !o.redo
    )
      continue;
    if (o.redo || !cur) await clearSource(env, db, src);
    await db
      .prepare(
        "INSERT INTO media_tr (src, kind, ref, label, status, by_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'queued', ?5, ?6, ?6) ON CONFLICT(src) DO UPDATE SET status = 'queued', label = ?4, note = '', stage = '', tries = 0, wake_at = '', claimed_at = '', by_sub = ?5, updated_at = ?6",
      )
      .bind(src, r.kind, r.ref, label, by, now)
      .run();
    queued++;
  }
  if (queued) await Promise.all([kickMediaTr(env), kickMediaTr(env)]);
  return { queued, already, total: results.length };
}

/** 已完成的來源，有沒有章節用到還沒轉的分鐘（只看有設結束秒數的章節；整支播放的在完成時一定轉過了）。 */
async function missingParts(
  db: D1Database,
  kind: string,
  ref: string,
  src: string,
): Promise<boolean> {
  const { results } = await db
    .prepare(
      "SELECT start_seconds AS start, end_seconds AS end FROM lessons WHERE media_type = ? AND media_ref = ? AND COALESCE(end_seconds, 0) > 0",
    )
    .bind(kind, ref)
    .all<{ start: number | null; end: number }>();
  if (!results.length) return false;
  const have = new Set(
    (
      await db
        .prepare("SELECT part FROM media_tr_parts WHERE src = ?")
        .bind(src)
        .all<{ part: number }>()
    ).results.map((x) => x.part),
  );
  const last = Math.max(-1, ...have);
  // 超過聲音檔長度的不算缺（結束秒數常比實際長度多一點）
  return results.some((x) => {
    for (
      let i = Math.floor(Math.max(0, x.start ?? 0) / PART_SEC);
      i <= Math.min(last, Math.ceil(x.end / PART_SEC) - 1);
      i++
    )
      if (!have.has(i)) return true;
    return false;
  });
}

/** 停止對象底下還沒做完的（已完成的文字留著）；正在做的會在這一段轉完後停下。 */
export async function stopMediaTr(
  db: D1Database,
  s: MediaTrScope,
): Promise<number> {
  const { where, binds } = scopeSql(s);
  const r = await db
    .prepare(
      `UPDATE media_tr SET status = 'stopped', stage = '', note = '已手動停止', updated_at = ? WHERE status IN ('queued', 'preparing', 'working', 'paused', 'failed') AND src IN (SELECT l.media_type || ':' || l.media_ref ${LESSON_FROM} AND ${where})`,
    )
    .bind(iso(), ...binds)
    .run();
  return r.meta?.changes ?? 0;
}

/** 優先做：排到最前面。 */
export const bumpMediaTr = (db: D1Database, src: string) =>
  db
    .prepare("UPDATE media_tr SET prio = ? WHERE src = ?")
    .bind(Math.floor(Date.now() / 1000), src)
    .run();

/** 整組（課程／系列／中心）優先轉：排在最前面（杜杜龍 2026-12-21「整門課全部優先轉」）。已完成的不受影響。 */
export async function bumpScopeMediaTr(db: D1Database, s: MediaTrScope): Promise<void> {
  const { where, binds } = scopeSql(s);
  await db
    .prepare(`UPDATE media_tr SET prio = ? WHERE src IN (SELECT l.media_type || ':' || l.media_ref ${LESSON_FROM} AND ${where})`)
    .bind(Math.floor(Date.now() / 1000), ...binds)
    .run();
}

/** 清掉一個來源的文字與暫存檔（重做、刪除時）。 */
async function clearSource(
  env: Env,
  db: D1Database,
  src: string,
): Promise<void> {
  const row = await db
    .prepare("SELECT file_key, file_tmp FROM media_tr WHERE src = ?")
    .bind(src)
    .first<{ file_key: string; file_tmp: number }>();
  if (row?.file_tmp && row.file_key)
    await env.MEDIA?.delete(row.file_key).catch(() => undefined);
  await db.batch([
    db.prepare("DELETE FROM media_tr_parts WHERE src = ?").bind(src),
    db
      .prepare(
        "UPDATE media_tr SET parts_done = 0, parts_total = 0, file_key = '', file_tmp = 0, mux_asset = '', mux_rend = '', mux_made = 0, done_at = '', pct = 0, review_view = '', review_micro = 0, review_tries = 0 WHERE src = ?",
      )
      .bind(src),
  ]);
}

// ---------- 額度 ----------
type Gate =
  | { ok: true; est: number; paid: false }
  | { ok: true; est: number; paid: true; day: string }
  | { ok: false; note: string };
/** 轉一段之前先問額度：先用免費額度裡分給逐字稿的那幾成；用完了，有開付費、而且今天和這個月的付費上限都還夠才繼續。 */
async function aiGate(
  db: D1Database,
  begin: MediaTrSettings,
  model: string,
  minutes: number,
): Promise<Gate> {
  const est = estimateNeurons(model, { minutes }) ?? Math.ceil(minutes * 47);
  const ai = await loadSettings(db);
  const cap =
    (ai.capEnabled ? ai.dailyCap : FREE_DAILY_NEURONS) * (begin.freeShare / 100);
  if ((await todayUsed(db)) + est <= cap) {
    try {
      return {
        ok: true,
        est: await reserveAi(db, model, { minutes }),
        paid: false,
      };
    } catch (e) {
      if (!(e instanceof AiStopped)) throw e;
    }
  }
  // 要花錢之前重讀一次設定：關掉付費或調低上限，做到一半的也馬上停
  const st = await loadMediaTr(db);
  if (!st.paid)
    return {
      ok: false,
      note: `今天分給逐字稿的免費額度（${st.freeShare}%）用完了，明天早上 8 點自動接著做`,
    };
  // 要付費的：先把這一段的錢記進去（同一句 SQL 檢查兩個上限），記得進去才做。
  // 好幾段同時在轉也不會超過上限；AI 沒做成再退回來（refundPaid）。
  const day = usageDay();
  const limit = (usd: number) => usd / USD_PER_NEURON;
  const r = await db
    .prepare(
      `INSERT INTO media_tr_usage (day, minutes, paid_neurons)
       SELECT ?1, 0, ?2
       WHERE (SELECT COALESCE(SUM(paid_neurons), 0) FROM media_tr_usage WHERE day LIKE ?3) + ?2 <= ?4
         AND (SELECT COALESCE(SUM(paid_neurons), 0) FROM media_tr_usage WHERE day = ?1) + ?2 <= ?5
       ON CONFLICT(day) DO UPDATE SET paid_neurons = paid_neurons + ?2`,
    )
    .bind(day, est, `${monthKey()}%`, limit(st.monthlyUsd), limit(st.dailyUsd))
    .run();
  if (r.meta?.changes) return { ok: true, est, paid: true, day };
  const month =
    (
      await db
        .prepare(
          "SELECT COALESCE(SUM(paid_neurons), 0) AS n FROM media_tr_usage WHERE day LIKE ?",
        )
        .bind(`${monthKey()}%`)
        .first<{ n: number }>()
    )?.n ?? 0;
  return {
    ok: false,
    note:
      month + est > limit(st.monthlyUsd)
        ? `Cloudflare 轉文字這個月的付費上限（${st.monthlyUsd} 美元）用完了；明天早上 8 點用免費額度接著做，想快一點可到「批次設定」調高`
        : `Cloudflare 轉文字今天的付費上限（${st.dailyUsd} 美元）用完了；明天早上 8 點自動接著做`,
  };
}
const addMinutes = (db: D1Database, minutes: number) =>
  db
    .prepare(
      "INSERT INTO media_tr_usage (day, minutes, paid_neurons) VALUES (?1, ?2, 0) ON CONFLICT(day) DO UPDATE SET minutes = minutes + ?2",
    )
    .bind(usageDay(), minutes)
    .run();
/** AI 沒做成：把先記進去的付費點數退回來。 */
const refundPaid = (db: D1Database, day: string, est: number) =>
  db
    .prepare(
      "UPDATE media_tr_usage SET paid_neurons = MAX(0, paid_neurons - ?2) WHERE day = ?1",
    )
    .bind(day, est)
    .run();

// ---------- 準備聲音 ----------
const setStage = (
  db: D1Database,
  src: string,
  status: MediaTrStatus,
  stage: string,
  pct = 0,
) =>
  db
    .prepare(
      "UPDATE media_tr SET status = ?, stage = ?, pct = ?, updated_at = ?, claimed_at = ? WHERE src = ? AND status <> 'stopped'", // 手動停止的不可以被改回來
    )
    .bind(status, stage.slice(0, 200), Math.round(pct), iso(), iso(), src)
    .run();
/** 等一下再來（放開這一筆，wake_at 之後才會再被接手）。 */
const waitLater = (db: D1Database, src: string, stage: string, sec: number) =>
  db
    .prepare(
      "UPDATE media_tr SET status = 'preparing', stage = ?, wake_at = ?, claimed_at = '', updated_at = ? WHERE src = ?",
    )
    .bind(stage.slice(0, 200), iso(Date.now() + sec * 1000), iso(), src)
    .run();

type MuxFile = { id?: string; name?: string; status?: string };
/** Mux 影片：請 Mux 產生只有聲音的檔（audio.m4a）→ 等它做好 → 下載到暫存。回 "wait"＝還在等。 */
async function prepareMux(
  env: Env,
  db: D1Database,
  row: Row,
): Promise<string | "wait"> {
  let asset = row.mux_asset;
  if (!asset) {
    const p = await muxApi(
      env,
      "GET",
      `/video/v1/playback-ids/${encodeURIComponent(row.ref)}`,
    );
    asset = (
      (p.json as { data?: { object?: { id?: string } } } | null)?.data?.object
        ?.id ?? ""
    ).trim();
    if (!asset) throw new Error(`Mux 找不到這支影片（${p.status}）`);
    await db
      .prepare("UPDATE media_tr SET mux_asset = ? WHERE src = ?")
      .bind(asset, row.src)
      .run();
  }
  const a = await muxApi(env, "GET", `/video/v1/assets/${asset}`);
  const data = (
    a.json as {
      data?: { duration?: number; static_renditions?: { files?: MuxFile[] } };
    } | null
  )?.data;
  if (!data) throw new Error(`Mux 讀不到影片資料（${a.status}）`);
  const file = (data.static_renditions?.files ?? []).find(
    (f) => f.name === "audio.m4a",
  );
  if (!file) {
    const made = await muxApi(
      env,
      "POST",
      `/video/v1/assets/${asset}/static-renditions`,
      { resolution: "audio-only" },
    );
    if (made.status >= 300)
      throw new Error(
        `Mux 不接受產生聲音檔（${made.status}${made.status === 401 || made.status === 403 ? "：Mux 金鑰沒有寫入權限" : ""}）`,
      );
    const id = (made.json as { data?: { id?: string } } | null)?.data?.id ?? "";
    await db
      .prepare("UPDATE media_tr SET mux_rend = ?, mux_made = 1 WHERE src = ?")
      .bind(id, row.src)
      .run();
    await waitLater(db, row.src, "Mux 正在準備聲音檔", 20);
    return "wait";
  }
  if (file.status === "errored" || file.status === "skipped")
    throw new Error("Mux 沒辦法產生這支影片的聲音檔（影片可能沒有聲音）");
  if (file.status !== "ready") {
    await waitLater(db, row.src, "Mux 正在準備聲音檔", 20);
    return "wait";
  }
  await setStage(db, row.src, "preparing", "下載 Mux 的聲音檔", 5);
  const key = tmpKey(row.src);
  let res = await fetch(await muxStaticUrl(env, row.ref, "audio.m4a"), {
    redirect: "follow",
  });
  if (!res.ok)
    res = await fetch(await muxStaticUrl(env, row.ref, "audio.m4a", false), {
      redirect: "follow",
    });
  if (!res.ok || !res.body)
    throw new Error(`Mux 的聲音檔下載失敗（${res.status}）`);
  const total = Number(res.headers.get("content-length") ?? 0);
  let last = 0;
  await streamToR2(
    env.MEDIA!,
    key,
    res.body as ReadableStream<Uint8Array>,
    "audio/mp4",
    TMP_MAX,
    async (n) => {
      if (total > 0 && Date.now() - last > 2000)
        ((last = Date.now()),
          await setStage(
            db,
            row.src,
            "preparing",
            "下載 Mux 的聲音檔",
            5 + (n / total) * 90,
          ));
    },
  );
  // 我們請 Mux 做的聲音檔，下載完就請它刪掉（不佔 Mux 的儲存費）
  if (row.mux_made || row.mux_rend)
    await muxApi(
      env,
      "DELETE",
      `/video/v1/assets/${asset}/static-renditions/${row.mux_rend || file.id}`,
    ).catch(() => undefined);
  return key;
}

async function prepareYoutube(
  env: Env,
  db: D1Database,
  row: Row,
  st: MediaTrSettings,
): Promise<string | "wait"> {
  const url = /^https?:\/\//.test(row.ref)
    ? row.ref
    : `https://youtu.be/${row.ref}`;
  // 以前存過這支影片的聲音檔（永久保存）就直接用，不再向外部服務要、不扣點數；後台開了「只取一段」時拿到的不是完整檔，不保存
  const cut = (await loadConfig(db)).app.ytAudio.cut;
  const vid = cut ? null : lockerYoutubeId({ kind: "link", url });
  const kept = vid ? await keptYtAudio(env, db, vid) : null;
  if (kept) return kept.key;
  if (st.ytPerDay > 0) {
    const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const n =
      (
        await db
          .prepare(
            "SELECT COUNT(*) AS n FROM yt_audio_log WHERE day = ? AND item_id LIKE 'youtube:%' AND ok = 1",
          )
          .bind(day)
          .first<{ n: number }>()
          .catch(() => null)
      )?.n ?? 0;
    if (n >= st.ytPerDay) {
      // 等到台灣時間明天 0:05
      const next = Date.parse(`${day}T16:05:00Z`);
      await waitLater(
        db,
        row.src,
        `今天 YouTube 取得聲音的次數（${st.ytPerDay} 支）用完了，明天接著做`,
        Math.max(600, (next - Date.now()) / 1000),
      );
      return "wait";
    }
  }
  const key = vid ? ytKeepKey(vid) : tmpKey(row.src);
  let last = 0;
  let step = "";
  const got = await downloadYoutubeAudio(env, db, url, key, {
    logId: row.src,
    by: row.by_sub,
    say: async (p, stage) =>
      void (
        // 換到下一步馬上顯示；同一步裡 2 秒最多更新一次
        (stage.split("（")[0] !== step || Date.now() - last > 2000) &&
        ((last = Date.now()),
        (step = stage.split("（")[0]!),
        await setStage(db, row.src, "preparing", stage, p))
      ),
  });
  if (!got.ok && got.until) {
    // 每一款 API 都在休息（免費額度用完）：等到恢復再做，不算失敗、不空打
    await waitLater(db, row.src, got.message, Math.max(60, (Date.parse(got.until) - Date.now()) / 1000));
    return "wait";
  }
  if (!got.ok) throw new Error(got.message);
  // 【永久】YouTube 的聲音檔不刪，跟影片編號綁定（背景播放、再次分析說話人都用這一份）
  if (vid) await bindYtAudio(db, vid, key, got.size);
  return key;
}

// ---------- 轉文字 ----------
/** 詞庫（後台「逐字稿詞庫」頁）勾了「提示 AI」的詞排前面，設定頁舊的那一欄接在後面。 */
const promptOf = (st: MediaTrSettings, hint = "") => {
  const words = [hint, st.glossary].filter(Boolean).join("、");
  return `以下是台灣繁體中文的逐字稿，請使用繁體中文與全形標點。${words ? `常出現的詞：${words}。` : ""}`;
};

/**
 * 這個來源真正用得到的分鐘段（杜杜龍 2026-12-17「系統要聰明判斷…要節省我的用量」）：
 * 同一支影片切成好幾個章節時，只轉章節起訖涵蓋到的那幾分鐘，沒有任何章節用到的片頭、片尾、中間空檔不轉、不扣額度。
 * 只要有一個教材是整支播放（沒設起訖）就整支都轉。回傳 null＝整支都要。
 */
export function neededParts(
  ranges: { start: number | null; end: number | null }[],
  total: number,
  partSec = PART_SEC,
): Set<number> | null {
  if (!ranges.length) return null;
  const need = new Set<number>();
  for (const r of ranges) {
    const from = Math.max(0, r.start ?? 0);
    const to = r.end && r.end > 0 ? r.end : 0;
    if (!from && !to) return null;
    const a = Math.floor(from / partSec);
    const b =
      to > 0 ? Math.min(total - 1, Math.ceil(to / partSec) - 1) : total - 1;
    for (let i = a; i <= b; i++) need.add(i);
  }
  return need.size >= total ? null : need;
}
const lessonRanges = async (db: D1Database, kind: string, ref: string) =>
  (
    await db
      .prepare(
        "SELECT start_seconds AS start, end_seconds AS end FROM lessons WHERE media_type = ? AND media_ref = ?",
      )
      .bind(kind, ref)
      .all<{ start: number | null; end: number | null }>()
  ).results;

/** 做一個來源，做到完成、時間到、或被擋下。回傳 "halt"＝額度用完，整輪都該停。 */
async function workOne(
  env: Env,
  db: D1Database,
  row: Row,
  st: MediaTrSettings,
  deadline: number,
): Promise<"halt" | "ok"> {
  const bucket = env.MEDIA;
  const release = (status: MediaTrStatus, note: string, extra = "") =>
    db
      .prepare(
        `UPDATE media_tr SET status = ?, note = ?, stage = '', claimed_at = '', updated_at = ?${extra} WHERE src = ?`,
      )
      .bind(status, note.slice(0, 300), iso(), row.src)
      .run();
  if (!bucket || !env.AI) {
    await release("paused", "AI 或儲存空間還沒準備好，稍後自動再試");
    return "halt";
  }
  try {
    let key = row.file_key;
    if (!key) {
      await setStage(db, row.src, "preparing", "準備聲音", 1);
      const got =
        row.kind === "audio"
          ? row.ref
          : row.kind === "mux"
            ? await prepareMux(env, db, row)
            : await prepareYoutube(env, db, row, st);
      if (got === "wait") return "ok";
      key = got;
      await db
        .prepare("UPDATE media_tr SET file_key = ?, file_tmp = ? WHERE src = ?")
        .bind(
          key,
          row.kind === "mux" || key.startsWith("tr-media/") ? 1 : 0,
          row.src,
        )
        .run();
    }
    const head = await bucket.head(key);
    if (!head) throw new Error("找不到聲音檔");
    const read = async (offset: number, length: number) => {
      const o = await bucket.get(key, { range: { offset, length } });
      return o
        ? new Uint8Array(await new Response(o.body).arrayBuffer())
        : new Uint8Array();
    };
    await setStage(db, row.src, "working", "讀取聲音", 0);
    const audio = await openAudio(read, head.size, PART_SEC);
    const model =
      (await loadSelection(db)).transcribe ??
      "@cf/openai/whisper-large-v3-turbo";
    const have = new Set(
      (
        await db
          .prepare("SELECT part FROM media_tr_parts WHERE src = ?")
          .bind(row.src)
          .all<{ part: number }>()
      ).results.map((r) => r.part),
    );
    const need = neededParts(
      await lessonRanges(db, row.kind, row.ref),
      audio.parts,
    );
    const want = need
      ? [...need].sort((a, b) => a - b)
      : Array.from({ length: audio.parts }, (_, i) => i);
    const todo = want.filter((i) => !have.has(i));
    await db
      .prepare(
        "UPDATE media_tr SET parts_total = ?, parts_done = ?, model = ?, stage = '' WHERE src = ?",
      )
      .bind(want.length, want.length - todo.length, model, row.src)
      .run();
    let halt = "";
    let errors = 0;
    let lastError = "";
    let stopped = false;
    const prompt = promptOf(st, await glossaryPrompt(db));
    const worker = async () => {
      while (
        todo.length &&
        !halt &&
        !stopped &&
        errors < 3 &&
        Date.now() < deadline
      ) {
        const i = todo.shift()!;
        const gate = await aiGate(db, st, model, 1);
        if (!gate.ok) {
          halt = gate.note;
          todo.unshift(i);
          return;
        }
        let ran = false; // AI 已經做完（錢已經算了），後面存檔失敗就不退
        try {
          const bytes = await audio.part(i);
          const out =
            bytes.length < 400
              ? { text: "" }
              : dropWhisperHallucinations(
                  (await env.AI!.run(model, {
                    audio: toBase64(bytes),
                    language: "zh",
                    initial_prompt: prompt,
                    ...whisperGuardOpts(model),
                  } as never)) as { text?: string },
                  prompt,
                ); // 減少幻覺文字（杜杜龍 2026-12-20）
          ran = bytes.length >= 400;
          const segs = whisperCues(out, st.ccChars); // 時間軸（CC 字幕用，杜杜龍 2026-12-16）
          await db.batch([
            db
              .prepare(
                "INSERT OR REPLACE INTO media_tr_parts (src, part, text, segs) VALUES (?, ?, ?, ?)",
              )
              .bind(
                row.src,
                i,
                (out?.text ?? "").trim(),
                segs.length ? JSON.stringify(segs) : "",
              ),
            db
              .prepare(
                "UPDATE media_tr SET parts_done = MIN(parts_total, parts_done + 1), claimed_at = ?2, updated_at = ?2, tries = 0 WHERE src = ?1",
              )
              .bind(row.src, iso()),
          ]);
          await addMinutes(db, 1);
        } catch (e) {
          const msg = String((e as Error)?.message ?? e);
          if (!ran)
            await (gate.paid
              ? refundPaid(db, gate.day, gate.est)
              : refundAi(db, gate.est)
            ).catch(() => undefined);
          todo.unshift(i);
          if (/3036|daily free allocation/i.test(msg)) {
            await markExhausted(db);
            halt = st.paid
              ? "Cloudflare 說今天的免費額度用完了，而且這個帳號沒有開通付費 AI；明天早上 8 點自動接著做"
              : "今天網站的 AI 免費額度用完了，明天早上 8 點自動接著做";
            return;
          }
          errors++;
          lastError = msg.slice(0, 120);
        }
        // 每幾段看一下有沒有被手動停止、或總開關被關掉
        if (i % 5 === 0)
          stopped =
            (
              await db
                .prepare("SELECT status FROM media_tr WHERE src = ?")
                .bind(row.src)
                .first<{ status: string }>()
            )?.status === "stopped" || !(await loadMediaTr(db)).running;
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(st.parallel, Math.max(1, todo.length)) },
        worker,
      ),
    );
    if (stopped) {
      await db
        .prepare("UPDATE media_tr SET claimed_at = '' WHERE src = ?")
        .bind(row.src)
        .run();
      return "ok";
    }
    const got = new Set(
      (
        await db
          .prepare("SELECT part FROM media_tr_parts WHERE src = ?")
          .bind(row.src)
          .all<{ part: number }>()
      ).results.map((r) => r.part),
    );
    const done = want.filter((i) => got.has(i)).length;
    if (done >= want.length) {
      if (row.kind === "mux" || key.startsWith("tr-media/"))
        await bucket.delete(key).catch(() => undefined);
      await release(
        "done",
        "",
        `, done_at = '${iso()}', pct = 100, file_key = '', file_tmp = 0, parts_done = ${done}`,
      );
      return "ok";
    }
    if (halt) {
      await release("paused", halt);
      return "halt";
    }
    if (errors) {
      const tries = row.tries + 1;
      await release(
        tries >= MAX_TRIES ? "failed" : "working",
        tries >= MAX_TRIES
          ? `轉文字一直失敗：${lastError}`
          : `剛剛失敗，會再試（${lastError}）`,
        `, tries = ${tries}, wake_at = '${iso(Date.now() + 60_000)}'`,
      );
      return "ok";
    }
    await db
      .prepare("UPDATE media_tr SET claimed_at = '' WHERE src = ?")
      .bind(row.src)
      .run(); // 時間到：下一輪接著做
    return "ok";
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).slice(0, 200);
    const tries = row.tries + 1;
    await release(
      tries >= MAX_TRIES ? "failed" : "queued",
      tries >= MAX_TRIES ? msg : `剛剛失敗，會再試（${msg}）`,
      `, tries = ${tries}, wake_at = '${iso(Date.now() + 90_000)}'`,
    );
    return "ok";
  }
}

/** 接手下一個可以做的來源（一次只有一個工作拿得到同一筆）。 */
async function claimNext(db: D1Database): Promise<Row | null> {
  const now = iso();
  return db
    .prepare(
      "UPDATE media_tr SET claimed_at = ?1 WHERE src = (SELECT src FROM media_tr WHERE status IN ('queued', 'preparing', 'working') AND wake_at <= ?1 AND claimed_at < ?2 ORDER BY prio DESC, CASE status WHEN 'working' THEN 0 WHEN 'preparing' THEN 1 ELSE 2 END, created_at, src LIMIT 1) RETURNING *",
    )
    .bind(now, iso(Date.now() - STALE_MS))
    .first<Row>();
}

/** 背景的一輪：一個接一個做，做到時間到或沒東西；還有剩就自己排下一輪。 */
export async function runMediaTr(
  env: Env,
  db: D1Database,
  budgetMs: number,
): Promise<void> {
  const deadline = Date.now() + budgetMs;
  const began = Date.now();
  let halted = false;
  // 開始 2 分半之後就不再接新的一支（留給下一輪）：長影片光下載就可能要 10 分鐘，背景工作最多 15 分鐘
  while (Date.now() < Math.min(deadline - 5000, began + 150_000)) {
    const st = await loadMediaTr(db);
    if (!st.running) return;
    const row = await claimNext(db);
    if (!row) break;
    if ((await workOne(env, db, row, st, deadline)) === "halt") {
      halted = true;
      break;
    }
  }
  if (halted) {
    // 額度用完：排隊中、做到一半的全部標成「等明天」，畫面才看得懂為什麼不動
    await db
      .prepare(
        "UPDATE media_tr SET status = 'paused', note = (SELECT note FROM media_tr WHERE status = 'paused' ORDER BY updated_at DESC LIMIT 1), claimed_at = '', updated_at = ? WHERE status IN ('queued', 'working')",
      )
      .bind(iso())
      .run()
      .catch(() => undefined);
    return;
  }
  const left = await db
    .prepare(
      "SELECT MIN(wake_at) AS w, COUNT(*) AS n FROM media_tr WHERE status IN ('queued', 'preparing', 'working')",
    )
    .first<{ w: string | null; n: number }>();
  if (left?.n)
    await kickMediaTr(
      env,
      left.w && left.w > iso()
        ? Math.max(
            5,
            Math.min(600, Math.ceil((Date.parse(left.w) - Date.now()) / 1000)),
          )
        : 0,
    );
}

/** 每 10 分鐘的排程（保險）：新的一天把「額度用完」的叫回來；有東西卻沒人在做就再叫一次。 */
export async function tickMediaTr(env: Env, db: D1Database): Promise<void> {
  const st = await loadMediaTr(db);
  if (!st.running) return;
  await tickReview(env, db, st).catch((e) => console.error("tr review tick", e instanceof Error ? e.message : "error"));
  // paused 的：到了新的一天（AI 額度以 UTC 日期計）或付費設定改了，就重新排隊
  await db
    .prepare(
      "UPDATE media_tr SET status = 'queued', note = '', updated_at = ? WHERE status = 'paused' AND substr(updated_at, 1, 10) < ?",
    )
    .bind(iso(), usageDay())
    .run()
    .catch(() => undefined);
  const n =
    (
      await db
        .prepare(
          "SELECT COUNT(*) AS n FROM media_tr WHERE status IN ('queued', 'preparing', 'working') AND wake_at <= ?",
        )
        .bind(iso())
        .first<{ n: number }>()
        .catch(() => null)
    )?.n ?? 0;
  const busy =
    (
      await db
        .prepare("SELECT COUNT(*) AS n FROM media_tr WHERE claimed_at > ?")
        .bind(iso(Date.now() - STALE_MS))
        .first<{ n: number }>()
        .catch(() => null)
    )?.n ?? 0;
  if (n && !busy) await kickMediaTr(env);
}

/** 把「等明天」的馬上叫回來（改了付費設定、按「繼續」時）。 */
export async function resumeMediaTr(env: Env, db: D1Database): Promise<void> {
  await db
    .prepare(
      "UPDATE media_tr SET status = 'queued', note = '', updated_at = ? WHERE status = 'paused'",
    )
    .bind(iso())
    .run();
  await Promise.all([kickMediaTr(env), kickMediaTr(env)]);
}

// ---------- 給後台頁面看的 ----------
const toSource = (r: Row): MediaTrSource => ({
  src: r.src,
  kind: r.kind,
  label: r.label,
  status: r.status,
  stage: r.stage || (r.status === "working" ? "轉文字中" : ""),
  pct:
    r.status === "done"
      ? 100
      : r.parts_total
        ? Math.max(r.pct, Math.round((r.parts_done / r.parts_total) * 100))
        : r.pct,
  partsDone: r.parts_done,
  partsTotal: r.parts_total,
  note: r.note,
  minutes: r.parts_total,
  updatedAt: r.updated_at,
});

type Agg = {
  cid: string;
  title: string;
  series: string;
  host: string;
  kind: MediaTrKind;
  ref: string;
  secs: number;
};
async function sourcesByCourse(
  db: D1Database,
  where = "1 = 1",
  binds: string[] = [],
): Promise<Agg[]> {
  return (
    await db
      .prepare(
        `SELECT c.id AS cid, c.title, c.series, c.host_unit AS host, l.media_type AS kind, l.media_ref AS ref, MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) AS secs ${LESSON_FROM} AND ${where} GROUP BY c.id, l.media_type, l.media_ref`,
      )
      .bind(...binds)
      .all<Agg>()
  ).results;
}
const splitCenters = (host: string) =>
  host
    .split("、")
    .map((x) => x.trim())
    .filter(Boolean);

/** 全部課程的統計（頁面依系列、中心加總、搜尋）。 */
export async function mediaTrCourses(db: D1Database): Promise<MediaTrCourse[]> {
  const rows = await sourcesByCourse(db);
  const st = new Map(
    (
      await db
        .prepare("SELECT src, status, parts_total FROM media_tr")
        .all<{ src: string; status: MediaTrStatus; parts_total: number }>()
    ).results.map((r) => [r.src, r]),
  );
  const out = new Map<string, MediaTrCourse>();
  for (const r of rows) {
    const c = out.get(r.cid) ?? {
      id: r.cid,
      title: r.title,
      series: r.series,
      centers: splitCenters(r.host),
      total: 0,
      done: 0,
      active: 0,
      failed: 0,
      minutes: 0,
      doneMinutes: 0,
      kinds: [],
    };
    out.set(r.cid, c);
    const s = st.get(srcOf(r.kind, r.ref));
    const min = s?.parts_total || Math.ceil(r.secs / 60);
    c.total++;
    c.minutes += min;
    if (!c.kinds.includes(r.kind)) c.kinds.push(r.kind);
    if (s?.status === "done") (c.done++, (c.doneMinutes += min));
    else if (s?.status === "failed") c.failed++;
    else if (s && s.status !== "stopped") c.active++;
  }
  return [...out.values()];
}

/** 一堂課程底下每個聲音來源的狀況（含還沒排的）。 */
export async function mediaTrCourseSources(
  db: D1Database,
  courseId: string,
): Promise<MediaTrSource[]> {
  const { results } = await db
    .prepare(
      `SELECT l.media_type AS kind, l.media_ref AS ref, MIN(l.position) AS pos, MIN(l.title) AS lesson, COUNT(*) AS n, MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) AS secs ${LESSON_FROM} AND c.id = ? GROUP BY l.media_type, l.media_ref ORDER BY pos`,
    )
    .bind(courseId)
    .all<{
      kind: MediaTrKind;
      ref: string;
      lesson: string;
      n: number;
      secs: number;
    }>();
  const out: MediaTrSource[] = [];
  for (const r of results) {
    const row = await db
      .prepare("SELECT * FROM media_tr WHERE src = ?")
      .bind(srcOf(r.kind, r.ref))
      .first<Row>();
    const label =
      r.n > 1 ? `${r.lesson} 等 ${r.n} 個章節（同一支影片）` : r.lesson;
    out.push(
      row
        ? {
            ...toSource(row),
            label,
            minutes: row.parts_total || Math.ceil(r.secs / 60),
          }
        : {
            src: srcOf(r.kind, r.ref),
            kind: r.kind,
            label,
            status: "none",
            stage: "",
            pct: 0,
            partsDone: 0,
            partsTotal: 0,
            note: "",
            minutes: Math.ceil(r.secs / 60),
            updatedAt: "",
          },
    );
  }
  return out;
}

/** 查詢清單的分類（杜杜龍 2026-12-17「分類查詢：已完成、未完成、異常」）：done 已完成、doing 排隊或進行中、none 還沒做、bad 異常（失敗、已停止）、nocc 已完成但沒有字幕時間軸。 */
export const MEDIA_TR_LIST_GROUPS = [
  "all",
  "done",
  "doing",
  "none",
  "bad",
  "nocc",
] as const;
export type MediaTrListGroup = (typeof MEDIA_TR_LIST_GROUPS)[number];
const listGroupOf = (
  status: string,
): Exclude<MediaTrListGroup, "all" | "nocc"> =>
  status === "done"
    ? "done"
    : status === "failed" || status === "stopped"
      ? "bad"
      : status === "none" || !status
        ? "none"
        : "doing";
/** 全站每一個聲音來源（教材）的逐字稿進度：可依分類與關鍵字（課程、章節名稱）查詢，一次回 50 筆。counts 是套用關鍵字之後各分類的數量。 */
export async function mediaTrList(
  db: D1Database,
  opt: { group: MediaTrListGroup; q: string; offset: number },
): Promise<{
  counts: Record<MediaTrListGroup, number>;
  total: number;
  items: MediaTrSource[];
}> {
  const { results } = await db
    .prepare(
      `WITH s AS (SELECT l.media_type AS kind, l.media_ref AS ref, MIN(c.title) AS course, MIN(l.title) AS lesson, COUNT(*) AS n, MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) AS secs ${LESSON_FROM} GROUP BY l.media_type, l.media_ref)
       SELECT s.kind, s.ref, s.course, s.lesson, s.n, s.secs, t.status, t.stage, t.pct, t.parts_total, t.parts_done, t.note, t.updated_at,
         CASE WHEN t.status = 'done' THEN EXISTS(SELECT 1 FROM media_tr_parts p WHERE p.src = t.src AND p.segs <> '') ELSE 0 END AS timed
       FROM s LEFT JOIN media_tr t ON t.src = s.kind || ':' || s.ref ORDER BY s.course, s.lesson`,
    )
    .all<{
      kind: MediaTrKind;
      ref: string;
      course: string;
      lesson: string;
      n: number;
      secs: number;
      status: MediaTrStatus | null;
      stage: string | null;
      pct: number | null;
      parts_total: number | null;
      parts_done: number | null;
      note: string | null;
      updated_at: string | null;
      timed: number;
    }>();
  const k = opt.q.trim().toLowerCase();
  const counts: Record<MediaTrListGroup, number> = {
    all: 0,
    done: 0,
    doing: 0,
    none: 0,
    bad: 0,
    nocc: 0,
  };
  const hit: MediaTrSource[] = [];
  for (const r of results) {
    if (k && !`${r.course} ${r.lesson}`.toLowerCase().includes(k)) continue;
    const status = r.status ?? "none";
    const g = listGroupOf(status);
    const nocc = status === "done" && !r.timed;
    counts.all++;
    counts[g]++;
    if (nocc) counts.nocc++;
    if (
      opt.group !== "all" &&
      opt.group !== g &&
      !(opt.group === "nocc" && nocc)
    )
      continue;
    hit.push({
      src: srcOf(r.kind, r.ref),
      kind: r.kind,
      label: r.n > 1 ? `${r.lesson} 等 ${r.n} 個章節（同一支影片）` : r.lesson,
      status,
      stage: r.stage ?? "",
      pct: r.pct ?? 0,
      partsDone: r.parts_done ?? 0,
      partsTotal: r.parts_total ?? 0,
      note: r.note ?? "",
      minutes: r.parts_total || Math.ceil(r.secs / 60),
      updatedAt: r.updated_at ?? "",
      course: r.course,
      timed: !!r.timed,
    });
  }
  const offset = Math.max(0, Math.floor(opt.offset) || 0);
  return { counts, total: hit.length, items: hit.slice(offset, offset + 50) };
}

export async function mediaTrOverview(
  env: Env,
  db: D1Database,
): Promise<MediaTrOverview> {
  const settings = await loadMediaTr(db);
  const all = await db
    .prepare(
      `SELECT l.media_type AS kind, l.media_ref AS ref, MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) AS secs ${LESSON_FROM} GROUP BY l.media_type, l.media_ref`,
    )
    .all<{ kind: string; ref: string; secs: number }>();
  const rows = (
    await db
      .prepare("SELECT src, status, parts_total FROM media_tr")
      .all<{ src: string; status: string; parts_total: number }>()
  ).results;
  const map = new Map(rows.map((r) => [r.src, r]));
  const site = { total: 0, done: 0, minutes: 0, doneMinutes: 0 };
  for (const r of all.results) {
    const s = map.get(srcOf(r.kind, r.ref));
    const min = s?.parts_total || Math.ceil(r.secs / 60);
    site.total++;
    site.minutes += min;
    if (s?.status === "done") (site.done++, (site.doneMinutes += min));
  }
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const gj = await db
    .prepare(
      `SELECT COUNT(DISTINCT l.media_ref) AS n FROM lessons l WHERE ${gjSql("l.")}`,
    )
    .first<{ n: number }>();
  const list = async (where: string, order: string, limit: number) =>
    (
      await db
        .prepare(
          `SELECT * FROM media_tr WHERE ${where} ORDER BY ${order} LIMIT ${limit}`,
        )
        .all<Row>()
    ).results.map(toSource);
  const ai = await loadSettings(db);
  const freeCap = ai.capEnabled ? ai.dailyCap : FREE_DAILY_NEURONS;
  const used = await todayUsed(db);
  const usage = await db
    .prepare(
      "SELECT COALESCE(SUM(CASE WHEN day = ?1 THEN minutes END), 0) AS today, COALESCE(SUM(minutes), 0) AS month, COALESCE(SUM(paid_neurons), 0) AS paid, COALESCE(SUM(CASE WHEN day = ?1 THEN paid_neurons END), 0) AS paidToday FROM media_tr_usage WHERE day LIKE ?2",
    )
    .bind(usageDay(), `${monthKey()}%`)
    .first<{ today: number; month: number; paid: number; paidToday: number }>();
  const usd2 = (n = 0) => Math.round(n * USD_PER_NEURON * 100) / 100;
  const now = new Date();
  const twDay = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const model =
    (await loadSelection(db)).transcribe ?? "@cf/openai/whisper-large-v3-turbo";
  return {
    settings,
    site,
    skippedGj: gj?.n ?? 0,
    counts,
    active: await list(
      "status IN ('preparing', 'working', 'queued', 'paused')",
      "CASE status WHEN 'working' THEN 0 WHEN 'preparing' THEN 1 WHEN 'queued' THEN 2 ELSE 3 END, prio DESC, created_at",
      30,
    ),
    failed: await list("status = 'failed'", "updated_at DESC", 30),
    recent: await list("status = 'done'", "done_at DESC", 8),
    today: {
      minutes: usage?.today ?? 0,
      freeUsed: Math.round(used),
      freeCap,
      freeShareCap: Math.round(freeCap * (settings.freeShare / 100)),
      stopped: used >= freeCap * (settings.freeShare / 100),
      resumesAt: new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
      ).toISOString(),
      paidUsd: usd2(usage?.paidToday),
    },
    month: {
      paidUsd: usd2(usage?.paid),
      minutes: usage?.month ?? 0,
    },
    yt: {
      keySet: !!env.RAPIDAPI_KEY,
      pointsMonth: await ytAudioCallsMonth(db),
      usedToday:
        (
          await db
            .prepare(
              "SELECT COUNT(*) AS n FROM yt_audio_log WHERE day = ? AND item_id LIKE 'youtube:%' AND ok = 1",
            )
            .bind(twDay)
            .first<{ n: number }>()
            .catch(() => null)
        )?.n ?? 0,
    },
    mux: { apiSet: !!env.MUX_TOKEN_ID && !!env.MUX_TOKEN_SECRET },
    review: await reviewStats(db),
    usdPerMinute:
      (estimateNeurons(model, { minutes: 1 }) ?? 47) * USD_PER_NEURON,
  };
}

/** 一個來源的逐字稿（一分鐘一段）。from／to（秒）＝只取章節自己的那一段。 */
export async function mediaTrText(
  db: D1Database,
  src: string,
  from = 0,
  to = 0,
): Promise<MediaTrText | null> {
  const row = await db
    .prepare("SELECT * FROM media_tr WHERE src = ?")
    .bind(src)
    .first<Row>();
  if (!row) return null;
  const a = Math.floor(Math.max(0, from) / PART_SEC);
  const b = to > 0 ? Math.ceil(to / PART_SEC) - 1 : 1e9;
  const { results } = await db
    .prepare(
      "SELECT part, text FROM media_tr_parts WHERE src = ? AND part >= ? AND part <= ? ORDER BY part",
    )
    .bind(src, a, b)
    .all<{ part: number; text: string }>();
  const fix = await glossaryFixer(db); // 顯示時套詞庫（原始辨識文字不動）
  return {
    src,
    label: row.label,
    status: row.status,
    partsDone: row.parts_done,
    partsTotal: row.parts_total,
    parts: results.map((r) => ({ m: r.part, text: fix(r.text) })),
  };
}

/** 一個教材（章節）的逐字稿：找到它的聲音來源，取出自己的起訖那一段。沒有＝null。 */
export async function lessonTranscript(
  db: D1Database,
  lessonId: string,
): Promise<MediaTrText | null> {
  const l = await db
    .prepare(
      "SELECT media_type, media_ref, start_seconds, end_seconds FROM lessons WHERE id = ?",
    )
    .bind(lessonId)
    .first<{
      media_type: string;
      media_ref: string | null;
      start_seconds: number | null;
      end_seconds: number | null;
    }>();
  if (!l?.media_ref || !KINDS.includes(l.media_type as MediaTrKind))
    return null;
  return mediaTrText(
    db,
    srcOf(l.media_type, l.media_ref),
    l.start_seconds ?? 0,
    l.end_seconds ?? 0,
  );
}

/**
 * 一個教材（章節）的 CC 字幕（杜杜龍 2026-12-16）：逐字稿每一句的起訖秒數（影片本身的時間），只取章節自己的那一段。
 * 舊的逐字稿沒有時間軸（segs 空）＝沒有字幕，要在「逐字稿批次」頁重做才有。
 */
export async function lessonCaptions(
  db: D1Database,
  lessonId: string,
): Promise<LessonCaptions> {
  const st = await loadMediaTr(db);
  const base = {
    enabled: st.cc,
    defaultOn: st.ccDefaultOn,
    size: st.ccSize,
    cues: [] as CaptionCue[],
  };
  if (!st.cc) return base;
  const l = await db
    .prepare(
      "SELECT media_type, media_ref, start_seconds, end_seconds FROM lessons WHERE id = ?",
    )
    .bind(lessonId)
    .first<{
      media_type: string;
      media_ref: string | null;
      start_seconds: number | null;
      end_seconds: number | null;
    }>();
  if (!l?.media_ref || !KINDS.includes(l.media_type as MediaTrKind))
    return base;
  const from = Math.max(0, l.start_seconds ?? 0);
  const to = l.end_seconds && l.end_seconds > 0 ? l.end_seconds : 0;
  // 乾淨世界的影片：用它自己的字幕檔（core/ganjing.ts 已轉成繁體）。
  if (mediaKind(l.media_type, l.media_ref) === "ganjing") {
    const [cues, tidy] = await Promise.all([
      gjCues(db, l.media_ref),
      glossaryFixer(db),
    ]);
    base.cues = cues
      .filter((c) => c.e >= from && (to <= 0 || c.s <= to))
      .map((c) => ({ ...c, t: tidy(c.t) }));
    return base;
  }
  const a = Math.floor(from / PART_SEC);
  const b = to > 0 ? Math.ceil(to / PART_SEC) - 1 : 1e9;
  const { results } = await db
    .prepare(
      "SELECT part, segs FROM media_tr_parts WHERE src = ? AND part >= ? AND part <= ? AND segs != '' ORDER BY part",
    )
    .bind(srcOf(l.media_type, l.media_ref), a, b)
    .all<{ part: number; segs: string }>();
  const fix = await glossaryFixer(db);
  for (const r of results) {
    let list: [number, number, string][] = [];
    try {
      list = JSON.parse(r.segs);
    } catch {
      continue;
    }
    for (const [s, e, t] of list) {
      const cs = r.part * PART_SEC + s;
      const ce = r.part * PART_SEC + e;
      if (ce < from || (to > 0 && cs > to)) continue;
      base.cues.push({
        s: Math.round(cs * 100) / 100,
        e: Math.round(ce * 100) / 100,
        t: fix(t),
      });
    }
  }
  return base;
}

/** 永久刪掉一個來源的逐字稿（回到「還沒做」）。 */
export async function deleteMediaTr(
  env: Env,
  db: D1Database,
  src: string,
): Promise<void> {
  await clearSource(env, db, src);
  await db.prepare("DELETE FROM media_tr WHERE src = ?").bind(src).run();
}
