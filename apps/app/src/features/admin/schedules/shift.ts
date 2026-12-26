/** 2026-12 往後 n 個月。 */
export function shift(ym: string, n: number): string {
  const at = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
}
