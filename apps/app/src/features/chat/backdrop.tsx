/** 聊天室訊息後面的背景：過節的佈景才有，平常只有底色。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Trim } from "@kit/ui/trim.tsx";

export function Backdrop() {
  const Back = useTheme().look.trim?.chat.back;
  return Back ? (
    <Trim>
      {/* 截圖要知道底是什麼顏色（shot-paint.web.ts）。 */}
      <View {...({ dataSet: { chatBack: "" } } as object)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none" }}>
        <Back />
      </View>
    </Trim>
  ) : null;
}
