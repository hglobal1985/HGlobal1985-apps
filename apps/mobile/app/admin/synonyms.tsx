import { Redirect } from "expo-router";

/**
 * 設定 › 搜尋關聯詞的舊網址（杜杜龍 2026-11-25 起編輯器放在「搜尋與 AI 設定」頁）：直接轉過去。
 * 杜杜龍 2026-12-12 健康檢查：這一頁原本自己再放一份編輯器、又沒有檢查身分，訪客與一般會員打開會看到空的編輯畫面；改成只轉址，權限由「搜尋與 AI 設定」頁把關。
 */
export default function SynonymsScreen() {
  return <Redirect href="/admin/search-settings" />;
}
