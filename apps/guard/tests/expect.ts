/** 測試用的小工具：從會員中心搬來的測試原本用 vitest 寫，這裡補上用到的那幾種比對，內容一個字都不用改。 */
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

type Match = { match(v: unknown): boolean };
const isMatch = (x: unknown): x is Match => typeof x === "object" && x !== null && typeof (x as Match).match === "function" && !(x instanceof RegExp);
function same(a: unknown, b: unknown, loose = false): boolean {
  if (isMatch(b)) return b.match(a);
  if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length && b.every((x, i) => same(a[i], x, loose));
  if (b && typeof b === "object") {
    if (!a || typeof a !== "object") return false;
    const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
    return Object.keys(loose ? y : { ...x, ...y }).every((k) => same(x[k], y[k], loose));
  }
  return isDeepStrictEqual(a, b);
}
const has = (a: unknown, b: unknown) => (typeof a === "string" ? a.includes(String(b)) : (a as unknown[]).some((x) => same(x, b)));
export function expect(a: unknown) {
  const make = (want: boolean) => {
    const say = (ok: boolean, b?: unknown) => {
      if (ok !== want) assert.fail(`${want ? "" : "不應該"}比對不上\n得到：${JSON.stringify(a)}\n應該：${JSON.stringify(b)}`);
    };
    return {
      toBe: (b: unknown) => say(Object.is(a, b), b),
      toBeNull: () => say(a === null, null),
      toEqual: (b: unknown) => say(same(a, b), b),
      toMatchObject: (b: unknown) => say(same(a, b, true), b),
      toContain: (b: unknown) => say(has(a, b), b),
      toMatch: (b: RegExp) => say(b.test(String(a)), String(b)),
      toHaveLength: (n: number) => say((a as { length: number }).length === n, n),
      toBeCloseTo: (b: number, digits = 2) => say(Math.abs(Number(a) - b) < 10 ** -digits / 2, b),
    };
  };
  return { ...make(true), not: make(false) };
}
expect.stringContaining = (s: string): Match => ({ match: (v) => typeof v === "string" && v.includes(s) });
expect.stringMatching = (r: RegExp): Match => ({ match: (v) => typeof v === "string" && r.test(v) });
expect.arrayContaining = (list: unknown[]): Match => ({ match: (v) => Array.isArray(v) && list.every((x) => has(v, x)) });
