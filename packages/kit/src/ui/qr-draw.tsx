/** 行動條碼的圖（用到才下載，從 qr-code.tsx 拿）。白底黑點，深色模式也一樣，手機才掃得到。 */
import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";
import { Glow } from "./glow";
import { Path, Svg } from "./svg";

export type QrProps = { text: string; size?: number; label?: string };
export default function QrDraw({ text, size = 220, label = "行動條碼" }: QrProps) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const count = q.getModuleCount();
    let path = "";
    for (let y = 0; y < count; y++)
      for (let x = 0; x < count; x++) {
        if (!q.isDark(y, x)) continue;
        let len = 1;
        while (x + len < count && q.isDark(y, x + len)) len++;
        path += `M${x} ${y}h${len}v1h-${len}z`;
        x += len;
      }
    return { n: count, d: path };
  }, [text]);
  return (
    <View role="img" aria-label={label} style={{ width: size, height: size, padding: size * 0.05, borderRadius: 14, backgroundColor: "white" }}>
      <Glow />
      <Svg width="100%" height="100%" viewBox={`0 0 ${n} ${n}`} style={{ position: "relative" }} {...({ shapeRendering: "crispEdges" } as object)}>
        <Path d={d} fill="black" />
      </Svg>
    </View>
  );
}
