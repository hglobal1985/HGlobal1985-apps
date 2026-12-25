/** 皇后鍋食譜：列表、投稿、審核、分類、短網址（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { recipePage, recipeTiles, recipesPage } from "./data.ts";
import { addRecipePhoto, dropDrafts, orderRecipePhotos, recipeTodos, removeRecipe, removeRecipePhoto, reviewRecipe, saveRecipe, setAuthor, startRecipe, tellRecipe, undos } from "./edit.ts";
import { addKind, removeKind, setKinds, undoKind } from "./kinds.ts";
import { recipeAt, recipeOg } from "./links.ts";
import { tables } from "./tables.ts";

export const recipes: Domain = {
  name: "recipes",
  tables,
  routes: [
    get("/recipes", "guest", recipesPage),
    get("/recipes/:id", "guest", recipePage),
    post("/recipes", "ready", startRecipe),
    put("/recipes/:id", "ready", saveRecipe),
    del("/recipes/:id", "ready", removeRecipe),
    post("/recipes/:id/review", "ready", reviewRecipe),
    put("/recipes/:id/author", "ready", setAuthor),
    post("/recipes/:id/photos", "ready", addRecipePhoto),
    put("/recipes/:id/photos/order", "ready", orderRecipePhotos),
    del("/recipes/:id/photos/:pid", "ready", removeRecipePhoto),
    post("/recipe-kinds", "ready", addKind),
    put("/recipe-kinds", "ready", setKinds),
    del("/recipe-kinds/:id", "ready", removeKind),
  ],
  undos: { ...undos, "recipes.kind": undoKind },
  todos: [recipeTodos],
  tiles: recipeTiles,
  at: recipeAt,
  card: recipeOg,
  jobs: { "recipes.tell": { label: "通知食譜投稿和審核結果", lane: "fast", maxTries: 5, run: tellRecipe } },
  crons: [{ name: "recipes.drafts", label: "清掉開了沒寫的食譜草稿", every: "daily@03:40", run: dropDrafts }],
};
