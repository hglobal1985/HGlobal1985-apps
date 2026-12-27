/** 每一款佈景還欠哪幾樣：npm run skins。部署完也會自己列出來（apps/learn/scripts/deploy.mjs）。 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CARDS } from "./cards.ts";
import { debtOf } from "./slots.ts";

/** 經典校園就是網站本身，永遠是齊的。 */
export const debts = async () =>
  Promise.all(CARDS.filter((x) => x.id !== "classic").map(async ({ id, name }) => {
    const at = new URL(`./${id}/done.ts`, import.meta.url);
    return { id, name, list: debtOf(existsSync(at) ? (await import(at.href)).DONE : {}) };
  }));
export const debtText = async () =>
  (await debts()).map((x) => (x.list.length ? `佈景「${x.name}」還欠 ${x.list.length} 樣（輪到它上場前要補齊）：${x.list.map((s) => `${s.name}${s.why === "還沒做" ? "" : `（${s.why}）`}`).join("、")}` : `佈景「${x.name}」都做齊了`)).join("\n");
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await debtText());
