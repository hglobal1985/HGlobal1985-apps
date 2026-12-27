/** 節日佈景的引導頁：過節那幾天，伺服器改送這一支（apps/learn/src/shell/fest.ts）。打包時一款一支：那一款有自己的 guide.ts 就用它的，沒有就自動套色。 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = new URL("./", import.meta.url);
/** 給 esbuild 的進入點。 */
export function bootEntry(id) {
  const start = 'import { start } from "../../apps/app/stage/guide/start.ts";\n';
  const own = existsSync(new URL(`${id}/guide.ts`, here));
  const contents = own ? `${start}import { GUIDE } from "./${id}/guide.ts";\nstart(GUIDE);` : `${start}import { autoGuide } from "./auto/guide.ts";\nimport { COLORS } from "./colors.ts";\nstart(autoGuide("${id}", "", COLORS["${id}"]));`;
  return { contents, resolveDir: fileURLToPath(here), loader: "ts" };
}
