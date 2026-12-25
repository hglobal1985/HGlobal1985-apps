/** 測試用：讓 node 認得 @/ @kit/ @shared/ @member/ 這四個別名（和 tsconfig.json 一樣）。用法見 package.json 的 test。 */
import "../../../packages/kit/scripts/plain.mjs";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const ALIAS = { "@kit/": at("../../../packages/kit/src/"), "@shared/": at("../../../packages/shared/src/"), "@member/": at("../../../packages/member-kit/src/"), "@/": at("../src/") };
registerHooks({
  resolve(name, context, next) {
    for (const [head, dir] of Object.entries(ALIAS)) {
      if (!name.startsWith(head)) continue;
      const file = dir + name.slice(head.length);
      const hit = [file, `${file}.ts`, `${file}/index.ts`].find((f) => /\.\w+$/.test(f) && existsSync(f));
      if (hit) return next(pathToFileURL(hit).href, context);
    }
    return next(name, context);
  },
});
