/** 中心封面照片的順序：排第一的就是封面第一張。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EditSheet, flashText, fromPic, Img, SortList, Text } from "@kit/ui";
import { dayText } from "@shared/time.ts";
import type { Photo } from "@shared/walk/center.ts";

export default function OrderPhotos({ list, url, onClose }: { list: readonly Photo[]; url: string; onClose: () => void }) {
  const { sp } = useTheme();
  const [now, setNow] = useState([...list]);
  const save = async () => {
    await api("PUT", `${url}/photos/order`, { ids: now.map((x) => x.id) });
    void refresh(url, "/albums");
    flashText("已儲存");
  };
  return (
    <EditSheet title="照片的順序" subtitle="拖左邊的把手，排第一的是封面第一張" tall dirty={now.some((x, i) => x !== list[i])} onSave={save} onClose={onClose}>
      <SortList
        items={now}
        keyOf={(x) => x.id}
        label={(x) => `第 ${now.indexOf(x) + 1} 張照片`}
        onChange={setNow}
        render={(x, i) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
            <Img {...fromPic(x.pic)} w={96} ratio={16 / 9} radius={8} style={{ width: sp(112) }} />
            <Text style={{ flex: 1 }}>{`第 ${i + 1} 張${x.on ? `　${dayText(x.on)}` : ""}${x.video ? "　短片" : ""}`}</Text>
          </View>
        )}
      />
    </EditSheet>
  );
}
