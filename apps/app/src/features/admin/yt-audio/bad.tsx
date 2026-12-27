/** 拿不到聲音的影片：為什麼、再試一次、從手機傳聲音。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, flashText, FormBlock, Press, SheetRow, Text, useSheetDismiss } from "@kit/ui";
import type { YtBad } from "@shared/speech.ts";
import { agoText } from "@shared/time.ts";
import { Giving, useGive } from "../speech/give.tsx";

const PATH = "/admin/yt-audio";
const FIRST = 8;
async function retry(video?: string): Promise<void> {
  try {
    const { n } = await api<{ n: number }>("POST", `${PATH}/again`, video ? { video } : {});
    flashText(n ? `${n > 1 ? `${n} 支` : ""}排到最前面了，會照今天剩下的次數再拿一次` : "正在拿了，等一下再看");
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  await refresh(PATH);
}

export function Bad({ list }: { list: YtBad[] }) {
  const { c, sp } = useTheme();
  const [all, setAll] = useState(false);
  const [one, setOne] = useState<YtBad | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = all ? list : list.slice(0, FIRST);
  return (
    <FormBlock title={`拿不到的 ${list.length} 支`} hint="試了幾次都沒拿到，不會再自己去試，免得白白用掉次數。點一支可以再試，或從手機傳聲音。">
      <View>
        {shown.map((x, i) => (
          <Press key={x.video} squeeze="row" onPress={() => setOne(x)} label={`${x.title}，${x.note}`} style={{ paddingVertical: sp(10), gap: 2, borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderColor: c.border }}>
            <Text bold lines={2}>
              {x.title}
            </Text>
            <Text variant="callout">{x.note}</Text>
            <Text variant="caption" tone="muted">{`試了 ${x.tries} 次・${agoText(x.at)}`}</Text>
          </Press>
        ))}
      </View>
      {list.length > FIRST ? <Button fullWidth variant="ghost" label={all ? "收起來" : `看全部 ${list.length} 支`} onPress={() => setAll(!all)} /> : null}
      <Button
        fullWidth
        variant="secondary"
        icon="refresh"
        label={list.length > 1 ? `${list.length} 支全部再試一次` : "再試一次"}
        loading={busy}
        onPress={() => {
          setBusy(true);
          void retry().finally(() => setBusy(false));
        }}
      />
      {one ? (
        <BottomSheet title={one.title} subtitle={one.note} onClose={() => setOne(null)}>
          <One x={one} />
        </BottomSheet>
      ) : null}
    </FormBlock>
  );
}
function One({ x }: { x: YtBad }) {
  const close = useSheetDismiss();
  const give = useGive(`yt:${x.video}`, () => {
    close();
    void refresh(PATH);
  });
  if (give.sent !== null) return <Giving sent={give.sent} />;
  return (
    <View>
      <SheetRow icon="refresh" title="再試一次" subtitle="排到最前面，會用掉一次" onPress={() => (void retry(x.video), close())} />
      {give.row}
      {x.path ? <SheetRow icon="open-outline" title="打開這一筆教材" subtitle="看看影片是不是設成私人、或已經刪掉了" href={x.path} chevron /> : null}
    </View>
  );
}
