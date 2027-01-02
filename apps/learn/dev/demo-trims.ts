/** 示範資料專用（正式站沒有）：切頭尾的幾支草稿，有把握的、要他聽的、不用切的都有。 */
import { putTrim } from "../src/domains/trims/store.ts";
import type { Base } from "../src/kernel/base.ts";
import { rows, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { type TrimEdge, iso } from "../src/shared.ts";

const edge = (found: TrimEdge["found"], at: number | null, why: string): TrimEdge => ({ found, at, why });
export async function seedTrims(env: Env): Promise<void> {
  const db = env.DB;
  if ((await rows(db, "SELECT 1 FROM trims LIMIT 1")).length) return;
  const src = new Map((await rows<{ id: string; media_id: string }>(db, "SELECT id, media_id FROM lessons WHERE media_id IS NOT NULL")).map((l) => [l.id, l.media_id]));
  const b = (min: number): Base => ({ db, now: iso(Date.now() - min * 60_000) }) as Base;
  await write(db, [
    putTrim(b(1), { lesson: "l-n1", src: src.get("l-n1")!, state: "draft", start: edge("found", 297, "前面是測試設備與閒聊，正式內容從主持人向大家打招呼開始。"), end: edge("found", 1777, "主持人宣布今天到這裡結束，後面是大家在約吃飯。"), by: "old" }),
    putTrim(b(2), { lesson: "l-new1", src: src.get("l-new1")!, state: "ask", start: edge("unsure", 185, "有兩個人都說了大家好，分不出來哪一個才是開場。（切掉的地方一直有人在講話，請聽一下）"), end: edge("found", 570, "大家道別完，後面沒有人講話了。"), by: "old" }),
    putTrim(b(3), { lesson: "l-class1", src: src.get("l-class1")!, state: "none", start: edge("found", null, "一開頭就是正式內容。"), end: edge("found", null, "到最後都還在分享。"), by: "old" }),
  ]);
}
