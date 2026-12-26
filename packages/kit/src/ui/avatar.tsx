/** 人的頭像：圓形，沒有照片時用名字的第一個字。右下角可以疊獎章。 */
import { View } from "react-native";
import type { Badge } from "../../../shared/src/member.ts";
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "./icon";
import { Img } from "./img";
import { Press } from "./press";
import { RankBadge } from "./rank-badge.tsx";
import { Text } from "./text.tsx";

export type AvatarProps = {
  name: string;
  src: string | null | undefined;
  size?: number;
  /** 疊在右下角的獎章。 */
  badge?: Badge | null;
  /** 外圈的顏色（正在線上、選中）。 */
  ring?: string;
  href?: string;
  onPress?: () => void;
  /** 大小固定，不跟著平板、簡單畫面放大。 */
  fixed?: boolean;
};
export function Avatar({ name, src, size = 44, badge, ring, href, onPress, fixed }: AvatarProps) {
  const { c, sz } = useTheme();
  const px = fixed ? size : sz(size);
  // 還沒填本名的寫「（未填本名）」、空白的名字：畫一個人，不要秀出半個括號
  const first = /^[（(]/.test(name.trim()) ? "" : [...name.trim()][0];
  const face = (
    <View style={{ width: px, height: px }}>
      <View style={{ width: px, height: px, borderRadius: px, borderWidth: ring ? 2 : 0, borderColor: ring, padding: ring ? 2 : 0 }}>
        <View style={{ flex: 1, borderRadius: px, overflow: "hidden", backgroundColor: c.accentSoft }}>
          <Img
            src={src}
            w={px}
            fill
            avatar
            clear
            fallback={
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                {first ? (
                  <Text fixed bold style={{ fontSize: px * 0.42, lineHeight: px * 0.56, color: c.accentText }}>
                    {first}
                  </Text>
                ) : (
                  <Icon name="person" size={px * 0.5} color={c.accentText} fixed />
                )}
              </View>
            }
          />
        </View>
      </View>
      {badge ? (
        <View style={{ position: "absolute", right: -px * 0.1, bottom: -px * 0.08 }}>
          <RankBadge badge={badge} width={px * 0.42} />
        </View>
      ) : null}
    </View>
  );
  return href || onPress ? (
    <Press href={href} onPress={onPress} label={name}>
      {face}
    </Press>
  ) : (
    face
  );
}
