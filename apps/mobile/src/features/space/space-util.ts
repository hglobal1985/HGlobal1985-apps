/** Line雲端頻道的小工具：幾天前、數量縮寫、影片長度（杜杜龍 2026-12-21）。 */
export function agoText(iso: string, now = Date.now()): string {
  const t = Date.parse(iso && !iso.includes("T") ? `${iso.replace(" ", "T")}Z` : iso);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return "剛剛";
  if (m < 60) return `${m} 分鐘前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小時前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  if (d < 365) return `${Math.floor(d / 30)} 個月前`;
  return `${Math.floor(d / 365)} 年前`;
}
export function countText(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000) / 10}萬`;
  return String(Math.max(0, n));
}
export function durationText(sec: number): string {
  if (!sec || sec <= 0) return "";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}
