/** 這款服務從哪裡來、怎麼算、去哪裡訂。 */
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { Button, FormBlock, Text } from "@kit/ui";
import { YT_SOURCE as s } from "@shared/speech.ts";

export function Sources() {
  return (
    <FormBlock title="怎麼算">
      <View style={{ gap: 10 }}>
        <Text variant="callout">{s.price}</Text>
        <Text variant="callout" tone="muted">
          {s.extra}
        </Text>
        <Button fullWidth variant="secondary" icon="open-outline" label="訂免費方案" onPress={() => openOutside(s.pay)} />
        <Button fullWidth variant="secondary" icon="open-outline" label="打開服務的說明" onPress={() => openOutside(s.url)} />
        <Text variant="caption" tone="muted" selectable>
          {`主機：${s.host}`}
        </Text>
      </View>
    </FormBlock>
  );
}
