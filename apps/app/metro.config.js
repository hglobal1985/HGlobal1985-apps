/** 打包設定。別名（@/ @kit/ @shared/ @member/）由 Expo 自己讀 tsconfig.json，不用在這裡再寫一次。 */
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { barrelKey, ROOT } = require("./scripts/barrel.cjs");
const { iconPack } = require("./scripts/icon-pack.cjs");
const { fileLite, packageLite } = require("./scripts/web-lite.cjs");

const config = getDefaultConfig(__dirname);
const ICONS = path.join(ROOT, "packages/kit/src/ui/icons/pack");
const real = config.resolver.resolveRequest;
const WHO = process.env.HG_WHO ? new RegExp(process.env.HG_WHO) : null;
config.resolver.resolveRequest = (context, name, platform) => {
  const go = real ?? context.resolveRequest;
  // 「其他圖示」那一包：開發時給全部，打包時只給程式裡真的有用到的。
  if (name.endsWith("/pack") && path.resolve(path.dirname(context.originModulePath), name) === ICONS) return { type: "sourceFile", filePath: iconPack(!context.dev) };
  if (platform !== "web") return go(context, name, platform);
  if (name === "hg-chunks") return { type: "sourceFile", filePath: path.join(path.dirname(require.resolve("expo/package.json")), "build/async-require/index.js") };
  const swap = packageLite(name, context.originModulePath);
  if (swap) return { type: "sourceFile", filePath: swap };
  const hit = go(context, name, platform);
  // 查「是誰把這個檔帶進來的」：HG_WHO=檔名的一部分 npm run size -w @hg/app
  if (WHO && hit.type === "sourceFile" && WHO.test(hit.filePath)) console.log("帶進來的是", name, "←", context.originModulePath);
  const file = hit.type === "sourceFile" && fileLite(hit.filePath, context.originModulePath);
  return file ? { type: "sourceFile", filePath: file } : hit;
};
// 中文照原樣放在程式檔裡，不要換成 \uXXXX（一個字從 3 個位元組變 6 個）。
config.transformer.minifierConfig = { ...config.transformer.minifierConfig, output: { ...config.transformer.minifierConfig?.output, ascii_only: false } };
// 總名單改了，之前編譯好的要重做。
config.cacheVersion = `${config.cacheVersion ?? ""}|${barrelKey()}`;
// 圖示包要在打包工具掃描檔案之前先寫好，不然它會說找不到。
iconPack(true);
iconPack(false);
module.exports = config;
