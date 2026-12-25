/** 打包設定。別名（@/ @kit/ @shared/ @member/）由 Expo 自己讀 tsconfig.json，不用在這裡再寫一次。 */
const fs = require("node:fs");
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { barrelKey, ROOT } = require("./scripts/barrel.cjs");
const { iconPack } = require("./scripts/icon-pack.cjs");
const { fileLite, packageLite } = require("./scripts/web-lite.cjs");

const config = getDefaultConfig(__dirname);
const ICONS = path.join(ROOT, "packages/kit/src/ui/icons/pack");
const real = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const go = real ?? context.resolveRequest;
  // 「其他圖示」那一包：開發時給全部，打包時只給程式裡真的有用到的。
  if (name.endsWith("/pack") && path.resolve(path.dirname(context.originModulePath), name) === ICONS) return { type: "sourceFile", filePath: iconPack(!context.dev) };
  if (platform !== "web") return go(context, name, platform);
  const swap = packageLite(name, context.originModulePath);
  if (swap) return { type: "sourceFile", filePath: swap };
  const hit = go(context, name, platform);
  if (process.env.HG_WHO && hit.type === "sourceFile" && new RegExp(process.env.HG_WHO).test(hit.filePath)) console.log("WHO", name, "←", context.originModulePath);
  const file = hit.type === "sourceFile" && fileLite(hit.filePath);
  return file ? { type: "sourceFile", filePath: file } : hit;
};
// 總名單改了，之前編譯好的要重做。
config.cacheVersion = `${config.cacheVersion ?? ""}|${barrelKey()}`;
fs.mkdirSync(path.join(__dirname, ".expo"), { recursive: true });
module.exports = config;
