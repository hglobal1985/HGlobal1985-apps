// 共用回收桶（杜杜龍 2026-12-20）：換掉、刪掉的圖片與雲頻道檔案先進回收桶 30 天才真的刪。
// 舊測試要確認「檔案已從雲端儲存刪掉」時，先用這個把回收桶當成已過期、清乾淨，再數檔案。
import type { Env } from "../src/d1.ts";

export async function flushTrash(env: Env): Promise<void> {
  const { purgeImageTrash } = await import("../src/core/image-store.ts");
  const { purgeExpiredTrash } = await import("../src/core/files.ts");
  await env.DB.prepare("UPDATE image_trash SET purge_at = '2000-01-01'").run();
  await env.DB.prepare("UPDATE file_trash SET purge_at = '2000-01-01'").run();
  for (let i = 0; i < 20; i++) {
    await purgeImageTrash(env, env.DB);
    await purgeExpiredTrash(env, env.DB);
    const left = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM image_trash) + (SELECT COUNT(*) FROM file_trash) AS n").first<{ n: number }>();
    if (!left?.n) break;
  }
}
