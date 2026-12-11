import { AlbumPage } from "@/features/courses/album-page";

/** /finder（原 /album，杜杜龍 2026-12-11 改名）：「檔案與相簿」首頁（回到上次看的位置）。每個資料夾自己的網址（/finder/上一層…/這一層）在 finder/[...path].tsx。 */
export default function AlbumRoute() {
  return <AlbumPage />;
}
