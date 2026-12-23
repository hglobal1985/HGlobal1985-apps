import { lazyPart } from "@/lib/lazy-part";

/** 引導頁「用到才下載」：一般在瀏覽器開網站的人不用下載這些花草程式。 */
export const OpenGuide = lazyPart(() => import("./open-guide"), "OpenGuide");
