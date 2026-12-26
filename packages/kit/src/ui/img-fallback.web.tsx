/** 沒有圖、圖壞掉：放 App 圖示（網頁版）。說明看 img-fallback.tsx。用瀏覽器自己的圖片，第一次下載才不用帶一整套圖片元件。 */
import { View } from "react-native";
import { MARK_URL } from "./app-mark.web.tsx";

const GREEN = "#01481A"; // 規矩例外：App 圖示本身的底色，深色模式也不變
export function ImgFallback() {
  return (
    <View aria-hidden style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", backgroundColor: GREEN }}>
      <img src={MARK_URL} alt="" draggable={false} style={{ height: "100%", maxWidth: "100%", aspectRatio: "1", objectFit: "contain" }} />
    </View>
  );
}
