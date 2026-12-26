/** 海報要抓的欄位：AI 讀完海報上的字，照這裡的欄位分好；改好以後可以把以前的也重新整理。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, Field, flashText, FormBlock, Menu, Text } from "@kit/ui";
import type { PosterField } from "@shared/settings/studio.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

const MAX = 20;
type Fields = { list: PosterField[] };
export default function Posters() {
  return (
    <SettingPage<Fields> code="posters" why={(v) => (v.list.some((x) => !x.name.trim()) ? "有一欄還沒有名稱" : new Set(v.list.map((x) => x.name.trim())).size < v.list.length ? "有兩欄的名稱一樣" : undefined)}>
      {(v, set, live) => <Cols left={<List list={v.list} put={(list) => set({ list })} />} right={<Old changed={v !== live && JSON.stringify(v) !== JSON.stringify(live)} />} />}
    </SettingPage>
  );
}
function List({ list, put }: { list: PosterField[]; put: (list: PosterField[]) => void }) {
  const { c, sp } = useTheme();
  const at = (i: number, patch: Partial<PosterField>) => put(list.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    put(next);
  };
  return (
    <FormBlock title={`${list.length} 個欄位`} hint="放不進任何一欄的字，會自動放在「其他內容」">
      {list.map((x, i) => (
        <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.border, paddingTop: i ? sp(12) : 0, gap: sp(8) }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(4) }}>
            <View style={{ flex: 1 }}>
              <Field label={`第 ${i + 1} 欄`} value={x.name} onChange={(name) => at(i, { name })} max={20} placeholder="例如：地點" />
            </View>
            <Menu
              label={`「${x.name || `第 ${i + 1} 欄`}」的更多動作`}
              items={[
                i > 0 && { label: "往上移", icon: "ph-arrow-up-bold", onPress: () => move(i, -1) },
                i < list.length - 1 && { label: "往下移", icon: "ph-arrow-down-bold", onPress: () => move(i, 1) },
                list.length > 1 && { label: "拿掉", icon: "ph-trash-bold", danger: true, onPress: () => put(list.filter((_, k) => k !== i)) },
              ]}
            />
          </View>
          <Field label="告訴 AI 這一欄放什麼" value={x.hint} onChange={(hint) => at(i, { hint })} max={120} multiline rows={1} />
        </View>
      ))}
      <Button fullWidth variant="secondary" icon="ph-plus-bold" label="加一欄" disabled={list.length >= MAX} why={list.length >= MAX ? `最多 ${MAX} 欄` : undefined} onPress={() => put([...list, { name: "", hint: "" }])} />
    </FormBlock>
  );
}
function Old({ changed }: { changed: boolean }) {
  const { data, reload } = useApi<{ n: number; busy: string | null }>("/admin/posters", { fresh: 0, poll: 20 });
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { n } = await api<{ n: number }>("POST", "/admin/posters/again", {});
      flashText(`開始重新整理 ${n} 張`, "good");
      void reload();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const n = data?.n ?? 0;
  return (
    <Card gap={10}>
      <Text variant="headline">以前讀過的海報</Text>
      <Text variant="callout" tone="muted">
        {data?.busy ? `正在整理：${data.busy}` : `有 ${n} 張。改了欄位以後，只有新的海報會照新的分；按下面這顆，以前的也會重新分一次，用每天的免費 AI 額度，字不用重讀。`}
      </Text>
      <Button fullWidth variant="secondary" icon="ph-arrows-clockwise-bold" label="以前的也重新整理" loading={busy || !!data?.busy} disabled={!n || changed} why={changed ? "先發布上面的修改" : undefined} onPress={() => void run()} />
    </Card>
  );
}
