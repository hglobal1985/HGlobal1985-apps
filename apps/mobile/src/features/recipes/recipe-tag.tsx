import { Redirect } from "expo-router";
import { tagPath, type FileHome } from "@/api/client";
import { useApi } from "@/state/session";
import { LoadingView } from "@/ui";

/** 食譜搬進杜杜龍的 LINE 雲頻道、貼「食譜」標籤（杜杜龍 2026-12-21）：食譜的入口一律開「夥伴頻道共享 › 食譜」標籤頁。 */
export const RECIPE_TAG_NAME = "食譜";
export function useRecipeTag() {
  const { data } = useApi<FileHome>("/files/home");
  const b = data?.brands.find((x) => x.kind === "cat" && x.name === RECIPE_TAG_NAME);
  return { loaded: !!data, count: b?.count ?? 0, href: b ? tagPath(b) || "/files" : "/files" };
}
/** 舊的食譜網址（/recipes、/recipe/編號）：舊的食譜頁已停用，直接轉到食譜標籤頁。 */
export function RecipeRedirect() {
  const t = useRecipeTag();
  return t.loaded ? <Redirect href={t.href as never} /> : <LoadingView />;
}
