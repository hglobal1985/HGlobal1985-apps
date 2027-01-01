/** 海報的順序：拖左邊的把手；第一張就是直式封面。和相簿的「照片的順序」同一種面板。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { EditSheet, Img, SortList, Text } from "@kit/ui";
import { picOf } from "./pics.ts";

export default function OrderPosters({ all, onDone, onClose }: { all: readonly string[]; onDone: (list: string[]) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const [now, setNow] = useState([...all]);
  return (
    <EditSheet title="海報的順序" subtitle="拖左邊的把手；排在第一張的就是直式封面" tall dirty={now.some((k, i) => k !== all[i])} onSave={async () => onDone(now)} onClose={onClose}>
      <SortList
        items={now}
        keyOf={(k) => k}
        label={(k) => `第 ${now.indexOf(k) + 1} 張海報`}
        onChange={setNow}
        render={(k, i) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
            <Img src={picOf(k)} w={72} ratio={3 / 4} radius={8} style={{ width: sp(60) }} />
            <Text bold={!i} style={{ flex: 1 }}>{i ? `第 ${i + 1} 張` : "直式封面"}</Text>
          </View>
        )}
      />
    </EditSheet>
  );
}
