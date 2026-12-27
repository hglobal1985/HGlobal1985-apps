/** 正在上傳：浮在工具列下面，每一頁都看得到；同時傳幾個都一樣高（杜杜龍 2026-12-18，docs/old-rules/chat.md）。用到才下載。 */
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { useDeviceInsets } from "@kit/theme/safe-area";
import { through } from "@kit/theme/through.ts";
import { barHeight, shadow, sideWidth } from "@kit/theme/tokens.ts";
import { IconButton, Overlay, Text } from "@kit/ui";
import { ProgressBar } from "@kit/ui/progress.tsx";
import { stopUploads, uploads } from "./uploads.ts";

export default function UploadBar() {
  const { c, sp, sz } = useTheme();
  const { side } = useLayout();
  const safe = useDeviceInsets();
  const list = uploads.use();
  const left = list.filter((u) => !u.done);
  if (!left.length) return null;
  const up = list.reduce((n, u) => n + u.up, 0) / list.length;
  const percent = `${Math.floor(up * 100)}%`;
  return (
    <Overlay label="正在上傳" level="mini" through>
      <View style={[{ paddingTop: safe.top + sz(barHeight) + 8, paddingLeft: (side ? sideWidth : 0) + 10, paddingRight: 10, alignItems: "center" }, through]}>
        <View {...({ dataSet: { in: "fade" } } as object)} style={{ width: "100%", maxWidth: 560, minHeight: sz(76), flexDirection: "row", alignItems: "center", gap: sp(6), paddingLeft: sp(14), borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, boxShadow: shadow.float }}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <Text bold lines={1}>
              {left[0]!.name}
              {left.length > 1 ? `，另有 ${left.length - 1} 個` : ""}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
              <View style={{ flex: 1 }}>
                <ProgressBar value={up} label={`正在上傳，${percent}`} />
              </View>
              <Text bold tone="accent" style={{ minWidth: sz(44), textAlign: "right" }}>
                {percent}
              </Text>
            </View>
          </View>
          <IconButton icon="close" size={30} label={left.length > 1 ? "全部取消上傳" : "取消上傳"} onPress={stopUploads} />
        </View>
      </View>
    </Overlay>
  );
}
