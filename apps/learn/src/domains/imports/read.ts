/**
 * 讀一整份：YouTube、乾淨世界的播放清單，Google 雲端資料夾，網頁上的檔案。
 * 讀不到就整個停下來說明原因；只讀到一半不會往下做，才不會漏加或誤刪。
 */
import { type FileDoc, type FileKind, type FoundItem, type FoundList, type StudioDoc, type SyncKind, type SyncMark, dayIn, extOfName, httpsUrl, kindOfFile, kindOfUrl, listLink, nameWithoutExt, refsIn, studioId, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { fail } from "../../kernel/http.ts";
import { net } from "../../kernel/net.ts";
import { openPublic, publicUrl, readSome } from "../../kernel/webpage.ts";
import type { CourseGate } from "../catalog/access.ts";
import { type DriveMeta, askDrive, bytesOf, driveKey, factOf, FOLDER, saveFacts, SHORTCUT, whatOf } from "../media/drive.ts";
import { gjFind, gjPlaylist } from "../media/ganjing.ts";
import { type Found, saveMedia, youtubeFind } from "../media/videos.ts";
import { guessPeople } from "../studio/probe.ts";

/** 一份最多讀幾個。 */
export const MOST = 300;
export type Source = { kind: SyncKind; ref: string; url: string };

/** 貼上的網址 → 是哪一種。播放清單、雲端資料夾認得出來；其他的當成「網頁上的檔案」。 */
export function sourceOf(input: string): Source | null {
  const list = listLink(input);
  if (list) return list;
  const u = publicUrl(input);
  return u && kindOfUrl(u) === "web" ? { kind: "page", ref: u.toString(), url: u.toString() } : null;
}
const day = (at: string | undefined): string | null => {
  const t = Date.parse(at ?? "");
  return Number.isNaN(t) ? null : twDay(t);
};

// ───────────── 播放清單 ─────────────
type Videos = { name: string; found: Found[]; lost: number };
async function youtubeList(b: Base, ref: string): Promise<Videos> {
  const key = b.env.YOUTUBE_API_KEY?.trim() || fail(503, "no_key", "還沒有設定 YouTube 的金鑰，讀不到播放清單");
  const ask = <T>(what: string) =>
    net.fetch(`https://www.googleapis.com/youtube/v3/${what}&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10_000) }).then(
      async (r): Promise<T> => (r.ok ? ((await r.json()) as T) : r.status === 404 ? fail(404, "list_gone", "找不到這份播放清單（可能已刪除，或設成私人）") : r.status === 403 ? fail(503, "source_down", "YouTube 今天的查詢次數用完了，明天會再試") : fail(502, "source_down", `YouTube 現在讀不到（${r.status}），請稍後再試`)),
      () => fail(502, "source_down", "YouTube 現在連不上，請稍後再試"),
    );
  const ids: string[] = [];
  let token = "";
  do {
    const got = await ask<{ items?: { contentDetails?: { videoId?: string } }[]; nextPageToken?: string }>(`playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(ref)}${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
    ids.push(...(got.items ?? []).flatMap((x) => x.contentDetails?.videoId ?? []));
    token = got.nextPageToken ?? "";
  } while (token && ids.length < MOST);
  const list = [...new Set(ids)].slice(0, MOST);
  const [info, got] = await Promise.all([ask<{ items?: { snippet?: { title?: string } }[] }>(`playlists?part=snippet&id=${encodeURIComponent(ref)}`), youtubeFind(b.env, list)]);
  if (list.some((id) => !got.has(id))) return fail(502, "source_down", "YouTube 現在讀不到影片資料，請稍後再試");
  const found = list.flatMap((id) => got.get(id) ?? []);
  return { name: info.items?.[0]?.snippet?.title ?? "", found, lost: list.length - found.length };
}
async function ganjingList(ref: string): Promise<Videos> {
  const got = (await gjPlaylist(ref)) ?? fail(502, "source_down", "乾淨世界現在連不上，或這份清單已經不在，請稍後再試");
  const ids = got.ids.slice(0, MOST);
  const all = await gjFind(ids);
  const found = ids.flatMap((id) => all.get(id) ?? []);
  return { name: got.name, found, lost: ids.length - found.length };
}

// ───────────── 雲端資料夾 ─────────────
/** short＝原本是捷徑：捷徑自己的編號（以前用它記過「加過了」）。 */
type DriveFile = DriveMeta & { short?: string };
/** 含 3 層子資料夾、最多 40 個資料夾；資料夾要設成「知道連結的任何人可檢視」。 */
async function driveFolder(b: Base, ref: string): Promise<{ name: string; files: DriveFile[] }> {
  const key = driveKey(b) || fail(503, "no_key", "還沒有設定 Google 雲端硬碟的金鑰，讀不到資料夾");
  const why = (n: number): never =>
    n === 404 ? fail(404, "list_gone", "找不到這個資料夾，請確認連結，並把共用設成「知道連結的任何人可檢視」") : n === 400 || n === 403 ? fail(502, "source_down", "Google 不給讀：請把資料夾的共用設成「知道連結的任何人可檢視」") : fail(502, "source_down", "Google 雲端硬碟現在連不上，請稍後再試");
  const ask = async <T>(path: string, top: boolean): Promise<T | null> => {
    const r = await net.fetch(`https://www.googleapis.com/drive/v3/files${path}&supportsAllDrives=true&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    // 裡面某一層子資料夾沒有開放：略過那一層，其他的照讀。
    return r?.ok ? ((await r.json()) as T) : !top && r && r.status < 500 ? null : why(r?.status ?? 0);
  };
  const files: DriveFile[] = [];
  const queue = [{ id: ref, depth: 0 }];
  const seen = new Set([ref]); // 捷徑可能指回上一層，同一個資料夾只讀一次
  for (let n = 0; queue.length && n < 40 && files.length < MOST; n++) {
    const at = queue.shift()!;
    let token = "";
    do {
      const q = new URLSearchParams({ q: `'${at.id}' in parents and trashed = false`, fields: "nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,webViewLink,size,shortcutDetails(targetId,targetMimeType))", pageSize: "200", includeItemsFromAllDrives: "true", ...(token ? { pageToken: token } : {}) });
      const got = await ask<{ files?: DriveFile[]; nextPageToken?: string }>(`?${q}`, at.depth === 0);
      for (const f of got?.files ?? []) {
        const [real, mime] = f.mimeType === SHORTCUT ? [f.shortcutDetails?.targetId ?? f.id, f.shortcutDetails?.targetMimeType ?? ""] : [f.id, f.mimeType];
        if (mime !== FOLDER) files.push(f);
        else if (at.depth < 3 && !seen.has(real)) seen.add(real), queue.push({ id: real, depth: at.depth + 1 });
      }
      token = got?.nextPageToken ?? "";
    } while (token && files.length < MOST);
  }
  const top = await ask<{ name?: string }>(`/${encodeURIComponent(ref)}?fields=name`, true);
  return { name: top?.name ?? "", files: await realOnes(b, files.slice(0, MOST)) };
}
/** 捷徑換成它指到的檔案（種類、大小、網址都要真的那一個）；同一個檔案又放捷徑又放本人的，只留一個。看不到的照捷徑說的種類，不寫大小。 */
async function realOnes(b: Base, files: readonly DriveFile[]): Promise<DriveFile[]> {
  const out = new Map(files.flatMap((f) => (f.mimeType === SHORTCUT ? [] : [[f.id, f] as const])));
  const short = files.filter((f) => f.mimeType === SHORTCUT);
  for (let i = 0; i < short.length; i += 10)
    for (const x of await Promise.all(short.slice(i, i + 10).map(async (f): Promise<DriveFile> => {
      const { targetId: id = f.id, targetMimeType: mimeType = "" } = f.shortcutDetails ?? {};
      const got = await askDrive(b, id).catch(() => null);
      return got ? { ...got, name: f.name || got.name, short: f.id } : { id, name: f.name, mimeType, createdTime: f.createdTime, short: f.id };
    }))) if (!out.has(x.id)) out.set(x.id, x);
  return [...out.values()];
}
const linkFile = (name: string, url: string, type: FileKind, size = 0): FileDoc => ({ id: studioId("f"), main: true, name, kind: "link", type, key: null, hash: null, url, size, mime: "" });

// ───────────── 網頁上的檔案 ─────────────
const FILES = new Set(["pdf", "ppt", "pptx", "doc", "docx", "xls", "xlsx", "zip", "odt", "ods", "odp", "csv"]);
const plain = (s: string): string => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** 檔名 → 名稱：去掉副檔名和結尾的上傳時間（「112年度報告_20260211185509.pdf」→「112年度報告」）。 */
export const fileTitle = (name: string): string => nameWithoutExt(name).replace(/[_\-\s]\d{8,14}$/, "").replace(/\s+/g, " ").trim().slice(0, 120);
type PageFile = { name: string; url: string; what: FileKind };
/** 網頁裡的檔案連結：連結的字、title 或網址，有一個看得出是檔案就算。同名的只留第一個。 */
export function filesIn(html: string, base: string): PageFile[] {
  const out = new Map<string, PageFile>();
  for (const [, attrs = "", inner = ""] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attr = (n: string) => plain(new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs)?.slice(1).find((x) => x !== undefined) ?? "");
    const href = attr("href");
    if (!href || /^(javascript|mailto|tel):|^#/i.test(href) || !URL.canParse(href, base)) continue;
    const u = new URL(href, base);
    u.protocol = "https:";
    const url = httpsUrl(u.toString())?.toString();
    let last = u.pathname.split("/").pop() ?? "";
    try {
      last = decodeURIComponent(last);
    } catch {
      // 網址裡的中文寫壞了：照原樣
    }
    const file = [plain(inner), attr("title").replace(/\(.*$/, "").trim(), last].find((x) => FILES.has(extOfName(x))) ?? "";
    const name = fileTitle(file);
    if (url && url.length <= 1000 && name && !out.has(name)) out.set(name, { name, url, what: kindOfFile(file).kind });
  }
  return [...out.values()].slice(0, MOST);
}
async function pageFiles(url: string): Promise<{ name: string; files: PageFile[] }> {
  // 有些官方網站的 https 設定不完整，連不上時改用 http 讀一次。
  for (const at of [url, url.replace(/^https:/, "http:")]) {
    const res = await openPublic(at, { headers: { "user-agent": "Mozilla/5.0 (compatible; HglobalLearnBot/1.0)", accept: "text/html,*/*", "accept-language": "zh-TW,zh;q=0.9" }, signal: AbortSignal.timeout(15_000) }, true).catch(() => null);
    if (!res?.ok) continue;
    const html = await readSome(res, 2_000_000).catch(() => "");
    if (!html) continue;
    return { name: plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 80), files: filesIn(html, url) };
  }
  return fail(502, "source_down", "這個網頁現在連不上，請稍後再試");
}

// ───────────── 合成同一種格式 ─────────────
/** course＝要加進哪一張卡（用來標出「這張卡已經有」「加過又刪掉的」「別張卡也有」）；g＝誰在看，「別張卡也有」只說他看得到的。讀到的影片會順便記下來，發布時才認得。 */
export async function readSource(b: Base, src: Source, course = "", known: ReadonlyMap<string, SyncMark> = new Map(), doc: StudioDoc | null = null, g: CourseGate | null = null): Promise<FoundList> {
  const cat = await b.catalog();
  const here = doc ? refsIn(doc) : new Map<string, string>();
  const flags = (ref: string) => {
    const have = here.has(ref) || !!doc?.lessons[known.get(ref)?.lesson ?? ""];
    return { have, gone: !have && known.has(ref) };
  };
  const base = { same: "", people: [], media: null, file: null };
  if (src.kind === "drive") {
    const got = await driveFolder(b, src.ref);
    await saveFacts(b, got.files.flatMap((f) => factOf(f.id, f)));
    const items = got.files.map((f): FoundItem => {
      const title = nameWithoutExt(f.name).slice(0, 120);
      // 種類只聽 Google 說的和副檔名：簡報檔的網址也長得像 Google 簡報，不能看網址。線上文件沒有真正的檔案大小，不寫。
      const what = whatOf(f);
      const ref = f.short && known.has(`drive:${f.short}`) ? `drive:${f.short}` : `drive:${f.id}`;
      return { ...base, ref, title, what, on: dayIn(title) ?? day(f.createdTime) ?? day(f.modifiedTime), file: linkFile(title, f.webViewLink && httpsUrl(f.webViewLink) ? f.webViewLink : `https://drive.google.com/file/d/${f.id}/view`, what, bytesOf(f)), ...flags(ref) };
    });
    return { ...src, name: got.name, items, note: "" };
  }
  if (src.kind === "page") {
    const got = await pageFiles(src.url);
    if (!got.files.length) return fail(404, "no_files", "這個網頁上找不到檔案（PDF、簡報、文件…）");
    return { ...src, name: got.name, items: got.files.map((f): FoundItem => ({ ...base, ref: `page:${f.name}`, title: f.name, what: f.what, on: null, file: linkFile(f.name, f.url, f.what), ...flags(`page:${f.name}`) })), note: "" };
  }
  const got = src.url.includes("ganjing") ? await ganjingList(src.ref) : await youtubeList(b, src.ref);
  if (got.found.length) await saveMedia(b, ...got.found).run();
  const people = await guessPeople(b, cat, got.found.map((f) => f.title));
  const at = new Map<string, string>();
  for (const l of cat.lessons.values()) if (l.media && l.course.id !== course && !at.has(l.media.id) && (!g || g.course(l.course).see)) at.set(l.media.id, l.course.title);
  const items = got.found.map(({ on, ...media }, i): FoundItem => ({ ref: media.id, title: media.title, on, media, file: null, people: people[i]!, same: at.get(media.id) ?? "", ...flags(media.id) }));
  return { ...src, name: got.name, items, note: got.lost ? `有 ${got.lost} 支讀不到（已刪除、設成私人，或還在處理）` : "" };
}
