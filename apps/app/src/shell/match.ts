/** 網址 → app/ 裡的哪一個檔（純函式，測試看 tests/shell.test.ts）。寫死的字優先，再來 [名字]，最後 [...其他]。 */
export type Entry = { key: string; re: RegExp };
export function entries(keys: readonly string[]): Entry[] {
  return keys
    .filter((k) => !/(^|\/)(_layout|\+[\w-]+)(\.web|\.native)?\.[jt]sx?$/.test(k))
    .map((key) => {
      const parts = key.replace(/^\.\//, "").replace(/(\.web|\.native)?\.[jt]sx?$/, "").split("/").filter((p) => p !== "index" && !/^\(.*\)$/.test(p));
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
