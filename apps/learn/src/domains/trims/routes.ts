/** 後台「切頭尾」的網址。 */
import { type Routes, get, post } from "../../kernel/router.ts";
import { cutTrim, keepTrim, listTrims, trimLines } from "./store.ts";

export const routes: Routes = [
  get("/admin/trims", "page:trims", listTrims),
  get("/admin/trims/:lesson/lines", "page:trims", trimLines),
  post("/admin/trims/:lesson", "page:trims", cutTrim),
  post("/admin/trims/:lesson/keep", "page:trims", keepTrim),
];
