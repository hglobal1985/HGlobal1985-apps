/** 一次換整組獎章：選一批 PNG，照檔名自動對到獎銜，看過再換。整組一起換，樣子才會一致。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Img, ListRow, type Picked, pickFiles, Text } from "@kit/ui";
import type { RankView } from "@shared/id-api.ts";
import type { SetView } from "./index.tsx";
import { putWhole, sortFiles } from "./put.ts";

export function WholeSet({ set, ranks, onClose }: { set: SetView; ranks: readonly RankView[]; onClose: () => void }) {
  const { sp, sz } = useTheme();
  const [files, setFiles] = useState<Picked[]>([]);
  const [step, setStep] = useState(0);
  const [bad, setBad] = useState<string[]>([]);
  const { ok, unknown } = sortFiles(files, ranks);
  const left = ranks.filter((r) => r.active && r.badges[set.id]?.own && !ok.some((x) => x.rank.code === r.code));
  const run = async () => {
    const miss = await putWhole(set.id, ok, setStep);
    setStep(0);
    if (miss.length) return (setBad(miss), setFiles([]));
    onClose();
  };
  return (
    <BottomSheet title={`換「${set.name}」整組`} tall onClose={onClose}>
      <Text tone="muted">選去背的 PNG，檔名用獎銜的中文或英文，例如「鑽石.png」「Founders_Diamond.png」。大小、位置系統自己量。</Text>
      <Button fullWidth variant={ok.length ? "secondary" : "primary"} icon="images-outline" label={files.length ? "重新選" : "選圖片"} disabled={!!step} onPress={() => void pickFiles({ many: true, accept: "image/png" }).then((x) => x.length && (setFiles(x), setBad([])))} />
      {bad.length ? <Text tone="danger">這幾顆沒換成：{bad.join("；")}</Text> : null}
      {unknown.length ? <Text tone="warning">看不出是哪個獎銜（不會用）：{unknown.join("、")}</Text> : null}
      {ok.length && left.length ? <Text tone="warning">這幾個沒有新圖，會繼續用舊的：{left.map((r) => r.name).join("、")}</Text> : null}
      <View>
        {ok.map(({ rank, file }) => (
          <ListRow key={rank.code} dense title={rank.name} subtitle={file.name} leading={<Img src={file.uri} fit="contain" clear style={{ width: sz(44), height: sz(44) }} />} line />
        ))}
      </View>
      {ok.length ? (
        <View style={{ paddingTop: sp(6) }}>
          <Button fullWidth label={step ? `正在換第 ${step}／${ok.length} 顆` : `換這 ${ok.length} 顆`} loading={!!step} onPress={() => void run()} />
        </View>
      ) : null}
    </BottomSheet>
  );
}
