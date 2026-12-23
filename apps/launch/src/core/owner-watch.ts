/**
 * 主動提醒（杜杜龍 2026-12-23：「類似這樣的重複合併的提醒…只要有發生，要主動透過站內的聊天通知我，而不是讓我被動的去點選」
 * 「還有包括 AI 額度、音檔額度滿了或異常訊息…也要透過站內聊天通知提醒我」）。
 *
 * KINDS＝要看的每一種。run 回傳「目前還在的每一筆」，沒通知過的才通知；同一件事只通知一次（owner_alerts）。
 * - 一般的：每小時由排程檢查。live 的：要用超級管理員本人的登入向會員中心查，所以在他打開 App 時（最多每 6 小時一次）於背景檢查。
 * - 同一次檢查有好幾種新狀況時合併成一則，連到「設定 › 主動提醒」。
 * - 額度、異常消失超過 24 小時後又發生，會再通知一次；等決定的建議通知過就不再重複。
 * 新增一種：在 KINDS 加一項就好，後台頁會自動列出。規則見 docs/rules/notices.md「主動提醒」。
 */
import type { D1Database, Env } from "../d1.ts";
import type { WatchItem, WatchPage } from "../contract.ts";
import type { Ctx, Session } from "./base.ts";
import { notifyEach } from "./base.ts";
import { OPEN_DUPS } from "./video-dups.ts";

type Hit = { k: string; label: string };
type Deps = { env: Env; db: D1Database; now: Date; /** live 的才有：超級管理員本人的登入。 */ session?: Session; token?: string };
type Kind = {
  kind: string;
  group: WatchItem["group"];
  label: string;
  desc: string;
  link: string;
  live?: boolean;
  /** 同一種至少隔幾小時才發下一則（一陣子內陸續冒出來的併在一起）；不寫＝0。 */
  gapH?: number;
  /** 多久檢查一次（小時）；不寫＝每次排程（每小時）。 */
  everyH?: number;
  /** 通知標題；n＝新的有幾筆。 */
  title: (n: number) => string;
  run: (d: Deps) => Promise<Hit[]>;
};

const HOUR = 3600_000;
const LIVE_GAP = 6 * HOUR;
const GONE_AFTER = 24 * HOUR;
/** 用到這個比例就算「用完」：每一件工作要先預留一點額度，不會剛好用到 100%。 */
const FULL = 0.97;
const rows = async <T>(db: D1Database, sql: string, ...v: unknown[]): Promise<T[]> => (await db.prepare(sql).bind(...v).all<T>()).results;
const ago = (now: Date, h: number) => new Date(now.getTime() - h * HOUR).toISOString();
const utcMonth = (now: Date) => now.toISOString().slice(0, 7);
const usd = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");

export const KINDS: Kind[] = [
  // ---------- 等你決定 ----------
  {
    kind: "video-dups", group: "decide", label: "重複影片", desc: "清單同步照樣上架，但和站上別的影片是同一支：要不要合併、保留哪一邊", link: "/admin/video-dups", gapH: 12,
    title: (n) => `有 ${n} 對重複影片等你決定`,
    run: async ({ db }) => (await rows<{ id: string; t: string }>(db, `SELECT d.id, a.title AS t ${OPEN_DUPS} ORDER BY d.created_at DESC LIMIT 500`)).map((r) => ({ k: r.id, label: r.t })),
  },
  {
    kind: "account-merge", group: "decide", label: "會員帳號合併", desc: "同一個人可能有兩個帳號", link: "/admin/account-merge", live: true,
    title: (n) => `有 ${n} 組會員帳號可能是同一個人`,
    // 名字只拿來比對，不寫進通知（會員資料不保存）
    run: async ({ db, token }) => {
      const [{ callCentral, APP_ID }, { typoPairs, mergeSkipped, mergePairKey }] = await Promise.all([import("../central-base.ts"), import("../routes/sharers.ts")]);
      const res = await callCentral(token!, `/v1/members/merge-suggestions?app_id=${APP_ID}&include_members=1`);
      if (!res?.ok) throw new Error(`會員中心沒有回應（${res?.status ?? "連線錯誤"}）`);
      type M = { member_id: string; display_name?: string | null; legal_name?: string | null };
      const b = (await res.json()) as { suggestions?: { a: M; b: M }[]; members?: M[] };
      const names = (b.members ?? []).map((m) => ({ id: m.member_id, names: [m.legal_name, m.display_name].filter((x): x is string => !!x) }));
      const [typo, skipped] = await Promise.all([typoPairs(names.slice(0, 5000)), mergeSkipped(db)]);
      const keys = new Set([...(b.suggestions ?? []).map((s) => mergePairKey(s.a.member_id, s.b.member_id)), ...typo.map((p) => mergePairKey(p.a, p.b))]);
      return [...keys].filter((k) => !skipped.has(k)).map((k) => ({ k, label: "" }));
    },
  },
  {
    kind: "sharers", group: "decide", label: "上台者綁定會員", desc: "上台者的名字和會員本名完全相同，可以綁定", link: "/admin/sharers", live: true,
    title: (n) => `有 ${n} 位上台者可以綁定會員`,
    run: async ({ env, db, session }) => (await (await import("../routes/sharers.ts")).sharerSuggestions({ env, db, session: session! })).map((s) => ({ k: `${s.key}|${s.candidates.map((c) => c.sub).sort()[0] ?? ""}`, label: s.name })),
  },
  {
    kind: "couples", group: "decide", label: "夫妻配對", desc: "表揚名單裡相鄰的兩位可能是夫妻", link: "/admin/couples", live: true,
    title: (n) => `有 ${n} 對上台者可能是夫妻`,
    run: async ({ env, db, token }) => (await (await import("../routes/assist.ts")).coupleSuggestions({ env, db }, token!)).items.map((x) => ({ k: x.key, label: `${x.a.name}＋${x.b.name}` })),
  },
  {
    kind: "name-merge", group: "decide", label: "上手名字、會後會寫法", desc: "上手白金、上手鑽石、會後會小組裡，兩個名字可能是同一個人", link: "/admin/reviewer-rules", live: true,
    title: (n) => `有 ${n} 組上手或會後會名字可能是同一個人`,
    run: async ({ db, token }) => {
      const [{ nameSuggestions }, { MERGE_TYPES }] = await Promise.all([import("../routes/assist.ts"), import("./name-merge.ts")]);
      const pages = await Promise.all(MERGE_TYPES.map((t) => nameSuggestions(db, token!, t)));
      return pages.flatMap((p) => p.items.map((x) => ({ k: x.key, label: `${x.keep.name}／${x.drop.name}` })));
    },
  },
  {
    kind: "similar-files", group: "decide", label: "檔案疑似重複", desc: "檔案下載裡，檔名一樣或長度一樣的檔案", link: "/admin/files", gapH: 12,
    title: (n) => `檔案下載有 ${n} 組檔案疑似重複`,
    run: async ({ db }) => (await (await import("./file-stats.ts")).similarFiles(db)).map((g) => ({ k: g.items.map((x) => x.id).sort().join("|"), label: g.items[0]?.name ?? "" })),
  },
  // ---------- 額度 ----------
  {
    kind: "claude-near", group: "quota", label: "Claude 額度快用完", desc: "免費的 100 美元用到 90 美元", link: "/admin/ai-models",
    title: () => "Claude 額度快用完了",
    run: async ({ db }) => {
      const { CLAUDE_FREE_USD, loadSettings, totalSpentMicro } = await import("../ai-models.ts");
      const [st, micro] = await Promise.all([loadSettings(db), totalSpentMicro(db)]);
      const spent = micro / 1e6;
      return st.mode === "claude" && spent >= CLAUDE_FREE_USD * 0.9 && spent < CLAUDE_FREE_USD * 1.2 ? [{ k: "90", label: `已經用了約 ${usd(spent)} 美元（免費額度 ${CLAUDE_FREE_USD} 美元），用完會自動改用 Cloudflare 免費模型` }] : [];
    },
  },
  // 杜杜龍 2026-12-24：「用到 80% 和 100% 時各通知我一次，同一天不重複通知」。時間點由 ai-gate.ts 記在 ai_usage（warn_at／full_at），發生的當下就會來查一次。
  {
    kind: "ai-80", group: "quota", label: "AI 每日用量到 80%", desc: "今天的 Cloudflare AI 用量到每日上限的 80%（每天最多一次）", link: "/admin/ai-models",
    title: () => "今天的 AI 用量到 80% 了",
    run: async ({ db, now }) => {
      const t = await aiDay(db, now);
      return t.warn_at && t.warn_at !== "-" ? [{ k: t.day, label: `用了 ${num(t.used)} 點（每日上限 ${num(t.cap)}），用完後會自動排隊，明天早上 8 點後繼續` }] : [];
    },
  },
  {
    kind: "ai-100", group: "quota", label: "AI 每日用量用完", desc: "今天的 Cloudflare AI 額度用完，剩下的自動排隊等明天早上 8 點（每天最多一次）", link: "/admin/ai-models",
    title: () => "今天的 AI 免費額度用完了",
    run: async ({ db, now }) => {
      const t = await aiDay(db, now);
      if (!t.full_at) return [];
      const [w] = await rows<{ n: number }>(db, "SELECT COUNT(*) AS n FROM media_tr WHERE status IN ('paused', 'queued')");
      return [{ k: t.day, label: `用了 ${num(t.used)} 點（每日上限 ${num(t.cap)}，留一點給其他 AI 功能）。${w?.n ? `還有 ${num(w.n)} 支逐字稿在排隊，` : ""}明天早上 8 點後自動繼續，不會多花錢` }];
    },
  },
  {
    kind: "tr-month", group: "quota", label: "AI 每月付費上限", desc: "這個月超過免費額度的花費到每月上限", link: "/admin/media-tr-settings",
    title: () => "這個月的 AI 付費上限用完了",
    run: async ({ db, now }) => {
      const [{ monthOver }, { readLimits }, { neuronsUsd }] = await Promise.all([import("./ai-quota.ts"), import("./ai-gate.ts"), import("../contract/ai-quota.ts")]);
      const [over, lim] = await Promise.all([monthOver(db, now), readLimits(db)]);
      return lim.monthNeurons > 0 && over >= lim.monthNeurons * FULL ? [{ k: utcMonth(now), label: `${usd(neuronsUsd(lim.monthNeurons))} 美元用完了；接下來每天只用免費額度慢慢做，下個月 1 號早上 8 點重新計算` }] : [];
    },
  },
  {
    kind: "review-month", group: "quota", label: "Claude 校稿每月上限", desc: "逐字稿校稿這個月的上限用完", link: "/admin/media-tr-settings",
    title: () => "Claude 校稿這個月的上限用完了",
    run: async ({ db, now }) => {
      const [{ loadMediaTr }, { reviewUsdMonth }] = await Promise.all([import("./media-tr.ts"), import("./tr-review.ts")]);
      const [st, used] = await Promise.all([loadMediaTr(db), reviewUsdMonth(db)]);
      return st.review && st.reviewUsd > 0 && used >= st.reviewUsd * FULL ? [{ k: utcMonth(now), label: `${usd(st.reviewUsd)} 美元用完了，下個月 1 號自動恢復` }] : [];
    },
  },
  {
    kind: "yt-audio", group: "quota", label: "YouTube 取得聲音", desc: "取得聲音的服務額度用完、金鑰失效，或一直被擋", link: "/admin/yt-audio",
    title: () => "YouTube 取得聲音停住了",
    run: async ({ db, now }) => {
      const [{ providersNow, ytAudioTrouble }, { loadConfig }] = await Promise.all([import("./locker-transcribe.ts"), import("../ui-config.ts")]);
      return ytAudioTrouble(await providersNow(db), (await loadConfig(db)).app.ytAudio, now);
    },
  },
  {
    kind: "thumbs", group: "quota", label: "即時縮圖每月額度", desc: "Cloudflare 即時縮圖這個月用到 9 成", link: "/admin/thumbnails",
    title: () => "即時縮圖這個月的額度快用完了",
    run: async ({ db }) => {
      const [{ thumbUsage }, { loadConfig }] = await Promise.all([import("../thumb-quota.ts"), import("../ui-config.ts")]);
      const { thumb } = (await loadConfig(db)).app;
      if (!thumb.enabled) return [];
      const u = await thumbUsage(db, thumb.quota);
      return u.used >= u.monthly * 0.9 ? [{ k: u.month, label: `用了 ${u.used}／${u.monthly} 張，用完後新照片先顯示原圖，下個月 1 號恢復` }] : [];
    },
  },
  {
    kind: "cloud-cost", group: "quota", label: "雲端用量開始收費", desc: "Cloudflare 任何一項超過免費額度，或合計每多花 5 美元", link: "/admin/cloud-usage", everyH: 3,
    title: () => "Cloudflare 用量開始產生費用",
    run: async ({ env, now }) => (await import("./cloud-usage.ts")).cloudCostHits(env, now),
  },
  // ---------- 異常 ----------
  {
    kind: "cloud-host", group: "error", label: "雲端伺服器主機沒有關機", desc: "轉檔用的主機連續開著 6 小時（正常用完幾分鐘就自己關）", link: "/admin/cloud-usage",
    title: () => "雲端伺服器主機一直沒有關機",
    run: async ({ env, now }) => (await import("./cloud-usage.ts")).hostStuckHits(env, now),
  },
  {
    kind: "media-tr", group: "error", label: "教材逐字稿失敗", desc: "課程的影片、聲音檔轉不成文字", link: "/admin/media-tr", gapH: 12,
    title: (n) => `有 ${n} 支教材的逐字稿轉不出來`,
    run: async ({ db }) =>
      (await rows<{ src: string; note: string; t: string | null }>(db, "SELECT m.src, m.note, (SELECT l.title FROM lessons l WHERE l.media_type || ':' || l.media_ref = m.src LIMIT 1) AS t FROM media_tr m WHERE m.status = 'failed' ORDER BY m.updated_at DESC LIMIT 60")).map((r) => ({ k: r.src, label: `${r.t ?? "已刪除的教材"}（${r.note.slice(0, 40)}）` })),
  },
  {
    kind: "locker-tr", group: "error", label: "雲端頻道逐字稿失敗", desc: "會員上傳的影片、聲音檔轉不成文字", link: "/admin/tr-audio", gapH: 12,
    title: (n) => `雲端頻道有 ${n} 個檔案的逐字稿轉不出來`,
    run: async ({ db }) => (await rows<{ id: string; t: string }>(db, "SELECT t.item_id AS id, i.name AS t FROM locker_transcripts t JOIN locker_items i ON i.id = t.item_id WHERE t.status = 'failed' ORDER BY t.updated_at DESC LIMIT 60")).map((r) => ({ k: r.id, label: r.t })),
  },
  {
    kind: "sph", group: "error", label: "視頻號下載失敗", desc: "貼進來的視頻號連結下載不成影片", link: "/admin/yt-audio", gapH: 12,
    title: (n) => `有 ${n} 支視頻號影片下載失敗`,
    run: async ({ db }) => (await rows<{ id: string; t: string; note: string }>(db, "SELECT id, name AS t, grab_note AS note FROM locker_items WHERE grab = 'fail' ORDER BY grab_at DESC LIMIT 60")).map((r) => ({ k: r.id, label: `${r.t}（${r.note.slice(0, 40)}）` })),
  },
  {
    kind: "yt-sync", group: "error", label: "影片清單同步失敗", desc: "YouTube、乾淨世界的播放清單讀不到", link: "/admin/youtube-syncs",
    title: (n) => `有 ${n} 份影片清單同步失敗`,
    run: async ({ db }) =>
      (await rows<{ id: string; t: string; note: string }>(db, "SELECT s.id, c.title AS t, s.last_note AS note FROM youtube_syncs s JOIN courses c ON c.id = s.course_id WHERE s.last_note LIKE '%讀取播放清單失敗%' OR s.last_note LIKE '%尚未設定 YouTube 金鑰%' OR s.last_note LIKE '%乾淨世界現在連不上%' OR s.last_note LIKE '%乾淨世界找不到%' OR s.last_note LIKE '%同步失敗：%'")).map((r) => ({ k: r.id, label: `${r.t}（${r.note.split("\n").pop()!.slice(0, 40)}）` })),
  },
  {
    kind: "drive-sync", group: "error", label: "雲端資料夾同步失敗", desc: "Google 雲端資料夾讀不到", link: "/admin/drive-syncs",
    title: (n) => `有 ${n} 個雲端資料夾同步失敗`,
    run: async ({ db }) =>
      (await rows<{ id: string; t: string; note: string }>(db, "SELECT s.id, c.title AS t, s.last_note AS note FROM drive_syncs s JOIN courses c ON c.id = s.course_id WHERE s.last_note LIKE '連不上 Google%' OR s.last_note LIKE '找不到這個資料夾%' OR s.last_note LIKE 'Google 拒絕讀取%' OR s.last_note LIKE 'Google 回應錯誤%' OR s.last_note LIKE '尚未設定%'")).map((r) => ({ k: r.id, label: `${r.t}（${r.note.slice(0, 40)}）` })),
  },
  {
    kind: "page-sync", group: "error", label: "網頁檔案同步失敗", desc: "官方網頁上一個檔案都讀不到", link: "/admin/page-syncs",
    title: (n) => `有 ${n} 個網頁的檔案讀不到`,
    run: async ({ db }) => (await rows<{ id: string; t: string }>(db, "SELECT s.id, c.title AS t FROM page_syncs s JOIN courses c ON c.id = s.course_id WHERE s.last_synced_at IS NOT NULL AND s.last_total = 0")).map((r) => ({ k: r.id, label: r.t })),
  },
  {
    kind: "line", group: "error", label: "LINE 收檔失敗", desc: "傳到官方 LINE 的檔案存不進來，或 LINE 選單更新失敗", link: "/admin/line-menu", gapH: 12,
    title: (n) => `LINE 有 ${n} 件異常`,
    run: async ({ db, now }) => {
      const [files, [menu]] = await Promise.all([
        rows<{ id: string; t: string }>(db, "SELECT message_id AS id, file_name AS t FROM line_inbox WHERE status = 'fail' AND (error LIKE 'E05|%' OR error LIKE 'E09|%') AND created_at > ? LIMIT 60", ago(now, 72)),
        rows<{ e: string | null }>(db, "SELECT json_extract(value, '$.error') AS e FROM ui_settings WHERE key = 'line_rich_menu'"),
      ]);
      return [...files.map((r) => ({ k: r.id, label: `檔案沒存成功${r.t ? `：${r.t}` : ""}` })), ...(menu?.e ? [{ k: "menu", label: `選單更新失敗：${menu.e.slice(0, 60)}` }] : [])];
    },
  },
  {
    kind: "backup", group: "error", label: "每週備份沒有更新", desc: "最新的一份備份超過 9 天", link: "/admin/backups", everyH: 12,
    title: () => "每週備份超過 9 天沒有更新",
    run: async ({ env, now }) => {
      if (!env.MEDIA) return [];
      const { listBackups } = await import("../../../../packages/server-shared/src/backup-restore.ts");
      const [last] = await listBackups(env.MEDIA as unknown as Parameters<typeof listBackups>[0]);
      return last && now.getTime() - Date.parse(last.created_at) > 9 * 24 * HOUR ? [{ k: "old", label: `最新一份是 ${last.date}` }] : [];
    },
  },
  {
    kind: "member-merge", group: "error", label: "帳號合併搬資料停住", desc: "會員中心合併帳號後，行動大學每小時補搬資料的工作沒有成功", link: "/admin/owner-watch",
    title: () => "帳號合併後的資料沒有搬過來",
    run: async ({ env, db, now }) => {
      if (!env.CENTRAL_SERVICE_SECRET) return [];
      const [r] = await rows<{ at: string | null }>(db, "SELECT checked_at AS at FROM member_merge_state WHERE id = 1");
      return r?.at && r.at < ago(now, 6) ? [{ k: "stale", label: "請告訴 AI 處理" }] : [];
    },
  },
  {
    kind: "email", group: "error", label: "通知信寄不出去", desc: "24 小時內有 3 封以上寄送失敗", link: "/admin/notice-delivery",
    title: () => "通知信寄不出去",
    run: (d) => incident(d, "email", 3),
  },
  {
    kind: "push", group: "error", label: "手機通知送不出去", desc: "24 小時內送了 10 次以上，三成以上失敗", link: "/admin/notice-delivery",
    title: () => "手機通知有很多沒送到",
    run: async ({ db, now }) => {
      const [r] = await rows<{ n: number; bad: number }>(db, "SELECT COUNT(*) AS n, COALESCE(SUM(result = 'fail'), 0) AS bad FROM push_log WHERE at > ?", ago(now, 24));
      return r && r.n >= 10 && r.bad / r.n > 0.3 ? [{ k: "now", label: `${r.n} 次裡有 ${r.bad} 次沒送到` }] : [];
    },
  },
  {
    kind: "monthly-report", group: "error", label: "每月學習報告沒寄完", desc: "寄了超過一天還沒寄完，或兩成以上寄失敗", link: "/admin/notice-delivery",
    title: () => "每月學習報告沒有寄完",
    run: async ({ db, now }) => {
      const [r] = await rows<{ m: string | null; n: number; wait: number; bad: number; first: string | null }>(
        db,
        "SELECT month AS m, COUNT(*) AS n, COALESCE(SUM(state = 'wait'), 0) AS wait, COALESCE(SUM(state = 'fail'), 0) AS bad, MIN(sent_at) AS first FROM monthly_reports WHERE month = (SELECT MAX(month) FROM monthly_reports)",
      );
      if (!r?.m || !r.first) return [];
      const late = r.wait > 0 && r.first < ago(now, 24) && r.first > ago(now, 24 * 6);
      return late || (r.n >= 10 && r.bad / r.n > 0.2) ? [{ k: r.m, label: `${Number(r.m.slice(5))} 月的報告：${late ? `還有 ${r.wait} 封沒寄` : `${r.bad} 封寄不出去`}` }] : [];
    },
  },
  {
    kind: "claude-key", group: "error", label: "Claude 金鑰被拒絕", desc: "Claude 回覆金鑰不正確，AI 功能不能用", link: "/admin/ai-models",
    title: () => "Claude 的金鑰不能用了",
    run: (d) => incident(d, "claude-key", 1),
  },
];

/** 原本就會主動通知的（不歸這裡管，只列出來讓杜杜龍知道）。 */
const ALREADY: WatchPage["already"] = [
  { label: "報名審核、獎銜與中心申請", desc: "有新的申請就推播，並列在「聊天 › AI助理」", link: "/notices" },
  { label: "留言檢舉、食譜投稿", desc: "有新的就推播，並列在待辦", link: "/admin/comments" },
  { label: "標籤申請", desc: "管理員申請新標籤時通知", link: "/admin/tag-requests" },
  { label: "逐字稿改錯字", desc: "會員建議修改逐字稿時通知", link: "/admin/media-tr" },
  { label: "Claude 額度用完、恢復", desc: "自動切換模型時通知", link: "/admin/ai-models" },
  { label: "每週備份失敗", desc: "備份當下失敗就通知", link: "/admin/backups" },
];

/** 發生在當下、沒有別的地方可查的異常記一筆（24 小時內累計次數）。失敗不影響原本的工作。 */
export async function recordIncident(db: D1Database, kind: "email" | "claude-key", note: string, now = new Date()): Promise<void> {
  await db
    .prepare("INSERT INTO owner_incidents (kind, note, n, at) VALUES (?1, ?2, 1, ?3) ON CONFLICT(kind) DO UPDATE SET note = excluded.note, n = CASE WHEN owner_incidents.at < ?4 THEN 1 ELSE owner_incidents.n + 1 END, at = excluded.at")
    .bind(kind, note.slice(0, 200), now.toISOString(), ago(now, 24))
    .run()
    .catch(() => undefined);
}
async function incident(d: Deps, kind: string, least: number): Promise<Hit[]> {
  const [r] = await rows<{ note: string; n: number }>(d.db, "SELECT note, n FROM owner_incidents WHERE kind = ? AND at > ?", kind, ago(d.now, 24));
  return r && r.n >= least ? [{ k: "now", label: r.note }] : [];
}

const num = (n: number) => Math.round(n).toLocaleString("en-US");
/** 今天（UTC）的 AI 用量與兩個通知時間點。 */
async function aiDay(db: D1Database, now: Date) {
  const { readLimits } = await import("./ai-gate.ts");
  const day = now.toISOString().slice(0, 10);
  const [r] = await rows<{ neurons: number; warn_at: string; full_at: string }>(db, "SELECT neurons, warn_at, full_at FROM ai_usage WHERE day = ?", day);
  return { day, cap: (await readLimits(db)).cap, used: r?.neurons ?? 0, warn_at: r?.warn_at ?? "", full_at: r?.full_at ?? "" };
}

type State = { kind: string; n: number; note: string; off: number; checked_at: string | null; notified_at: string | null };
const loadState = async (db: D1Database) => new Map((await rows<State>(db, "SELECT * FROM owner_watch")).map((r) => [r.kind, r]));
const superSubs = async (db: D1Database) => (await rows<{ s: string }>(db, "SELECT member_sub AS s FROM member_contacts WHERE is_super = 1")).map((r) => r.s);
/** 搶到這一輪才做（兩個排程、連開兩個分頁都只會有一個在跑）。 */
async function claim(db: D1Database, kind: string, now: Date, gapMs: number): Promise<boolean> {
  return !!(await db.prepare("INSERT INTO owner_watch (kind, checked_at) VALUES (?1, ?2) ON CONFLICT(kind) DO UPDATE SET checked_at = excluded.checked_at WHERE owner_watch.checked_at IS NULL OR owner_watch.checked_at < ?3 RETURNING kind").bind(kind, now.toISOString(), new Date(now.getTime() - gapMs).toISOString()).first());
}

const listed = (hits: Hit[]) => {
  const names = hits.map((h) => h.label).filter(Boolean);
  return names.length ? `${names.slice(0, 5).join("、")}${hits.length > 5 ? `…等 ${hits.length} 筆` : ""}` : "";
};

/** 檢查一輪並通知。live＝只查要超級管理員登入的那幾種；force＝全部馬上查一次（後台按「立即檢查」）；only＝只查這幾種（AI 用量剛到 80%、剛用完時）。回傳這次通知了幾種。 */
export async function runWatch(d: Omit<Deps, "now"> & { now?: Date; force?: boolean; only?: string[] }): Promise<number> {
  const { db } = d;
  const now = d.now ?? new Date();
  const deps: Deps = { ...d, now };
  const [state, subs] = [await loadState(db), await superSubs(db)];
  const send: { kind: Kind; hits: Hit[] }[] = [];
  for (const kind of KINDS) {
    if (d.only && !d.only.includes(kind.kind)) continue;
    if (kind.live ? !d.token : !!d.token && !d.force) continue;
    const st = state.get(kind.kind);
    if (!d.force && kind.everyH && st?.checked_at && st.checked_at > ago(now, kind.everyH)) continue;
    let hits: Hit[];
    try {
      hits = [...new Map((await kind.run(deps)).map((h) => [h.k, h])).values()];
    } catch (e) {
      // 查不到就保留上次的數字，下次再查；不可以當成「沒有了」
      console.error("owner watch", kind.kind, e instanceof Error ? e.message : "error");
      continue;
    }
    await db
      .prepare("INSERT INTO owner_watch (kind, n, note, checked_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(kind) DO UPDATE SET n = excluded.n, note = excluded.note, checked_at = excluded.checked_at")
      .bind(kind.kind, hits.length, listed(hits).slice(0, 300), now.toISOString())
      .run();
    const had = new Map((await rows<{ k: string; seen_at: string }>(db, "SELECT k, seen_at FROM owner_alerts WHERE kind = ?", kind.kind)).map((r) => [r.k, r.seen_at]));
    if (kind.group !== "decide") {
      const live = new Set(hits.map((h) => h.k));
      const seen = JSON.stringify([...live].filter((k) => had.has(k)));
      const gone = JSON.stringify([...had].filter(([k, at]) => !live.has(k) && at < new Date(now.getTime() - GONE_AFTER).toISOString()).map(([k]) => k));
      if (seen !== "[]") await db.prepare("UPDATE owner_alerts SET seen_at = ? WHERE kind = ? AND k IN (SELECT value FROM json_each(?))").bind(now.toISOString(), kind.kind, seen).run();
      if (gone !== "[]") await db.prepare("DELETE FROM owner_alerts WHERE kind = ? AND k IN (SELECT value FROM json_each(?))").bind(kind.kind, gone).run();
    }
    const fresh = hits.filter((h) => !had.has(h.k));
    if (!fresh.length || !subs.length) continue;
    if (!st?.off && kind.gapH && st?.notified_at && st.notified_at > ago(now, kind.gapH)) continue; // 剛通知過同一種：先不記，等時間到再一起通知
    // 先記再通知：同時有兩輪在跑時，只有記到的那一輪會發
    const got = new Set((await rows<{ k: string }>(db, "INSERT OR IGNORE INTO owner_alerts (kind, k, at, seen_at) SELECT ?1, value, ?2, ?2 FROM json_each(?3) RETURNING k", kind.kind, now.toISOString(), JSON.stringify(fresh.map((h) => h.k)))).map((r) => r.k));
    const mine = fresh.filter((h) => got.has(h.k));
    if (mine.length && !st?.off) send.push({ kind, hits: mine }); // 關掉的種類只記不發：之後打開時不會一口氣補發
  }
  if (!send.length) return 0;
  const one = send.length === 1 ? send[0]! : null;
  const title = one ? one.kind.title(one.hits.length) : `有 ${send.length} 件事要請你看一下`;
  const body = one ? listed(one.hits) || one.kind.desc : send.map((x) => `・${x.kind.title(x.hits.length)}`).join("\n");
  try {
    await db.batch([
      ...notifyEach(db, subs, "watch", title, body, one ? one.kind.link : "/admin/owner-watch"),
      db.prepare("UPDATE owner_watch SET notified_at = ? WHERE kind IN (SELECT value FROM json_each(?))").bind(now.toISOString(), JSON.stringify(send.map((x) => x.kind.kind))),
    ]);
  } catch (e) {
    // 沒發成功：把剛記的拿掉，下一輪再發
    for (const x of send) await db.prepare("DELETE FROM owner_alerts WHERE kind = ? AND k IN (SELECT value FROM json_each(?))").bind(x.kind.kind, JSON.stringify(x.hits.map((h) => h.k))).run().catch(() => undefined);
    throw e;
  }
  return send.length;
}

/** 排程（每 10 分鐘叫一次、每小時真的做一次）：先找一次重複影片，再檢查所有不用登入的種類。 */
export async function hourlyWatch(env: Env, now = new Date()): Promise<void> {
  if (!(await claim(env.DB, "_hourly", now, 55 * 60_000))) return;
  await import("./yt-dedupe.ts").then((m) => m.scanVideoDups(env.DB, env.YOUTUBE_API_KEY, { budget: 40 })).catch((e) => console.error("video dups", e instanceof Error ? e.message : "error"));
  await runWatch({ env, db: env.DB, now });
}

let lastOpen = 0;
/** 超級管理員打開 App 時（讀待辦的那一次）在背景檢查要他本人登入才查得到的種類；最多每 6 小時一次，不拖慢畫面。 */
export function watchOnOpen(ctx: Ctx): void {
  const s = ctx.session;
  if (!ctx.defer || s?.kind !== "central" || s.viewAs || !s.roles.includes("super_admin") || Date.now() - lastOpen < 10 * 60_000) return;
  lastOpen = Date.now();
  ctx.defer(
    (async () => {
      if (await claim(ctx.db, "_open", new Date(), LIVE_GAP)) await runWatch({ env: ctx.env, db: ctx.db, session: s, token: s.token });
    })().catch((e) => console.error("owner watch open", e instanceof Error ? e.message : "error")),
  );
}

export async function watchPage(db: D1Database): Promise<WatchPage> {
  const state = await loadState(db);
  return {
    items: KINDS.map((k): WatchItem => {
      const s = state.get(k.kind);
      return { kind: k.kind, group: k.group, label: k.label, desc: k.desc, link: k.link, live: !!k.live, n: s?.n ?? 0, note: s?.note ?? "", off: s?.off === 1, checkedAt: s?.checked_at ?? null };
    }),
    already: ALREADY,
  };
}

export async function setWatchOff(db: D1Database, kind: string, off: boolean): Promise<boolean> {
  if (!KINDS.some((k) => k.kind === kind)) return false;
  await db.prepare("INSERT INTO owner_watch (kind, off) VALUES (?1, ?2) ON CONFLICT(kind) DO UPDATE SET off = excluded.off").bind(kind, off ? 1 : 0).run();
  return true;
}
