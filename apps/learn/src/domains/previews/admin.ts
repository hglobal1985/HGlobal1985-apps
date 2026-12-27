/** 後台「文件封面和文字」：做到哪裡、沒做成的是哪幾份、現在就做、再試一次。 */
import type { DocBad, DocBoard, DocCount } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { SHUT_NAME, shutSql } from "../locker/see.ts";
import { TEXT_EXTS, waitsFor } from "./kinds.ts";
import { stopsOf } from "./make.ts";
import { makeSoon } from "./queue.ts";

const MANY = 100;
const zero = (): DocCount => ({ done: 0, queued: 0, failed: 0 });
const add = (to: DocCount, state: number, n: number): void => void (to[state === 1 ? "done" : state === -2 ? "failed" : "queued"] += n);

export async function board(c: Ctx): Promise<DocBoard> {
  const [stops, counts, pics, bad, cat] = await Promise.all([
    stopsOf(c),
    rows<{ ext: string; cover: number; text: number; n: number }>(c.db, "SELECT ext, cover, text, COUNT(*) AS n FROM previews WHERE ext <> '' GROUP BY ext, cover, text"),
    rows<{ state: "queued" | "done" | "failed"; n: number }>(c.db, "SELECT state, COUNT(*) AS n FROM pic_texts GROUP BY state"),
    rows<{ hash: string; cover: number; text: number; cover_why: string; text_why: string; lesson: string | null; name: string | null; file: string | null; fname: string | null; shut: number | null }>(
      c.db,
      `SELECT p.hash, p.cover, p.text, p.cover_why, p.text_why, a.lesson_id AS lesson, a.name, f.id AS file, f.name AS fname, ${shutSql("f")} AS shut
       FROM (SELECT * FROM previews WHERE cover = -2 UNION SELECT * FROM previews WHERE text = -2) p
       LEFT JOIN attachments a ON a.id = (SELECT id FROM attachments WHERE hash = p.hash LIMIT 1) LEFT JOIN locker_files f ON f.id = (SELECT x.id FROM locker_files x WHERE x.hash = p.hash AND x.deleted_at IS NULL ORDER BY ${shutSql("x")} LIMIT 1)
       WHERE a.id IS NOT NULL OR f.id IS NOT NULL ORDER BY p.at DESC LIMIT ${MANY}`,
    ),
    c.catalog(),
  ]);
  const out: DocBoard = { cover: zero(), text: zero(), pics: zero(), bad: [], held: { n: 0, why: "", only: false } };
  // 要等開關打開的，和做得了、只是還沒輪到的分開算。
  const waits = { cover: new Set(waitsFor("cover", !stops.page, !stops.office)), text: new Set(waitsFor("text", !stops.page, !stops.office)) };
  let free = 0;
  for (const r of counts) {
    add(out.cover, r.cover, r.n);
    if (TEXT_EXTS.includes(r.ext)) add(out.text, r.text, r.n);
    const left = (["cover", "text"] as const).filter((k) => r[k] === 0 || r[k] === -1);
    if (left.some((k) => waits[k].has(r.ext))) out.held.n += r.n;
    if (left.some((k) => !waits[k].has(r.ext))) free += r.n;
  }
  for (const r of pics) out.pics[r.state] += r.n;
  if (out.held.n) out.held = { n: out.held.n, why: [...new Set([stops.office, stops.page])].filter(Boolean).join("；"), only: !free && !out.pics.queued };
  out.bad = bad.map((r): DocBad => {
    const l = r.lesson ? cat.lessons.get(r.lesson) : undefined;
    const [cover, text] = [r.cover === -2, r.text === -2];
    return {
      hash: r.hash, name: r.name ?? (r.shut ? SHUT_NAME : r.fname) ?? "檔案", path: l ? `${l.course.path}?${l.course.nos.get(l.id) ?? ""}` : r.file && !r.shut ? `/f/${r.file}` : "",
      what: [...(cover ? ["cover" as const] : []), ...(text ? ["text" as const] : [])],
      why: [...new Set([cover ? r.cover_why : "", text ? r.text_why : ""].filter(Boolean))].join("；"),
    };
  });
  return out;
}
/** 現在就做，不用等下一輪。 */
export async function runNow(c: Ctx): Promise<DocBoard> {
  await makeSoon(c, 0);
  return board(c);
}
/** 再試一次：hash 沒給就是全部。插圖沒讀成的，要重新讀一次那份文件才拿得到圖。 */
export async function again(c: Ctx): Promise<DocBoard> {
  const { hash } = await c.body<{ hash?: unknown }>();
  const one = typeof hash === "string" ? hash : null;
  await c.db.batch([
    c.db.prepare("UPDATE previews SET cover = 0, cover_why = '', tried_at = NULL WHERE cover = -2 AND (?1 IS NULL OR hash = ?1)").bind(one),
    c.db.prepare("UPDATE previews SET text = 0, text_why = '', tried_at = NULL WHERE text = -2 AND (?1 IS NULL OR hash = ?1)").bind(one),
    ...(one ? [] : [c.db.prepare("UPDATE previews SET text = 0, text_why = '', tried_at = NULL WHERE hash IN (SELECT x.hash FROM pic_texts t JOIN preview_pics x ON x.pic = t.pic WHERE t.state = 'failed')")]),
    audit(c, "previews.again", "file", one ?? "", one ? "再試一次" : "沒做成的全部再試一次"),
  ]);
  await makeSoon(c, 0);
  return board(c);
}
