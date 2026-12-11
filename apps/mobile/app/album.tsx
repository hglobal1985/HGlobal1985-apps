import { AlbumPage } from "@/features/courses/album-page";

/** /album：「檔案與相簿」首頁（回到上次看的位置）。每個資料夾自己的網址（/album/上一層…/這一層）在 album/[...path].tsx。 */
export default function AlbumRoute() {
  return <AlbumPage />;
}
