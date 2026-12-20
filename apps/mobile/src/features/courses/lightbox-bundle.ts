/**
 * 看圖放大視窗裡的「相簿資料夾」與「圖片資訊」整包（杜杜龍 2026-12-08 深度健康檢查）：
 * 這兩塊（連同食譜專區、相簿管理）要點開看圖才會用到，不放進每個人開網站都要下載的主程式。
 * 規則同 admin-bundle.ts：全部經由同一個入口，打包工具才不會把它們搬回主程式；要用請從 lightbox-parts.tsx 取，不要直接 import 原檔。
 */
export { LightboxLibrary } from "@/features/courses/lightbox-library";
export { EdmInfoPanel } from "@/features/courses/edm-info";
export { RecipeEditor } from "@/features/recipes/recipe-editor";
export { RecipeDetailView } from "@/features/recipes/recipe-zone";
export { RecipeZone } from "@/features/recipes/recipe-zone";
