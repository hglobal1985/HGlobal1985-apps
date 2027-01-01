/** 本機示範：示範一中心的課表（橫的、直的各一張）、照片、活動照片、海報。圖用程式畫的，不用另外放檔案。 */
import type { Env } from "../src/kernel/env.ts";
import { pic, type Rgb } from "./demo-covers.ts";

const [GREEN, GOLD, WINE, SEA, SAND]: Rgb[] = [[14, 92, 56], [214, 168, 60], [128, 32, 52], [24, 86, 140], [235, 225, 205]];
export async function seedCenter(env: Env): Promise<void> {
  const put = async (key: string, w: number, h: number, a: Rgb, b: Rgb) => {
    await env.MEDIA.put(key, pic(w, h, a, b), { httpMetadata: { contentType: "image/png" } });
    return key;
  };
  const run = (sql: string, ...v: (string | number)[]) => env.DB.prepare(sql).bind(...v).run();
  for (const [ym, w, h] of [["2027-01", 1410, 1000], ["2026-12", 1000, 1410]] as const)
    await run("INSERT INTO center_schedules (unit_id, ym, pic_key, shape, at) VALUES ('u1', ?, ?, ?, '2026-12-20T00:00:00.000Z')", ym, await put(`schedule/u1/${ym}.png`, w, h, SAND!, GOLD!), w / h);
  const photo = async (id: string, kind: string, target: string, use: string, w: number, h: number, a: Rgb, b: Rgb) =>
    run("INSERT INTO photos (id, kind, target_id, use, file_key, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '2026-12-01T00:00:00.000Z')", id, kind, target, use, await put(`center/u1/${id}.png`, w, h, a, b), w, h);
  await photo("dc1", "center", "u1", "cover", 960, 540, GREEN!, GOLD!);
  await photo("dc2", "center", "u1", "cover", 960, 540, SEA!, SAND!);
  await photo("dc3", "center", "u1", "cover", 540, 960, WINE!, GOLD!);
  await photo("dc4", "center", "u1", "edm", 600, 800, WINE!, SEA!);
  for (let i = 0; i < 5; i++) await photo(`dc2${i}`, "center", "u1", "cover", i % 2 ? 960 : 600, i % 2 ? 720 : 800, [GREEN, SEA, WINE, GOLD, SAND][i]!, [GOLD, WINE, SAND, SEA, GREEN][i]!);
  for (let i = 0; i < 3; i++) await photo(`dc3${i}`, "center", "u1", "edm", 600, 800, [SEA, GOLD, GREEN][i]!, [SAND, WINE, GOLD][i]!);
  await run("UPDATE courses SET edm_key = ? WHERE id = 'w-two'", await put("edm/w-two/demo.png", 600, 800, GREEN!, SEA!));
  await run("INSERT INTO center_info (unit_id, address, parking_json, updated_at) VALUES ('u1', '示範市一路 1 號 3 樓', ?, '') ON CONFLICT DO NOTHING", JSON.stringify([{ name: "示範停車場", url: "https://maps.example/1", min: 3 }, { name: "大樓停車場", url: "https://maps.example/2", min: 1 }]));
  await run("UPDATE versions SET n = n + 1");
}
