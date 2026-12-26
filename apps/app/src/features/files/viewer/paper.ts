/** 看檔案時檔案自己的顏色：紙是白的、試算表有灰格線、四周是暗的，和佈景、深淺色都沒有關係。 */
export const paper = {
  /** 檔案四周、上下兩條。 */
  wall: "#2a2d2c",
  strip: "#141716",
  sheet: "#ffffff",
  ink: "#1c1f1e",
  /** 文件的桌面（紙和紙中間）。 */
  desk: "#e9ecea",
  /** 試算表的格線、欄名列號。 */
  line: "#d5dcd8",
  head: "#dfe5e1",
  headLine: "#c3ccc7",
  headInk: "#4a544f",
} as const;
