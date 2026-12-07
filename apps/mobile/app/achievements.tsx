import { Redirect } from "expo-router";

/** 「學習成就」舊頁已永久移除（杜杜龍 2026-12-07 併入「我」）；舊網址與舊通知轉到「我」的對應格子。 */
export default function Moved() {
  return <Redirect href={{ pathname: "/learning", params: { tab: "badges" } }} />;
}
