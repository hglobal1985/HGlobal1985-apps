/** 做出「其他圖示」那一包，放在 .expo/（不進版本庫）。 */
const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./barrel.cjs");

let done = {};
/** used＝只放程式裡真的有用到的（正式打包；伺服器給的圖示名稱也算，例如待辦、通知）；不然放全部（開發時加新圖示不用重跑）。 */
function iconPack(used) {
  if (done[used]) return done[used];
  const { packSource, usedIcons } = require(path.join(ROOT, "packages/kit/scripts/icons.mjs"));
  const dir = path.join(__dirname, "../.expo");
  const file = path.join(dir, used ? "icons-used.js" : "icons-all.js");
  const src = packSource(used ? usedIcons(["apps/app/app", "apps/app/pages", "apps/app/src", "packages/kit/src", "packages/skins", "packages/shared/src", "apps/learn/src"].map((d) => path.join(ROOT, d))) : undefined);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== src) fs.writeFileSync(file, src);
  return (done[used] = file);
}
module.exports = { iconPack };
