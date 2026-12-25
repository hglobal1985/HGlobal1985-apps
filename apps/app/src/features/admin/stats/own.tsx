/** 杜杜龍自己的操作不算進統計：認得出哪幾台裝置是他的，也可以自己加上、拿掉；要看連自己的一起算，開關在這裡。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorLine, flashText, Icon, IconButton, Section, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { OwnDevice } from "@shared/stats.ts";
import { agoText } from "@shared/time.ts";
import { deviceFp } from "@/features/stats/track";
import { OWN_AT } from "./part.ts";

export function Own({ self, setSelf }: { self: boolean; setSelf: (v: boolean) => void }) {
  const { sp } = useTheme();
  const fp = deviceFp();
  const { data, error, reload } = useApi<{ list: OwnDevice[] }>(`${OWN_AT}?fp=${encodeURIComponent(fp)}`, { fresh: 0 });
  const [busy, setBusy] = useState(false);
  const list = data?.list ?? [];
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const add = () =>
    run(async () => {
      await api("POST", OWN_AT, { fp });
      await refresh(OWN_AT);
      flashText("這一台之後不算進統計");
    });
  const drop = (d: OwnDevice) =>
    run(async () => {
      const r = await api<{ undo: UndoInfo }>("POST", `${OWN_AT}/off`, { fp: d.fp });
      await refresh(OWN_AT);
      undoBar(r.undo, () => void refresh(OWN_AT));
    });
  return (
    <Section title="不算你自己的操作" look="plain">
      <Card gap={0}>
        <SwitchRow label="把我自己的也算進來" sub="只有這一頁這樣看，不會改到別的地方" value={self} onChange={setSelf} />
        <View style={{ gap: sp(10), paddingTop: sp(8) }}>
          <Text variant="caption" tone="muted">
            你登入時的操作本來就不算。下面這幾台，沒登入、用無痕看也認得出是你；同一款手機在別人家不會認錯。
          </Text>
          {error ? <ErrorLine message={error} onRetry={reload} /> : null}
          {list.map((d) => (
            <View key={d.fp} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
              <Icon name={/desktop/.test(d.fp) ? "ph-desktop" : "ph-device-mobile"} size={22} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="callout" bold lines={1}>
                  {d.label}
                  {d.here ? "（這一台）" : ""}
                </Text>
                <Text variant="caption" tone="muted">
                  {d.fixed ? "你登記的" : "登入過自動記住的"}・{agoText(d.at)}用過
                </Text>
              </View>
              <IconButton icon="close" label={`${d.label}不是我的`} disabled={busy} onPress={() => void drop(d)} />
            </View>
          ))}
          {fp && data && !list.some((d) => d.here && d.fixed) ? <Button variant="secondary" label="把這一台算成我的" loading={busy} onPress={() => void add()} /> : null}
        </View>
      </Card>
    </Section>
  );
}
