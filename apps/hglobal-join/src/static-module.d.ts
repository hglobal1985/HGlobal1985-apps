// 部署時由 scripts/build-web.mjs 產生（wrangler.jsonc 的 alias 指向 .generated/web.js）：三個網頁（點餐、活動管理、登入回傳），CSS 與 JS 都已內嵌。
declare module "hglobal-join:web" {
  export const pages: { order: string; admin: string; done: string };
}
