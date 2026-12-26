/** 示範資料專用（正式站沒有）：課程檔案下載——直接放進來的檔案、標籤的圖示和短網址、下載次數、申請新標籤、回收桶、操作紀錄。 */
import { row, rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { DEPOT, iso } from "../src/shared.ts";

const MB = 1024 ** 2;
const ago = (hours: number) => iso(Date.now() - hours * 3_600_000);
/** 名稱、種類、多大（MB）、幾秒、幾小時前放的。 */
const OWN: [string, string, number, number, number][] = [
  ["新人說明會海報.png", "image", 2.4, 0, 30], ["新人說明會海報.PNG", "image", 2.1, 0, 28], ["產品使用前後對照.pptx", "ppt", 18.6, 0, 80], ["市場報告範本.docx", "word", 0.8, 0, 120], ["訪問示範（剪輯版）.mp4", "video", 212, 754, 160],
  ["訪問示範.mp4", "video", 305, 754, 420], ["價目表 2026.xlsx", "excel", 0.3, 0, 500], ["活動素材包.zip", "zip", 86, 0, 700],
];
export async function seedDepot(env: Env): Promise<void> {
  const db = env.DB;
  if (await row(db, "SELECT 1 AS x FROM depot_asks LIMIT 1")) return;
  const files = OWN.map(([name, kind, mb, seconds, hours], i) =>
    st(db, "INSERT OR IGNORE INTO locker_files (id, owner_id, kind, name, file_key, same, bytes, seconds, level, code, by_id, created_at, updated_at, deleted_at, deleted_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'member', ?, 'secretary', ?, ?, ?, ?)",
      `depot-${i}`, DEPOT, kind, name, `locker/demo/depot-${i}`, `demo-depot-${i}`, Math.round(mb * MB), seconds, `demo-depot-${i}`, ago(hours), ago(hours), i > 5 ? ago(26 * (i - 4)) : null, i > 5 ? "super" : null));
  await write(db, files);
  const brand = await row<{ id: string }>(db, "SELECT id FROM brands ORDER BY pos LIMIT 1");
  await write(db, [
    ...([["成功之夜", "night", "🌙"], ["公益", null, "🤝"]] as const).map(([name, slug, emoji]) => st(db, "INSERT OR IGNORE INTO depot_tags (kind, ref, slug, emoji, created_at) VALUES ('cat', ?, ?, ?, ?)", name, slug, emoji, ago(900))),
    brand && st(db, "INSERT OR IGNORE INTO depot_tags (kind, ref, slug, emoji, created_at) VALUES ('brand', ?, 'opp', '🌿', ?)", brand.id, ago(900)),
  ]);
  const tag = await row<{ no: number }>(db, "SELECT no FROM depot_tags WHERE slug = 'opp'");
  const course = await rows<{ id: string; name: string }>(db, "SELECT id, name FROM attachments WHERE kind = 'file' AND file_key IS NOT NULL ORDER BY id LIMIT 12");
  const all = [...course, ...OWN.slice(0, 6).map(([name], i) => ({ id: `depot-${i}`, name }))];
  const who = ["partner", "partner2", "newbie", "consumer", "president", "reviewer"];
  await write(db, [
    ...(tag ? [2, 3].map((i) => st(db, "INSERT OR IGNORE INTO depot_file_tags (file_id, tag_no) VALUES (?, ?)", `depot-${i}`, tag.no)) : []),
    ...all.map((f, i) => st(db, "INSERT OR IGNORE INTO depot_files (file_id, views, downloads) VALUES (?, ?, ?)", f.id, 140 - i * 7, 60 - i * 3)),
    ...all.flatMap((f, i) => Array.from({ length: Math.max(1, 14 - i * 2) }, (_, k) => st(db, "INSERT OR IGNORE INTO downloads (id, file_id, member_id, name, size, at) VALUES (?, ?, ?, ?, 0, ?)", `demo-dl-${i}-${k}`, f.id, who[(i + k) % who.length]!, f.name, ago(4 + i * 9 + k * 17)))),
    ...([["ask-1", "cat", "中醫草本", "depot-2", "secretary", "wait", 5], ["ask-2", "brand", "示範新品牌", "", "president", "wait", 30], ["ask-3", "cat", "公司大會", "", "secretary", "ok", 300]] as const).map(([id, kind, name, file, by, state, hours]) =>
      st(db, "INSERT OR IGNORE INTO depot_asks (id, kind, name, file_id, member_id, state, by_id, created_at, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", id, kind, name, file, by, state, state === "wait" ? "" : "super", ago(hours), state === "wait" ? null : ago(hours - 2))),
    ...([["depot.add", "新人說明會海報.png", 30], ["depot.tags", "產品使用前後對照.pptx：加上 紐崔萊", 29], ["depot.level", "訪問示範.mp4：會員", 27], ["depot.name", "市場報告範本.docx：市場報告.docx → 市場報告範本.docx", 12], ["depot.bin", "價目表 2026.xlsx", 3]] as const).map(([action, detail, hours]) =>
      st(db, "INSERT INTO audit (at, by_id, action, kind, target_id, detail) VALUES (?, 'secretary', ?, 'file', '', ?)", ago(hours), action, detail)),
  ]);
}
