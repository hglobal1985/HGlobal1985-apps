import { Redirect, useLocalSearchParams } from "expo-router";

/** 舊網址 /album/…：轉到 /finder/…（杜杜龍 2026-12-11 根目錄改名），後面的資料夾路徑與 ?k= 原樣帶過去。 */
export default function OldAlbumPathRoute() {
  const { path, k } = useLocalSearchParams<{ path: string[] | string; k?: string }>();
  const p = (Array.isArray(path) ? path : [path ?? ""]).filter(Boolean).map(encodeURIComponent).join("/");
  return <Redirect href={`/finder/${p}${k ? `?k=${encodeURIComponent(k)}` : ""}` as never} />;
}
