/** 錯誤：狀態、代碼、給會員看的一句話。 */
import { UPGRADING_MSG } from "../../../../packages/shared/src/errors.ts";
import { NotConfigured } from "./jwt.ts";
import { Unfinished } from "./db.ts";

export class Fail extends Error {
  status: number;
  code: string;
  details: Record<string, unknown> | undefined;
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export function fail(status: number, code: string, message: string, details?: Record<string, unknown>): never {
  throw new Fail(status, code, message, details);
}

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

/** 任何錯誤 → 內部連線的回答。沒料到的錯誤一律說「正在升級中」，不把內部的事說出去。 */
export function failBody(e: unknown): { status: number; code: string; message: string; details?: Record<string, unknown> } {
  if (e instanceof Fail) return { status: e.status, code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) };
  // 409 不是 503：App 把 5xx 都說成「忙線中，請再試一次」，但這件事已經收下了，不用他再做一次
  if (e instanceof Unfinished) return { status: 409, code: "unfinished", message: e.message === "signup" ? "帳號正在準備，請過一分鐘再登入一次" : "已經收到，正在處理，請過一分鐘再看一次" };
  console.error(JSON.stringify({ event: e instanceof NotConfigured ? "not_configured" : "error", name: (e as Error)?.name, message: safeText((e as Error)?.message) }));
  return { status: 503, code: e instanceof NotConfigured ? "not_configured" : "id_busy", message: UPGRADING_MSG };
}
