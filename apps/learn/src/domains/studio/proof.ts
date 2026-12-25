/**
 * 放進課程的檔案和影片真的可以用嗎：
 * 檔案一定要是「這張卡原本就有的、他自己剛傳的、他能編的別張卡裡的、檔案庫裡他能用的」其中一種，不可以隨便填別人的檔案位置。
 * 影片要先問過（貼網址時 probe 會記進 media 表）。
 */
import { type FileDoc, type LessonDoc, type MediaInfo, type StudioDoc, isHq } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import type { Attach } from "../catalog/types.ts";
import { uploadedBy } from "../files/upload.ts";
import { mediaInfo } from "./load.ts";
import type { Desk } from "./rules.ts";

const filesOf = (d: StudioDoc | null): FileDoc[] => Object.values(d?.lessons ?? {}).flatMap((l) => l.files.filter((f) => f.kind === "file"));
export const audioKey = (media: string | null): string | null => (media?.startsWith("r2:") ? media.slice(3) : null);

/** 他能編的別張卡裡有的檔案（從別張卡複製過來時用）。 */
function inOtherCards(d: Desk, keys: ReadonlySet<string>): Map<string, Pick<Attach, "size" | "contentType">> {
  const out = new Map<string, Pick<Attach, "size" | "contentType">>();
  for (const l of d.cat.lessons.values()) {
    const a = l.media?.type === "audio" && keys.has(l.media.ref);
    const files = l.files.filter((f) => f.key && keys.has(f.key));
    if ((!a && !files.length) || !(isHq(d.me) || d.reach.materials(l.course))) continue;
    if (a) out.set(l.media!.ref, { size: 0, contentType: "" });
    for (const f of files) out.set(f.key!, f);
  }
  return out;
}
/** 新出現的檔案、聲音逐一確認，順便把大小、種類換成伺服器知道的。 */
export async function proveFiles(c: Ctx, d: Desk, cur: StudioDoc | null, next: StudioDoc): Promise<StudioDoc> {
  const had = new Set([...filesOf(cur).map((f) => f.key), ...Object.values(cur?.lessons ?? {}).map((l) => audioKey(l.media))]);
  const files = filesOf(next).filter((f) => !had.has(f.key));
  const sounds = Object.values(next.lessons).flatMap((l) => audioKey(l.media) ?? []).filter((k) => !had.has(k));
  if (!files.length && !sounds.length) return next;
  const keys = new Set([...files.flatMap((f) => (f.key ? [f.key] : [])), ...sounds]);
  const [mine, mineSound] = await Promise.all([uploadedBy(c, d.me.id, files.flatMap((f) => (f.hash ? [f.hash] : []))), rows<{ key: string }>(c.db, "SELECT DISTINCT b.key FROM uploads u JOIN blobs b ON b.hash = u.hash WHERE u.member_id = ? AND b.key IN (SELECT value FROM json_each(?))", d.me.id, JSON.stringify(sounds))]);
  const others = inOtherCards(d, keys);
  const bad = (name: string): never => fail(400, "upload_again", `「${name}」要重新上傳一次（可能已經超過保留時間）`);
  for (const k of sounds) if (!others.has(k) && !mineSound.some((r) => r.key === k)) bad("聲音檔");
  const fix = (f: FileDoc): FileDoc => {
    if (f.kind !== "file" || had.has(f.key)) return f;
    const up = f.hash ? mine.get(f.hash) : undefined;
    if (up) return { ...f, key: up.key, size: up.bytes, mime: f.mime || up.type };
    const o = f.key ? others.get(f.key) : undefined;
    return o ? { ...f, size: o.size || f.size, mime: o.contentType || f.mime } : bad(f.name);
  };
  const lessons = Object.fromEntries(Object.entries(next.lessons).map(([id, l]): [string, LessonDoc] => [id, l.files.some((f) => f.kind === "file" && !had.has(f.key)) ? { ...l, files: l.files.map(fix) } : l]));
  return { ...next, lessons };
}

/** 這張卡用到的全部影片；新貼的一定要先問過。 */
export async function mediaFor(c: Ctx, had: Record<string, MediaInfo>, next: StudioDoc): Promise<Map<string, MediaInfo>> {
  const out = new Map(Object.entries(had));
  const want = [...new Set(Object.values(next.lessons).flatMap((l) => (l.media && !out.has(l.media) ? [l.media] : [])))];
  if (want.length) for (const r of await rows<Record<string, string | number | null>>(c.db, "SELECT * FROM media WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(want))) out.set(String(r.id), mediaInfo(r));
  if (want.some((id) => !out.has(id))) return fail(400, "bad_media", "有一支影片還沒讀到資料，請把影片網址重新貼一次");
  return out;
}
