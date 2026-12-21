import { RecipeRedirect } from "@/features/recipes/recipe-tag";

/** /recipe/編號：舊的食譜頁已停用（杜杜龍 2026-12-21），轉到「夥伴頻道共享 › 食譜」。 */
export default function RecipeRoute() {
  return <RecipeRedirect />;
}
