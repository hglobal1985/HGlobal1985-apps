/** 管理中心新增一份匯入：貼網址 → 讀出來 → 選放哪張卡、怎麼命名 → 開始。播放清單、雲端資料夾、網頁上的檔案都可以。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EditSheet, Field, flashText, SheetRow, Text, undoBar } from "@kit/ui";
import { type FoundList, SYNC_KINDS, type SyncDone } from "@shared/imports.ts";
import { httpsUrl } from "@shared/links.ts";
import type { CardPick } from "@shared/studio-api.ts";
import { CardBlocks } from "../block-form.tsx";
import { Hint, Tabs } from "../parts.tsx";
import { type ListPlan, planOf } from "./pour.ts";
import { Preview } from "./preview.tsx";
import { RuleForm, WhenForm } from "./rule-form.tsx";

export default function NewSync({ onClose }: { onClose: () => void }) {
  const { sp } = useTheme();
  const [url, setUrl] = useState("");
  const [plan, setPlan] = useState<ListPlan | null>(null);
  const [to, setTo] = useState<{ card: CardPick; block: string } | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const [tab, setTab] = useState("pick");
  const read = async (card = to?.card.id ?? "") => {
    setBusy(true);
    setWhy("");
    try {
      const next = planOf(await api<FoundList>("POST", "/imports/read", { url: url.trim(), course: card }));
      setPlan((old) => (old && old.found.url === next.found.url ? { ...old, found: next.found, off: new Set([...old.off, ...next.off]) } : next));
    } catch (e) {
      setWhy(errorText(e));
    }
    setBusy(false);
  };
  const save = async () => {
    const p = plan!;
    const r = await api<SyncDone>("POST", "/imports/syncs", { url: p.found.url, course: to!.card.id, block: to!.block, label: p.found.name.slice(0, 60), rule: p.rule, every: p.every, weekday: p.weekday, skip: [...p.off] });
    void refresh("/imports");
    const { unit } = SYNC_KINDS[p.found.kind];
    if (r.undo) undoBar({ ...r.undo, label: `加了 ${r.added} ${unit}到《${to!.card.title}》` }, () => void refresh("/imports"));
    else flashText(r.added ? `加了 ${r.added} ${unit}` : "設好了，之後有新的會自動加");
  };
  const kind = plan ? SYNC_KINDS[plan.found.kind] : null;
  return (
    <EditSheet title="新增匯入" tall always={!!plan && !!to} dirty={!!plan} saveLabel="開始匯入" why={plan && !to ? "還沒選要放進哪一張卡" : undefined} onSave={save} onClose={onClose}>
      <Field label="貼上網址" kind="url" value={url} autoFocus onChange={(v) => (setUrl(v), setPlan(null), setWhy(""))} placeholder="播放清單、雲端資料夾、放檔案的網頁" error={why || undefined} onEnter={() => void read()} />
      {plan && kind ? (
        <View style={{ gap: sp(14) }}>
          <Text bold>
            {plan.found.name || kind.label}
            <Text tone="muted">
              ・{kind.label}・{plan.found.items.length} {kind.unit}
            </Text>
          </Text>
          <SheetRow icon="ph-folder-open-fill" title={to ? `放進《${to.card.title}》` : "選要放進哪一張卡"} subtitle={to ? to.card.blocks.find((b) => b.id === to.block)?.title || "不放在區塊裡" : undefined} chevron onPress={() => setPick(true)} />
          <Tabs tabs={[{ key: "pick", label: "要加哪些" }, { key: "rule", label: "名稱、排序" }, { key: "when", label: "自動檢查" }]} value={tab} onChange={setTab} />
          {tab === "rule" ? <RuleForm kind={plan.found.kind} rule={plan.rule} items={plan.found.items} monthly onChange={(rule) => setPlan({ ...plan, rule })} /> : null}
          {tab === "when" ? <WhenForm every={plan.every} weekday={plan.weekday} onChange={(every, weekday) => setPlan({ ...plan, every, weekday })} /> : null}
          {tab === "pick" ? <Preview plan={plan} here={null} onOff={(off) => setPlan({ ...plan, off })} onRule={(rule) => setPlan({ ...plan, rule })} /> : null}
        </View>
      ) : (
        <>
          <Button fullWidth variant="secondary" label="讀取" loading={busy} disabled={!httpsUrl(url)} onPress={() => void read()} />
          <Hint>YouTube 和乾淨世界的播放清單、Google 雲端資料夾（要開「知道連結的人都可以看」）、一般網頁上的 PDF 和簡報都可以。</Hint>
        </>
      )}
      {pick ? (
        <BottomSheet title="放進哪一張卡" tall scroll={false} onClose={() => setPick(false)}>
          <CardBlocks path="/studio/cards" skip="" onPick={(card, block) => (setTo({ card, block }), void read(card.id))} />
        </BottomSheet>
      ) : null}
    </EditSheet>
  );
}
