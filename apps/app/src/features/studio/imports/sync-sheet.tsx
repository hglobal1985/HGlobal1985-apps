/** 改一份匯入的設定：名稱怎麼取、放哪一區、多久檢查一次。存了以後，下次檢查就照新的。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { EditSheet, Field, flashText, Select, Skeleton, SwitchRow, undoBar } from "@kit/ui";
import { type FoundList, strays, SYNC_KINDS, type SyncDone, type SyncEdit, type SyncOutDone, type SyncRow, typesIn } from "@shared/imports.ts";
import { canPage } from "@shared/pages/index.ts";
import type { CardPick } from "@shared/studio-api.ts";
import { Hint, Tabs } from "../parts.tsx";
import { Preview, TypePick } from "./preview.tsx";
import { RuleForm, WhenForm } from "./rule-form.tsx";

export function SyncSheet({ x, onClose, onDone }: { x: SyncRow; onClose: () => void; onDone: () => void }) {
  const { sp } = useTheme();
  const boss = canPage(useViewer(), "imports");
  const from: SyncEdit = { label: x.label, block: x.block?.id ?? "", rule: x.rule, every: x.every, weekday: x.weekday };
  const [v, setV] = useState(from);
  const [tab, setTab] = useState("base");
  // 來源重讀一次，改規則時才看得到名稱會變成什麼；讀不到也照樣可以改設定。
  const { data: found, fail } = useApi<FoundList>(`/imports/syncs/${x.id}/found`, { fresh: 600 });
  const set = (patch: Partial<SyncEdit>) => setV((o) => ({ ...o, ...patch }));
  // 沒有打勾、但這一份已經加進來的那幾種：可以跟著這次儲存一起拿掉（杜杜龍 2026-12-28）。
  const [trim, setTrim] = useState(false);
  const extra = useMemo(() => strays(found?.items ?? [], v.rule.types, new Set(found?.mine)), [found, v.rule.types]);
  const { unit } = SYNC_KINDS[x.kind];
  const save = async () => {
    await api("PUT", `/imports/syncs/${x.id}`, { ...v, ver: x.ver });
    if (trim && extra.length) {
      const r = await api<SyncOutDone>("POST", `/imports/syncs/${x.id}/out`, { other: true });
      if (r.undo) undoBar({ ...r.undo, label: `存好了，拿掉 ${r.n} ${unit}` }, onDone);
      return onDone();
    }
    // 規則改了：馬上照新的檢查一次，不用等到下個星期。
    if (JSON.stringify(v.rule) !== JSON.stringify(x.rule))
      void api<SyncDone>("POST", `/imports/syncs/${x.id}/run`, {}).then(
        (r) => (flashText(r.added ? `存好了，又加了 ${r.added} ${unit}` : "存好了", "good"), onDone()),
        () => onDone(),
      );
    else flashText("存好了", "good");
    onDone();
  };
  return (
    <EditSheet title={x.label || SYNC_KINDS[x.kind].label} subtitle={x.course ? `放進《${x.course.title}》` : undefined} tall saveLabel="儲存" dirty={JSON.stringify(v) !== JSON.stringify(from) || (trim && extra.length > 0)} onSave={save} onClose={onClose}>
      <Tabs tabs={[{ key: "base", label: x.kind === "list" ? "放哪裡" : "檔案類型、放哪裡" }, { key: "rule", label: "名稱、排序" }, { key: "when", label: "自動檢查" }, { key: "pick", label: "會變成" }]} value={tab} onChange={setTab} />
      <View style={{ gap: sp(20), paddingTop: sp(12) }}>
        {tab === "base" ? (
          <>
            <Field label="這一份叫什麼" value={v.label} onChange={(label) => set({ label })} placeholder={SYNC_KINDS[x.kind].label} max={60} hint="只有你們自己看得到" />
            {x.kind === "list" ? null : found ? <TypePick found={found} rule={v.rule} onRule={(rule) => set({ rule })} /> : fail ? null : <Skeleton height={80} />}
            {extra.length ? <SwitchRow label={`已經加進來的 ${extra.length} ${unit}也拿掉`} sub={`沒有打勾的：${typesIn(extra).map((k) => `${k.label} ${k.count} ${unit}`).join("、")}。按儲存才會拿掉，五秒內可以復原，之後在「舊版本」找得回來。`} value={trim} onChange={setTrim} /> : null}
            <BlockPick course={x.course?.id ?? ""} value={v.block} onChange={(block) => set({ block })} />
          </>
        ) : null}
        {tab === "rule" ? <RuleForm kind={x.kind} rule={v.rule} items={found?.items} monthly={boss} onChange={(rule) => set({ rule })} /> : null}
        {tab === "when" ? <WhenForm every={v.every} weekday={v.weekday} onChange={(every, weekday) => set({ every, weekday })} /> : null}
        {tab === "pick" ? (
          found ? (
            <>
              <Hint>規則改過的話，之前自動加進來、你沒有改過名稱的，也會跟著換成新的名稱；你自己改過名稱的不會動。</Hint>
              <Preview plan={{ found, rule: v.rule, off: new Set(found.items.filter((i) => i.gone).map((i) => i.ref)) }} here={null} ruleOnly onPlan={({ rule }) => set({ rule })} />
            </>
          ) : fail ? (
            <Hint>現在讀不到這份{SYNC_KINDS[x.kind].label}：{fail.message}</Hint>
          ) : (
            <Skeleton height={200} />
          )
        ) : null}
      </View>
    </EditSheet>
  );
}

/** 放進這張卡的哪一個區塊。 */
export function BlockPick({ course, value, onChange }: { course: string; value: string; onChange: (id: string) => void }) {
  const { data } = useApi<{ items: CardPick[] }>("/studio/cards", { fresh: 60 });
  const blocks = data?.items.find((c) => c.id === course)?.blocks ?? [];
  return <Select label="放到哪一個區塊" value={value} options={[{ key: "", label: "不放在區塊裡" }, ...blocks.map((b) => ({ key: b.id, label: b.title || "沒有名稱的區塊", count: b.count, why: b.linked ? "這個區塊的內容來自別張卡" : undefined }))]} onChange={onChange} hint="照日期分年份、月份的卡會自動放進那一年、那一個月" />;
}
