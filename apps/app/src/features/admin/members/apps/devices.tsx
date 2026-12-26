/** 確認本人用的裝置：鑰匙、暫停、停用這些事，要用登記過的手機或電腦（指紋、臉部、密碼鎖）確認。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, FormBlock, ListRow, SkeletonRows, Text } from "@kit/ui";
import { agoText } from "@shared/time.ts";
import { idGet } from "../data.ts";
import { APPS } from "./say.ts";
import { confirmMe, type MyKeys, sureAct } from "./sure.ts";

const BACK = `${APPS}?tab=devices`;
export default function Devices() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<MyKeys>(idGet("keys/list", {}));
  if (!data) return loading ? <SkeletonRows count={3} /> : <ErrorView fail={fail!} onRetry={reload} />;
  const drop = (id: string) => sureAct(BACK, "keys/drop", { id }, "拿掉了，要用再登記一次");
  return (
    <View style={{ gap: sp(14) }}>
      <Text tone="muted">換鑰匙、暫停或停用一款 App 這種大事，要用指紋、臉部或螢幕鎖確認是你本人。確認一次，十分鐘內都算。</Text>
      <FormBlock title="登記過的裝置">
        {data.list.map((k, i) => (
          <ListRow
            key={k.id} dense icon="finger-print" title={k.name} subtitle={`${agoText(k.at)}登記・${k.lastAt ? `${agoText(k.lastAt)}用過` : "還沒用過"}`} line={i < data.list.length - 1}
            right={<Button size="small" variant="ghost" label="拿掉" onPress={() => void drop(k.id)} />}
          />
        ))}
        {data.list.length ? null : <EmptyState icon="finger-print" title="還沒有登記" body="第一次要確認的時候，會請你登記這支手機或電腦。" compact />}
        <Button fullWidth variant="secondary" icon="add" label={data.list.length ? "再登記一個裝置" : "登記這個裝置"} onPress={() => void confirmMe(BACK, true)} />
      </FormBlock>
    </View>
  );
}
