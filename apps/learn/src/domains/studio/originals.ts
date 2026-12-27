/**
 * 把 Google 雲端的原始檔案存一份進行動大學（每一張卡自己選，預設維持連結；杜杜龍 2026-12-27）。
 * 發布以後在背景一個一個搬，搬好就在同一筆教材上把連結換成檔案：標題、順序、讚、留言都不變，原本的網址記在 url。
 * 搬不動的（沒開放、不給下載、影片、太大）維持連結，寫明原因；每一個最多試三次。
 */
import { type FileDoc, type OriginalsGuess, type OriginalsState, type StudioDoc, extOfMime, fileMonthUsd, googleExport, googleFile, kindOfDrive, kindOfFile, nameWithoutExt } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, run, st } from "../../kernel/db.ts";
import { HttpError, fail } from "../../kernel/http.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { type Blob, adopt, pour, tempKey } from "../files/blobs.ts";
import { asSystem, SYSTEM } from "../imports/system.ts";
import { dropFiles } from "../media/store.ts";
import { loadCourse } from "./load.ts";
import { publish } from "./publish.ts";
import { openCourse } from "./view.ts";

export type MoveJob = { course: string };
const TRIES = 3;
/** 一輪最多搬幾個、幾個存一次。 */
const [ROUND, BATCH] = [30, 10];
const GB = 1024 ** 3;
/** Google 自己的簡報、文件，一份最大就是 100 MB：先用這個估最多要多少錢。 */
const NATIVE_MAX = 100 * 1024 ** 2;
const API = "https://www.googleapis.com/drive/v3/files/";
const SHUT = "看不到這個檔案，請擁有者把共用設成「知道連結的任何人可檢視」";
const NATIVE = { document: ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], presentation: ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"], spreadsheets: ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] } as const;
type Native = keyof typeof NATIVE;

const filesOf = (d: StudioDoc): FileDoc[] => Object.values(d.lessons).flatMap((l) => l.files);
/** 還是連結、可以搬的（Google 雲端的檔案、簡報、文件、試算表；表單和影片網站不算）。 */
export const movable = (d: StudioDoc): FileDoc[] => filesOf(d).filter((f) => f.kind === "link" && googleFile(f.url));
/** 預覽版：背景工作是正式版在做，正式版還不認得這一種。先記著（一個月後），這一版上線時把時間改成馬上就會開始。 */
const early = (b: Base): boolean => b.env.PREVIEW === "1";
export const moveSoon = (b: Base, course: string): Promise<void> => enqueue(b, { kind: "studio.originals", key: `originals:${course}`, payload: { course }, ...(early(b) ? { delay: 30 * 86_400 } : {}) });

/** 不用再試的：直接說原因。 */
class Never extends Error {}
type About = { id: string; name: string; mime: string; bytes: number | null; native: Native | null };
/** 先問 Google 這是什麼、多大、給不給下載。 */
async function aboutOf(b: Base, url: string): Promise<About> {
  const g = googleFile(url)!;
  const key = b.env.GOOGLE_DRIVE_API_KEY?.trim();
  if (!key) {
    if (g.kind === "file") throw new Never("還沒有設定 Google 雲端硬碟的金鑰");
    return { id: g.id, name: "", mime: "", bytes: null, native: g.kind };
  }
  const r = await net.fetch(`${API}${g.id}?fields=name,mimeType,size,capabilities(canDownload)&supportsAllDrives=true&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    if (r.status === 404 || r.status === 400 || (r.status === 403 && !/rate|quota/i.test(text))) throw new Never(SHUT);
    throw new Error(`Google 雲端硬碟暫時沒有回應（${r.status}）`);
  }
  const m = (await r.json()) as { name?: string; mimeType?: string; size?: string; capabilities?: { canDownload?: boolean } };
  const mime = m.mimeType ?? "";
  if (m.capabilities?.canDownload === false) throw new Never("擁有者設定成不能下載");
  const app = /^application\/vnd\.google-apps\.(\w+)$/.exec(mime)?.[1];
  const native = app === "document" || app === "presentation" ? app : app === "spreadsheet" ? "spreadsheets" : null;
  if (app && !native) throw new Never("這一種沒有檔案可以搬");
  if (kindOfDrive(m.name ?? "", mime) === "video") throw new Never("影片檔很大，不搬進來，維持連結");
  return { id: g.id, name: m.name ?? "", mime, bytes: native ? null : Number(m.size) || 0, native };
}
async function download(b: Base, a: About): Promise<Response> {
  const key = encodeURIComponent(b.env.GOOGLE_DRIVE_API_KEY?.trim() ?? "");
  const ask = (url: string) => net.fetch(url, { signal: AbortSignal.timeout(180_000) });
  // 沒開放的時候 Google 會給一頁登入畫面，不是檔案。
  const good = (r: Response) => r.ok && !!r.body && !/^text\/html/i.test(r.headers.get("content-type") ?? "");
  const urls = a.native
    ? [googleExport(`https://docs.google.com/${a.native}/d/${a.id}/edit`, "office")!, ...(key ? [`${API}${a.id}/export?mimeType=${encodeURIComponent(NATIVE[a.native][1])}&key=${key}`] : [])]
    : [`${API}${a.id}?alt=media&supportsAllDrives=true&key=${key}`];
  let last: Response | null = null;
  for (const u of urls) {
    last = await ask(u);
    if (good(last)) return last;
    await last.body?.cancel().catch(() => undefined);
  }
  if (last!.ok || [401, 403, 404].includes(last!.status)) throw new Never("Google 不給下載，可能是擁有者沒有開放");
  throw new Error(`Google 暫時不給下載（${last!.status}）`);
}
type Got = { blob: Blob; name: string; type: string; mime: string };
async function bring(b: Base, f: FileDoc, max: number): Promise<Got> {
  const a = await aboutOf(b, f.url!);
  if ((a.bytes ?? 0) > max) throw new Never(`檔案超過單檔上限 ${Math.round(max / 1024 ** 2)} MB`);
  const ext = a.native ? NATIVE[a.native][0] : (/\.([a-z0-9]{2,5})$/i.exec(a.name)?.[1]?.toLowerCase() ?? extOfMime(a.mime));
  const base = nameWithoutExt(f.name) || nameWithoutExt(a.name) || "檔案";
  const name = ext ? `${base}.${ext}` : base;
  const { kind, mime } = kindOfFile(name, a.native ? NATIVE[a.native][1] : a.mime);
  const res = await download(b, a);
  const key = tempKey(ext);
  await pour(b, key, res.body as ReadableStream<Uint8Array>, mime, max);
  const blob = await adopt(b, key, mime, SYSTEM);
  if (!blob) throw new Error("檔案沒有存好");
  return { blob, name, type: kind, mime };
}

type Tried = { id: string; url: string; tries: number; note: string };
const triedOf = async (b: Base, course: string): Promise<Map<string, Tried>> => new Map((await rows<Tried>(b.db, "SELECT id, url, tries, note FROM file_moves WHERE course_id = ?", course)).map((r) => [r.id, r]));
const isStuck = (t: Map<string, Tried>, f: FileDoc): Tried | undefined => ((r) => (r && r.url === f.url && r.tries >= TRIES ? r : undefined))(t.get(f.id));

/** 工作 studio.originals：一張卡裡還是連結的，一個一個搬。 */
export async function moveOriginals(j: Job, p: MoveJob): Promise<JobOut> {
  const cur = await loadCourse(j, p.course);
  if (!cur || cur.trashed || !cur.doc.course.ownFiles) return { note: "不用搬" };
  const tried = await triedOf(j, p.course);
  const todo = movable(cur.doc).filter((f) => !isStuck(tried, f));
  const max = (await j.settings("locker")).fileMaxMb * 1024 ** 2;
  const seen = new Map<string, Got>();
  let hand = new Map<string, { url: string; got: Got }>();
  let [n, did] = [0, 0];
  /** 手上搬好的換進卡裡；這段時間裡被刪掉、換了網址的不換。 */
  const save = async (): Promise<void> => {
    if (!hand.size) return;
    const [now, used] = [hand, new Set<string>()];
    hand = new Map();
    await publish(asSystem(j), [{
      id: p.course, as: "server", quiet: true, moving: true, note: "原始檔案搬進行動大學",
      make: (c) => {
        used.clear();
        const swap = (f: FileDoc): FileDoc => {
          const x = now.get(f.id);
          if (!x || f.kind !== "link" || f.url !== x.url) return f;
          used.add(x.got.blob.key);
          return { ...f, kind: "file", name: x.got.name, type: x.got.type, key: x.got.blob.key, hash: x.got.blob.hash, size: x.got.blob.bytes, mime: x.got.mime };
        };
        return { doc: { ...c!.doc, lessons: Object.fromEntries(Object.entries(c!.doc.lessons).map(([k, l]) => [k, l.files.some((f) => now.has(f.id)) ? { ...l, files: l.files.map(swap) } : l])) } };
      },
    }], "原始檔案搬進行動大學", [st(j.db, "DELETE FROM file_moves WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify([...now.keys()]))]);
    did += used.size;
    await dropFiles(j, [...now.values()].map((x) => x.got.blob.key).filter((k) => !used.has(k)), "deleted", SYSTEM);
  };
  for (const f of todo) {
    if (n >= ROUND || j.left() < 240_000) break;
    n++;
    await j.guard().catch(async (e: unknown) => {
      await save();
      throw e;
    });
    // 先記一次再做：做到一半整個斷掉的也算一次，不會一直重來。
    await run(j.db, "INSERT INTO file_moves (id, course_id, url, tries, at) VALUES (?1, ?2, ?3, 1, ?4) ON CONFLICT(id) DO UPDATE SET tries = CASE WHEN url = excluded.url THEN tries + 1 ELSE 1 END, url = excluded.url, course_id = excluded.course_id, note = '', at = excluded.at", f.id, p.course, f.url!, j.now);
    try {
      const got = seen.get(f.url!) ?? (await bring(j, f, max));
      seen.set(f.url!, got);
      hand.set(f.id, { url: f.url!, got });
    } catch (e) {
      const never = e instanceof Never || (e instanceof HttpError && e.status < 500);
      if (!never) console.error("搬原始檔案：", f.id, e instanceof Error ? e.message : "error");
      await run(j.db, `UPDATE file_moves SET note = ?${never ? `, tries = ${TRIES}` : ""} WHERE id = ?`, (never ? (e as Error).message : "下載途中斷線，試了三次都沒有成功").slice(0, 200), f.id);
    }
    if (hand.size >= BATCH) await save();
  }
  await save();
  const now = await triedOf(j, p.course);
  const left = movable((await loadCourse(j, p.course))?.doc ?? cur.doc).filter((f) => !isStuck(now, f)).length;
  const note = `搬好 ${did} 個${left ? `，還有 ${left} 個` : ""}`;
  // 剛剛沒搬成的隔一分鐘再試；只是還沒輪到的馬上接著做。
  return left ? { again: n >= ROUND ? 2 : 60, note } : { note };
}

// ───────────── 畫面 ─────────────
/** POST /studio/originals { urls }：打開以前先說有幾個、多大、每個月最多多少錢。 */
export async function guessOriginals(c: Ctx): Promise<OriginalsGuess> {
  const b = await c.body<{ urls?: unknown }>();
  const urls = [...new Set((Array.isArray(b.urls) ? b.urls : []).filter((x): x is string => typeof x === "string" && !!googleFile(x)))];
  if (urls.length > 400) return fail(400, "too_many", "一次最多看 400 個檔案");
  const max = (await c.settings("locker")).fileMaxMb * 1024 ** 2;
  const out: OriginalsGuess = { n: 0, bytes: 0, native: 0, no: 0, usd: 0 };
  for (let i = 0; i < urls.length; i += 20)
    for (const a of await Promise.all(urls.slice(i, i + 20).map((u) => aboutOf(c, u).catch((e: unknown) => (e instanceof Never ? null : ("wait" as const))))))
      if (a === "wait") return fail(502, "source_down", "Google 雲端硬碟現在連不上，請稍後再試");
      else if (!a || (a.bytes ?? 0) > max) out.no++;
      else (out.n++, a.native ? out.native++ : (out.bytes += a.bytes ?? 0));
  const gb = (out.bytes + out.native * NATIVE_MAX) / GB;
  return { ...out, usd: gb ? fileMonthUsd(gb + 10, c.ms) : 0 };
}
/** GET /studio/courses/:id/originals */
export async function originalsOf(c: Ctx, course: string): Promise<OriginalsState> {
  const [{ cur }, tried] = await Promise.all([openCourse(c, course), triedOf(c, course)]);
  const [done, links] = [filesOf(cur.doc).filter((f) => f.kind === "file" && googleFile(f.url)), movable(cur.doc)];
  const stuck = links.flatMap((f) => ((r) => (r ? [{ name: f.name, why: r.note }] : []))(isStuck(tried, f)));
  return { done: done.length, bytes: done.reduce((n, f) => n + f.size, 0), left: cur.doc.course.ownFiles ? links.length - stuck.length : 0, stuck, ...(early(c) ? { later: true } : {}) };
}
/** POST /studio/courses/:id/originals：搬不動的再試一次。 */
export async function retryOriginals(c: Ctx, course: string): Promise<OriginalsState> {
  const { cur } = await openCourse(c, course);
  if (!cur.doc.course.ownFiles) return fail(400, "off", "這張卡設定成維持連結");
  await run(c.db, "DELETE FROM file_moves WHERE course_id = ?", course);
  await moveSoon(c, course);
  return originalsOf(c, course);
}
