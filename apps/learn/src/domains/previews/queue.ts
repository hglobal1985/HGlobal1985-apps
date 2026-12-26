/** 檔案收進檔案庫時（files/blobs.ts 的 adopt）就排進來：做封面、讀每一頁的字。同一份檔案只排一次。 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { extFor, readsAs } from "./kinds.ts";

/** 每一份檔案都記一筆；聲音、壓縮檔這種不用做的直接記成做好，以後不用再看它。 */
export function wantPreview(b: Base, x: { hash: string; key: string; type: string }): Stmt {
  const ext = extFor(x.key, x.type);
  return st(b.db, "INSERT OR IGNORE INTO previews (hash, ext, cover, text, at) VALUES (?, ?, ?, ?, ?)", x.hash, ext, ext ? 0 : 1, readsAs(ext) ? 0 : 1, b.now);
}
/** 晚一點才做：剛傳好的可能馬上被換掉（照片會先壓小），雲端檔案的照片和影片也會自己先做縮圖。 */
export const makeSoon = (b: Base, delay = 90): Promise<void> => enqueue(b, { kind: "preview.make", key: "preview.make", delay });
