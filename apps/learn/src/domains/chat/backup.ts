/**
 * 每週備份聊天內容：只存「上次備份以後有變動」的聊天室，放在 backup/chat/<日期>/。
 * 內容是私人的：備份只放在自己的檔案空間，不會出現在任何網址；要還原時用房間的 fill 放回空房間。
 */
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { twDay } from "../../shared.ts";
import { room } from "./reach.ts";
import type { RoomMsg } from "./room.ts";

export const BACKUP_DIR = "backup/chat/";
/** 留最近幾週。 */
const KEEP = 8;
/** 一份檔案大約多大（壓縮前）。 */
const SIZE = 4_000_000;

type Page = { msgs: RoomMsg[]; more: boolean; last: number; reads: Record<string, number>; members: string[] | null; erased: number[] };
const gzip = async (text: string): Promise<ArrayBuffer> => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();

/** 要備份的聊天室：清單上記的最後一則，比備份過的還新；收回、刪除過的會把備份記號歸零（下面的 again）。 */
const DUE = `SELECT c.id, m.last_seq AS seq FROM chat_convs c JOIN chat_members m ON m.sub = c.a_sub AND m.conv_id = c.id LEFT JOIN chat_backups k ON k.conv_id = c.id
  WHERE c.id > ? AND m.last_seq > COALESCE(k.seq, 0) ORDER BY c.id LIMIT 200`;

/** 做到一半時間到了，回 again：備份過的都記著，下一輪從還沒做的接著做。 */
export async function backupRooms(j: Job): Promise<JobOut> {
  const day = twDay();
  const files = await kept(j);
  const days = [...files.keys()].filter((d) => d !== day).sort();
  const old = days.slice(0, Math.max(0, days.length - (KEEP - 1)));
  // 要清掉的那幾天裡，還有聊天室只備份在那一份的：這次重新備份一次，舊的才可以刪。
  if (old.length) await run(j.chat, "UPDATE chat_backups SET seq = -1 WHERE day IN (SELECT value FROM json_each(?))", JSON.stringify(old));
  let n = 0;
  for (let after = 0; ; ) {
    const list = await rows<{ id: number; seq: number }>(j.chat, DUE, after);
    if (!list.length) break;
    after = list.at(-1)!.id;
    let lines: string[] = [];
    let size = 0;
    let done: Stmt[] = [];
    const save = async () => {
      if (!lines.length) return;
      await j.env.MEDIA.put(`${BACKUP_DIR}${day}/${Date.now()}-${n}.jsonl.gz`, await gzip(lines.join("\n")), { httpMetadata: { contentType: "application/gzip" } });
      // 檔案真的存好了，才記成備份過。
      await write(j.chat, done);
      [lines, size, done] = [[], 0, []];
    };
    for (const r of list) {
      let top = r.seq;
      for (let from = 0; ; ) {
        const p = await room<Page>(j, r.id, "export", { after: from });
        const line = JSON.stringify({ conv: r.id, after: from, ...p });
        lines.push(line);
        size += line.length;
        top = Math.max(top, p.last);
        if (!p.more) break;
        from = p.msgs.at(-1)!.seq;
        if (size > SIZE) await save();
      }
      done.push(st(j.chat, "INSERT INTO chat_backups (conv_id, seq, day) VALUES (?1, ?2, ?3) ON CONFLICT(conv_id) DO UPDATE SET seq = ?2, day = ?3", r.id, top, day));
      n++;
      if (size > SIZE) await save();
    }
    await save();
    if (j.left() < 120_000) return { again: 5, note: `這一輪備份了 ${n} 間聊天室` };
  }
  for (const d of old) if (!(await rows(j.chat, "SELECT 1 FROM chat_backups WHERE day = ? LIMIT 1", d)).length) await j.env.MEDIA.delete(files.get(d)!);
  return { note: n ? `備份了 ${n} 間聊天室` : "沒有新的聊天內容" };
}
/** 收回、整批刪除過：下次備份要重新存這幾間，備份裡才不會留著原本的內容。 */
export const again = (j: { chat: Job["chat"] }, conv: number): Stmt => st(j.chat, "UPDATE chat_backups SET seq = -1 WHERE conv_id = ?", conv);

/** 現在留著的備份：哪一天、有哪幾份檔案（一週頂多幾份，全部列出來也很少）。 */
async function kept(j: Job): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let cursor: string | undefined; ; ) {
    const p = await j.env.MEDIA.list({ prefix: BACKUP_DIR, ...(cursor ? { cursor } : {}) });
    for (const o of p.objects) {
      const day = o.key.slice(BACKUP_DIR.length).split("/")[0]!;
      out.set(day, [...(out.get(day) ?? []), o.key]);
    }
    if (!p.truncated) return out;
    cursor = p.cursor;
  }
}
