/**
 * 會員 Email（杜杜龍 2026-12-20）：註冊表單的 Email 欄位與「資料缺漏」判斷前後端共用這一份。
 * - 「真的 Email」＝格式正確，而且不是 Apple「隱藏我的電子郵件」產生的代轉信箱（privaterelay.appleid.com）。
 *   代轉信箱寄得到信，但看不出是誰，所以當成「還沒拿到 Email」：表單顯示「請輸入 Email」讓會員自己填。
 * - 安麗事業經營者必填；安麗會員消費者、非安麗會員選填。
 */
const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,63}$/;

export function emailFormatOk(s: string): boolean {
  const v = s.trim();
  return v.length <= 254 && EMAIL_RE.test(v);
}

/** 有沒有拿到「真的 Email」（不是空白、格式正確、不是 Apple 代轉信箱）。 */
export function realEmail(s: string | null | undefined): boolean {
  const v = (s ?? "").trim().toLowerCase();
  return !!v && emailFormatOk(v) && !/@privaterelay\.appleid\.com$/.test(v);
}

/** 常見信箱網域打錯字（gmial.com、gmail.con…）：回建議的正確寫法，沒打錯回 null。 */
const DOMAINS = ["gmail.com", "yahoo.com.tw", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "me.com", "msn.com", "livemail.tw"];
export function emailTypoHint(s: string): string | null {
  const v = s.trim().toLowerCase();
  const at = v.lastIndexOf("@");
  if (at < 1) return null;
  const dom = v.slice(at + 1);
  if (!dom || DOMAINS.includes(dom)) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const d of DOMAINS) {
    const k = dist(dom, d);
    if (k < bestD) (bestD = k), (best = d);
  }
  return best && bestD <= 2 ? `${v.slice(0, at)}@${best}` : null;
}
function dist(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
