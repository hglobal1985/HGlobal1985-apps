/**
 * 這個執行個體自己的記憶體：版本號、設定、目錄、名片、登入狀態。
 * 正式站整支程式共用一份；測試和本機的每個假環境各一份（env.MEMORY），才不會互相影響。
 * 不可以把「還沒做完的 Promise」放進來：別的請求等它會卡死（Cloudflare 的限制），只放做好的結果。
 */
import type { Env } from "./env.ts";

/** late＝什麼時候發現它已經舊了（背後正在重算）。 */
export type Slot = { stamp: string; value: unknown; late?: number };
export class Memory {
  versions: Record<string, number> = {};
  /** 上次讀版本號的時間。 */
  versionsAt = 0;
  readonly slots = new Map<string, Slot>();
  /** 先去拿過的快照（Base.ahead）：沒用到的不要每個請求都再拿一次。 */
  readonly asked = new Set<string>();
  /** 正在背後重算的名字（避免同一份同時算好幾次）。 */
  readonly building = new Set<string>();
  /** 短時間的小抄（名片、登入狀態…）：太多就把最舊的丟掉。 */
  readonly notes = new Map<string, { value: unknown; until: number }>();

  note<T>(key: string): T | undefined {
    const x = this.notes.get(key);
    if (!x) return undefined;
    if (x.until > Date.now()) return x.value as T;
    this.notes.delete(key);
    return undefined;
  }
  keep(key: string, value: unknown, ms: number): void {
    this.notes.delete(key);
    this.notes.set(key, { value, until: Date.now() + ms });
    if (this.notes.size > 5000) for (const k of [...this.notes.keys()].slice(0, 1000)) this.notes.delete(k);
  }
}
const SHARED = new Memory();
export const memoryOf = (env: Env): Memory => env.MEMORY ?? SHARED;
