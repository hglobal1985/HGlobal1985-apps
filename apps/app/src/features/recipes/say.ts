/** 食譜幾頁都會用到的：改過以後要重抓哪些、開始寫一道新的。 */
import { refresh } from "@kit/data";

/** 改過食譜：列表、那一道、相簿都要跟著變。 */
export const freshRecipes = () => refresh("/recipes", "/lists", "/todos");
