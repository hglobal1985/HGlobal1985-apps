/** 編輯畫面裡的「＋」：把東西收進來，放到這張卡的哪一個區塊。預設放在那一區的最上面。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmAsk, SegmentTabs, Select, useSheetDismiss } from "@kit/ui";
import { FULL, groupsOf } from "@shared/studio.ts";
import { act, blockName } from "./actions.ts";
import { useDesk } from "./desk.ts";
import { IntakeBox } from "./intake-box.ts";
import { IntakeList } from "./intake-list.tsx";
import { addBlock, addLessons } from "./order.ts";

export function AddPanel() {
  const desk = useDesk();
  const to = desk.adding.use();
  return to ? <Panel block={to.block} onClose={() => desk.adding.set(null)} /> : null;
}
function Panel({ block, onClose }: { block: string; onClose: () => void }) {
  const box = useMemo(() => new IntakeBox(), []);
  useEffect(() => () => box.clear(), [box]);
  const n = box.items.use((l) => l.length);
  return (
    <BottomSheet title="新增教材" tall closeLabel={false} onClose={onClose} beforeClose={n ? () => (box.items.get().length ? confirmAsk("這些還沒加進去", "離開的話，剛剛收進來的會不見。", "不要了") : Promise.resolve(true)) : undefined} footer={<Foot box={box} first={block} />}>
      <IntakeList box={box} />
    </BottomSheet>
  );
}
const NEW = "+";
function Foot({ box, first }: { box: IntakeBox; first: string }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const items = box.items.use();
  const [block, setBlock] = useState(first);
  const [where, setWhere] = useState<"top" | "end">("top");
  const d = desk.doc;
  const list = groupsOf(d.order).filter((g) => g.block !== FULL && !d.blocks[g.block]?.link);
  const n = items.filter((x) => x.on && x.state === "ok").length;
  const busy = items.some((x) => x.state === "wait" || x.state === "busy");
  const add = () => {
    const { lessons, media } = box.ready();
    desk.know(...media);
    act(desk, `加了 ${lessons.length} 筆`, (doc) => {
      if (block !== NEW) return addLessons(doc, lessons, block, where);
      const made = addBlock(doc);
      return addLessons(made.doc, lessons, made.id);
    });
    box.clear();
    close(() => lessons.length === 1 && desk.open.set({ on: "lesson", id: lessons[0]!.id }));
  };
  return (
    <View style={{ gap: sp(10) }}>
      {items.length ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(10) }}>
          <View style={{ flex: 1.2 }}>
            <Select label="放到哪一個區塊" value={block} options={[...list.map((g) => ({ key: g.block, label: blockName(d, g.block), count: g.lessons.length })), { key: NEW, label: "新的區塊", icon: "ph-plus-bold" as const }]} onChange={setBlock} />
          </View>
          <View style={{ flex: 1 }}>
            <SegmentTabs options={[{ key: "top", label: "最上面" }, { key: "end", label: "最下面" }]} value={where} onChange={setWhere} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.8 }}>
          <Button fullWidth label={n ? `加入 ${n} 個` : "加入"} sub={busy && n ? "還在讀的先不加" : undefined} disabled={!n} onPress={add} />
        </View>
      </View>
    </View>
  );
}
