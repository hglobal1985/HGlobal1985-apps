/**
 * 登入代碼（state）＝亂數＋「登入前的頁面」（杜杜龍 2026-12-22：陳大有綁定 LINE 鬼打牆）。
 * 手機有兩個瀏覽器時，在 Chrome 按「用 LINE 登入」，LINE App 認證完會回到手機「預設」的瀏覽器（例如三星瀏覽器），
 * 那一邊沒有「登入進行中」的暫存，就不知道原本要去哪一頁。把頁面一起放進 state，回到哪個瀏覽器都接得下去。
 * 只放站內路徑，不放 nonce 或任何憑證（nonce 仍然只留在原本的瀏覽器，別人攔到網址也無法登入）。
 */
const MAX = 300;
export const safePath = (p: string) => (p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") ? p : "/");

export function stateWithReturn(random: string, returnTo: string): string {
  const path = safePath(returnTo);
  if (path === "/" || path === "/me") return random; // 沒有特別要去哪一頁
  const tail = btoa(path.replace(/[^\x21-\x7e]+/gu, encodeURIComponent)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return tail.length > MAX ? random : `${random}.${tail}`;
}

/** 從 state 取回登入前的頁面；沒有或格式不對回 null。 */
export function returnFromState(state: string | null): string | null {
  const tail = state?.split(".")[1];
  if (!tail) return null;
  try {
    const path = atob(tail.replace(/-/g, "+").replace(/_/g, "/"));
    const safe = safePath(path);
    return safe === "/" ? null : safe;
  } catch {
    return null;
  }
}
