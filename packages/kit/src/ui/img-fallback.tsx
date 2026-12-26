/** 沒有圖、圖壞掉：放 App 圖示（書本幼苗）。不可以留空白方塊。 */
import { Image, View } from "react-native";

/** 和圖示的底色同一個綠，圖示放在寬框裡看不出接縫。 */
const GREEN = "#01481A";
export function ImgFallback() {
  return (
    <View aria-hidden style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", backgroundColor: GREEN }}>
      <Image source={require("../../assets/app-mark.webp")} resizeMode="contain" style={{ width: "auto", height: "100%", aspectRatio: 1, maxWidth: "100%" }} />
    </View>
  );
}
