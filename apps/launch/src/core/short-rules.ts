import type { ListType } from "../contract.ts";
import type { D1Database } from "../d1.ts";

/**
 * 教材自動分類規則（杜杜龍 2026-12-07，全站唯一一份）：
 *
 * 【短片】一個教材是不是短片：
 * - 自動：只有一個影片來源（YouTube／Mux；音檔不算）、片長未滿門檻（預設 15 分鐘，設定頁可改）、
 *   不是「同一支影片裁切成多段」（自己有起訖秒數，或同一支影片在別處被裁切過的都不算）。
 *   新匯入、上傳、換影片後自動判斷（改教材時立刻算該課程，另外每 10 分鐘全站補算一次）。
 * - 手動：管理員在教材編輯面板勾／取消「短片」＝ short_manual = 1，自動規則不再改它；
 *   設定頁「重新掃描」時先預覽，手動改過而結果不同的會列出來，由杜杜龍選「保留」或「覆蓋」。
 *
 * 【課程清單類型】list_type：mixed 混合類（預設）、shorts 短片類、theme 主題類。
 * - 只在教材卡「基本資料」設定（杜杜龍 2026-12-07 移除系列卡的設定；原本系列的設定已由 0177 搬到底下每張教材卡）。
 * - 短片類：底下所有影片一律算短片（不看片長）；主題類：底下所有教材一律算主題。強制的勾勾在編輯面板變灰色、不能取消。
 */
export const LIST_TYPES: ListType[] = ["shorts", "mixed", "theme"];
export const LIST_TYPE_LABEL: Record<ListType, string> = { shorts: "短片類", mixed: "混合類", theme: "主題類" };
export const listTypeOf = (v: unknown): ListType => (v === "shorts" || v === "theme" ? v : "mixed");

export const SHORT_DEFAULT_MINUTES = 15;
const KEY = "short_rule";

/** 有效的課程清單類型（SQL；c＝courses 的別名）：就是教材卡自己的設定（系列卡不再有這個設定，杜杜龍 2026-12-07）。 */
export const effListTypeSql = (c: string) => `${c}.list_type`;

/** 影片教材（可以是短片的教材）：不是區塊、不是自動多出的完整版、YouTube／Mux 且有來源。 */
export const videoLessonSql = (l: string) => `(${l}.kind <> 'section' AND ${l}.is_full = 0 AND ${l}.media_type IN ('youtube', 'mux', 'odysee') AND ${l}.media_ref IS NOT NULL)`;

/** 自動規則（SQL 條件；l＝lessons 的別名；分鐘數是整數，片長以無條件進位的分鐘存，所以「未滿 15 分鐘」＝ ≤ 15）。 */
export function autoShortSql(l: string, minutes: number): string {
  const m = Math.max(1, Math.min(600, Math.floor(minutes)));
  return `(${videoLessonSql(l)} AND ${l}.start_seconds IS NULL AND ${l}.end_seconds IS NULL AND ${l}.duration_minutes > 0 AND ${l}.duration_minutes <= ${m} AND NOT EXISTS (SELECT 1 FROM lessons seg WHERE seg.media_ref = ${l}.media_ref AND seg.id <> ${l}.id AND (seg.start_seconds IS NOT NULL OR seg.end_seconds IS NOT NULL)))`;
}

export type ShortRule = { maxMinutes: number };
export async function readShortRule(db: D1Database): Promise<ShortRule> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>().catch(() => null);
  try {
    const v = JSON.parse(row?.value ?? "{}") as { maxMinutes?: unknown };
    const n = Number(v.maxMinutes);
    return { maxMinutes: Number.isInteger(n) && n >= 1 && n <= 600 ? n : SHORT_DEFAULT_MINUTES };
  } catch {
    return { maxMinutes: SHORT_DEFAULT_MINUTES };
  }
}
export const saveShortRuleStmt = (db: D1Database, rule: ShortRule) =>
  db.prepare("INSERT INTO ui_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(KEY, JSON.stringify(rule));

/** 自動判斷的教材（沒有手動改過的）依目前規則重算；有 courseId 只算那門課。 */
export async function syncAutoShorts(db: D1Database, courseId?: string): Promise<number> {
  const { maxMinutes } = await readShortRule(db);
  const want = `(CASE WHEN ${autoShortSql("lessons", maxMinutes)} THEN 1 ELSE 0 END)`;
  const res = await db
    .prepare(`UPDATE lessons SET is_short = ${want} WHERE short_manual = 0 AND is_short <> ${want}${courseId ? " AND course_id = ?" : ""}`)
    .bind(...(courseId ? [courseId] : []))
    .run();
  return res.meta?.changes ?? 0;
}

export type ShortPreviewItem = { id: string; courseId: string; title: string; courseTitle: string; minutes: number; now: boolean; next: boolean; manual: boolean };
export type ShortPreview = { maxMinutes: number; toOn: ShortPreviewItem[]; toOff: ShortPreviewItem[]; manual: ShortPreviewItem[]; counts: { toOn: number; toOff: number; manual: number; shortsNow: number; shortsAfter: number } };

/** 預覽：用這個門檻重新掃描全站會改到哪些教材；手動改過、結果不同的另外列出（衝突）。 */
export async function previewShortRule(db: D1Database, maxMinutes: number, limit = 300): Promise<ShortPreview> {
  const want = `(CASE WHEN ${autoShortSql("l", maxMinutes)} THEN 1 ELSE 0 END)`;
  const { results } = await db
    .prepare(`SELECT l.id, l.course_id AS courseId, l.title, c.title AS courseTitle, l.duration_minutes AS minutes, l.is_short AS now, ${want} AS next, l.short_manual AS manual FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.is_short <> ${want} ORDER BY c.title, l.position`)
    .all<{ id: string; courseId: string; title: string; courseTitle: string; minutes: number; now: number; next: number; manual: number }>();
  const items = results.map((r) => ({ id: r.id, courseId: r.courseId, title: r.title, courseTitle: r.courseTitle, minutes: r.minutes, now: r.now === 1, next: r.next === 1, manual: r.manual === 1 }));
  const auto = items.filter((x) => !x.manual);
  const toOn = auto.filter((x) => x.next);
  const toOff = auto.filter((x) => !x.next);
  const manual = items.filter((x) => x.manual);
  const now = await db.prepare("SELECT COUNT(*) AS n FROM lessons WHERE is_short = 1").first<{ n: number }>();
  const shortsNow = now?.n ?? 0;
  return {
    maxMinutes,
    toOn: toOn.slice(0, limit),
    toOff: toOff.slice(0, limit),
    manual: manual.slice(0, limit),
    counts: { toOn: toOn.length, toOff: toOff.length, manual: manual.length, shortsNow, shortsAfter: shortsNow + toOn.length - toOff.length },
  };
}

/** 套用：存門檻、自動判斷的全部重算；overwriteManual＝手動改過的也改回自動判斷（清掉手動標記）。 */
export async function applyShortRule(db: D1Database, maxMinutes: number, overwriteManual: boolean): Promise<{ changed: number; manualReset: number }> {
  const want = `(CASE WHEN ${autoShortSql("lessons", maxMinutes)} THEN 1 ELSE 0 END)`;
  const [, a, b] = await db.batch([
    saveShortRuleStmt(db, { maxMinutes }),
    db.prepare(`UPDATE lessons SET is_short = ${want} WHERE short_manual = 0 AND is_short <> ${want}`),
    overwriteManual ? db.prepare(`UPDATE lessons SET is_short = ${want}, short_manual = 0 WHERE short_manual = 1`) : db.prepare("SELECT 1"),
  ]);
  return { changed: a?.meta?.changes ?? 0, manualReset: overwriteManual ? (b?.meta?.changes ?? 0) : 0 };
}

/**
 * 縮圖右上角小圖示（安麗、主題學士帽、總結、短片底片、檔案迴紋針、音檔音符）要用的旗標：全站只算這一份（杜杜龍 2026-12-08 要求打包成模組）。
 * 任何回傳「教材列表＋縮圖」的 API（列表搜尋索引 `/search-index`、會員個人頁 `/people` 的上台教材…）都在 SELECT 裡放 `lessonMarkColsSql("l","c")`，
 * 回傳時展開 `lessonMarkFlags(row)`；前端一律 `RowThumb marks={lessonMarks(lesson, { hostUnit })}`。新增這類 API 不可自己另寫判斷。
 */
export const lessonMarkColsSql = (l: string, c: string) =>
  `(${l}.is_speaker = 1 OR ${effListTypeSql(c)} = 'theme') AS mkSpeaker, ${l}.is_summary AS mkSummary, ((${videoLessonSql(l)} AND (${l}.is_short = 1 OR ${effListTypeSql(c)} = 'shorts')) OR EXISTS (SELECT 1 FROM lesson_attachments sa WHERE sa.lesson_id = ${l}.id AND sa.att_type = 'amway_learn')) AS mkShorts, (${l}.kind <> 'section' AND (${l}.media_type = 'demo' OR ${l}.media_ref IS NULL)) AS mkFile, (${l}.media_type = 'audio') AS mkAudio, ${c}.host_unit AS mkHost`;
export type LessonMarkRow = { mkSpeaker: number | null; mkSummary: number | null; mkShorts: number | null; mkFile: number | null; mkAudio: number | null; mkHost: string | null };
export const lessonMarkFlags = (r: LessonMarkRow) => ({
  isSpeaker: r.mkSpeaker === 1,
  isSummary: r.mkSummary === 1,
  isShorts: r.mkShorts === 1,
  isFile: r.mkFile === 1,
  ...(r.mkAudio === 1 ? { isAudio: true } : {}),
  hostUnit: r.mkHost ?? "",
});

/**
 * 「開新視窗下載」的連結教材（杜杜龍 2026-12-09：安麗希望工場的「年度報告」是連結型的下載檔，列表「檔案」眼睛卻看不到）：
 * 有外部連結附件，且教材勾了「開新視窗下載」；沒設定過的＝不是 YouTube／Vimeo 就算（和課程頁 `openNew`、中心頁／系列頁「檔案」分頁同一個判斷）。
 */
export const downloadLinkSql = (l: string) =>
  `EXISTS (SELECT 1 FROM lesson_attachments da WHERE da.lesson_id = ${l}.id AND da.kind = 'link' AND COALESCE(da.att_type, '') <> 'amway_learn' AND (CASE WHEN ${l}.open_new IS NULL THEN COALESCE(da.att_type, '') NOT IN ('youtube', 'vimeo', 'odysee') ELSE ${l}.open_new = 1 END))`;
/**
 * 搜尋索引（/search-index）與中心「列表」分頁裡會出現的單元條件（全站唯一一份；杜杜龍 2026-12-09 中心卡數字也用它算，兩邊一致）：
 * 有影音來源的教材一律算（章節與教材已統一，不再限清單卡／短片／主題類卡；杜杜龍 2026-12-11），混合型教材卡裡自動多出的「完整版影片」不列（清單卡、短片類／主題類卡照舊）；另含只有附加檔案（非音檔）或「開新視窗下載」連結（downloadLinkSql）的「檔案」教材。表別名固定 l（單元）、c（課程）。
 */
export const searchLessonSql = () => `((l.kind <> 'section' AND (l.is_full = 0 OR c.is_list = 1 OR l.is_short = 1 OR ${effListTypeSql("c")} <> 'mixed') AND l.media_type <> 'demo' AND l.media_ref IS NOT NULL) OR (l.kind <> 'section' AND (l.media_type = 'demo' OR l.media_ref IS NULL) AND (EXISTS (SELECT 1 FROM lesson_attachments fa WHERE fa.lesson_id = l.id AND fa.kind = 'file' AND NOT (fa.content_type LIKE 'audio/%' OR lower(fa.name) GLOB '*.mp3' OR lower(fa.name) GLOB '*.m4a' OR lower(fa.name) GLOB '*.wav' OR lower(fa.name) GLOB '*.aac' OR lower(fa.name) GLOB '*.ogg' OR lower(fa.name) GLOB '*.flac')) OR ${downloadLinkSql("l")}) AND NOT EXISTS (SELECT 1 FROM lesson_attachments fa WHERE fa.lesson_id = l.id AND fa.kind = 'file' AND (fa.content_type LIKE 'audio/%' OR lower(fa.name) GLOB '*.mp3' OR lower(fa.name) GLOB '*.m4a' OR lower(fa.name) GLOB '*.wav' OR lower(fa.name) GLOB '*.aac' OR lower(fa.name) GLOB '*.ogg' OR lower(fa.name) GLOB '*.flac'))))`;

/** 誰可以瀏覽哪些課程（搜尋索引與中心數字共用）：訪客只看「所有人」；登入者依身份；已報名的課程照常（非管理員要多綁一次會員編號 sub）。 */
export const viewScopeSql = (me: { role: string; hglobal?: boolean; center?: unknown } | null | undefined): string =>
  !me
    ? "c.view_scope = 'all'"
    : me.role === "admin"
      ? "c.view_scope NOT IN ('link_login', 'link_guest')"
      : `(c.view_scope IN ('all', 'members'${me.hglobal ? ", 'hglobal'" : ""}${me.center ? ", 'center'" : ""}) OR (c.view_scope NOT IN ('link_login', 'link_guest') AND c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)))`;
