import { Redirect } from "expo-router";

/** 舊網址（預覽時給杜杜龍看的）：改到設定 › LINE 引導頁。 */
export default function OldOpenGuide() {
  return <Redirect href="/admin/open-guide" />;
}
