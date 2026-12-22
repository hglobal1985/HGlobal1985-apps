/**
 * LINE 訊息下面的按鈕（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「收回按鈕」「課表／EDM 按一下上架」）：
 * - 「收回」：每一則「已存好」的回覆下面附一張小卡片＋「收回」鈕；收回期限內（設定 › LINE 收回設定，預設 30 天）按下、再按「確定收回」，
 *   這一批存進儲存櫃的檔案就刪掉。只有傳的那個 LINE 帳號可以收回。
 * - 「上架」：中心管理者傳的照片，AI 認出像課表或 EDM，卡片上多一顆「上架」鈕，按一下就上架到他的中心（上架後一樣可以收回）。
 * 全部用「回覆訊息」：卡片裡的按鈕會一直留在聊天紀錄，按下去 LINE 會給一個新的免費回覆機會（postback），完全不用推播。
 */
import type { D1Database, Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";
import { centerDisplayName } from "./og.ts";
import { centerShareMessage } from "./contract/ui-config.ts";
import { deleteItems } from "./core/locker.ts";
import { lockerCodeOf } from "./core/locker-code.ts";
import { ensureShareNos } from "./core/locker-share-no.ts";
import { LOCKER_LEVEL_EMOJI, LOCKER_LEVELS, LOCKER_LEVEL_DEFAULT, LOCKER_LEVEL_LABEL, lockerLevelLabels, toLevel, type LockerLevel } from "./contract/locker.ts";
import type { Rights } from "./core/course-admin.ts";
import type { Session } from "./core/base.ts";
import { publishEdm, publishSchedule, undoEdm, undoSchedule, type EdmUndo, type ScheduleUndo } from "./core/center-publish.ts";
import { readPoster } from "./edm-vision.ts";
import { LOCKER_POSTER_MIN_TEXT } from "./locker-ocr.ts";
import { editorPraise } from "./line-phrases.ts";
import { loadReplies, replyText } from "./core/line-replies.ts";
import { dropImage } from "./core/image-store.ts";

export type LineMessage = Record<string, unknown>;
const GREEN = "#0C603C";
const DAY = 86400_000;

/** 收回期限（天）。 */
export const undoDaysOf = async (db: D1Database): Promise<number> => (await loadConfig(db)).app.lineUndoDays ?? 30;

// ---------- 課表／EDM 判斷 ----------

const SCHEDULE_WORD = /課\s*程\s*表|課\s*表|行\s*事\s*曆|課\s*程\s*安\s*排|月\s*份\s*課\s*程/;
/**
 * 看辨識出的文字像不像課表或 EDM（杜杜龍 2026-12-16）：
 * 課表＝有「課程表／課表／行事曆／課程安排」字樣，而且讀得出月份（沒寫年份取離上傳日最近的那一年）；
 * EDM＝讀得出活動日期、文字夠多（和儲存櫃海報辨識同一個標準）。都不像回 null（不多問）。
 */
export function classifyPoster(text: string, date: string | null, uploaded = new Date()): { kind: "schedule"; ym: string } | { kind: "edm"; date: string } | null {
  const t = text.normalize("NFKC");
  if (SCHEDULE_WORD.test(t)) {
    const m = /(?:(20\d{2})\s*年\s*)?(\d{1,2})\s*月/.exec(t);
    const mon = m ? Number(m[2]) : 0;
    if (mon >= 1 && mon <= 12) {
      const tw = new Date(uploaded.getTime() + 8 * 3600_000);
      const base = tw.getUTCFullYear() * 12 + tw.getUTCMonth();
      const year = m![1] ? Number(m![1]) : [tw.getUTCFullYear() - 1, tw.getUTCFullYear(), tw.getUTCFullYear() + 1].sort((a, b) => Math.abs(a * 12 + mon - 1 - base) - Math.abs(b * 12 + mon - 1 - base))[0]!;
      return { kind: "schedule", ym: `${year}-${String(mon).padStart(2, "0")}` };
    }
    return null;
  }
  if (date && t.trim().length >= LOCKER_POSTER_MIN_TEXT && looksLikeEdm(t, date, uploaded)) return { kind: "edm", date };
  return null;
}

/**
 * 是不是活動 EDM（杜杜龍 2026-12-16 回報：一張晚餐照片被當成 EDM。原因是照片上相機壓的拍攝時間「苗栗縣 2026年11月27日 19:19」被當成活動日期）：
 * ① 拍照時間浮水印（年月日＋時:分，或 2026/11/27 19:19 這種）整行不算，日期只出現在浮水印裡就不是 EDM；
 * ② 活動日期比傳的那天早超過 7 天（已經過去很久的活動）不問；
 * ③ 要有活動的字眼：星期（二）、報名、地點／地址／教室／場館／會場、時間、主持／主講／講師／分享、歡迎、說明會／講座／課程／會議／活動／研習、免費、入場、名額。
 */
const CAMERA_STAMP = /(?:20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日|20\d{2}[/.-]\d{1,2}[/.-]\d{1,2})\s*(?:[（(][^)）]{1,3}[)）])?\s*(?:上午|下午|AM|PM)?\s*\d{1,2}[:：]\d{2}(?:[:：]\d{2})?/i;
const EDM_WORD = /[（(][一二三四五六日天][)）]|星期[一二三四五六日天]|週[一二三四五六日]|報名|地點|地址|教室|場館|會場|時間|主持|主講|講師|分享|歡迎|說明會|講座|課程|會議|活動|研習|免費|入場|名額|邀請|聚餐|餐敘|球敘/;
export function looksLikeEdm(text: string, date: string, uploaded = new Date()): boolean {
  const lines = text.split(/\n/);
  const rest = lines.filter((l) => !CAMERA_STAMP.test(l)).join("\n");
  const [, mm, dd] = date.split("-").map(Number);
  // 浮水印以外的文字裡要看得到這個日期（11/27、11月27日、11.27）
  const dateHere = new RegExp(`(?:^|[^\\d])0?${mm}\\s*[/月.]\\s*0?${dd}(?:[^\\d]|$)`).test(rest);
  if (!dateHere && lines.some((l) => CAMERA_STAMP.test(l))) return false;
  if (Date.parse(`${date}T23:59:59+08:00`) < uploaded.getTime() - 7 * 86400_000) return false;
  return EDM_WORD.test(rest);
}

// ---------- 誰可以上架（LINE 沒有登入，用會員上次打開 App 時記下的權限） ----------

type ArtRight = { centerKey: string; centerLabel: string; admin: boolean; name: string; avatarUrl: string };
/** 打開 App（GET /me）時記下「可以管理哪個中心的課表／EDM」：超級管理員、該中心會長／音控、可改別人課程的小編。 */
export function saveArtRight(db: D1Database, s: Session, r: Rights): Promise<unknown> {
  const can = r.admin || r.staff || !!r.editor?.editOthers ? 1 : 0;
  const c = r.center ?? s.center;
  const avatar = s.kind === "central" ? (s.avatarUrl ?? "").slice(0, 500) : "";
  return db
    .prepare(
      "INSERT INTO member_art_rights (sub, center_key, center_label, can_art, admin, name, avatar_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(sub) DO UPDATE SET center_key = ?2, center_label = ?3, can_art = ?4, admin = ?5, name = ?6, avatar_url = ?7, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE center_key IS NOT ?2 OR can_art IS NOT ?4 OR admin IS NOT ?5 OR name IS NOT ?6 OR updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')",
    )
    .bind(s.sub, c?.key ?? "", c?.label ?? "", can, r.admin ? 1 : 0, (s.name ?? "").slice(0, 60), avatar)
    .run();
}
/** 60 天內打開過 App、而且有某個中心的上架權限才算。 */
export async function artRightOf(db: D1Database, sub: string): Promise<ArtRight | null> {
  const r = await db
    .prepare("SELECT center_key, center_label, admin, name, avatar_url FROM member_art_rights WHERE sub = ? AND can_art = 1 AND center_key <> '' AND updated_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 days')")
    .bind(sub)
    .first<{ center_key: string; center_label: string; admin: number; name: string; avatar_url: string }>()
    .catch(() => null);
  return r ? { centerKey: r.center_key, centerLabel: r.center_label, admin: r.admin === 1, name: r.name, avatarUrl: r.avatar_url } : null;
}

// ---------- 上架提議 ----------

export type Offer = { id: string; batch: string; item_id: string; kind: "schedule" | "edm"; center_key: string; center_label: string; ym: string; event_date: string | null; status: string; member_sub: string; line_user_id: string };
const ymText = (ym: string) => `${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5, 7))} 月`;
const dateText = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
export const offerTitle = (o: Pick<Offer, "kind" | "center_label" | "ym" | "event_date">) => (o.kind === "schedule" ? `${o.center_label} ${ymText(o.ym)}課表` : `${o.center_label} EDM${o.event_date ? `（活動 ${dateText(o.event_date)}）` : ""}`);

/**
 * 中心管理者剛存好的照片：讀圖（最多 6 張、要在 deadline 前讀完，來不及的就不問）→ 像課表／EDM 就記一筆提議。
 * 讀出的文字順便存回儲存櫃（之後排程不用再讀一次）。沒有權限、沒有照片回空陣列。
 */
export async function buildOffers(env: Env, db: D1Database, o: { userId: string; sub: string; itemIds: string[]; deadline: number }): Promise<Offer[]> {
  if (!o.itemIds.length || !env.AI) return [];
  const right = await artRightOf(db, o.sub);
  if (!right) return [];
  const ph = o.itemIds.slice(0, 60).map(() => "?").join(",");
  const { results: items } = await db.prepare(`SELECT id, r2_key, ocr_text, ocr_status, event_date, created_at FROM locker_items WHERE id IN (${ph}) AND kind = 'image' AND r2_key IS NOT NULL LIMIT 6`).bind(...o.itemIds.slice(0, 60)).all<{ id: string; r2_key: string; ocr_text: string | null; ocr_status: string; event_date: string | null; created_at: string }>();
  if (!items.length) return [];
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const read = async (it: (typeof items)[number]): Promise<Offer | null> => {
    let text = it.ocr_text ?? "";
    let date = it.event_date;
    if (it.ocr_status !== "done") {
      const left = o.deadline - Date.now();
      if (left < 1500) return null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const r = await Promise.race([readPoster(env, db, it.r2_key, new Date(it.created_at)).catch(() => null), new Promise<null>((res) => (timer = setTimeout(() => res(null), left)))]);
      clearTimeout(timer);
      if (!r || r.status !== "done") return null;
      text = r.text;
      const poster = r.date && r.text.length >= LOCKER_POSTER_MIN_TEXT;
      date = poster ? r.date : null;
      await db.prepare("UPDATE locker_items SET ocr_text = ?, event_date = ?, ocr_status = 'done' WHERE id = ? AND ocr_status IN ('', 'working')").bind(r.text, date, it.id).run().catch(() => undefined);
    }
    const c = classifyPoster(text, date, new Date(it.created_at));
    if (!c) return null;
    return { id: crypto.randomUUID().replace(/-/g, "").slice(0, 16), batch, item_id: it.id, kind: c.kind, center_key: right.centerKey, center_label: right.centerLabel, ym: c.kind === "schedule" ? c.ym : "", event_date: c.kind === "edm" ? c.date : null, status: "offer", member_sub: o.sub, line_user_id: o.userId };
  };
  const offers = (await Promise.all(items.map((it) => read(it).catch(() => null)))).filter((x): x is Offer => !!x);
  if (offers.length)
    await db.batch(offers.map((f) => db.prepare("INSERT INTO line_offers (id, batch, line_user_id, member_sub, item_id, kind, center_key, center_label, ym, event_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(f.id, f.batch, f.line_user_id, f.member_sub, f.item_id, f.kind, f.center_key, f.center_label, f.ym, f.event_date)));
  return offers;
}

// ---------- 收回紀錄 ----------

type UndoData = { items?: string[]; pubs?: (ScheduleUndo | EdmUndo)[] };
export async function newUndo(db: D1Database, o: { userId: string; sub: string; kind: "save" | "publish"; label: string; data: UndoData }): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await db.prepare("INSERT INTO line_undo (id, line_user_id, member_sub, kind, label, data) VALUES (?, ?, ?, ?, ?, ?)").bind(id, o.userId, o.sub, o.kind, o.label.slice(0, 100), JSON.stringify(o.data)).run();
  return id;
}

/** 一批訊息存好的檔案（照 LINE 訊息編號找）。 */
export async function savedItemsOf(db: D1Database, messageIds: string[]): Promise<{ id: string; kind: string }[]> {
  const out: { id: string; kind: string }[] = [];
  for (const m of messageIds.slice(0, 60)) {
    const { results } = await db.prepare("SELECT id, kind FROM locker_items WHERE src_ref = ?1 OR src_ref LIKE ?2").bind(m, `${m}#%`).all<{ id: string; kind: string }>();
    out.push(...results);
  }
  return out;
}

const UNIT: Record<string, string> = { image: "張照片", video: "支影片", link: "個連結", file: "個檔案" };
export function itemsLabel(items: { kind: string }[]): string {
  const n = new Map<string, number>();
  for (const i of items) n.set(i.kind, (n.get(i.kind) ?? 0) + 1);
  return [...n].map(([k, v]) => `${v} ${UNIT[k] ?? "個檔案"}`).join("、");
}

// ---------- 訊息卡片 ----------

/** 按下後聊天室顯示的文字一律＝按鈕上的字（杜杜龍 2026-12-20「文字必須一致，以按鈕為準」）；display 只留給確認視窗用。 */
type Btn = { label: string; data: string; display: string; primary?: boolean };
/** 一張小卡片：上面幾行說明、下面幾顆按鈕（按鈕會一直留在聊天紀錄裡）。 */
export function cardMessage(alt: string, lines: string[], buttons: Btn[]): LineMessage {
  return {
    type: "flex",
    altText: alt.slice(0, 400),
    contents: {
      type: "bubble",
      size: "kilo",
      body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", contents: lines.map((t, i) => ({ type: "text", text: t.slice(0, 300), wrap: true, size: "sm", color: i ? "#5B7366" : "#123B2A", weight: i ? "regular" : "bold" })) },
      footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: buttons.slice(0, 4).map((b) => ({ type: "button", style: b.primary ? "primary" : "secondary", color: b.primary ? GREEN : undefined, height: "sm", action: { type: "postback", label: b.label.slice(0, 40), data: b.data.slice(0, 300), displayText: b.label.slice(0, 300) } })) },
    },
  };
}

/** 「誰看得到」選項前面的小圖示（LINE 卡片用表情符號）。 */
const LEVEL_EMOJI = LOCKER_LEVEL_EMOJI; // 和 App 共用同一份（contract/locker.ts）
type LevelLabels = Record<LockerLevel, { title: string; sub: string; short: string; icon: string }>;
/** 五種權限的名稱（套用「設定 › 誰看得到的名稱」的自訂名稱，杜杜龍 2026-12-16）。 */
export async function levelLabelsOf(db: D1Database): Promise<LevelLabels> {
  const app = await loadConfig(db).then((c) => c.app).catch(() => null);
  return lockerLevelLabels(app?.lockerLevelTitles);
}
/** 「寰宇白金以上」選項的圖示＝白金獎銜徽章圖（中央給的網址，會員打開 App 時順手記下；還沒有就用 🎖️）。 */
export async function platinumBadgeOf(db: D1Database): Promise<string | null> {
  const r = await db.prepare("SELECT value FROM ui_settings WHERE key = 'locker_platinum_badge'").first<{ value: string }>().catch(() => null);
  const u = r ? (JSON.parse(r.value) as { url?: string }).url : undefined;
  return u && /^https:\/\//.test(u) ? u : null;
}
const txt = (text: string, o: Record<string, unknown> = {}) => ({ type: "text", text: text.slice(0, 300), wrap: true, ...o });
const postBtn = (b: Btn) => ({ type: "button", style: b.primary ? "primary" : "secondary", color: b.primary ? GREEN : undefined, height: "sm", action: { type: "postback", label: b.label.slice(0, 40), data: b.data.slice(0, 300), displayText: b.label.slice(0, 300) } });

/**
 * 存好之後的卡片＝「按鈕卡片」（LINE 的 Flex Message，文字＋按鈕合併成一則，減少回覆則數、不洗版；杜杜龍 2026-12-16 第三版）：
 * - 綠色標題「✅ 已上傳成功」（不寫收回天數）。
 * - 標題下：稱呼（名字去姓＋寶貝）＋一句讚美鼓勵，接著上傳狀態（「✅ 1 張照片已上傳成功」，數量＋類型，不寫檔名；重複、沒存成功、處理中也寫在這裡）。
 * - 中心管理者的照片像課表／EDM 時多「上架」按鈕。
 * - 「你要開放給誰看？」：四個選項強制一列（公開、有連結的人、我的團隊、私密），預設「公開」（杜杜龍 2026-12-21，原本是我的團隊）；按了這一批一起改（a=lv）。
 *   「寰宇白金以上」是寰宇創辦人王儷凱專屬（他不問、固定白金以上），所以不列出。卡片送出後不會變，按了以後以回覆那則為準。
 * - 最下面只有「收回（N天內）」（「打開我的儲存櫃」按鈕已移除；網址另用一則純文字回覆，方便複製轉傳）。
 * 全部都是免費的回覆訊息。
 */
/** 收回按鈕上的「2張照片」「1支影片」；類型混在一起寫「3個檔案」（杜杜龍 2026-12-16）。 */
const UNDO_KIND: Record<string, string> = { image: "張照片", video: "支影片", link: "個連結", file: "個檔案" };
export function undoWhat(kinds: string[] | undefined, count: number): string {
  const set = [...new Set(kinds ?? [])];
  const n = kinds?.length || count;
  return `${n}${set.length === 1 ? (UNDO_KIND[set[0]!] ?? "個檔案") : "個檔案"}`;
}
export const CARD_LEVELS: LockerLevel[] = LOCKER_LEVELS.filter((l) => l !== "platinum" && l !== "custom"); // 「自訂」只有網頁／App 可以設定，LINE 不提供（杜杜龍 2026-12-17）
export function savedCard(o: { undoId: string; count: number; /** 這一批每個檔案的類型（收回按鈕寫「收回2張照片」用）。 */ kinds?: string[]; days: number; offers: Offer[]; greet?: string; status?: string[]; /** 會員自己設定的 LINE 預設權限（沒設定＝不給）。 */ now?: LockerLevel; level?: "ask" | LockerLevel; labels?: LevelLabels; platinumBadge?: string | null }): LineMessage {
  const L = o.labels ?? LOCKER_LEVEL_LABEL;
  const body: Record<string, unknown>[] = [];
  if (o.greet) body.push(txt(o.greet, { size: "md", color: "#123B2A" }));
  for (const t of o.status ?? []) body.push(txt(t, { size: "md", weight: "bold", color: "#123B2A", margin: "sm" }));
  const sep = () => body.length && body.push({ type: "separator", margin: "md" });
  if (o.offers.length) {
    sep();
    body.push(txt(o.offers.length === 1 ? `要上架「${offerTitle(o.offers[0]!)}」嗎？` : `要上架這 ${o.offers.length} 張嗎？`, { size: "md", weight: "bold", color: "#123B2A", margin: "md" }));
    if (o.offers.length > 1) for (const f of o.offers) body.push(txt(`・${offerTitle(f)}`, { size: "sm", color: "#5B7366" }));
    body.push(postBtn(o.offers.length === 1 ? { label: o.offers[0]!.kind === "schedule" ? `上架成 ${Number(o.offers[0]!.ym.slice(5, 7))} 月課表` : "上架成中心 EDM", data: `a=p&o=${o.offers[0]!.id}`, display: "上架", primary: true } : { label: `全部上架（${o.offers.length} 張）`, data: `a=pa&b=${o.offers[0]!.batch}`, display: "全部上架", primary: true }));
  }
  if (o.level === "ask") {
    sep();
    // 會員在儲存櫃設定改過預設（杜杜龍 2026-12-22）：寫出現在是什麼，不改就不用按。
    body.push(txt(o.now ? `現在是「${L[o.now].title}」，要改給誰看？` : "你要開放給誰看？", { size: "md", weight: "bold", color: "#123B2A", margin: "md" }));
    // 四個選項強制同一列（杜杜龍 2026-12-16）：圖示在上、名稱在下，名稱太長就換行。
    // 四個按鈕長得完全一樣（杜杜龍 2026-12-16：不框預設、不打勾）；沒按就維持預設「公開」（LOCKER_LEVEL_DEFAULT，杜杜龍 2026-12-21）。
    const tile = (l: LockerLevel) => {
      const lab = L[l];
      return {
        type: "box",
        layout: "vertical",
        flex: 1,
        spacing: "xs",
        paddingTop: "8px",
        paddingBottom: "8px",
        paddingStart: "2px",
        paddingEnd: "2px",
        cornerRadius: "12px",
        borderWidth: "1px",
        borderColor: "#CFE0D6",
        backgroundColor: "#FFFFFF",
        justifyContent: "center",
        action: { type: "postback", label: lab.short.slice(0, 20), data: `a=lv&l=${l}&id=${o.undoId}`, displayText: `誰看得到：${lab.title}` },
        contents: [txt(LEVEL_EMOJI[l], { size: "lg", align: "center" }), txt(lab.title, { size: "xs", weight: "bold", color: "#123B2A", align: "center" })],
      };
    };
    body.push({ type: "box", layout: "horizontal", spacing: "xs", margin: "sm", contents: CARD_LEVELS.map(tile) });
  } else if (o.level) {
    sep();
    // 創辦人：固定權限（寰宇白金以上），只顯示不問；白金用白金獎銜徽章圖（杜杜龍 2026-12-16）。
    const badge = o.level === "platinum" && o.platinumBadge;
    body.push({ type: "box", layout: "horizontal", spacing: "sm", margin: "md", alignItems: "center", contents: [badge ? { type: "image", url: o.platinumBadge, size: "24px", aspectMode: "fit", aspectRatio: "1:1", flex: 0 } : txt(LEVEL_EMOJI[o.level], { size: "md", flex: 0 }), txt(`開放給：${L[o.level].title}`, { size: "sm", color: "#123B2A", flex: 1 })] });
  }
  const footer = [postBtn({ label: `收回${undoWhat(o.kinds, o.count)}（${o.days}天內）`, data: `a=u&id=${o.undoId}`, display: "收回" })];
  return {
    type: "flex",
    altText: (o.offers.length ? "要上架嗎？" : `已上傳成功${o.status?.[0] ? `：${o.status[0].replace(/^✅\s*/, "")}` : ""}`).slice(0, 400),
    contents: {
      type: "bubble",
      size: "mega",
      header: { type: "box", layout: "vertical", paddingAll: "14px", backgroundColor: GREEN, contents: [txt("✅ 已上傳成功", { size: "md", weight: "bold", color: "#FFFFFF" })] },
      ...(body.length ? { body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", contents: body } } : {}),
      footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: footer },
    },
  };
}

const confirmMessage = (text: string, yes: Btn, no: Btn): LineMessage => ({
  type: "template",
  altText: text.slice(0, 400),
  template: { type: "confirm", text: text.slice(0, 240), actions: [yes, no].map((b) => ({ type: "postback", label: b.label.slice(0, 20), data: b.data, displayText: b.display })) },
});
const textMessage = (text: string): LineMessage => ({ type: "text", text: text.slice(0, 4500) });

// ---------- 選了「誰看得到」的回覆文字 ----------

const KIND_ONE: Record<string, [string, string]> = { image: ["張", "照片"], video: ["支", "影片"], link: ["個", "好連結"], file: ["個", "檔案"] };
/** 「一張照片」「3 支影片」「5 個好東西」（種類混在一起時）。 */
export function whatShared(kinds: string[]): string {
  const set = [...new Set(kinds)];
  const n = kinds.length;
  if (set.length !== 1) return `${n} 個好東西`;
  const [unit, name] = KIND_ONE[set[0]!] ?? ["個", "檔案"];
  return `${n === 1 ? "一" : `${n} `}${unit}${name}`;
}
const pickOne = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!;
/** 公開／有連結的人：可以直接轉貼給朋友，熱情興奮、迫不及待分享的語氣（杜杜龍 2026-12-16）。{X}＝一張照片… */
export const SHARE_FRIEND = [
  "🎉 一定要給你看！我剛收藏了{X}，真的太棒了，迫不及待想馬上分享給你 👇",
  "✨ 好東西就是要和好朋友分享！快點開看看{THIS}，你一定會喜歡 👇",
  "🔥 我忍不住要馬上傳給你！{THIS}超值得一看，快打開 👇",
  "😍 看到{THIS}第一個就想到你！趕快點開，看完一起聊聊 👇",
  "🌟 超級推薦！我剛存下{THIS}，真的太精彩了，快來看 👇",
  "💖 {THIS}太好了，不分享給你我會睡不著！點這裡看 👇",
  "🚀 快快快！{THIS}一定要看，我已經迫不及待想聽你的感想了 👇",
];
/** 我的團隊：轉貼給團隊夥伴（只有團隊的人打得開）。 */
export const SHARE_TEAM = [
  "🙌 團隊夥伴們！我剛存了{X}，超想馬上分享給大家，快點開看看 👇",
  "🔥 夥伴們快來看！{THIS}太有收穫了，迫不及待想跟團隊一起分享 👇",
  "🎉 好消息要和團隊一起分享！快點開{THIS}，看完一起加油 👇",
  "💪 給最棒的團隊夥伴！{THIS}一定要看，我們一起成長 👇",
];
/** 選了誰看得到之後的回覆第一行：公開、有連結、團隊＝可以直接轉貼的分享語氣；私密＝只告訴自己設好了（杜杜龍 2026-12-16）。 */
export function levelShareText(level: LockerLevel, kinds: string[]): string {
  const k = kinds.length ? kinds : ["file"];
  const x = whatShared(k);
  // 「這張照片」「這 3 張照片」（接在「這」後面時不說「一」）。
  const t = `這${x.startsWith("一") ? x.slice(1) : ` ${x}`}`;
  if (level === "private") return `🔒 好的，${t}設成私密了，只有你自己看得到。`;
  if (level === "platinum") return `🎉 ${t}開放給寰宇白金以上的夥伴，快點開看看 👇`;
  return pickOne(level === "team" ? SHARE_TEAM : SHARE_FRIEND).replace("{X}", x).replace("{THIS}", t);
}

// ---------- 按下按鈕 ----------

/** LINE 按鈕按下（postback）：回要回覆的訊息。data 格式 a=動作&…（u 收回、u! 確定收回、p 上架一張、pa 全部上架、x 取消）。 */
/**
 * 每一批存好後問「誰看得到」的快速回覆按鈕（杜杜龍 2026-12-16 五種權限；快速回覆＋按鈕回傳都是免費的回覆訊息）。
 * 掛在回覆的最後一則訊息上；按了以後這一批（undoId 記著的檔案）一起改成那個權限。
 */
export function levelQuickReply(undoId: string): Record<string, unknown> {
  return {
    items: LOCKER_LEVELS.filter((l) => l !== "custom").map((l) => ({
      type: "action",
      action: { type: "postback", label: `${LOCKER_LEVEL_LABEL[l].short}${l === LOCKER_LEVEL_DEFAULT ? "（預設）" : ""}`.slice(0, 20), data: `a=lv&l=${l}&id=${undoId}`, displayText: `誰看得到：${LOCKER_LEVEL_LABEL[l].title}` },
    })),
  };
}
/** 「誰看得到」的說明文字（回覆用）。 */
export const levelLine = (l: LockerLevel): string => `${LOCKER_LEVEL_LABEL[l].title}（${LOCKER_LEVEL_LABEL[l].sub}）`;

/** 這一批檔案的網址（最多 10 個；有會員網址代碼就用 /TW9475831/2026-k7m4x，否則 /f/檔案編號）。 */
export async function levelLinks(env: Env, db: D1Database, origin: string, owner: string, ids: string[], _withToken = false): Promise<string[]> {
  const pick = ids.slice(0, 10);
  if (!pick.length) return [];
  await ensureShareNos(db, owner).catch(() => undefined);
  const [code, rows] = await Promise.all([
    lockerCodeOf(env, owner).catch(() => null),
    db.prepare(`SELECT id, share_code FROM locker_items WHERE owner_sub = ? AND id IN (${pick.map(() => "?").join(",")})`).bind(owner, ...pick).all<{ id: string; share_code: string | null }>().then((r) => r.results),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: string[] = [];
  for (const id of pick) {
    const r = byId.get(id);
    if (!r) continue;
    const base = code && r.share_code ? `${origin}/${code}/${r.share_code}` : `${origin}/f/${id}`;
    out.push(base); // 分享碼 ?t= 已取消（杜杜龍 2026-12-17）：網址一律不帶，看不看得到照「誰看得到」
  }
  return out;
}

export async function handlePostback(env: Env, db: D1Database, origin: string, userId: string, raw: string, /** 稱呼（名字去姓＋寶貝），小編專區卡片的讚美用。 */ hello: () => Promise<string> = async () => ""): Promise<LineMessage[]> {
  const q = new URLSearchParams(raw);
  const a = q.get("a") ?? "";
  const days = await undoDaysOf(db);
  if (a === "x") return [textMessage("好的，沒有變動。")];
  if (a === "ed") return editorPick(db, userId, q, hello);
  if (a === "lv") {
    // 這一批的「誰看得到」（杜杜龍 2026-12-16）：只有傳這批的 LINE 帳號可以設定；收回過的不用設定。
    const rec = await db.prepare("SELECT id, line_user_id, member_sub, data, created_at, undone_at FROM line_undo WHERE id = ? AND kind = 'save'").bind((q.get("id") ?? "").slice(0, 40)).first<{ id: string; line_user_id: string; member_sub: string; data: string; created_at: string; undone_at: string | null }>();
    if (!rec) return [textMessage("找不到這一批檔案，請到儲存櫃裡點檔案設定「誰看得到」。")];
    if (rec.line_user_id !== userId) return [textMessage("只有傳這些檔案的 LINE 帳號可以設定。")];
    if (rec.undone_at) return [textMessage("這一批已經收回了，不用設定。")];
    if (q.get("l") === "custom") return [textMessage("「自訂」只能在網頁或 App 設定，請到儲存櫃裡點檔案設定「誰看得到」。")];
    const level = toLevel(q.get("l"));
    const ids = ((JSON.parse(rec.data || "{}") as UndoData).items ?? []).slice(0, 100);
    const r = ids.length ? await db.prepare(`UPDATE locker_items SET level = ?, level_pending = 0 WHERE owner_sub = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(level, rec.member_sub, ...ids).run() : null;
    const n = r?.meta?.changes ?? 0;
    if (!n) return [textMessage("這一批檔案已經被刪除了。")];
    const { results: kinds } = await db.prepare(`SELECT kind FROM locker_items WHERE owner_sub = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(rec.member_sub, ...ids).all<{ kind: string }>();
    if (level === "private") return [textMessage(levelShareText(level, kinds.map((k) => k.kind)))];
    // 回覆時一起附上連結（杜杜龍 2026-12-16「應該要把該連結也一起回覆給我」）：「有連結的人」與「公開」附分享碼（訪客也能開），其他附一般網址（要有權限才看得到）。
    const urls = await levelLinks(env, db, origin, rec.member_sub, ids, level === "link" || level === "public");
    return [textMessage([levelShareText(level, kinds.map((k) => k.kind)), ...urls].join("\n"))];
  }
  if (a === "u" || a === "u!") {
    const rec = await db.prepare("SELECT id, line_user_id, member_sub, kind, label, data, created_at, undone_at FROM line_undo WHERE id = ?").bind((q.get("id") ?? "").slice(0, 40)).first<{ id: string; line_user_id: string; member_sub: string; kind: string; label: string; data: string; created_at: string; undone_at: string | null }>();
    if (!rec) return [textMessage("找不到這筆紀錄，可能已經超過保存期限。")];
    if (rec.line_user_id !== userId) return [textMessage("只有傳這些檔案的 LINE 帳號可以收回。")];
    if (rec.undone_at) return [textMessage(`「${rec.label}」已經收回過了。`)];
    if (Date.now() - Date.parse(rec.created_at) > days * DAY) return [textMessage(`已經超過 ${days} 天，不能從 LINE 收回了。${rec.kind === "save" ? `請到${"儲存櫃"}裡刪除。` : "請到中心頁管理課表或 EDM。"}\n${origin}/learning?tab=locker&openExternalBrowser=1`)];
    if (a === "u") return [confirmMessage(rec.kind === "save" ? `確定收回「${rec.label}」？` : `確定收回上架「${rec.label}」？`, { label: "確定收回", data: `a=u!&id=${rec.id}`, display: "確定收回" }, { label: "取消", data: "a=x", display: "取消" })];
    // 先搶下（同一顆按鈕連按兩次只做一次）
    const took = await db.prepare("UPDATE line_undo SET undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND undone_at IS NULL").bind(rec.id).run();
    if (!took.meta?.changes) return [textMessage(`「${rec.label}」已經收回過了。`)];
    const data = JSON.parse(rec.data || "{}") as UndoData;
    if (rec.kind === "save") {
      const ids = (data.items ?? []).slice(0, 100);
      const rows = ids.length ? (await db.prepare(`SELECT id, r2_key, thumb_key FROM locker_items WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<{ id: string; r2_key: string | null; thumb_key: string | null }>()).results : [];
      await deleteItems(env, db, rows);
      const pubbed = ids.length ? await db.prepare(`SELECT COUNT(*) AS n FROM line_offers WHERE status = 'done' AND item_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).first<{ n: number }>() : null;
      if (ids.length) await db.prepare(`UPDATE line_offers SET status = 'no' WHERE status = 'offer' AND item_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).run();
      const gone = ids.length - rows.length;
      return [textMessage([`↩️ 已收回「${rec.label}」，已經從儲存櫃刪除。`, gone > 0 ? `（其中 ${gone} 個之前已經刪除了）` : "", pubbed?.n ? "已經上架的課表／EDM 沒有一起收回；要收回請按上架訊息下面的「收回」。" : ""].filter(Boolean).join("\n"))];
    }
    const lines: string[] = [];
    for (const p of data.pubs ?? []) {
      const ok = p.kind === "schedule" ? await undoSchedule(env, db, p, rec.member_sub).catch(() => false) : await undoEdm(env, db, p, rec.member_sub).catch(() => false);
      const what = p.kind === "schedule" ? `${p.centerLabel} ${ymText(p.ym)}課表` : `${p.centerLabel} EDM`;
      lines.push(ok ? `↩️ 已收回：${what}${p.kind === "schedule" && p.oldKey ? "（換回原本的課表）" : ""}` : `⚠️ ${what}沒有收回：${p.kind === "schedule" ? "這個月的課表之後又被換過了" : "這張 EDM 已經綁定課程"}，請到中心頁處理。`);
    }
    await db.batch([db.prepare("UPDATE line_offers SET status = 'offer', undo_id = NULL WHERE undo_id = ?").bind(rec.id), db.prepare("UPDATE line_undo SET purged = 1 WHERE id = ?").bind(rec.id)]);
    return [textMessage(lines.join("\n") || "已收回。")];
  }
  if (a === "p" || a === "pa") {
    const { results: offers } = a === "p" ? await db.prepare("SELECT * FROM line_offers WHERE id = ?").bind((q.get("o") ?? "").slice(0, 40)).all<Offer>() : await db.prepare("SELECT * FROM line_offers WHERE batch = ? ORDER BY rowid").bind((q.get("b") ?? "").slice(0, 40)).all<Offer>();
    if (!offers.length) return [textMessage("找不到這筆上架資料，可能已經超過保存期限。")];
    if (offers[0]!.line_user_id !== userId) return [textMessage("只有傳這張照片的 LINE 帳號可以上架。")];
    if (Date.now() - Date.parse((offers[0] as Offer & { created_at: string }).created_at) > days * DAY) return [textMessage(`已經超過 ${days} 天，請到儲存櫃點照片選「上架成課表」或「放到中心 EDM」。`)];
    const todo = offers.filter((f) => f.status === "offer");
    if (!todo.length) return [textMessage(offers.some((f) => f.status === "done") ? "已經上架過了。" : "這張照片已經收回，不能上架。")];
    const right = await artRightOf(db, todo[0]!.member_sub);
    if (!right || (!right.admin && right.centerKey !== todo[0]!.center_key)) return [textMessage(`目前沒有「${todo[0]!.center_label}」的上架權限（要先打開一次行動大學 App 更新權限）。`)];
    return publishOffers(env, db, origin, userId, todo, right, days, editorPraise(await hello().catch(() => "")));
  }
  return [textMessage("這個按鈕已經不能用了。")];
}

async function publishOffers(env: Env, db: D1Database, origin: string, userId: string, offers: Offer[], right: ArtRight, days: number, greet = "", extraLines: string[] = []): Promise<LineMessage[]> {
  const by = { sub: offers[0]!.member_sub, name: right.name || "管理者" };
  const pubs: (ScheduleUndo | EdmUndo)[] = [];
  const done: string[] = [];
  const bad: string[] = [];
  for (const f of offers) {
    // 先搶下這一筆（連按兩次只上架一次）
    const took = await db.prepare("UPDATE line_offers SET status = 'work' WHERE id = ? AND status = 'offer'").bind(f.id).run();
    if (!took.meta?.changes) continue;
    try {
      const it = await db.prepare("SELECT r2_key, mime, width, height, ocr_text, event_date FROM locker_items WHERE id = ?").bind(f.item_id).first<{ r2_key: string | null; mime: string; width: number; height: number; ocr_text: string | null; event_date: string | null }>();
      if (!it?.r2_key) throw Error("照片已經從儲存櫃刪除");
      const center = { key: f.center_key, label: f.center_label };
      let u: ScheduleUndo | EdmUndo;
      if (f.kind === "schedule") {
        const obj = await env.MEDIA?.get(it.r2_key);
        if (!obj) throw Error("找不到照片檔案");
        u = await publishSchedule(env, db, { center, ym: f.ym, data: new Uint8Array(await new Response(obj.body).arrayBuffer()), by, keepOld: true });
      } else u = await publishEdm(env, db, { center, r2: it.r2_key, mime: it.mime, width: it.width, height: it.height, ocrText: it.ocr_text, eventDate: it.event_date ?? f.event_date, by, avatarUrl: right.avatarUrl || null });
      pubs.push(u);
      done.push(f.id);
    } catch (e) {
      await db.prepare("UPDATE line_offers SET status = 'offer' WHERE id = ?").bind(f.id).run();
      bad.push(`⚠️ ${offerTitle(f)}沒有上架：${e instanceof Error ? e.message : "發生錯誤"}`);
    }
  }
  if (!pubs.length) return [textMessage(bad.join("\n") || "已經上架過了。")];
  const label = pubs.length === 1 ? offerTitle(offers.find((f) => f.id === done[0])!) : `${pubs.length} 張課表／EDM`;
  const undoId = await newUndo(db, { userId, sub: offers[0]!.member_sub, kind: "publish", label, data: { pubs } });
  await db.prepare(`UPDATE line_offers SET status = 'done', undo_id = ? WHERE id IN (${done.map(() => "?").join(",")})`).bind(undoId, ...done).run();
  // 中心網址用短網址（例：https://learn.hglobal1985.com/122，杜杜龍 2026-12-16）；沒設短網址才用舊的。
  const short = await db.prepare("SELECT slug FROM short_links WHERE kind = 'center' AND value = ?").bind(offers[0]!.center_label).first<{ slug: string }>().catch(() => null);
  const link = short?.slug ? `${origin}/${short.slug}` : `${origin}/courses?center=${encodeURIComponent(offers[0]!.center_label)}`;
  // 上架成功＝純文字只放中心頁網址（方便轉傳）＋按鈕卡片（讚美、上架了什麼、收回上架；杜杜龍 2026-12-16）。
  const lines = [...offers.filter((f) => done.includes(f.id)).map((f) => `✅ ${offerTitle(f)}`), ...bad, ...extraLines];
  const title = replyText(await loadReplies(db), "edPubTitle", { 中心: offers[0]!.center_label });
  // 文字和 App 中心頁「邀請」的分享鈕同一個格式（杜杜龍 2026-12-20：設定 › 分享預設值改了，這裡自動跟著變）。
  const msg = centerShareMessage((await loadConfig(db)).share, link, await centerDisplayName(db, offers[0]!.center_label));
  return [textMessage(msg), pubCard({ undoId, days, greet, lines, title })];
}

/** 上架成功的按鈕卡片：綠色標題「✅ 已上架」、讚美、上架了什麼，最下面「收回上架（N天內）」。 */
export function pubCard(o: { undoId: string; days: number; greet?: string; lines: string[]; /** 綠色標題（設定 › LINE 自動回覆，預設「✅ 已上架 | 中心」）。 */ title?: string }): LineMessage {
  const body: Record<string, unknown>[] = [];
  if (o.greet) body.push(txt(o.greet, { size: "md", color: "#123B2A" }));
  for (const t of o.lines) body.push(txt(t, { size: "md", weight: "bold", color: "#123B2A", margin: "sm" }));
  return {
    type: "flex",
    altText: `已上架${o.lines[0] ? `：${o.lines[0].replace(/^✅\s*/, "")}` : ""}`.slice(0, 400),
    contents: {
      type: "bubble",
      size: "mega",
      header: { type: "box", layout: "vertical", paddingAll: "14px", backgroundColor: GREEN, contents: [txt(o.title || "✅ 已上架", { size: "md", weight: "bold", color: "#FFFFFF", wrap: true })] },
      ...(body.length ? { body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", contents: body } } : {}),
      footer: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: [postBtn({ label: `收回上架（${o.days}天內）`, data: `a=u&id=${o.undoId}`, display: "收回上架" })] },
    },
  };
}

// ---------- 小編專區（LINE 下方選單第三格，杜杜龍 2026-12-16） ----------

/** 「小編專區」這幾個字（下方選單按了會送出）。 */
export const isEditorWord = (t: string) => /^\s*小\s*編\s*專\s*區\s*$/.test(t);
/** 按了「EDM」或選了課表月份後，多久內傳的照片算數（分鐘）。 */
export const EDITOR_MODE_MIN = 30;
/** 課表可以選的三個月：上個月、本月、下個月（台灣時間），例 ["2026-11","2026-12","2027-01"]。 */
export function editorMonths(now = new Date()): string[] {
  const tw = new Date(now.getTime() + 8 * 3600_000);
  const base = tw.getUTCFullYear() * 12 + tw.getUTCMonth();
  return [base - 1, base, base + 1].map((n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`);
}
/** 一排一樣大的按鈕格子（圖示在上、名稱在下），和「你要開放給誰看？」同一個樣子。 */
const tileRow = (tiles: { emoji: string; title: string; data: string; display: string }[]) => ({
  type: "box",
  layout: "horizontal",
  spacing: "sm",
  margin: "sm",
  contents: tiles.map((t) => ({
    type: "box",
    layout: "vertical",
    flex: 1,
    spacing: "xs",
    paddingTop: "10px",
    paddingBottom: "10px",
    cornerRadius: "12px",
    borderWidth: "1px",
    borderColor: "#CFE0D6",
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    action: { type: "postback", label: t.title.slice(0, 20), data: t.data.slice(0, 300), displayText: t.display.slice(0, 300) },
    contents: [txt(t.emoji, { size: "xl", align: "center" }), txt(t.title, { size: "md", weight: "bold", color: "#123B2A", align: "center" })],
  })),
});
/** 小編專區的按鈕卡片：綠色標題、讚美、一個問題、一排按鈕。 */
function askCard(title: string, greet: string, question: string, tiles: Parameters<typeof tileRow>[0]): LineMessage {
  const body: Record<string, unknown>[] = [];
  if (greet) body.push(txt(greet, { size: "md", color: "#123B2A" }));
  body.push(txt(question, { size: "md", weight: "bold", color: "#123B2A", margin: greet ? "md" : "none" }));
  body.push(tileRow(tiles));
  return {
    type: "flex",
    altText: question.slice(0, 400),
    contents: { type: "bubble", size: "mega", header: { type: "box", layout: "vertical", paddingAll: "14px", backgroundColor: GREEN, contents: [txt(title, { size: "md", weight: "bold", color: "#FFFFFF" })] }, body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", contents: body } },
  };
}
/** 「🏓 活動EDM」→ 圖示＋名稱（第一個空格切開；設定 › LINE 自動回覆可改）。 */
export const splitBtn = (s: string) => {
  const t = s.trim();
  const i = t.search(/\s/);
  return i > 0 ? { emoji: t.slice(0, i), title: t.slice(i).trim() } : { emoji: "", title: t };
};
const NO_EDITOR = "你目前沒有中心或團隊管理員身分，無法使用小編專區。";
const memberOfLine = (db: D1Database, userId: string) => db.prepare("SELECT member_sub FROM line_binds WHERE line_user_id = ?").bind(userId).first<{ member_sub: string }>().then((r) => r?.member_sub ?? null);

/** 按了下方選單「小編專區」：沒有管理員身分就說不能用；有的話問要上傳 EDM 還是課表。 */
export async function editorStart(db: D1Database, sub: string, hello: string): Promise<LineMessage[]> {
  const right = await artRightOf(db, sub);
  if (!right) return [textMessage(NO_EDITOR)];
  const r = await loadReplies(db);
  const edm = splitBtn(r.edEdmBtn);
  const sch = splitBtn(r.edSchBtn);
  return [askCard(replyText(r, "edStartTitle", { 中心: right.centerLabel }), editorPraise(hello), `要上傳「${right.centerLabel}」的？`, [
    { ...edm, data: "a=ed&k=edm", display: `小編專區：${edm.title}` },
    { ...sch, data: "a=ed&k=sch", display: `小編專區：${sch.title}` },
  ])];
}

/** 小編專區的按鈕：課表先問月份；選好了（EDM 或課表月份）就記下來，等他傳照片。 */
async function editorPick(db: D1Database, userId: string, q: URLSearchParams, hello: () => Promise<string>): Promise<LineMessage[]> {
  const sub = await memberOfLine(db, userId);
  const right = sub ? await artRightOf(db, sub) : null;
  if (!sub || !right) return [textMessage(NO_EDITOR)];
  const kind = q.get("k") === "edm" ? "edm" : "schedule";
  const months = editorMonths();
  const ym = q.get("ym") ?? "";
  const r = await loadReplies(db);
  const edm = splitBtn(r.edEdmBtn);
  const sch = splitBtn(r.edSchBtn);
  if (kind === "schedule" && !months.includes(ym)) {
    const greet = editorPraise(await hello().catch(() => ""));
    return [askCard(replyText(r, "edMonthTitle", { 中心: right.centerLabel }), greet, "要覆蓋哪一個月？", months.map((m) => ({ emoji: sch.emoji, title: `${Number(m.slice(5))}月`, data: `a=ed&k=sch&ym=${m}`, display: `${Number(m.slice(5))}月${sch.title}` })))];
  }
  await db
    .prepare("INSERT INTO line_editor_mode (line_user_id, member_sub, kind, ym, center_key, center_label) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(line_user_id) DO UPDATE SET member_sub = ?2, kind = ?3, ym = ?4, center_key = ?5, center_label = ?6, created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
    .bind(userId, sub, kind, kind === "schedule" ? ym : "", right.centerKey, right.centerLabel)
    .run();
  return [textMessage(kind === "edm" ? `📸 好的！請傳${edm.title}照片給我` : `📸 好的！請傳 ${Number(ym.slice(5))} 月${sch.title}照片給我`)];
}

export type EditorMode = { kind: "edm" | "schedule"; ym: string; center_key: string; center_label: string; member_sub: string };
/** 這個 LINE 帳號現在是不是在「小編專區」等照片（按了之後 30 分鐘內）。 */
export function editorModeOf(db: D1Database, userId: string): Promise<EditorMode | null> {
  return db
    .prepare(`SELECT kind, ym, center_key, center_label, member_sub FROM line_editor_mode WHERE line_user_id = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${EDITOR_MODE_MIN} minutes')`)
    .bind(userId)
    .first<EditorMode>()
    .catch(() => null);
}

/**
 * 小編專區等照片時傳來的這一批：照片直接上架到他的中心（EDM 全部上架、最多 10 張；課表只用第一張，覆蓋選好的月份），
 * 上架完就結束小編專區。這一批沒有照片回 null（照一般儲存櫃回覆，小編專區繼續等）。
 */
export async function editorPublish(env: Env, db: D1Database, origin: string, o: { userId: string; mode: EditorMode; items: { id: string; kind: string }[]; greet: string }): Promise<LineMessage[] | null> {
  const imgs = o.items.filter((i) => i.kind === "image");
  if (!imgs.length) return null;
  await db.prepare("DELETE FROM line_editor_mode WHERE line_user_id = ?").bind(o.userId).run();
  const right = await artRightOf(db, o.mode.member_sub);
  if (!right || (!right.admin && right.centerKey !== o.mode.center_key)) return [textMessage(NO_EDITOR)];
  const pick = o.mode.kind === "schedule" ? imgs.slice(0, 1) : imgs.slice(0, 10);
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const dates = new Map((await db.prepare(`SELECT id, event_date FROM locker_items WHERE id IN (${pick.map(() => "?").join(",")})`).bind(...pick.map((i) => i.id)).all<{ id: string; event_date: string | null }>()).results.map((r) => [r.id, r.event_date]));
  const offers: Offer[] = pick.map((i) => ({ id: crypto.randomUUID().replace(/-/g, "").slice(0, 16), batch, item_id: i.id, kind: o.mode.kind, center_key: o.mode.center_key, center_label: o.mode.center_label, ym: o.mode.kind === "schedule" ? o.mode.ym : "", event_date: o.mode.kind === "edm" ? (dates.get(i.id) ?? null) : null, status: "offer", member_sub: o.mode.member_sub, line_user_id: o.userId }));
  await db.batch(offers.map((f) => db.prepare("INSERT INTO line_offers (id, batch, line_user_id, member_sub, item_id, kind, center_key, center_label, ym, event_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(f.id, f.batch, f.line_user_id, f.member_sub, f.item_id, f.kind, f.center_key, f.center_label, f.ym, f.event_date)));
  const rest = o.items.length - pick.length;
  return publishOffers(env, db, origin, o.userId, offers.map((f) => ({ ...f, created_at: new Date().toISOString() })) as Offer[], right, await undoDaysOf(db), o.greet, rest > 0 ? [`另外 ${rest} 個檔案存進儲存櫃`] : []);
}

// ---------- 例行清理 ----------

/**
 * 收回期限過了：被換掉的舊課表圖檔（上架時先留著，為了可以收回）刪掉；一年以上的紀錄刪掉。每 10 分鐘的排程呼叫，每次少量。
 */
export async function cleanLineActions(env: Env, db: D1Database): Promise<void> {
  const days = await undoDaysOf(db);
  const { results } = await db.prepare("SELECT id, data FROM line_undo WHERE kind = 'publish' AND purged = 0 AND undone_at IS NULL AND created_at < ? LIMIT 50").bind(new Date(Date.now() - (days + 1) * DAY).toISOString()).all<{ id: string; data: string }>();
  for (const r of results) {
    const pubs = (JSON.parse(r.data || "{}") as UndoData).pubs ?? [];
    for (const p of pubs) {
      if (p.kind !== "schedule" || !p.oldKey) continue;
      const used = await db.prepare("SELECT 1 AS x FROM center_schedules WHERE image_key = ? LIMIT 1").bind(p.oldKey).first();
      if (!used) await dropImage(env, p.oldKey);
    }
    await db.prepare("UPDATE line_undo SET purged = 1 WHERE id = ?").bind(r.id).run();
  }
  await db.batch([db.prepare("DELETE FROM line_undo WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-400 days')"), db.prepare("DELETE FROM line_offers WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-400 days')")]);
}
