/** 這裡什麼都沒有：圖示＋一句話＋下一步可以做什麼。不要只寫「沒有資料」。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Text } from "./text.tsx";
import { BY_WORD, byWord } from "./words.ts";
import { Trim } from "./trim.tsx";

export function EmptyState({ icon = "hg-seedling", title, body, action, compact }: { icon?: IconName; title: string; body?: string; action?: ReactNode; compact?: boolean }) {
  const { c, look, fs, sp, sz } = useTheme();
  const size = sz(compact ? 52 : 76);
  return (
    <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(compact ? 18 : 40), paddingHorizontal: sp(20) }}>
      <View style={{ width: size, height: size, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
        <Icon name={icon} size={compact ? 28 : 40} color={c.accentText} />
        {look.trim ? (
          <Trim>
            <look.trim.spot size={size} />
          </Trim>
        ) : null}
      </View>
      <Text variant="headline" center style={BY_WORD}>
        {byWord(title)}
      </Text>
      {body ? (
        <Text tone="muted" center style={[{ maxWidth: fs(420) }, { textWrap: "balance" } as object, BY_WORD]}>
          {typeof body === "string" ? byWord(body) : body}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: sp(6) }}>{action}</View> : null}
    </View>
  );
}
