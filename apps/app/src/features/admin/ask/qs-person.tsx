/** 問 AI › AI 出題 › 某一位：他的每一題，照哪一堂分。改、加、刪馬上生效，五秒內可以復原；也可以請 AI 再出幾題。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, EditSheet, EmptyState, ErrorView, Field, flashText, IconButton, Pill, type PillTone, Select, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { ASK_ANY, ASK_Q, type AskQ, type AskQPerson, type AskTalkAt } from "@shared/asks.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../screen.tsx";

const STATE: Record<AskTalkAt["state"], [tone: PillTone, label: string]> = { ok: ["success", "出夠了"], wait: ["warning", "還不夠"], short: ["muted", "內容比較短"], gone: ["muted", "會員看不到"] };
type Draft = { id: string | null; q: string; play: string };
export function QsPerson({ id }: { id: string }) {
  const { q: first } = useLocalSearchParams<{ q?: string }>();
  const { sp } = useTheme();
  const path = `/admin/ask/qs/person/${encodeURIComponent(id)}`;
  const { data, fail, loading, reload } = useApi<AskQPerson>(path, { fresh: 0 });
  const [word, setWord] = useState(first ?? "");
  const [draft, setDraft] = useState<Draft | null>(null);
  /** 正在請 AI 出題的那一堂。 */
  const [making, setMaking] = useState<string | null>(null);
  const done = () => refresh(path);
  const act = async (method: "PUT" | "POST" | "DELETE", at: string, body?: object): Promise<boolean> => {
    try {
      const { undo, n } = await api<{ undo?: UndoInfo; n?: number }>(method, at, body, { timeout: 100_000 });
      if (undo) undoBar(undo, done);
      else if (n) flashText(`多了 ${n} 題`, "good");
      await done();
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  const make = async (play: string) => {
    setMaking(play);
    await act("POST", "/admin/ask/qs/make", { person: id, play });
    setMaking(null);
  };
  const w = norm(word.trim());
  const talks: AskTalkAt[] = data ? [{ id: "", title: ASK_ANY, sub: "不分哪一堂，排在最前面", qs: data.items.filter((x) => !x.play).length, state: "ok" }, ...data.talks] : [];
  const shown = talks.flatMap((t) => {
    const items = data!.items.filter((x) => x.play === t.id && (!w || norm(x.q).includes(w) || norm(t.title).includes(w)));
    return w && !items.length ? [] : [{ t, items }];
  });
  return (
    <AdminScreen code="ask" title={data ? `${data.name} 的題目` : "AI 出題"} sub={data ? `${data.talks.length} 堂・${data.items.length} 題` : undefined} up="/admin/ask/qs" onRefresh={reload}>
      {!data ? (
        loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            <Button icon="add" label="新增題目" onPress={() => setDraft({ id: null, q: "", play: "" })} />
            <Button variant="secondary" label="看會員的畫面" href={data.path} />
          </View>
          <Field kind="search" placeholder="找題目、課名" value={word} onChange={setWord} />
          {shown.length ? null : <EmptyState icon="chatbubbles-outline" title={`找不到「${word.trim()}」`} />}
          {shown.map(({ t, items }) => (
            <Talk key={t.id} t={t} items={items} busy={making === t.id} off={making !== null} onMake={() => void make(t.id)} onAdd={() => setDraft({ id: null, q: "", play: t.id })} onEdit={(x) => setDraft({ id: x.id, q: x.q, play: x.play })} onDrop={(x) => void act("DELETE", `/admin/ask/qs/${x.id}`)} />
          ))}
        </>
      )}
      {draft && data ? (
        <EditSheet
          title={draft.id ? "修改題目" : "新增題目"} subtitle="發布以後會員馬上看得到" dirty={!!draft.q.trim()} why={draft.q.trim() && draft.q.trim().length < ASK_Q[0] ? `至少 ${ASK_Q[0]} 個字` : undefined} onClose={() => setDraft(null)}
          onSave={() => (draft.id ? act("PUT", `/admin/ask/qs/${draft.id}`, { q: draft.q, play: draft.play }) : act("POST", path, { q: draft.q, play: draft.play }))}
        >
          <Field label="題目" placeholder="例如：怎麼開口約朋友？" max={ASK_Q[1]} value={draft.q} onChange={(q) => setDraft({ ...draft, q })} />
          <Select label="屬於哪一堂" value={draft.play} options={talks.filter((t) => t.state !== "gone" || t.id === draft.play).map((t) => ({ key: t.id, label: t.id ? t.title : `${ASK_ANY}（不分哪一堂）` }))} onChange={(play) => setDraft({ ...draft, play })} />
        </EditSheet>
      ) : null}
    </AdminScreen>
  );
}
type TalkProps = { t: AskTalkAt; items: AskQ[]; busy: boolean; off: boolean; onMake: () => void; onAdd: () => void; onEdit: (x: AskQ) => void; onDrop: (x: AskQ) => void };
function Talk({ t, items, busy, off, onMake, onAdd, onEdit, onDrop }: TalkProps) {
  const { c, sp, sz } = useTheme();
  const [tone, label] = STATE[t.state];
  return (
    <Card gap={0}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(10), paddingBottom: sp(8) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text role="heading" aria-level={2} variant="headline">
            {t.title}
          </Text>
          <Text variant="caption" tone="muted">
            {[t.sub, `${t.qs} 題`].filter(Boolean).join("・")}
          </Text>
        </View>
        {t.id ? <Pill tone={tone} label={label} /> : null}
      </View>
      {items.map((x) => (
        <View key={x.id} style={{ minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(4), borderTopWidth: 1, borderColor: c.border }}>
          <View style={{ flex: 1, minWidth: 0, paddingVertical: sp(8) }}>
            <Text>{x.q}</Text>
            {x.ai ? null : (
              <Text variant="caption" tone="muted">
                {x.own ? "自己加的" : "改過"}
              </Text>
            )}
          </View>
          <IconButton icon="create-outline" label={`修改：${x.q}`} onPress={() => onEdit(x)} />
          <IconButton icon="trash-outline" label={`刪除：${x.q}`} danger onPress={() => onDrop(x)} />
        </View>
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8), paddingTop: sp(10), borderTopWidth: 1, borderColor: c.border }}>
        {t.state === "gone" ? null : <Button size="small" variant="secondary" icon="add" label="加一題" onPress={onAdd} />}
        {t.id && t.state !== "gone" ? <Button size="small" variant="secondary" icon="ph-sparkle" label={busy ? "AI 正在出題…" : "請 AI 多出幾題（不到 NT$1）"} loading={busy} disabled={off} onPress={onMake} /> : null}
      </View>
    </Card>
  );
}
