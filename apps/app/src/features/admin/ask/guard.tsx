/** 問 AI › 安全把關：誰可以被問、敏感話題直接固定回覆、哪幾門課不給 AI 讀。 */
import { useState } from "react";
import { useApi } from "@kit/data";
import { BottomSheet, Button, Card, EditSheet, EmptyState, Field, FormBlock, IconButton, List, ListRow, Select, SwitchRow, Text } from "@kit/ui";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { ASK_FIXED_MAX, ASK_RULES, type AskRules } from "@shared/ask-rules.ts";
import type { CardPick } from "@shared/studio-api.ts";
import { norm } from "@shared/text.ts";
import { Cols } from "../setting/cols.tsx";
import { AskScreen, type Change } from "./part.tsx";

export default function AskGuard() {
  return (
    <AskScreen title="安全把關">
      {(v, change, busy) => (
        <Cols
          left={<Topics v={v} change={change} busy={busy} />}
          right={
            <>
              <Who v={v} change={change} busy={busy} />
              <Skip v={v} change={change} busy={busy} />
              <Text variant="callout" tone="muted">
                另外，草稿、封存、私密連結的課，AI 一定不讀；接著聊下去的問題不會存進問答庫。
              </Text>
            </>
          }
        />
      )}
    </AskScreen>
  );
}
type Part = { v: AskRules; change: Change; busy: boolean };
function Topics({ v, change, busy }: Part) {
  const { c, sp, sz } = useTheme();
  const [word, setWord] = useState("");
  const [text, setText] = useState<string | null>(null);
  const add = async () => {
    const list = word.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean);
    if (list.length && (await change({ words: [...new Set([...v.words, ...list])] }))) setWord("");
  };
  return (
    <FormBlock title="敏感話題">
      <SwitchRow label="碰到這些詞，直接固定回覆" sub="不問 AI、不扣次數，也不會列給上台者看" value={v.guard} disabled={busy} onChange={(guard) => void change({ guard })} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {v.words.map((x) => (
          <View key={x} style={{ flexDirection: "row", alignItems: "center", minHeight: sz(44), paddingLeft: sp(14), borderRadius: 22, borderWidth: 1, borderColor: c.border }}>
            <Text bold>{x}</Text>
            <IconButton icon="close" label={`拿掉「${x}」`} onPress={() => void change({ words: v.words.filter((y) => y !== x) })} />
          </View>
        ))}
      </View>
      <Field label="新增敏感詞" value={word} onChange={setWord} max={60} placeholder="一次加好幾個，用頓號分開" onEnter={() => void add()} right={<Button size="small" label="新增" disabled={!word.trim() || busy} onPress={() => void add()} />} />
      <Card gap={6}>
        <Text variant="callout" bold tone="muted">
          固定回覆
        </Text>
        <Text>{v.fixed}</Text>
        <Button size="small" variant="secondary" label="修改" onPress={() => setText(v.fixed)} />
      </Card>
      {text !== null ? (
        <EditSheet title="固定回覆" dirty={text.trim() !== v.fixed} why={text.trim() ? undefined : "請寫下要回覆的話"} onSave={() => change({ fixed: text })} onClose={() => setText(null)}>
          <Field label="會員看到這一段" multiline rows={4} max={ASK_FIXED_MAX} value={text} onChange={setText} />
          {text !== ASK_RULES.fixed ? <Button variant="secondary" label="恢復建議文字" onPress={() => setText(ASK_RULES.fixed)} /> : null}
        </EditSheet>
      ) : null}
    </FormBlock>
  );
}
function Who({ v, change, busy }: Part) {
  const { data } = useApi<{ ranks: { code: string; name: string }[] }>("/studio/options", { fresh: 300 });
  const options = (data?.ranks ?? []).map((r) => ({ key: r.code, label: r.code === "none" ? "不限" : `${r.name} 以上` }));
  return (
    <FormBlock title="誰可以被問" hint="獎銜不到的上台者：不列進寰宇明星和「問 AI」的名單、不能問他，他講的影片 AI 也不讀">
      <Select label="上台者的獎銜" value={v.minRank} options={options} disabled={busy || !data} onChange={(minRank) => void change({ minRank })} />
      <SwitchRow label="他主持的教材也讀" sub="平常關著：問某一位的時候，他勾了「主持」的那幾筆，逐字稿不列入" value={v.host} disabled={busy} onChange={(host) => void change({ host })} />
    </FormBlock>
  );
}
function Skip({ v, change, busy }: Part) {
  const { data } = useApi<{ items: CardPick[] }>("/studio/cards", { fresh: 30 });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const name = (id: string): CardPick | undefined => data?.items.find((x) => x.id === id);
  const left = (data?.items ?? []).filter((x) => !v.skip.includes(x.id) && norm(`${x.title} ${x.series}`).includes(norm(q)));
  return (
    <FormBlock title="不給 AI 讀的課" hint="同一段影片放在別門課，也不會讀">
      {v.skip.length ? (
        v.skip.map((id, i) => <ListRow key={id} line={i < v.skip.length - 1} title={name(id)?.title ?? (data ? "（這門課已經刪掉了）" : "…")} subtitle={name(id)?.series} href={name(id)?.path} action={<IconButton icon="close" label="移除，讓 AI 可以讀" onPress={() => void change({ skip: v.skip.filter((x) => x !== id) })} />} />)
      ) : (
        <Text variant="callout" tone="muted">
          目前沒有，有逐字稿的課都會讀。
        </Text>
      )}
      <Button variant="secondary" icon="add" label="加入課程" disabled={busy} onPress={() => setOpen(true)} />
      {open ? (
        <BottomSheet title="不給 AI 讀的課" tall onClose={() => setOpen(false)}>
          <Field kind="search" icon="search" placeholder="課程、系列的名字" value={q} onChange={setQ} />
          <List
            items={left}
            keyOf={(x) => x.id}
            rowHeight={64}
            empty={<EmptyState compact icon="search" title={data ? `找不到「${q}」` : "正在拿課程…"} />}
            render={(x) => <ListRow line title={x.title} subtitle={x.series} onPress={() => void change({ skip: [...v.skip, x.id] }).then((ok) => ok && setOpen(false))} />}
          />
        </BottomSheet>
      ) : null}
    </FormBlock>
  );
}
