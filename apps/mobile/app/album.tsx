import { Redirect } from "expo-router";

/** 舊網址 /album：「檔案與相簿」根目錄已改名 /finder（杜杜龍 2026-12-11），舊連結自動轉過去。 */
export default function OldAlbumRoute() {
  return <Redirect href="/finder" />;
}
