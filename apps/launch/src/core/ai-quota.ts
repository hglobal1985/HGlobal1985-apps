/**
 * AI 每日用量上限的後台（杜杜龍 2026-12-24）：小區塊的數字、改上限、「需付費」的報價與同意。規則見 docs/rules/ai-center.md「每日用量上限」。
 * 付費一定是兩步：quote 列出幾支檔案、總長度、最高金額並存起來 → approve 由同一位超級管理員帶著同一個金額同意，伺服器核對過才生效；
 * 之後每一次呼叫都由 ai-gate.ts 的 reserveGrant 檢查，用到同意的金額就停。網頁擋不擋都一樣。
 */
import { AI_MODELS, AiStopped, estimateNeurons, loadSelection, loadSettings, usageDay } from "../ai-models.ts";
import { AI_CAP_DEFAULT, AI_WAIT_TEXT, capExtraUsd, maxUsdOf, neuronsUsd, usdToTwd, type AiGrant, type AiGrantStatus, type AiQuotaView, type AiQuote } from "../contract/ai-quota.ts";
import type { D1Database, Env } from "../d1.ts";
import { fail } from "./base.ts";
import { clearTriesOf, MONTH_OVER_SQL, okCap, QUOTA_KEY, readLimits } from "./ai-gate.ts";
import { speechItem } from "./ai-speech.ts";

export const trItem = (src: string) => `tr:${src}`;
/** 報價 15 分鐘內要同意；同意後 24 小時內有效。 */
const QUOTE_MS = 15 * 60_000;
const GRANT_MS = 24 * 3600_000;
export const GRANT_FILES_MAX = 1000;
/** 轉好後 Claude 二次校稿的花費（2026-12-22 實際：9,195 分鐘用了 23.85 美元）。 */
const REVIEW_USD_PER_MIN = 0.0026;

// ---------- 每日上限 ----------
/** 改每日上限：from 要等於現在的數字（別人剛改過就要重看）；超過 9,000 要帶著「每天最多可能多花的金額」才算同意。 */
export async function changeCap(db: D1Database, b: { from?: unknown; to?: unknown; agreeUsd?: unknown }): Promise<{ from: number; to: number }> {
  // 存的數字壞掉了（所有 AI 已停）：當成 0，重新設定一次就修好
  const now = await readLimits(db).then((l) => l.cap, () => null);
  const to = okCap(b.to) ? b.to : fail(400, "bad_cap", "上限要填 0～100,000 的整數");
  if (b.from !== (now ?? 0)) fail(409, "cap_changed", `每日上限現在是 ${(now ?? 0).toLocaleString("en-US")} 點，和剛剛看到的不一樣，請重新確認一次`);
  if (to > AI_CAP_DEFAULT && b.agreeUsd !== capExtraUsd(to)) fail(400, "need_agree", `上限調到 ${to.toLocaleString("en-US")} 點，每天最多可能多花 US$${capExtraUsd(to).toFixed(2)}，要先看過金額並同意`);
  // 只有還是原本的數字才改得動：兩個人同時按，只有一個會成功
  const r = await db
    .prepare(`INSERT INTO ui_settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at${now === null ? "" : " WHERE json_extract(ui_settings.value, '$.dailyCap') = ?4"}`)
    .bind(QUOTA_KEY, JSON.stringify({ dailyCap: to }), new Date().toISOString(), ...(now === null ? [] : [now]))
    .run();
  if (!r.meta?.changes) fail(409, "cap_changed", "每日上限剛剛被改過，請重新確認一次");
  return { from: now ?? 0, to };
}

/** 這個月超過免費額度的點數（UTC 月份，和免費額度同一個時鐘）。 */
export async function monthOver(db: D1Database, now = new Date()): Promise<number> {
  const day = usageDay(now);
  return (await db.prepare(`SELECT ${MONTH_OVER_SQL.replace("?M", "?1").replace("?D", "?2")} AS n`).bind(`${day.slice(0, 7)}-01`, day).first<{ n: number }>())?.n ?? 0;
}

// ---------- 需付費：報價與同意 ----------
type Pick = { src: string; label: string; minutes: number };
/** 還沒做完的檔案各要轉幾分鐘：打開過的用剩下的段數，還沒打開的照教材長度往上取整再多留 1 分鐘。0＝不知道長度。 */
const MINUTES = `CASE WHEN t.parts_total > 0 THEN MAX(1, t.parts_total - t.parts_done) ELSE COALESCE((SELECT CASE WHEN MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) > 0 THEN CAST((MAX(COALESCE(l.end_seconds, l.duration_minutes * 60, 0)) + 59) / 60 AS INTEGER) + 1 ELSE 0 END FROM lessons l WHERE l.media_ref = t.ref AND l.media_type = t.kind), 0) END`;

export async function quoteGrant(db: D1Database, by: string, o: { srcs?: string[]; first?: number }, now = new Date()): Promise<AiQuote> {
  // 沒指定檔案：從排隊最前面、算得出長度的開始選
  const rows = o.srcs?.length
    ? (
        await db
          .prepare(`SELECT t.src, t.label, ${MINUTES} AS minutes FROM media_tr t WHERE t.src IN (SELECT value FROM json_each(?)) AND t.status <> 'done'`)
          .bind(JSON.stringify(o.srcs.slice(0, GRANT_FILES_MAX)))
          .all<Pick>()
      ).results
    : (
        await db
          .prepare(`SELECT t.src, t.label, ${MINUTES} AS minutes FROM media_tr t WHERE t.status IN ('queued', 'paused') AND ${MINUTES} > 0 ORDER BY t.prio DESC, t.created_at, t.src LIMIT ?`)
          .bind(Math.max(1, Math.min(GRANT_FILES_MAX, Math.floor(o.first ?? 1))))
          .all<Pick>()
      ).results;
  const ok = rows.filter((r) => r.minutes > 0);
  if (!ok.length) fail(409, "nothing", rows.length ? "這些檔案不知道長度，算不出最高金額，不能付費做" : "沒有可以付費做的檔案（都做完了，或是不知道長度、算不出最高金額）");
  const [sel, lim, over, held, mode, tr] = await Promise.all([
    loadSelection(db),
    readLimits(db),
    monthOver(db, now),
    db.prepare("SELECT COALESCE(SUM(max_neurons - used), 0) AS n FROM ai_grants WHERE status = 'active' AND until_at > ?").bind(now.toISOString()).first<{ n: number }>(),
    loadSettings(db),
    import("./media-tr.ts").then((m) => m.loadMediaTr(db)),
  ]);
  const per = estimateNeurons(sel.transcribe ?? AI_MODELS[0]!.id, { minutes: 1 }) ?? 47;
  const minutes = ok.reduce((n, r) => n + r.minutes, 0);
  const neurons = minutes * per;
  const id = crypto.randomUUID();
  const left = lim.monthNeurons - over - (held?.n ?? 0);
  const why = !tr.running
    ? "現在是「全部暫停」，請先按「繼續執行」"
    : neurons > left
      ? `這個月的付費上限是 US$${neuronsUsd(lim.monthNeurons).toFixed(2)}，目前還可以用 US$${Math.max(0, neuronsUsd(left)).toFixed(2)}，請少選幾支`
      : "";
  await db.batch([
    db.prepare("INSERT INTO ai_grants (id, by_sub, status, files, minutes, max_neurons, created_at) VALUES (?, ?, 'quoted', ?, ?, ?, ?)").bind(id, by, ok.length, minutes, neurons, now.toISOString()),
    db.prepare("INSERT OR IGNORE INTO ai_grant_items (item, grant_id) SELECT 'tr:' || value, ?1 FROM json_each(?2)").bind(id, JSON.stringify(ok.map((r) => r.src))),
  ]);
  const maxUsd = maxUsdOf(neurons);
  return {
    id,
    files: ok.length,
    unknown: rows.length - ok.length,
    minutes,
    maxUsd,
    maxTwd: usdToTwd(maxUsd),
    reviewUsd: tr.review && mode.mode === "claude" ? Math.ceil(minutes * REVIEW_USD_PER_MIN * 100) / 100 : 0,
    names: ok.slice(0, 3).map((r) => r.label),
    ok: !why,
    why,
  };
}

/** 同意付費。只有報價的本人、15 分鐘內、金額和報價一樣、這個月還有預算才會生效；全部在一個條件式 UPDATE 裡檢查。 */
export async function approveGrant(env: Env, db: D1Database, by: string, b: { id?: unknown; usd?: unknown }, now = new Date()): Promise<{ files: number }> {
  if (typeof b.id !== "string") fail(400, "bad_request", "沒有指定要同意哪一次報價");
  const id = b.id as string;
  const g = await db.prepare("SELECT max_neurons, files, status FROM ai_grants WHERE id = ? AND by_sub = ?").bind(id, by).first<{ max_neurons: number; files: number; status: AiGrantStatus }>();
  if (!g || g.status !== "quoted") return fail(409, "no_quote", "找不到這次報價，或已經用過了，請重新按一次「需付費」");
  if (b.usd !== maxUsdOf(g.max_neurons)) fail(400, "bad_amount", "同意的金額和報價不一樣，請重新按一次「需付費」");
  if (env.PREVIEW === "1") fail(409, "preview", "這裡是預覽版，只能看畫面；付費要等正式上線後才能用");
  const lim = await readLimits(db);
  const day = usageDay(now);
  const r = await db
    .prepare(
      `UPDATE ai_grants SET status = 'active', approved_at = ?1, until_at = ?2 WHERE id = ?3 AND by_sub = ?4 AND status = 'quoted' AND created_at > ?5 AND max_neurons + (SELECT COALESCE(SUM(a.max_neurons - a.used), 0) FROM ai_grants a WHERE a.status = 'active' AND a.until_at > ?1) + ${MONTH_OVER_SQL.replace("?M", "?6").replace("?D", "?7")} <= ?8`,
    )
    .bind(now.toISOString(), new Date(now.getTime() + GRANT_MS).toISOString(), id, by, new Date(now.getTime() - QUOTE_MS).toISOString(), `${day.slice(0, 7)}-01`, day, lim.monthNeurons)
    .run();
  if (!r.meta?.changes) fail(409, "expired", "報價超過 15 分鐘，或這個月的付費預算不夠了，請重新按一次「需付費」");
  // 這幾支排到最前面、馬上開始；以前的失敗次數歸零
  await db
    .prepare("UPDATE media_tr SET status = 'queued', note = '', stage = '', tries = 0, wake_at = '', claimed_at = '', prio = ?1, updated_at = ?2 WHERE src IN (SELECT substr(item, 4) FROM ai_grant_items WHERE grant_id = ?3) AND status IN ('queued', 'paused', 'failed', 'stopped')")
    .bind(Math.floor(now.getTime() / 1000), now.toISOString(), id)
    .run();
  const { results } = await db.prepare("SELECT substr(i.item, 4) AS src FROM ai_grant_items i JOIN ai_tries t ON t.item >= 'sp:tr:' || substr(i.item, 4) || '#' AND t.item < 'sp:tr:' || substr(i.item, 4) || '$' WHERE i.grant_id = ? GROUP BY i.item").bind(id).all<{ src: string }>();
  for (const x of results) await clearTriesOf(db, speechItem("tr", x.src));
  await import("./media-tr.ts").then((m) => Promise.all([m.kickMediaTr(env), m.kickMediaTr(env)]));
  return { files: g.files };
}

/** 提早結束這次付費：馬上停止用錢，沒做完的照樣排隊等免費額度。 */
export const stopGrant = async (db: D1Database, id: string) => ((await db.prepare("UPDATE ai_grants SET status = 'done' WHERE id = ? AND status = 'active'").bind(id).run()).meta?.changes ?? 0) > 0;

/** 這個檔案現在有沒有有效的付費同意（只用來決定要不要開始準備聲音；真正扣錢在 ai-gate.ts）。 */
export const hasGrant = async (db: D1Database, src: string, now = new Date()) =>
  !!(await db.prepare("SELECT 1 AS x FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = ? AND g.status = 'active' AND g.until_at > ? LIMIT 1").bind(trItem(src), now.toISOString()).first());
/** media_tr（別名 media_tr）裡「不在有效付費同意裡」的條件；?N 換成現在時間。 */
export const NOT_GRANTED = "NOT EXISTS (SELECT 1 FROM ai_grant_items i JOIN ai_grants g ON g.id = i.grant_id WHERE i.item = 'tr:' || media_tr.src AND g.status = 'active' AND g.until_at > ?N)";

/** 收尾（每 10 分鐘的排程）：時間到了、或裡面的檔案都做完了，就把同意書結束；一天前沒按同意的報價刪掉。 */
export async function closeGrants(db: D1Database, now = new Date()): Promise<void> {
  const at = now.toISOString();
  const old = new Date(now.getTime() - GRANT_MS).toISOString();
  await db.batch([
    db
      .prepare("UPDATE ai_grants SET status = 'done' WHERE status = 'active' AND (until_at <= ?1 OR NOT EXISTS (SELECT 1 FROM ai_grant_items i JOIN media_tr t ON t.src = substr(i.item, 4) WHERE i.grant_id = ai_grants.id AND t.status IN ('queued', 'preparing', 'working', 'paused')))")
      .bind(at),
    db.prepare("DELETE FROM ai_grant_items WHERE grant_id IN (SELECT id FROM ai_grants WHERE status = 'quoted' AND created_at < ?)").bind(old),
    db.prepare("DELETE FROM ai_grants WHERE status = 'quoted' AND created_at < ?").bind(old),
  ]);
}

// ---------- 後台小區塊 ----------
export async function quotaView(db: D1Database, now = new Date()): Promise<AiQuotaView> {
  const day = usageDay(now);
  const { loadMediaTr } = await import("./media-tr.ts");
  const [lim, use, over, tr, wait, lk, grant] = await Promise.all([
    readLimits(db).catch((e) => {
      if (e instanceof AiStopped) return null;
      throw e;
    }),
    db.prepare("SELECT neurons, paid FROM ai_usage WHERE day = ?").bind(day).first<{ neurons: number; paid: number }>(),
    monthOver(db, now),
    loadMediaTr(db),
    db.prepare("SELECT status, COUNT(*) AS n FROM media_tr WHERE status IN ('paused', 'queued', 'preparing', 'working') GROUP BY status").all<{ status: string; n: number }>(),
    // 雲端頻道的：因為今天 AI 額度用完而停的才算「等明天」（個人每天分鐘數用完的不算）
    db.prepare("SELECT status, COUNT(*) AS n FROM locker_transcripts WHERE status IN ('paused', 'queued', 'working') AND enabled = 1 AND (status <> 'paused' OR note = ?) GROUP BY status").bind(AI_WAIT_TEXT).all<{ status: string; n: number }>(),
    db.prepare("SELECT * FROM ai_grants WHERE status IN ('active', 'spent', 'done') AND until_at > ? ORDER BY approved_at DESC LIMIT 1").bind(now.toISOString()).first<{ id: string; status: AiGrantStatus; files: number; minutes: number; max_neurons: number; used: number; until_at: string }>(),
  ]);
  const n = (s: string) => [...wait.results, ...lk.results].reduce((t, r) => t + (r.status === s ? r.n : 0), 0);
  const cap = lim?.cap ?? 0;
  const trCap = Math.floor((cap * tr.freeShare) / 100);
  const left = grant ? ((await db.prepare("SELECT COUNT(*) AS n FROM ai_grant_items i JOIN media_tr t ON t.src = substr(i.item, 4) WHERE i.grant_id = ? AND t.status <> 'done'").bind(grant.id).first<{ n: number }>())?.n ?? 0) : 0;
  const g: AiGrant | null = grant
    ? { id: grant.id, status: grant.status, files: grant.files, filesDone: Math.max(0, grant.files - left), minutes: grant.minutes, maxUsd: maxUsdOf(grant.max_neurons), usedUsd: maxUsdOf(grant.used), untilAt: grant.until_at }
    : null;
  const usd = maxUsdOf(over);
  return {
    readable: !!lim,
    cap,
    used: Math.round(use?.neurons ?? 0),
    paidToday: Math.round(use?.paid ?? 0),
    trCap,
    full: !lim || (use?.neurons ?? 0) + 47 > trCap,
    resumesAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString(),
    queue: { wait: n("paused"), queue: n("queued"), doing: n("preparing") + n("working") },
    month: { usd, twd: usdToTwd(usd), capUsd: lim ? Math.round(neuronsUsd(lim.monthNeurons) * 100) / 100 : 0 },
    grant: g,
  };
}
