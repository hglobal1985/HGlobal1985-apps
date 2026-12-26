/** 打包設定：把「從總名單拿」改寫成「直接拿那一個檔」，第一包才不會把全部元件都帶進來。 */
const { barrelPlugin } = require("./scripts/barrel.cjs");
const { oneCopy } = require("./scripts/one-copy.cjs");

module.exports = (api) => {
  const web = api.caller((c) => c?.platform === "web");
  return { presets: ["babel-preset-expo"], plugins: [[barrelPlugin, { web }], [oneCopy, { web }]] };
};
