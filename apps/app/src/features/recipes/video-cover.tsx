/** 影片還沒按播放的樣子：縮圖＋大播放鈕。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Img, Press } from "@kit/ui";

export function VideoCover({ type, id, title, onPress }: { type: "youtube" | "gj"; id: string; title: string; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press squeeze="row" label={`播放影片：${title}`} onPress={onPress} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14, overflow: "hidden", backgroundColor: "black" }}>
      {type === "youtube" ? <Img src={`https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`} w={480} fill /> : null}
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: sz(64), height: sz(64), borderRadius: 99, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
          <Icon name="play" size={34} color={c.textOnAccent} />
        </View>
      </View>
    </Press>
  );
}
