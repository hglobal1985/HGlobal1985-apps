/** 問 AI › 問答庫：大家問過、存起來的答案。按一題展開：改、固定、重新回答、刪除。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, EditSheet, EmptyState, ErrorView, Field, flashText, Icon, Pill, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { ANSWER_MAX, type AskHome, type BankFilter, type BankItem } from "@shared/asks.ts";
import { whenText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { useLate } from "../../chat/late.ts";
import { HOME_AT } from "./part.tsx";

const FILTERS: { key: BankFilter; label: string }[] = [{ key: "hot", label: "最常問" }, { key: "fresh", label: "有新內容" }, { key: "bad", label: "沒幫助" }, { key: "none", label: "沒講到" }];
const NONE: Record<BankFilter, string> = { hot: "還沒有人問過", fresh: "固定的答案都是最新的", bad: "沒有人說沒幫助", none: "沒有課裡沒講到的問題" };
type Got = { items: BankItem[]; next: number | null };
export default function AskBank() {
  const p = useLocalSearchParams<{ f?: string }>();
  const [f, setF] = useState<BankFilter>(FILTERS.find((x) => x.key === p.f)?.key ?? "hot");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(0);
  const late = useLate(q.trim());
  const path = withQuery("/admin/ask/bank", { f, q: late, from: from ? String(from) : "" });
  const { data, fail, loading, reload } = useApi<Got>(path, { fresh: 0, keep: true });
  const { data: home } = useApi<AskHome>(HOME_AT, { fresh: 30 });
  const [open, setOpen] = useState<string | null>(null);
  const done = () => Promise.all([refresh(path), refresh(HOME_AT)]);
  return (
    <AdminScreen code="ask" title="問答庫" up="/admin/ask" onRefresh={reload}>
      <Field kind="search" icon="search" placeholder="找問題、講師或課名" value={q} onChange={(x) => (setQ(x), setFrom(0))} />
      <Chips scroll options={FILTERS.map((x) => ({ ...x, count: x.key === "hot" ? undefined : home?.todo[x.key] || undefined }))} value={f} onChange={(x) => (setF(x), setFrom(0), setOpen(null))} />
      {!data ? (
        loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
      ) : data.items.length ? (
        <Card gap={0}>
          {data.items.map((x, i) => (
            <Row key={x.id} x={x} first={!i} open={open === x.id} onOpen={() => setOpen(open === x.id ? null : x.id)} done={done} />
          ))}
        </Card>
      ) : (
        <EmptyState icon="chatbubbles-outline" title={late ? `找不到「${late}」` : NONE[f]} />
      )}
      {data && (from || data.next) ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <Button variant="secondary" label="上一頁" disabled={!from} onPress={() => setFrom(Math.max(0, from - 30))} />
          <Button variant="secondary" label="下一頁" disabled={!data.next} onPress={() => setFrom(data.next!)} />
        </View>
      ) : null}
    </AdminScreen>
  );
}
function Row({ x, first, open, onOpen, done }: { x: BankItem; first: boolean; open: boolean; onOpen: () => void; done: () => Promise<unknown> }) {
  const { c, sp, sz } = useTheme();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const at = `/admin/ask/bank/${x.id}`;
  const act = async (method: "PUT" | "POST" | "DELETE", path: string, body?: object): Promise<boolean> => {
    setBusy(true);
    try {
      const { undo } = await api<{ undo?: UndoInfo }>(method, path, body, { timeout: 100_000 });
      if (undo) undoBar(undo, done);
      await done();
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderColor: c.border }}>
      <Press label={`${open ? "收起" : "看回答"}：${x.question}`} aria-expanded={open} squeeze="row" onPress={onOpen} style={{ minHeight: sz(60), flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text bold lines={open ? undefined : 2}>
            {x.question}
          </Text>
          <Text variant="caption" tone="muted" lines={2}>
            {[x.name, `被問 ${x.hits} 次`, x.good ? `${x.good} 人說有幫助` : "", x.bad ? `${x.bad} 人說沒幫助` : ""].filter(Boolean).join("・")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
            <Pill tone={x.pinned ? "success" : "muted"} label={x.pinned ? "已固定" : "AI 回答"} />
            {x.fresh ? <Pill tone="warning" label="講師有新內容" /> : null}
            {x.none ? <Pill tone="warning" label="課裡沒講到" /> : null}
            {x.apart ? <Pill tone="muted" label="依權限分開存" /> : null}
          </View>
        </View>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Press>
      {open ? (
        <View style={{ gap: sp(12), paddingBottom: sp(14) }}>
          <Text selectable>{x.answer}</Text>
          {x.add ? <Text variant="callout" bold>{`本人補充：${x.add}`}</Text> : null}
          <Text variant="caption" tone="muted">
            {`${whenText(x.at)}更新${x.pinned ? "・固定的不會自動換" : ""}`}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            <Button size="small" variant="secondary" icon="create-outline" label="修改" disabled={busy} onPress={() => setText(x.answer)} />
            <Button size="small" variant="secondary" label={x.pinned ? "不要固定" : "固定"} disabled={busy} onPress={() => void act("PUT", at, { pin: !x.pinned })} />
            <Button size="small" variant="secondary" icon="refresh" label="重新回答" loading={busy} onPress={() => void act("POST", `${at}/again`, {})} />
            {x.fresh || x.bad || x.none ? <Button size="small" variant="secondary" icon="checkmark" label="看過了，沒問題" disabled={busy} onPress={() => void act("PUT", at, { seen: true })} /> : null}
            {x.path ? <Button size="small" variant="secondary" label="去看看" onPress={() => go(x.path)} /> : null}
            <Button size="small" variant="secondary" icon="trash-outline" label="刪除" disabled={busy} onPress={() => void act("DELETE", at)} />
          </View>
        </View>
      ) : null}
      {text !== null ? (
        <EditSheet title="修改答案" subtitle="改過的會固定住，問過這一題的人看到的也一起換" tall dirty={text.trim() !== x.answer} why={text.trim().length < 2 ? "請寫下答案" : undefined} onSave={() => act("PUT", at, { answer: text })} onClose={() => setText(null)}>
          <Field label={x.question} multiline rows={10} max={ANSWER_MAX} value={text} onChange={setText} />
        </EditSheet>
      ) : null}
    </View>
  );
}
