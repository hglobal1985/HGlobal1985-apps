/** 國旗相關的「延後下載」唯一入口（2026-12-04）：交誼廳（ada-flags-lazy.tsx）與首頁（ada-home.tsx）都只能 import() 這一個檔，
 * 打包時 61 國國旗資料才會整包分到一個獨立檔案；若多個入口各自 import()，打包工具會把共用的部分放回主程式。 */
export { FlagDepth } from "./ada-flags";
export { CountryLabel, FlagBunting } from "./ada-flag-bunting";
export { AMWAY_MARKETS } from "./ada-flag-data";
