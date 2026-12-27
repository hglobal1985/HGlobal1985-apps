/**
 * Google 雲端的檔案：真正是哪一種、多大（免費的查詢，杜杜龍 2026-12-27）。
 * 簡報檔的網址也長得像 Google 簡報，所以只聽 Google 說的種類，不看網址。
 * 問過的記在 drive_files：匯入資料夾、貼上網址時順便記；以前就在站上的由 media.sizes 每小時補最多 50 個。
 */
import { type FileKind, googleFile, kindOfDrive } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows, run } from "../../kernel/db.ts";
import { enqueue, type Job, type JobOut } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { bump } from "../../kernel/versions.ts";

const API = "https://www.googleapis.com/drive/v3/files/";
const NATIVE = "application/vnd.google-apps.";
export const [FOLDER, SHORTCUT] = [`${NATIVE}folder`, `${NATIVE}shortcut`];
/** Google 自己的線上文件：沒有真正的檔案大小（Google 會回 1 KB 左右，不可以拿來用）。 */
export const isOnline = (mime: string): boolean => mime.startsWith(NATIVE);
export type DriveMeta = { id: string; name: string; mimeType: string; size?: string; createdTime?: string; modifiedTime?: string; webViewLink?: string; capabilities?: { canDownload?: boolean }; shortcutDetails?: { targetId?: string; targetMimeType?: string } };
export const bytesOf = (f: Pick<DriveMeta, "mimeType" | "size">): number => (isOnline(f.mimeType) ? 0 : Number(f.size) || 0);
export const whatOf = (f: Pick<DriveMeta, "name" | "mimeType">): FileKind => kindOfDrive(f.name, f.mimeType);
export const driveKey = (b: Base): string => b.env.GOOGLE_DRIVE_API_KEY?.trim() ?? "";

/** 問一個檔案；捷徑自動換成它指到的那一個。沒開放、不存在回 null；Google 沒回答就丟錯。 */
export async function askDrive(b: Base, id: string, hop = 0): Promise<DriveMeta | null> {
  const r = await net.fetch(`${API}${encodeURIComponent(id)}?fields=id,name,mimeType,size,createdTime,modifiedTime,webViewLink,capabilities(canDownload),shortcutDetails(targetId,targetMimeType)&supportsAllDrives=true&key=${encodeURIComponent(driveKey(b))}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    if (r.status === 404 || r.status === 400 || (r.status === 403 && !/rate|quota/i.test(text))) return null;
    throw new Error(`Google 雲端硬碟暫時沒有回應（${r.status}）`);
  }
  const m = (await r.json()) as Partial<DriveMeta>;
  const to = m.mimeType === SHORTCUT ? m.shortcutDetails?.targetId : undefined;
  if (to) return hop ? null : askDrive(b, to, 1);
  return { ...m, id: m.id ?? id, name: m.name ?? "", mimeType: m.mimeType ?? "" };
}

type Fact = { id: string; kind: "file" | "online" | "shut"; bytes: number };
/** 真的檔案，但 Google 沒說多大的，當作還沒問到。 */
export const factOf = (id: string, f: Pick<DriveMeta, "mimeType" | "size">): Fact[] => (isOnline(f.mimeType) ? [{ id, kind: "online", bytes: 0 }] : bytesOf(f) ? [{ id, kind: "file", bytes: bytesOf(f) }] : []);
/** 記下來；站上正在用的大小變了，課程頁才需要重新整理。 */
export async function saveFacts(b: Base, facts: readonly Fact[]): Promise<void> {
  if (!facts.length) return;
  const changed = await rows<{ id: string }>(
    b.db,
    `INSERT INTO drive_files (id, kind, bytes, tries, at) SELECT v ->> 'id', v ->> 'kind', v ->> 'bytes', 0, ?1 FROM (SELECT value v FROM json_each(?2)) WHERE true
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, bytes = excluded.bytes, tries = 0, at = excluded.at WHERE kind <> excluded.kind OR bytes <> excluded.bytes RETURNING id`,
    b.now, JSON.stringify(facts),
  );
  const used = usedIn(await b.catalog());
  if (changed.some((r) => used.has(r.id))) await bump(b.db, "catalog").run();
}
/** 站上的教材連到哪些 Google 雲端的檔案。 */
const usedIn = (cat: Awaited<ReturnType<Base["catalog"]>>): Set<string> => new Set([...cat.lessons.values()].flatMap((l) => l.files.flatMap((f) => (f.kind === "link" ? (googleFile(f.url)?.id ?? []) : []))));

// ───────────── 補以前沒記到的 ─────────────
/** 一輪最多問幾個、同時問幾個、沒回答的最多問幾次、隔多久再問。 */
const [ROUND, AT_ONCE, TRIES, AGAIN] = [50, 10, 3, 20 * 3600_000];
/** 工作 media.sizes：一輪最多 50 個，問到的、沒開放的、線上文件都記住，不再問。 */
export async function fillSizes(j: Job): Promise<JobOut> {
  if (!driveKey(j)) return { note: "還沒有設定 Google 雲端硬碟的金鑰" };
  const known = new Map((await rows<{ id: string; kind: string; tries: number; at: string }>(j.db, "SELECT id, kind, tries, at FROM drive_files")).map((r) => [r.id, r]));
  const late = new Date(j.ms - AGAIN).toISOString();
  const all = [...usedIn(await j.catalog())].filter((id) => ((k) => !k || (k.kind === "wait" && k.tries < TRIES && k.at < late))(known.get(id)));
  const todo = all.slice(0, ROUND);
  if (!todo.length) return { note: "都有了" };
  // 先記一次再問：問到一半整個斷掉的也算一次，不會一直重來。
  await run(j.db, "INSERT INTO drive_files (id, kind, bytes, tries, at) SELECT value, 'wait', 0, 1, ?1 FROM json_each(?2) WHERE true ON CONFLICT(id) DO UPDATE SET tries = tries + 1, at = excluded.at", j.now, JSON.stringify(todo));
  const facts: Fact[] = [];
  for (let i = 0; i < todo.length; i += AT_ONCE)
    for (const got of await Promise.all(todo.slice(i, i + AT_ONCE).map((id) => askDrive(j, id).then((m): Fact[] => (m ? factOf(id, m) : [{ id, kind: "shut", bytes: 0 }]), () => [])))) facts.push(...got);
  await saveFacts(j, facts);
  const n = (k: Fact["kind"]) => facts.filter((f) => f.kind === k).length;
  return { note: `問了 ${todo.length} 個：有大小 ${n("file")}、線上文件 ${n("online")}、沒開放 ${n("shut")}${all.length > todo.length ? `，還有 ${all.length - todo.length} 個等下一輪` : ""}` };
}
/** 剛發布的卡裡有新的 Google 雲端連結：馬上問，不等下一個小時。預覽版的背景工作是正式版在做，正式版還不認得這一種，先不排。 */
export const sizesSoon = async (b: Base): Promise<void> => (b.env.PREVIEW === "1" ? undefined : enqueue(b, { kind: "media.sizes", key: "media.sizes" }));
