/** 我的一份清單（/me/lists/編號）：和分享出去的是同一頁，只是上一層不同。 */
import { useLocalSearchParams } from "expo-router";
import { ListView } from "./list-view.tsx";

export default function MyListPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ListView id={id} up="/me/lists" />;
}
