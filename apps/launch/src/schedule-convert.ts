/**
 * 課表圖的存檔格式（杜杜龍 2026-12-09「為什麼 R2 儲存格式不是套用我指定的 AVIF 壓縮規範」）：
 * 課表也會出現在相簿（課表相簿），所以一律套用「設定 › 儲存空間管理 › 相簿照片」的存檔格式與畫質（預設 AVIF、畫質 60），
 * 長邊沿用 EDM 的上限（課表有小字，預設 2048）。
 * 相簿照片設成「不啟用」時，才照舊存成 JPEG（EDM 畫質）。
 *
 * 舊的 JPEG／PNG 課表由排程（每 10 分鐘）分批自動轉檔：換新檔名（副檔名跟著格式）、版本 +1（縮圖網址跟著更新）、刪掉舊檔；
 * 上傳時間不動。轉失敗的記在 ui_settings「schedule_convert_fail」不再重試。相簿格式設成 JPEG 時不轉。
 */
import type { Env } from "./d1.ts";
import { renameForType, shrinkImage } from "./image-store.ts";
import { loadConfig } from "./ui-config.ts";
import { dropImage } from "./core/image-store.ts";
import { pausedNow } from "./core/guard.ts";

type Fmt = "jpeg" | "webp" | "avif";
export const scheduleOverride = (app: { albumScope: "off" | "all"; albumFormat: Fmt; albumQuality: number }): { format: Fmt; quality: number } | undefined =>
  app.albumScope === "off" ? undefined : { format: app.albumFormat, quality: app.albumQuality };

/** 新的課表檔名（上傳與轉檔共用）：副檔名跟著實際格式。 */
export const scheduleKey = (type: string): string => `schedule/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${renameForType("x.jpg", type).split(".").pop()}`;

const FAIL_KEY = "schedule_convert_fail";

/** 排程呼叫：把舊的 JPEG／PNG 課表轉成相簿存檔格式。budgetSec＝這次最多跑幾秒。回傳這次轉好的張數。 */
export async function convertSchedules(env: Env, budgetSec = 120): Promise<number> {
  const db = env.DB;
  const bucket = env.MEDIA;
  if (!bucket || !env.IMAGES?.info) return 0;
  const target = scheduleOverride((await loadConfig(db)).app);
  if (!target || target.format === "jpeg") return 0;
  const { results } = await db
    .prepare("SELECT center_key AS ck, ym, image_key AS k FROM center_schedules WHERE image_key LIKE '%.jpg' OR image_key LIKE '%.jpeg' OR image_key LIKE '%.png' ORDER BY ym DESC LIMIT 300")
    .all<{ ck: string; ym: string; k: string }>();
  if (!results.length) return 0;
  const failRow = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(FAIL_KEY).first<{ value: string }>();
  const failed = new Set<string>(failRow ? (JSON.parse(failRow.value) as string[]) : []);
  const queue = results.filter((r) => !failed.has(r.k));
  if (!queue.length) return 0;
  const until = Date.now() + budgetSec * 1000;
  let done = 0;
  let newFail = false;
  const one = async (r: { ck: string; ym: string; k: string }) => {
    try {
      const obj = await bucket.get(r.k);
      if (!obj) throw new Error("missing");
      const type = obj.httpMetadata?.contentType ?? "image/jpeg";
      const shrunk = await shrinkImage(env, await new Response(obj.body).arrayBuffer(), type, "edm", false, target);
      if (shrunk.type !== `image/${target.format}`) throw new Error("convert_failed"); // 沒有轉成（圖片轉檔服務失敗）
      const key = scheduleKey(shrunk.type);
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      // 轉檔期間有人換了同月課表：不覆蓋，丟掉這次轉好的檔
      const res = await db.prepare("UPDATE center_schedules SET image_key = ?, version = version + 1 WHERE center_key = ? AND ym = ? AND image_key = ?").bind(key, r.ck, r.ym, r.k).run();
      if (res.meta?.changes) {
        await dropImage(env, r.k);
        done++;
      } else await bucket.delete(key).catch(() => undefined);
    } catch (e) {
      console.log("schedule_convert_failed", r.k, e instanceof Error ? e.message : String(e));
      failed.add(r.k);
      newFail = true;
    }
  };
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      // 先問、再拿下一張（四個一起做，問完時可能已經被別人拿走）
      while (Date.now() < until && !(await pausedNow())) {
        const next = queue.shift();
        if (!next) break;
        await one(next);
      }
    }),
  );
  if (newFail)
    await db
      .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(FAIL_KEY, JSON.stringify([...failed]))
      .run();
  return done;
}
