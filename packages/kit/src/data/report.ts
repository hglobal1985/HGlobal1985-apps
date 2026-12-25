/** 畫面當掉時悄悄告訴伺服器（後台「錯誤」看得到）。同一個錯誤一次打開只報一次。 */
import { api } from "./client.ts";

const told = new Set<string>();
export function reportCrash(e: unknown, where: string): void {
  const err = e instanceof Error ? e : new Error(String(e));
  const key = `${where}|${err.message}`;
  if (told.has(key) || told.size > 20) return;
  told.add(key);
  void api("POST", "/client-errors", { where, message: err.message.slice(0, 500), stack: (err.stack ?? "").slice(0, 4000) }).catch(() => undefined);
}
