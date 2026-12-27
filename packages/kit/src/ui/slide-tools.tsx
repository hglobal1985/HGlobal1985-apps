/** 滑動列打開以後的那一排小工具：上面圖示、下面名稱；已經開著的有底色。 */
import { createContext, useContext } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { flashText } from "./flash.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { labelSize, type SlideAct } from "./slide-row-types.ts";
import { Text } from "./text.tsx";

/** 每一顆多寬（滑動列告訴它的）。 */
export const SlideCell = createContext(60);
export function SlideTools({ acts }: { acts: readonly SlideAct[] }) {
  const { c, fs, sz } = useTheme();
  const cell = useContext(SlideCell);
  const size = Math.min(...acts.map((a) => labelSize(fs(13), cell, [...a.label].length)));
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.surface }}>
      {acts.map((a) => (
        <Press
          key={a.key}
          label={a.why ? `${a.label}，${a.why}` : a.label}
          {...({ "aria-pressed": !!a.on } as object)}
          onPress={() => (a.why ? flashText(a.why) : a.onPress())}
          style={{ flex: 1, minWidth: 0, margin: 3, borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: a.on ? c.accentSoft : undefined, opacity: a.why ? 0.55 : 1 }}
        >
          <Icon fixed name={a.icon} size={Math.min(sz(24), cell * 0.5)} color={a.on ? c.accentText : c.textMuted} />
          <Text fixed bold={a.on} lines={1} style={{ fontSize: size, lineHeight: Math.round(size * 1.35), color: a.on ? c.accentText : c.text }}>
            {a.label}
          </Text>
        </Press>
      ))}
    </View>
  );
}
