/** 樣式檔直接匯入（只有網頁版會用到）。 */
declare module "*.css";
/** 一整個資料夾的檔，用到才下載（打包工具提供的寫法，features/admin/pages.tsx 在用）。 */
declare namespace NodeJS {
  interface Require {
    context(dir: string, deep: boolean, name: RegExp, how: "lazy"): { (key: string): unknown; keys(): string[] };
  }
}
