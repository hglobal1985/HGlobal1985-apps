/** 編輯畫面裡的「＋」：把東西收進來，放到這張卡的哪一個區塊。預設放在那一區的最上面。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmAsk, flashText, SegmentTabs, Select, useSheetDismiss } from "@kit/ui";
import { refsIn } from "@shared/imports.ts";
import { FULL, groupsOf } from "@shared/studio.ts";
import { act, blockName } from "./actions.ts";
import { useDesk, useDoc } from "./desk.ts";
import { type After, pour, toAdd } from "./imports/pour.ts";
import { startSyncs } from "./imports/start.ts";
import { IntakeBox } from "./intake-box.ts";
import { IntakeList } from "./intake-list.tsx";
import { addBlock, shownIn } from "./order.ts";

export function AddPanel() {
  const desk = useDesk();
  const to = desk.adding.use();
  return to ? <Panel block={to.block} asFile={!!to.asFile} onClose={() => desk.adding.set(null)} /> : null;
}
/** 這張卡現在有的影片和檔案，還沒發布的也算。 */
function useHere(): ReadonlyMap<string, string> {
  const [order, lessons] = [useDoc((d) => d.order), useDoc((d) => d.lessons)];
  return useMemo(() => refsIn({ order, lessons }), [order, lessons]);
}
function Panel({ block, asFile, onClose }: { block: string; asFile: boolean; onClose: () => void }) {
  const desk = useDesk();
  const here = useHere();
  const box = useMemo(() => new IntakeBox(desk.fresh ? "" : desk.id), [desk]);
  useEffect(() => () => box.clear(), [box]);
  const n = box.items.use((l) => l.length);
  return (
    <BottomSheet title={asFile ? "新增附件" : "新增教材"} tall closeLabel={false} onClose={onClose} beforeClose={n ? () => (box.items.get().length ? confirmAsk("這些還沒加進去", "離開的話，剛剛收進來的會不見。", "不要了") : Promise.resolve(true)) : undefined} footer={<Foot box={box} first={block} asFile={asFile} />}>
      <IntakeList box={box} here={here} />
    </BottomSheet>
  );
}
const NEW = "+";
function Foot({ box, first, asFile }: { box: IntakeBox; first: string; asFile: boolean }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const items = box.items.use();
  const [block, setBlock] = useState(first);
  const [where, setWhere] = useState<"top" | "end">("top");
  const d = desk.doc;
  const list = groupsOf(d.order).filter((g) => g.block !== FULL && !d.blocks[g.block]?.link);
  const here = useHere();
  const on = items.filter((x) => x.on && x.state === "ok");
  const singles = on.filter((x) => x.got).length;
  const n = singles + on.reduce((sum, x) => sum + (x.plan ? toAdd(x.plan, here).length : 0), 0);
  // 整份清單裡的都已經有了，還是可以設成「以後自動加新的」。
  const later = !n && on.some((x) => x.plan?.every);
  const busy = items.some((x) => x.state === "wait" || x.state === "busy");
  const add = () => {
    const load = box.ready();
    desk.know(...load.media);
    let got: { after: After[]; added: string[] } = { after: [], added: [] };
    const make = (doc: typeof d) => {
      const made = block === NEW ? addBlock(doc) : { doc, id: block };
      const out = pour(made.doc, load, made.id, where);
      got = out;
      if (!out.added.length) return doc;
      // 從「附件」分頁加的影片，就只放在附件。
      return asFile ? { ...out.doc, lessons: { ...out.doc.lessons, ...Object.fromEntries(out.added.map((id) => [id, { ...out.doc.lessons[id]!, asFile: !!out.doc.lessons[id]!.media }])) } } : out.doc;
    };
    if (n) act(desk, `加了 ${n} 筆`, make);
    else make(d);
    // 新加的等發布成功才設自動檢查；沒有新的要加、卡片也已經在網站上，就馬上設好。
    if (n || desk.fresh || block === NEW) desk.after.push(...got.after);
    else void startSyncs(desk.id, got.after, d).then((ids) => ids.length && flashText("設好了，之後有新的會自動加進來", "good"));
    // 加進來的都是講義、連結這種只在附件看得到的：直接換到「附件」，才看得到剛剛加了什麼。
    if (got.added.length && !got.added.some(shownIn(desk.doc, desk.look.get()))) desk.look.set("files");
    box.clear();
    close(() => got.added.length === 1 && singles === 1 && desk.open.set({ on: "lesson", id: got.added[0]! }));
  };
  return (
    <View style={{ gap: sp(10) }}>
      {items.length ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(10) }}>
          <View style={{ flex: 1.2 }}>
            <Select label="放到哪一個區塊" value={block} options={[...list.map((g) => ({ key: g.block, label: blockName(d, g.block), count: g.lessons.length })), { key: NEW, label: "新的區塊", icon: "ph-plus-bold" as const }]} onChange={setBlock} />
          </View>
          {on.length && !singles ? null : (
            <View style={{ flex: 1 }}>
              <SegmentTabs options={[{ key: "top", label: "最上面" }, { key: "end", label: "最下面" }]} value={where} onChange={setWhere} />
            </View>
          )}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.8 }}>
          <Button fullWidth label={n ? `加入 ${n} 個` : later ? "設成自動加新的" : "加入"} sub={busy && n ? "還在讀的先不加" : undefined} disabled={!n && !later} onPress={add} />
        </View>
      </View>
    </View>
  );
}
