/**
 * 紀錄用的錯誤文字：信箱、電話、編號、名字都先遮掉（紀錄不可以有個資）。
 * 第一個雙引號以後整段拿掉：解析失敗時，JavaScript 會把原文抄進訊息裡。
 */
export function safeText(message: unknown): string {
  return String(message ?? "")
    .slice(0, 2000)
    .replace(/["“”`][\s\S]*$/, "…")
    .replace(/'[^']*'?/g, "…")
    .replace(/https?:\/\/\S+/gi, "<網址>")
    .replace(/\S+@\S+/g, "<信箱>")
    .replace(/[A-Za-z0-9_-]{12,}/g, (w) => (/\d/.test(w) || w.length > 40 ? "<編號>" : w))
    .replace(/[A-Za-z]{0,3}\d[\d-]{2,}[A-Za-z0-9-]*/g, "<數字>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}
