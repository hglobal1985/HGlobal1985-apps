/** 接好了沒有：系統自己一項一項試（打得開嗎、轉得回來嗎、收得到通知嗎、有人登入過嗎）。 */
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, flashText, FormBlock, Icon, Text } from "@kit/ui";
import type { AppCheck } from "@shared/id-api.ts";

/** auto＝剛接上的，打開就先檢查一次。 */
export function CheckCard({ id, auto }: { id: string; auto: boolean }) {
  const [list, setList] = useState<AppCheck[] | null>(null);
  const [busy, setBusy] = useState(auto);
  const look = useCallback(async () => {
    try {
      setList((await api<{ checks: AppCheck[] }>("POST", "/id/apps/check", { id })).checks);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  }, [id]);
  useEffect(() => {
    if (auto) void look();
  }, [auto, look]);
  const bad = list?.filter((x) => x.ok === false).length ?? 0;
  return (
    <FormBlock title="接好了沒有" hint={list ? (bad ? `有 ${bad} 項要處理` : "檢查過的都沒問題") : "按一下，系統自己一項一項試。"}>
      {list?.map((x) => <CheckLine key={x.what} x={x} />)}
      <Button fullWidth variant="secondary" icon="checkmark-circle-outline" label={list ? "再檢查一次" : "檢查看看"} loading={busy} onPress={() => (setBusy(true), void look())} />
    </FormBlock>
  );
}
function CheckLine({ x }: { x: AppCheck }) {
  const { c, sp } = useTheme();
  const [icon, color, say] = x.ok ? (["checkmark-circle", c.success, "好了"] as const) : x.ok === false ? (["close-circle", c.danger, "還不行"] as const) : (["ellipse-outline", c.textMuted, "還看不出來"] as const);
  return (
    <View accessible aria-label={`${x.what}：${say}`} style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(8) }}>
      <Icon name={icon} size={22} color={color} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{x.what}</Text>
        {x.why || x.ok === null ? (
          <Text variant="caption" tone={x.ok === false ? "danger" : "muted"}>
            {x.why ?? "還沒有人用過，看不出來"}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
