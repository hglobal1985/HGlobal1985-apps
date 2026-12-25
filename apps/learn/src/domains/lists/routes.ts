import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { addBackdrop, backdropList, removeBackdrop, setBackdrops } from "./backdrops.ts";
import { changeList, createList, listMarks, listStats, myLists, noteItem, orderItems, orderLists, putItem, removeList } from "./mine.ts";
import { copyList, hitList, listPage, shareList } from "./view.ts";

export const routes: Routes = [
  get("/lists", "member", myLists),
  post("/lists", "ready", createList),
  get("/lists/marks", "member", listMarks),
  put("/lists/order", "ready", orderLists),
  /** 清單一律公開：訪客拿到網址也看得到。 */
  get("/lists/:id", "guest", listPage),
  put("/lists/:id", "ready", changeList),
  del("/lists/:id", "ready", removeList),
  get("/lists/:id/stats", "member", listStats),
  put("/lists/:id/items", "ready", putItem),
  put("/lists/:id/items/order", "ready", orderItems),
  put("/lists/:id/items/:item", "ready", noteItem),
  post("/lists/:id/hit", "guest", hitList, { calm: true }),
  post("/lists/:id/share", "ready", shareList),
  post("/lists/:id/copy", "ready", copyList),
  get("/list-backdrops", "member", backdropList),
  post("/admin/list-backdrops", "page:list-backdrops", addBackdrop),
  put("/admin/list-backdrops", "page:list-backdrops", setBackdrops),
  del("/admin/list-backdrops/:id", "page:list-backdrops", removeBackdrop),
];
