/** 上傳、換、刪除每個月的課表。上傳完馬上看得到；訂閱這個中心的人一分鐘後收到通知（五秒內復原就不會通知）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, upload } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, Chips, flashText, fromPic, Img, pickImages, ProgressBar, Text, today, undoBar, type UndoInfo } from "@kit/ui";
import { type MonthPic, monthText } from "@shared/walk/center.ts";

const step = (ym: string, by: number): string => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};
export default function EditMonth({ list, url, start, name, onDone, onClose }: { id: string; list: MonthPic[]; url: string; start: string; /** 後台幫別的中心上傳時，寫清楚是哪一個。 */ name?: string; onDone: (ym: string) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const now = today().slice(0, 7);
  const [ym, setYm] = useState(start);
  const [part, setPart] = useState<number | null>(null);
  const had = list.find((x) => x.ym === ym);
  const months = [...new Set([step(now, 2), step(now, 1), now, step(now, -1), step(now, -2), step(now, -3), start])].sort().reverse();
  const after = (undo: UndoInfo) => {
    const fresh = () => refresh(url, "/admin/schedules");
    void fresh();
    undoBar(undo, fresh);
  };
  const put = async () => {
    const [p] = await pickImages({ max: 2600 });
    if (!p) return;
    setPart(0);
    try {
      const { undo } = await upload<{ undo: UndoInfo }>(`${url}/schedules/${ym}`, p.file, { method: "PUT", onProgress: setPart });
      onDone(ym);
      after(undo);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setPart(null);
      p.forget();
    }
  };
  const drop = () =>
    void api<{ undo: UndoInfo }>("DELETE", `${url}/schedules/${ym}`)
      .then((r) => after(r.undo))
      .catch((e) => flashText(errorText(e), "bad"));
  return (
    <BottomSheet title="上傳課表" subtitle={name ? `${name}：選月份，再選課表的照片` : "選月份，再選課表的照片"} onClose={onClose}>
      <Chips label="哪一個月" value={ym} onChange={setYm} options={months.map((m) => ({ key: m, label: m === now ? "本月" : m.slice(0, 4) === now.slice(0, 4) ? `${Number(m.slice(5))} 月` : monthText(m), icon: list.some((x) => x.ym === m) ? "checkmark-circle" : undefined }))} />
      {had ? (
        <View style={{ alignItems: "center" }}>
          <Img {...fromPic(had.pic)} w={240} ratio={had.pic.ratio ?? 0.71} radius={10} style={{ width: 200 }} />
        </View>
      ) : (
        <Card>
          <Text center tone="muted" style={{ paddingVertical: sp(18) }}>
            {monthText(ym)}還沒有課表
          </Text>
        </Card>
      )}
      {part !== null ? <ProgressBar value={part} label="上傳中" /> : null}
      <Button icon="image-outline" label={had ? "換一張" : `選${Number(ym.slice(5))} 月的課表照片`} loading={part !== null} onPress={() => void put()} />
      {had ? <Button variant="danger" icon="trash-outline" label="刪除這個月的課表" disabled={part !== null} onPress={drop} /> : null}
    </BottomSheet>
  );
}
