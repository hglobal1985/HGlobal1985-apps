/** 「移到」：課程換系列、換專區；影片、檔案搬到或複製到別張卡。按了就做。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Field, LoadingRow, SheetRow, SheetScroll, Text, useSheetDismiss } from "@kit/ui";
import { type CourseHead, HEAD_LABEL } from "@shared/gate.ts";
import type { LibDo } from "@shared/library.ts";
import { norm } from "@shared/text.ts";
import { CardBlocks } from "@/features/studio/block-form.tsx";
import { sayLook, type SheetProps, useLook, useOptions } from "./look.ts";

type Step = "series" | "head" | "to" | "copy";
const TITLE: Record<Step, string> = { series: "換到哪一個系列", head: "換到哪一個專區", to: "搬到哪一張卡", copy: "複製到哪一張卡" };
const ZONES: readonly CourseHead[] = ["courses", "amway", "brands"];

export default function MoveSheet({ ids, onDo, onClose }: SheetProps) {
  const [step, setStep] = useState<Step | null>(null);
  const look = useLook(ids);
  const one = (what: LibDo, say: string) => onDo([what], say);
  if (step === "to" || step === "copy")
    return (
      <BottomSheet key={step} title={TITLE[step]} tall scroll={false} onClose={onClose}>
        <CardBlocks path="/studio/cards" skip="" onPick={(card, block) => one({ do: "to", course: card.id, block, copy: step === "copy" }, `已${step === "copy" ? "複製" : "搬"}到《${card.title}》`)} />
      </BottomSheet>
    );
  if (step)
    return (
      <BottomSheet key={step} title={TITLE[step]} subtitle={step === "head" ? "有系列的，整個系列一起換" : undefined} tall={step === "series"} scroll={step !== "series"} onClose={onClose}>
        {step === "series" ? <SeriesList onPick={(id, title) => one({ do: "series", series: id }, `已換到「${title}」`)} /> : <Zones onPick={(head) => one({ do: "head", head }, `已搬到${HEAD_LABEL[head]}`)} />}
      </BottomSheet>
    );
  const noCard = look?.courses ? (look.owner ? undefined : "系列和專區只有超級管理員可以換") : "沒有勾到課程";
  const noLesson = look?.lessons ? undefined : "沒有勾到影片或檔案";
  return (
    <BottomSheet title="移到" subtitle={sayLook(look)} onClose={onClose}>
      {look ? (
        <View>
          <SheetRow icon="ph-books-bold" title="課程換到別的系列" subtitle={`${look.courses} 門`} why={noCard} chevron onPress={() => setStep("series")} />
          <SheetRow icon="ph-map-trifold-bold" title="課程換到別的專區" subtitle="寰宇課程、安麗官方資源、安麗品牌館" why={noCard} chevron onPress={() => setStep("head")} />
          <SheetRow icon="ph-arrow-square-out-bold" title="影片、檔案搬到別張卡" subtitle="讚、留言、看到哪裡都跟著走" why={noLesson} chevron onPress={() => setStep("to")} />
          <SheetRow icon="ph-copy-bold" title="影片、檔案複製到別張卡" subtitle="兩張卡都有" why={noLesson} chevron onPress={() => setStep("copy")} />
          {look.albums ? <SheetRow icon="ph-image-square-fill" title="相簿" why="相簿跟著它那一門課，不能單獨搬" /> : null}
        </View>
      ) : (
        <LoadingRow />
      )}
    </BottomSheet>
  );
}
function SeriesList({ onPick }: { onPick: (id: string, title: string) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const opt = useOptions();
  const [q, setQ] = useState("");
  const list = (opt?.series ?? []).filter((s) => !q || norm(`${s.title}${s.name}`).includes(norm(q)));
  return (
    <View style={{ flex: 1, minHeight: 0, gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找系列" />
      <SheetScroll>
        {opt ? null : <LoadingRow />}
        {list.map((s) => (
          <SheetRow key={s.id} title={s.title || s.name} subtitle={HEAD_LABEL[s.head]} count={s.count || null} onPress={() => close(() => onPick(s.id, s.title || s.name))} />
        ))}
        {opt && !list.length ? (
          <Text tone="muted" center style={{ padding: 24 }}>
            沒有「{q}」
          </Text>
        ) : null}
      </SheetScroll>
    </View>
  );
}
function Zones({ onPick }: { onPick: (head: CourseHead) => void }) {
  const close = useSheetDismiss();
  return ZONES.map((k) => <SheetRow key={k} title={HEAD_LABEL[k]} onPress={() => close(() => onPick(k))} />);
}
