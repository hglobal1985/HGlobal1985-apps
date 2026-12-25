/** 樣式檔直接匯入（只有網頁版會用到）。 */
declare module "*.css";

interface Window {
  /** 伺服器先畫的外框：App 第一頁畫好時叫它收掉（apps/app/stage/run/frame.ts）。 */
  __shellDone?: () => void;
}
