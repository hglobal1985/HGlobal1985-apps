/** 測試用：讓 node 認得「./shelf」這種不寫副檔名的平台檔（打包時網頁拿 shelf.web.ts、手機拿 shelf.ts；測試拿手機那一份）。 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(name, context, next) {
    if (/^\.\.?\//.test(name) && !/\.\w+$/.test(name) && context.parentURL?.startsWith("file:") && !context.parentURL.includes("/node_modules/")) {
      const hit = [".ts", ".tsx", "/index.ts"].map((x) => new URL(name + x, context.parentURL)).find((u) => existsSync(fileURLToPath(u)));
      if (hit) return next(hit.href, context);
    }
    return next(name, context);
  },
});
