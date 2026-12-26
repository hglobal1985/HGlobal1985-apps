/** 分享出去的清單（/會員編號/網址名稱）。 */
import type { ShortProps } from "@/shell/short.tsx";
import { ListView } from "./list-view.tsx";

export default function SharedListPage({ id }: ShortProps) {
  return <ListView id={id} up="/find" />;
}
