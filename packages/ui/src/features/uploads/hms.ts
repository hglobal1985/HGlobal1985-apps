/** 時間軸區間用的「時：分：秒」輸入（影音上傳模組專用）。 */
export type Hms = { h: string; m: string; s: string };

/** 時間軸一律存整數秒（杜杜龍 2026-12-13 回報：紅線停在小數秒按「設為開始／結束」出現 58.4989 秒，被判格式錯誤不能存）：顯示時先去掉小數。 */
export const toHms = (sec: number | null): Hms => {
  if (sec == null) return { h: "", m: "", s: "" };
  const t = Math.max(0, Math.floor(sec));
  return { h: String(Math.floor(t / 3600)), m: String(Math.floor((t % 3600) / 60)), s: String(t % 60) };
};

/** 秒欄位有小數（例如舊畫面填進來的 58.4989）也接受，直接捨去成整數秒；時、分仍必須是整數。 */
export const fromHms = ({ h, m, s }: Hms): number | null | "invalid" => {
  if (!h.trim() && !m.trim() && !s.trim()) return null;
  const [a, b, c] = [h, m, s].map((x) => (x.trim() ? Number(x) : 0));
  if (![a, b].every((n) => Number.isInteger(n) && n >= 0) || !(Number.isFinite(c) && c >= 0) || b > 59 || c >= 60) return "invalid";
  return a * 3600 + b * 60 + Math.floor(c);
};

export const formatDuration = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h} 小時 ${m} 分 ${s} 秒` : `${m} 分 ${s} 秒`;
};
