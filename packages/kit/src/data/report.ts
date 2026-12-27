/** 畫面出錯時悄悄告訴伺服器（後台「系統健康」看得到）。同一個錯誤一次打開只報一次。 */
import { api } from "./client.ts";
import { broken } from "./errors.ts";

const told = new Set<string>();
export function reportCrash(e: unknown, extra = "", page = ""): void {
  const err = e instanceof Error ? e : new Error(String(e));
  const key = `${extra}|${err.message}`;
  if (told.has(key) || told.size > 20) return;
  told.add(key);
  void api("POST", "/client-errors", { page, kind: "crash", message: err.message.slice(0, 400), extra: extra.slice(0, 300), stack: (err.stack ?? "").slice(0, 1200) }).catch(() => undefined);
}
broken.tell = (e) => reportCrash(e, "shown", (globalThis as { location?: { pathname?: string } }).location?.pathname ?? "");
