/** 部署時才產生的檔（scripts/pack.mjs → .generated/front.js），wrangler.jsonc 的 alias 把名字接過去。 */
declare module "hg:front" {
  export const files: Record<string, string>;
}
