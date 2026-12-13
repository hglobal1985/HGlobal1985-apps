/** 時間軸區間用的「時：分：秒」輸入（影音上傳模組專用）。 */
export type Hms = { h: string; m: string; s: string };

/**
 * 開始／結束可以定位到「格」（杜杜龍 2026-12-13：秒數要能精準到逐格微調的那一格，1 格＝1/30 秒）：
 * 秒數一律存到小數點後 3 位（毫秒）；秒欄位可以填小數（例如 58.433），時、分仍必須是整數。
 */
export const roundMs = (sec: number) => Math.round(sec * 1000) / 1000;

export const toHms = (sec: number | null): Hms => {
  if (sec == null) return { h: "", m: "", s: "" };
  const t = roundMs(Math.max(0, sec));
  const whole = Math.floor(t);
  return { h: String(Math.floor(whole / 3600)), m: String(Math.floor((whole % 3600) / 60)), s: String(roundMs(t - Math.floor(whole / 60) * 60)) };
};

export const fromHms = ({ h, m, s }: Hms): number | null | "invalid" => {
  if (!h.trim() && !m.trim() && !s.trim()) return null;
  const [a, b, c] = [h, m, s].map((x) => (x.trim() ? Number(x) : 0));
  if (![a, b].every((n) => Number.isInteger(n) && n >= 0) || !(Number.isFinite(c) && c >= 0) || b > 59 || c >= 60) return "invalid";
  return roundMs(a * 3600 + b * 60 + c);
};

export const formatDuration = (raw: number) => {
  const sec = Math.floor(raw); // 長度說明只寫到整秒
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h} 小時 ${m} 分 ${s} 秒` : `${m} 分 ${s} 秒`;
};
