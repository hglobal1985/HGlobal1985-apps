/** 管理中心的「＋」，和中心頁「重播」的「＋」：貼網址、選檔案、錄音，放進哪一張卡都可以；也從這裡開一門新的課、一張新的清單。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmAsk, flashText, SheetRow, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { CardPick, Published } from "@shared/studio-api.ts";
import { diff, type StudioCourse } from "@shared/studio.ts";
import { CardBlocks } from "./block-form.tsx";
import { carry } from "./carry.ts";
import { pour, toAdd } from "./imports/pour.ts";
import { startSyncs, stopSyncs } from "./imports/start.ts";
import { IntakeBox } from "./intake-box.ts";
import { IntakeList } from "./intake-list.tsx";
import { stale } from "./publish.ts";

/** 從某個中心按的：只挑這個中心的卡、新開的卡主辦單位帶它。create＝可以開新的。 */
export type ForCenter = { id: string; create: boolean };
export default function AddSheet({ onClose, center }: { onClose: () => void; center?: ForCenter }) {
  const box = useMemo(() => new IntakeBox(), []);
  useEffect(() => () => box.clear(), [box]);
  const n = box.items.use((l) => l.length);
  return (
    <BottomSheet title={center ? "新增重播" : "新增內容"} tall closeLabel={n ? false : "關閉"} onClose={onClose} beforeClose={n ? () => (box.items.get().length ? confirmAsk("這些還沒加進去", "離開的話，剛剛收進來的會不見。", "不要了") : Promise.resolve(true)) : undefined} footer={n ? <Foot box={box} center={center} /> : undefined}>
      <IntakeList box={box} />
      {n || (center && !center.create) ? null : <Fresh center={center} />}
    </BottomSheet>
  );
}
const newCard = (center: ForCenter | undefined, kind: "course" | "list"): string => {
  const q = [kind === "list" ? "kind=list" : "", center ? `unit=${encodeURIComponent(center.id)}` : ""].filter(Boolean).join("&");
  return q ? `/studio/new?${q}` : "/studio/new";
};
function Fresh({ center }: { center?: ForCenter }) {
  const close = useSheetDismiss();
  const to = (path: string) => close(() => go(path));
  return (
    <View>
      <SheetRow icon="ph-calendar-plus-fill" title="開一門新的課程" subtitle="有日期、要報名的" chevron onPress={() => to(newCard(center, "course"))} />
      <SheetRow icon="ph-list-plus-bold" title="新的教材清單" subtitle="不用報名，直接看" chevron onPress={() => to(newCard(center, "list"))} />
    </View>
  );
}

function Foot({ box, center }: { box: IntakeBox; center?: ForCenter }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const items = box.items.use();
  const [to, setTo] = useState<{ card: CardPick; block: string } | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = items.filter((x) => x.on && x.state === "ok").reduce((sum, x) => sum + (x.plan ? toAdd(x.plan, null).length : 1), 0);
  const reading = items.some((x) => x.state === "wait" || x.state === "busy");
  const must = !to && !!center && !center.create;
  const reload = () => (center ? void refresh(`/centers/${center.id}`) : undefined);
  const add = async () => {
    const load = box.ready();
    if (!to) {
      carry.set(load);
      box.clear();
      return close(() => go(newCard(center, "list")));
    }
    setBusy(true);
    try {
      const now = await api<StudioCourse>("GET", `/studio/courses/${to.card.id}`);
      const got = pour(now.doc, load, now.doc.blocks[to.block] ? to.block : "");
      const edits = diff(now.doc, got.doc);
      const r = Object.keys(edits).length ? await api<Published>("POST", `/studio/courses/${to.card.id}/publish`, { edits, keep: [] }) : null;
      const syncs = startSyncs(to.card.id, got.after, got.doc);
      stale(to.card.id);
      reload();
      box.clear();
      close(() => (r?.undo ? undoBar({ ...r.undo, label: `加了 ${got.added.length} 筆到《${to.card.title}》` }, () => (stale(to.card.id), reload(), void stopSyncs(syncs))) : flashText(got.after.length ? "設好了，之後有新的會自動加進來" : "這張卡都已經有了")));
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  const where = to ? `《${to.card.title}》${to.card.blocks.find((b) => b.id === to.block)?.title ? `的「${to.card.blocks.find((b) => b.id === to.block)!.title}」` : ""}` : must ? "哪一張卡（請選）" : "新的一張清單";
  return (
    <View style={{ gap: sp(10) }}>
      <SheetRow icon="ph-folder-open-fill" title={`放到${where}`} subtitle={to ? "加在最上面，按了馬上生效" : "先開一張新的，內容還可以改"} right={<Text tone="accent">換一張</Text>} onPress={() => setPick(true)} />
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.8 }}>
          <Button fullWidth label={n ? `加入 ${n} 個` : "加入"} sub={reading && n ? "還在讀的先不加" : undefined} loading={busy} disabled={!n || must} onPress={() => void add()} />
        </View>
      </View>
      {pick ? (
        <BottomSheet title="放到哪一張卡" tall scroll={false} onClose={() => setPick(false)}>
          <CardBlocks path={center ? `/studio/cards?unit=${encodeURIComponent(center.id)}` : "/studio/cards"} skip="" onPick={(card, block) => (setTo({ card, block }), box.aim(card.id))} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
