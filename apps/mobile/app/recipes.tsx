import { RecipeRedirect } from "@/features/recipes/recipe-tag";

/** /recipes：舊的「皇后鍋食譜」頁已停用（杜杜龍 2026-12-21 食譜搬進雲頻道），轉到「夥伴頻道共享 › 食譜」。 */
export default function RecipesRoute() {
  return <RecipeRedirect />;
}
