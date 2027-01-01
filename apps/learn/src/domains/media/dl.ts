/**
 * 下載：先檢查權限，再給一次性的連結（約兩分鐘、只能用一次），轉傳給別人打不開。
 * 直接在畫面裡看或播（play）的連結三小時內可以重複讀，因為播放器、PDF 是一段一段拿的；不算下載次數。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { fail, newId, randomText } from "../../kernel/http.ts";
import { type DownloadGate, extOfName, iso, isHq } from "../../shared.ts";
import type { Attach, Catalog, Lesson } from "../catalog/types.ts";
import { checkBadges } from "../achieve/uses.ts";
import { countUp } from "../depot/count.ts";
import { sendFile } from "./range.ts";

export type Openable = { id: string; key: string; name: string; size: number; type: string; course?: string };
export type OpenedFile = { url: string; name: string; type: string; size: number };

/**
 * 已經確認過權限的檔案 → 網址。沒有登入的人也可以拿（開放給訪客看的課、管理員開放訪客下載的），
 * 沒有會員可以記名，一天幾次也就不算；同一個網路按太快的由網站入口擋。
 */
export async function openFile(c: Ctx, f: Openable, play: boolean): Promise<OpenedFile> {
  const me = c.viewer?.id ?? "";
  const id = (play ? "pl-" : "") + randomText(32);
  const rules = await c.settings("downloads");
  if (!play && me && !isHq(c.viewer) && (rules.dailyCount || rules.dailyMb)) {
    const use = await row<{ n: number; bytes: number }>(c.db, "SELECT COUNT(*) n, COALESCE(SUM(size), 0) bytes FROM downloads WHERE member_id = ? AND at > ?", me, iso(c.ms - 86_400_000));
    if (rules.dailyCount && (use?.n ?? 0) >= rules.dailyCount) return fail(429, "download_limit", "你今天下載的次數已達上限，請明天再試");
    if (rules.dailyMb && (use?.bytes ?? 0) + f.size > rules.dailyMb * 1024 * 1024) return fail(429, "download_limit", "你今天下載的流量已達上限，請明天再試");
  }
  await run(
    c.db,
    "INSERT INTO download_tickets (id, file_id, course_id, member_id, r2, name, size, type, until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, f.id, f.course ?? "", me, f.key, f.name, f.size, f.type, iso(c.ms + (play ? 3 * 3600 : rules.ticketSec) * 1000),
  );
  return { url: `/api/v2/media/dl?t=${id}`, name: f.name, type: f.type, size: f.size };
}

type Ticket = { id: string; file_id: string; course_id: string; member_id: string; r2: string; name: string; size: number; type: string; until: string; used_at: string | null; used_ip: string };
const sorry = (msg: string, status = 410): Response => new Response(`${msg}\n請回到行動大學重新按「下載」。`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export async function download(c: Ctx): Promise<Response> {
  const id = c.q("t") ?? "";
  const t = id.length >= 16 ? await row<Ticket>(c.db, "SELECT * FROM download_tickets WHERE id = ?", id) : null;
  if (!t) return sorry("下載連結無效或已失效。");
  const play = id.startsWith("pl-");
  const head = c.req.method === "HEAD";
  let first = false;
  if (play) {
    if (t.until < c.now) return sorry("播放連結已逾時。");
  } else if (t.used_at) {
    // 手機斷線續傳：同一個網路、半小時內、而且是接著下載才放行。
    const resume = !!c.req.headers.get("range") && t.used_ip === c.ip && c.ms - Date.parse(t.used_at) < 30 * 60_000;
    if (!resume) return sorry("下載連結已經使用過，無法再次開啟。");
  } else {
    if (t.until < c.now) return sorry("下載連結已逾時。");
    // 只問檔案資訊（HEAD）不算用掉。
    if (!head && !(await run(c.db, "UPDATE download_tickets SET used_at = ?, used_ip = ? WHERE id = ? AND used_at IS NULL", c.now, c.ip, id))) return sorry("下載連結已經使用過，無法再次開啟。");
    first = !head;
  }
  const res = await sendFile(c, t.r2, { "content-disposition": `${play ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(t.name)}`, "cache-control": play ? "private, max-age=10800" : "no-store" }, t.type);
  if (!res) return sorry("檔案已經不存在。", 404);
  if (first && res.ok) c.after(countUp(c.db, t.file_id, "downloads"), "下載次數");
  if (first && res.ok) c.after(run(c.db, "INSERT INTO downloads (id, file_id, course_id, member_id, name, size, at) VALUES (?, ?, ?, ?, ?, ?, ?)", newId("dl"), t.file_id, t.course_id, t.member_id, t.name, t.size, c.now).then(() => (t.member_id ? checkBadges(c, t.member_id) : undefined)), "記下載");
  return res;
}

/** 檔案編號 → 哪一筆教材的哪個檔案（同一份目錄只整理一次）。 */
const maps = new WeakMap<Catalog, Map<string, { lesson: Lesson; file: Attach }>>();
export function fileOf(cat: Catalog, id: string): { lesson: Lesson; file: Attach } | null {
  let m = maps.get(cat);
  if (!m) {
    m = new Map();
    for (const lesson of cat.lessons.values()) for (const file of lesson.files) m.set(file.id, { lesson, file });
    maps.set(cat, m);
  }
  return m.get(id) ?? null;
}
/** 不能下載：沒登入 401，其他 403；原因給畫面說明（App 平常按之前就知道了，這裡擋的是直接叫網址的）。 */
export function mustSave(gate: DownloadGate): void {
  if (!gate.open) fail(gate.why === "login" ? 401 : gate.why === "busy" ? 503 : 403, "no_download", [gate.title, gate.note].filter(Boolean).join("。"), { gate });
}
/** 不能在網站上打開（這門課或這個檔案另外設了預覽資格）。 */
export function mustLook(gate: DownloadGate): void {
  if (!gate.open) fail(gate.why === "login" ? 401 : gate.why === "busy" ? 503 : 403, "no_look", [gate.title, gate.note].filter(Boolean).join("。"), { gate });
}
/** POST /lessons/:id/save：放在附件的聲音檔、影片檔，下載原始檔（杜杜龍 2027-01-01）。YouTube 這種是打開它的網站，Mux 沒有整支的檔案，都不在這裡。 */
export async function saveLesson(c: Ctx): Promise<OpenedFile> {
  const l = (await c.catalog()).lessons.get(c.params.id!);
  const key = l?.asFile && l.media?.id.startsWith("r2:") ? l.media.id.slice(3) : null;
  if (!l || !key) return fail(404, "not_found", "這支影片沒有原始檔可以下載");
  const g = await c.gate();
  const gate = g.lesson(l, true);
  if (!gate.open) return fail(gate.why === "login" ? 401 : 403, "locked", gate.text || "你目前沒有打開這個檔案的權限", { gate });
  mustSave(g.own(l, false));
  const head = (await c.env.MEDIA.head(key)) ?? fail(404, "not_found", "檔案已經不存在");
  const ext = extOfName(key);
  return openFile(c, { id: l.id, key, name: `${l.title}${ext && extOfName(l.title) !== ext ? `.${ext}` : ""}`, size: head.size, type: head.httpMetadata?.contentType ?? "application/octet-stream", course: l.course.id }, false);
}
/** 教材的檔案（本身或另外附的）。先看這筆教材打不打得開，再看這個檔案的資格：在畫面裡看（play）和下載分開設。 */
export async function openAttachment(c: Ctx): Promise<OpenedFile> {
  const hit = fileOf(await c.catalog(), c.params.id!);
  if (!hit?.file.key) return fail(404, "not_found", "找不到這個檔案");
  const { lesson, file } = hit;
  const g = await c.gate();
  const gate = g.lesson(lesson, true);
  if (!gate.open) return fail(gate.why === "login" ? 401 : 403, "locked", gate.text || "你目前沒有打開這個檔案的權限", { gate });
  const { play } = await c.body<{ play?: boolean }>();
  if (play === true) mustLook(g.look(lesson.course, file));
  else mustSave(g.download(lesson.course, false, file));
  if (play === true) c.after(countUp(c.db, file.id, "views"), "看過次數");
  return openFile(c, { id: file.id, key: file.key!, name: file.name, size: file.size, type: file.contentType, course: lesson.course.id }, play === true);
}
