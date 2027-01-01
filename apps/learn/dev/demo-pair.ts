/** 本機示範：一門像表揚大會的課——夫妻一起上台、一支影片切成兩段再加完整版、影片附件；中心開好一本相簿。看畫面用的。 */
import { st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { AT, courseRows, put } from "./seed.ts";

export async function seedPair(env: Env): Promise<void> {
  const db = env.DB;
  await write(db, [
    put(db, "people", { id: "p-mate", name: "陳示範", code: "speaker009", member_id: "partner2", created_at: AT, updated_at: AT }),
    ...courseRows(db, {
      id: "c-pair", no: 95, title: "示範表揚會議", kind: "course", series: "s-night", url: "pair", blocks: [{ id: "bk-p1", title: "上半場" }],
      lessons: [
        { id: "l-p1", block: "bk-p1", title: "一起走過的路", media: "yt:demoPair001", seconds: 1000, start: 0, end: 500, ratio: 16 / 9, who: ["p1", "p-mate"] },
        { id: "l-p2", block: "bk-p1", title: "下一個目標", media: "yt:demoPair001", seconds: 1000, start: 500, end: 1000, ratio: 16 / 9, who: ["p2"] },
        { id: "l-pf", block: "bk-p1", title: "完整錄影", media: "yt:demoPair001", seconds: 1000, ratio: 16 / 9, row: { is_full: 1 } },
        { id: "l-pv", block: "bk-p1", title: "如何突破", media: null, file: { name: "如何突破.mp4", type: "video", key: "file/demo/how.mp4" } },
      ],
    }),
    put(db, "center_albums", { id: "ca-demo", unit_id: "u1", title: "十二月聚會", scope: "all", pos: 0, by_id: "president", created_at: AT }),
    put(db, "center_albums", { id: "ca-demo2", unit_id: "u1", title: "耶誕變裝派對暨歲末聯歡", scope: "all", pos: 1, by_id: "president", created_at: AT }),
    st(db, "UPDATE photos SET album_id = 'ca-demo', title = '大合照' WHERE id = 'dc3'"),
    st(db, "UPDATE photos SET album_id = 'ca-demo2' WHERE id IN ('dc20', 'dc21', 'dc22')"),
    st(db, "UPDATE versions SET n = n + 1"),
  ]);
}
