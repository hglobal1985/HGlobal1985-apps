/**
 * 用量保全（hglobal-guard）：Cloudflare 用量快超過時會喊停。
 * 只有背景工作可以問；會員登入、看課、讀內容、報名都不可以問它。問不到＝照常做。
 */
import type { Base } from "./base.ts";

export type Pause = { at: number; reason: string };
export async function pausedBy(b: Base): Promise<Pause | null> {
  const kept = b.mem.note<{ p: Pause | null }>("guard");
  if (kept) return kept.p;
  if (!b.env.GUARD) return null;
  try {
    const p = await Promise.race([b.env.GUARD.paused("learn"), new Promise<null>((ok) => setTimeout(() => ok(null), 5000))]);
    b.mem.keep("guard", { p }, 30_000);
    return p;
  } catch {
    return null;
  }
}
