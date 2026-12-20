import { lazyPart } from "@/lib/lazy-part";

/** 看圖視窗的相簿資料夾、圖片資訊（含食譜專區，相簿資料夾裡會用到）：用到才下載（原因見 lightbox-bundle.ts）。 */
const bundle = () => import("./lightbox-bundle");
export const LightboxLibrary = lazyPart(bundle, "LightboxLibrary");
export const EdmInfoPanel = lazyPart(bundle, "EdmInfoPanel");
export const RecipeEditor = lazyPart(bundle, "RecipeEditor");
export const RecipeDetailView = lazyPart(bundle, "RecipeDetailView");
export const RecipeZone = lazyPart(bundle, "RecipeZone");
