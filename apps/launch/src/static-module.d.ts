// 部署時由 scripts/embed-static.mjs 產生，wrangler.jsonc 的 alias 指向 .generated/static-files.js。
declare module "learn:static" {
  export const files: Record<string, { type: string; data: string; br?: string }>;
}
// AVIF 解碼器（avif-decode.ts）：wrangler 打包時把 .wasm 變成已編譯的 WebAssembly 模組。
declare module "*.wasm" {
  const mod: WebAssembly.Module;
  export default mod;
}
