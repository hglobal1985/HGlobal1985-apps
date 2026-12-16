import type { D1Database } from "../d1.ts";

/**
 * 白金獎銜徽章圖網址（杜杜龍 2026-12-16：LINE 上傳成功卡片「寰宇白金以上」的圖示改成白金獎銜徽章）。
 * LINE 那邊沒有會員登入，讀不到中央的獎章清單，所以會員打開 App（GET /me）時，直接用「我」頁已經讀好的獎銜徽章對照表
 * （rankBadges，畫面上顯示獎章用的同一份，確定讀得到）裡 Platinum 那張記下來，存在 ui_settings 的 locker_platinum_badge（一天最多更新一次）。
 * 讀不到就維持舊的，卡片退回用 🎖️。
 */
export async function rememberPlatinumBadge(db: D1Database, url: string | null | undefined): Promise<void> {
  if (!url || !/^https:\/\//.test(url)) return;
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'locker_platinum_badge'").first<{ value: string }>().catch(() => null);
  const old = row ? (JSON.parse(row.value) as { url?: string; at?: string }) : null;
  if (old?.url === url && old.at && Date.now() - Date.parse(old.at) < 86_400_000) return;
  const value = JSON.stringify({ url, at: new Date().toISOString() });
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES ('locker_platinum_badge', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(value).run();
}
