import { Redirect } from "expo-router";

/** 批改只有一個入口：「切換作業」視窗每份作業的第一顆「批改」鈕（杜杜龍 2026-12-02）；這個舊的批改清單頁直接回首頁。 */
export default function ReviewTab() {
  return <Redirect href="/" />;
}
