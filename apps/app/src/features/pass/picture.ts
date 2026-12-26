/** 通行證存成圖片（手機 App 版還不能畫圖）：請他截圖，條碼一樣掃得到。網頁版是 picture.web.ts。 */
import { flashText } from "@kit/ui";
import type { PassFace } from "./page.tsx";

export async function passPicture(_: PassFace): Promise<boolean> {
  flashText("請直接截圖，截下來的條碼一樣掃得到", "plain");
  return false;
}
