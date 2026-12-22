import { Redirect, useLocalSearchParams } from "expo-router";

/** /reel/代碼：首頁短影音的分享短網址（杜杜龍 2026-12-22）。轉到首頁短影音，第一支就是分享的那一段（/?c=代碼）。 */
export default function ReelShortRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: "/", params: { c: String(code ?? "") } }} />;
}
