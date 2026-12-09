import { useState } from "react";
import { Image, View, type ImageProps } from "react-native";
import { ThumbFallback } from "./thumb-fallback";

const uriOf = (s: ImageProps["source"]) => (s && typeof s === "object" && !Array.isArray(s) ? (s as { uri?: string }).uri : undefined);

/**
 * 封面圖失聯保護（杜杜龍 2026-12-09 永久）：用法和 react-native 的 Image 完全一樣（`import { SafeImage as Image } from "@/ui/safe-image"`），
 * 網址的圖片載入失敗（檔案被刪、網址壞掉、連不上）時，原地換成 App 圖示預設封面（ThumbFallback），不會留下空白方塊。
 * 所有顯示封面、縮圖、EDM、相簿照片的地方都用它；大頭照（會退回文字或預設頭像）、獎章、編輯器裡的預覽不用。換了網址會重新嘗試。
 */
function Safe(props: ImageProps) {
  const uri = uriOf(props.source);
  const [bad, setBad] = useState<string | null>(null);
  if (uri && bad === uri) {
    return (
      <View style={[props.style as object, { overflow: "hidden" }]} accessibilityLabel={props.accessibilityLabel}>
        <ThumbFallback />
      </View>
    );
  }
  return (
    <Image
      {...props}
      onError={(e) => {
        if (uri) setBad(uri);
        props.onError?.(e);
      }}
    />
  );
}

export const SafeImage = Object.assign(Safe, { getSize: Image.getSize, getSizeWithHeaders: Image.getSizeWithHeaders, prefetch: Image.prefetch, queryCache: Image.queryCache, resolveAssetSource: Image.resolveAssetSource });
