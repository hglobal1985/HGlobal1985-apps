/** 每一款服務從哪裡來：正式名稱、作者、網頁、主機、免費多少（舊網站就有，杜杜龍 2026-12-27 要找回來）。沒有在用的也列。 */
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, FormBlock, Text } from "@kit/ui";
import { YT_SOURCE, YT_WAYS, type YtWay } from "@shared/speech.ts";

export function Sources() {
  const { c, sp } = useTheme();
  const list = Object.keys(YT_SOURCE) as YtWay[];
  return (
    <FormBlock title="每一款的來源" hint="RapidAPI 上同名的服務很多，以主機名稱為準。">
      <View>
        {list.map((way, i) => {
          const s = YT_SOURCE[way];
          return (
            <View key={way} style={{ gap: sp(4), paddingVertical: sp(12), borderBottomWidth: i < list.length - 1 ? 1 : 0, borderColor: c.border }}>
              <Text bold>{YT_WAYS[way]}</Text>
              <Text variant="callout">{`正式名稱：${s.name}`}</Text>
              <Text variant="callout">{`作者：${s.by}`}</Text>
              <Text variant="callout" tone="muted">
                {s.free}
              </Text>
              <Text variant="caption" tone="muted" selectable>
                {`主機：${s.host}`}
              </Text>
              <Text variant="caption" tone="muted" selectable>
                {`網址：${s.url}`}
              </Text>
              <Button fullWidth size="small" variant="secondary" icon="open-outline" label={`打開 ${s.name}`} onPress={() => openOutside(s.url)} />
            </View>
          );
        })}
      </View>
    </FormBlock>
  );
}
