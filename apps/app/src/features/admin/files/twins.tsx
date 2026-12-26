/** 可能重複的檔案：一組一張卡。只提醒，不會自動刪；看過不是重複的按一下，以後就不列。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, flashText, IconButton, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { DEPOT, type DepotFile, type DepotTwins } from "@shared/depot.ts";
import { agoText } from "@shared/time.ts";
import { DEPOT_API, factsOf, pathOf, times, TOUCHED, whereOf } from "./part.ts";
import { FilePic } from "./pics.tsx";

const again = () => void refresh(...TOUCHED);
/** 按了就生效，五秒內可以復原。 */
export async function act(path: string, body: Record<string, unknown>): Promise<void> {
  try {
    const { undo } = await api<{ undo: UndoInfo | null }>("POST", path, body);
    if (undo) undoBar(undo, again);
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  again();
}
export function Twins({ list }: { list: DepotTwins[] }) {
  if (!list.length) return <EmptyState icon="ph-check-circle-fill" title="沒有可能重複的檔案" body="內容一模一樣的，上傳時就只存一份；這裡只列看起來很像的。" />;
  return (
    <CardGrid min={340} max={2}>
      {list.map((t) => (
        <Group key={t.key} t={t} />
      ))}
    </CardGrid>
  );
}
function Group({ t }: { t: DepotTwins }) {
  const [busy, setBusy] = useState(false);
  const fine = async () => {
    setBusy(true);
    await act(`${DEPOT_API}/fine`, { key: t.key });
    setBusy(false);
  };
  return (
    <Card gap={10}>
      <Text variant="callout" bold tone="warning">
        {t.why === "name" ? "檔名一樣" : "影片一樣長"}
      </Text>
      <View>
        {t.files.map((f) => (
          <Row key={f.id} f={f} />
        ))}
      </View>
      <Button fullWidth size="small" variant="secondary" icon="checkmark" label="不是重複，不用再列" loading={busy} onPress={() => void fine()} />
    </Card>
  );
}
function Row({ f }: { f: DepotFile }) {
  const { c, sp } = useTheme();
  const used = [f.views ? `看過 ${times(f.views)} 次` : "", f.downloads ? `下載 ${times(f.downloads)} 次` : ""].filter(Boolean).join("・");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), borderTopWidth: 1, borderColor: c.border }}>
      <Press squeeze="row" label={`打開${f.name}`} onPress={() => go(pathOf(f))} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(10) }}>
        <FilePic f={f} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {f.name}
          </Text>
          <Text variant="caption" tone="accent" lines={2}>
            {whereOf(f)}
          </Text>
          <Text variant="caption" tone="muted">
            {[factsOf(f), `${agoText(f.at)}放的`, used].filter(Boolean).join("・")}
          </Text>
        </View>
      </Press>
      {f.from === "own" ? <IconButton danger icon="trash-outline" label={`刪除${f.name}`} onPress={() => void act("/locker/delete", { files: [f.id], owner: DEPOT })} /> : null}
    </View>
  );
}
