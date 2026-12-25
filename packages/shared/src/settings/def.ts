/** 後台設定的登記方式：每一項有預設值和整理函式，讀出來一定是完整、合法的（docs/new/02-伺服器.md）。 */
export type SettingDef<T> = {
  /** 還沒設定過時用的。 */
  def: T;
  /** 整理資料庫或後台送來的值：缺的補預設、超出範圍的拉回來。 */
  clean: (v: unknown) => T;
  /** true＝前台一打開就要用到，跟著 /boot 一起給（不可以放機密）。 */
  front?: boolean;
};
export const setting = <T,>(def: T, clean: (v: unknown) => T = (v) => (v === undefined || v === null ? def : (v as T)), front = false): SettingDef<T> => ({ def, clean, front });

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** 一組「數字和開關」的設定：照預設值的型別整理，limits 給每個數字的範圍。 */
export function shape<T extends Record<string, unknown>>(def: T, limits: Partial<Record<keyof T, [min: number, max: number]>> = {}): (v: unknown) => T {
  return (v) => {
    const s = obj(v);
    const out: Record<string, unknown> = { ...def };
    for (const k of Object.keys(def)) {
      const x = s[k];
      if (x === undefined || x === null) continue;
      if (typeof def[k] === "number") {
        const n = Number(x);
        const [lo, hi] = limits[k] ?? [-Infinity, Infinity];
        if (Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, n));
      } else if (typeof def[k] === typeof x) out[k] = x;
    }
    return out as T;
  };
}
