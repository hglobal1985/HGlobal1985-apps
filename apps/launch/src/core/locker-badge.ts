import type { D1Database } from "../d1.ts";
import { fieldDefinitions, parseCentralBadge, rankFieldOf } from "../central.ts";
import type { CentralBadgeRaw } from "../central-lookups.ts";

type Opt = { value?: unknown; badge_url?: unknown; badge?: CentralBadgeRaw; badges?: { set?: unknown; badge_url?: unknown; badge?: CentralBadgeRaw }[] };

/**
 * 白金獎銜徽章圖網址（杜杜龍 2026-12-16：LINE 上傳成功卡片「寰宇白金以上」的圖示改成白金獎銜徽章）。
 * LINE 那邊沒有會員登入，讀不到中央的獎章清單，所以會員打開 App（GET /me）時用全站預設的獎章清單記下來，
 * 存在 ui_settings 的 locker_platinum_badge（一天最多更新一次）。中央兩種格式都認：選項上的 badge_url，或 badges[]（每套樣式一張，取第一張有效的）。
 * 讀不到就維持舊的，卡片退回用 🎖️。
 */
export async function rememberPlatinumBadge(db: D1Database, token: string): Promise<void> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'locker_platinum_badge'").first<{ value: string }>().catch(() => null);
  const old = row ? (JSON.parse(row.value) as { url?: string; at?: string }) : null;
  if (old?.at && Date.now() - Date.parse(old.at) < 86_400_000) return;
  const opt = ((rankFieldOf(await fieldDefinitions(token))?.options ?? []) as Opt[]).find((o) => o.value === "Platinum");
  if (!opt) return;
  const url = parseCentralBadge(opt.badge_url, opt.badge as CentralBadgeRaw)?.url ?? (opt.badges ?? []).map((b) => parseCentralBadge(b.badge_url, b.badge as CentralBadgeRaw)?.url).find(Boolean);
  if (!url) return;
  const value = JSON.stringify({ url, at: new Date().toISOString() });
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES ('locker_platinum_badge', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(value).run();
}
