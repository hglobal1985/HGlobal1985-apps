/** 網址 → app/ 裡的哪一個檔（純函式，測試看 tests/shell.test.ts）。寫死的字優先，再來 [名字]，最後 [...其他]。 */
export type Entry = { key: string; re: RegExp };
const partsOf = (key: string): string[] => key.replace(/^\.\//, "").replace(/(\.web|\.native)?\.[jt]sx?$/, "").split("/").filter((p) => p !== "index" && !/^\(.*\)$/.test(p));
/** 網址裡的名字：namesIn("./backups/[day].tsx", "/backups/2026-12-25") → { day: "2026-12-25" }。 */
export function namesIn(key: string, path: string): Record<string, string> {
  const real = path.split(/[?#]/)[0]!.split("/").filter(Boolean);
  return Object.fromEntries(partsOf(key).flatMap((p, i) => (/^\[\w+\]$/.test(p) && real[i] ? [[p.slice(1, -1), decodeURIComponent(real[i]!)]] : [])));
}
export function entries(keys: readonly string[]): Entry[] {
  return keys
    .filter((k) => !/(^|\/)(_layout|\+[\w-]+)(\.web|\.native)?\.[jt]sx?$/.test(k))
    .map((key) => {
      const parts = partsOf(key);
      const re = new RegExp(`^/${parts.map((p) => (p.startsWith("[...") ? ".+" : p.startsWith("[") ? "[^/]+" : p.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/")}/?$`);
      // 越明確的越前面。
      return { key, re, score: `${parts.map((p) => (p.startsWith("[...") ? "2" : p.startsWith("[") ? "1" : "0")).join("")}3` };
    })
    .sort((a, b) => a.score.localeCompare(b.score))
    .map(({ key, re }) => ({ key, re }));
}
export function matcher(keys: readonly string[]): (path: string) => string | null {
  const list = entries(keys);
  return (path) => {
    const clean = path.split(/[?#]/)[0] || "/";
    return list.find((x) => x.re.test(clean))?.key ?? null;
  };
}
